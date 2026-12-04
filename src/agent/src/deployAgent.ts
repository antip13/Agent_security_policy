/**
 * Deploy agent: creates the chosen Conditional Access template in the target tenant via Microsoft
 * Graph. Hard guardrails (not just prompt instructions):
 *   - Strips all read-only/export-only fields (@odata.*, id, createdDateTime, etc.) from the
 *     source template before sending it to Graph.
 *   - Forcibly overwrites `state` to "disabled" no matter what the source file says — this
 *     function has no code path capable of creating an enabled policy.
 *   - Is only ever invoked by the orchestrator after the human has typed an explicit "approve".
 */
import { getAccessToken } from "./graphAuth";

const READ_ONLY_FIELDS = [
  "@odata.context",
  "@odata.type",
  "@odata.id",
  "@odata.editLink",
  "id",
  "templateId",
  "createdDateTime",
  "createdDateTime@odata.type",
  "modifiedDateTime",
  "modifiedDateTime@odata.type",
  "deletedDateTime",
];

export function sanitizeConditionalAccessPolicy(source: Record<string, unknown>): Record<string, unknown> {
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(source)) {
    if (READ_ONLY_FIELDS.includes(key)) continue;
    cleaned[key] = value;
  }
  // Defense in depth: this is the ONLY state value this module will ever send on create.
  cleaned.state = "disabled";
  return cleaned;
}

export interface DeployResult {
  httpStatus: number;
  createdObjectId?: string;
  outcome: "created" | "ambiguous";
}

/**
 * Creates the policy as `disabled`. The caller (orchestrator) MUST have already received an
 * explicit human approval before calling this — there is no approval check inside this function
 * itself, by design the approval gate lives in the orchestrator's control flow, not in a prompt.
 */
export async function deployConditionalAccessPolicy(
  rawTemplate: Record<string, unknown>,
  idempotencyKey: string,
): Promise<DeployResult> {
  const payload = sanitizeConditionalAccessPolicy(rawTemplate);
  const accessToken = await getAccessToken();
  const response = await fetch("https://graph.microsoft.com/v1.0/identity/conditionalAccess/policies", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      "client-request-id": idempotencyKey,
    },
    body: JSON.stringify(payload),
  });

  if (response.status >= 500 || response.status === 408 || response.status === 429) {
    return { httpStatus: response.status, outcome: "ambiguous" };
  }
  if (!response.ok) {
    throw new Error(`Graph create policy failed: ${response.status} ${await response.text()}`);
  }
  const body = (await response.json()) as { id: string };
  return { httpStatus: response.status, createdObjectId: body.id, outcome: "created" };
}
