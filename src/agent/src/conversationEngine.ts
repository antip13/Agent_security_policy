/**
 * Shared conversation engine: the orchestrator's system prompt, tool definitions, and the
 * per-message tool-calling loop. Used by both the CLI (`orchestrator.ts`) and the web UI
 * (`webServer.ts`) so the two front-ends can't drift in behavior — only how they surface the
 * device-code prompt and the human-approval gate differs between them.
 */
import { randomUUID } from "node:crypto";
import {
  createFoundryClient,
  getFoundryDeploymentName,
  type ChatCompletionMessageParam,
  type ChatCompletionTool,
} from "./foundryClient";
import { listCatalogTemplates, fetchTemplateContent } from "./catalogAgent";
import { verifyTenantConnection, findOverlap, type TenantSnapshot } from "./tenantAgent";
import { deployConditionalAccessPolicy, sanitizeConditionalAccessPolicy } from "./deployAgent";

export const SYSTEM_PROMPT = `You are the orchestrator for the Security Template Deployment Agent prototype.
You help a security engineer pick a Conditional Access template from the ALSO Security Policy
Templates Navigator catalog, check it against a customer tenant, and deploy it.

Rules you MUST follow:
- Always call list_templates before recommending a specific template id — but use the result
  internally to pick/validate ids; do NOT paste the full catalog back to the user unless they
  explicitly ask to see the list of templates. Most of the time just name the one or two templates
  relevant to what they asked for.
- Always call verify_tenant before proposing a deployment plan, and mention any overlapping
  existing policy you find.
- Never claim a template has been deployed unless the deploy_template tool call actually returned
  outcome "created". If the human declines approval, say so plainly and do not retry silently.
- Deployed policies are always created in "disabled" state — report this fact to the user so they
  know a manual enable step (outside this prototype) is still required.
- Keep responses concise and action-oriented; this is a security engineer, not an end user.`;

export const tools: ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "list_templates",
      description:
        "Lists available Conditional Access templates from the Navigator's source repo (Business Premium tier).",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "verify_tenant",
      description:
        "Connects to the target customer tenant via Microsoft Graph (device-code sign-in) and returns org info, existing Conditional Access policy names, and licensed SKUs.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "get_template_plan",
      description:
        "Fetches a specific template's content and returns a sanitized deployment plan (what would be created), including any overlap with existing tenant policies.",
      parameters: {
        type: "object",
        properties: {
          templateId: { type: "string", description: "The template id returned by list_templates, e.g. BP-ALSO-CA000." },
        },
        required: ["templateId"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "deploy_template",
      description:
        "Deploys (creates, in disabled state) the given template in the target tenant via Microsoft Graph. This ALWAYS requires a live human approval prompt — calling this tool does not guarantee deployment happens.",
      parameters: {
        type: "object",
        properties: {
          templateId: { type: "string" },
        },
        required: ["templateId"],
        additionalProperties: false,
      },
    },
  },
];

export interface ConversationState {
  lastTenantSnapshot?: TenantSnapshot;
}

/** Returns "approve" or "decline" for a proposed (already-sanitized) deployment payload. */
export type ApprovalGate = (payload: Record<string, unknown>) => Promise<"approve" | "decline">;

export function createConversation(): ChatCompletionMessageParam[] {
  return [{ role: "system", content: SYSTEM_PROMPT }];
}

/**
 * Runs one user turn to completion: sends the message, repeatedly executes any tool calls the
 * model requests, and returns once the model responds with a plain text answer (no more tool
 * calls). Mutates `messages` and `state` in place so the caller can persist/reuse them.
 */
export async function runTurn(
  userMessage: string,
  messages: ChatCompletionMessageParam[],
  state: ConversationState,
  approvalGate: ApprovalGate,
): Promise<string> {
  const client = createFoundryClient();
  messages.push({ role: "user", content: userMessage });

  // eslint-disable-next-line no-constant-condition
  while (true) {
    const completion = await client.chat.completions.create({
      model: getFoundryDeploymentName(),
      messages,
      tools,
      tool_choice: "auto",
    });
    const choice = completion.choices[0];
    const message = choice.message;
    messages.push(message as ChatCompletionMessageParam);

    if (!message.tool_calls || message.tool_calls.length === 0) {
      return message.content ?? "";
    }

    for (const toolCall of message.tool_calls) {
      const args = toolCall.function.arguments ? JSON.parse(toolCall.function.arguments) : {};
      const result = await executeTool(toolCall.function.name, args, state, approvalGate);
      messages.push({
        role: "tool",
        tool_call_id: toolCall.id,
        content: JSON.stringify(result),
      });
    }
  }
}

async function executeTool(
  name: string,
  args: Record<string, unknown>,
  state: ConversationState,
  approvalGate: ApprovalGate,
): Promise<unknown> {
  switch (name) {
    case "list_templates": {
      const templates = await listCatalogTemplates();
      return { templates: templates.map((t) => ({ id: t.id, displayName: t.displayName })) };
    }

    case "verify_tenant": {
      const snapshot = await verifyTenantConnection();
      state.lastTenantSnapshot = snapshot;
      return snapshot;
    }

    case "get_template_plan": {
      const templateId = String(args.templateId ?? "");
      const templates = await listCatalogTemplates();
      const template = templates.find((t) => t.id === templateId);
      if (!template) return { error: `Template ${templateId} not found.` };

      const raw = await fetchTemplateContent(template);
      const sanitized = sanitizeConditionalAccessPolicy(raw);
      const overlap = state.lastTenantSnapshot
        ? findOverlap(state.lastTenantSnapshot, String(sanitized.displayName ?? template.displayName))
        : undefined;

      return {
        templateId,
        displayName: sanitized.displayName,
        willCreateInState: sanitized.state,
        conditions: sanitized.conditions,
        grantControls: sanitized.grantControls,
        overlapsWithExistingPolicy: overlap ?? null,
      };
    }

    case "deploy_template": {
      const templateId = String(args.templateId ?? "");
      const templates = await listCatalogTemplates();
      const template = templates.find((t) => t.id === templateId);
      if (!template) return { error: `Template ${templateId} not found.` };

      const raw = await fetchTemplateContent(template);
      const sanitized = sanitizeConditionalAccessPolicy(raw);

      const decision = await approvalGate(sanitized);
      if (decision !== "approve") {
        return { outcome: "declined", reason: "Human reviewer did not approve this deployment." };
      }

      const idempotencyKey = randomUUID();
      const result = await deployConditionalAccessPolicy(raw, idempotencyKey);
      return result;
    }

    default:
      return { error: `Unknown tool ${name}` };
  }
}
