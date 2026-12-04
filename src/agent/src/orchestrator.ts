/**
 * CLI front-end for the orchestrator agent. The actual conversation/tool logic lives in
 * `conversationEngine.ts`; this file only handles terminal I/O: reading user lines and
 * implementing the human-approval gate as a blocking "type APPROVE" prompt.
 */
import { createInputProvider } from "./inputProvider";
import { createConversation, runTurn, type ApprovalGate, type ConversationState } from "./conversationEngine";

export async function runOrchestrator(): Promise<void> {
  const input = createInputProvider();
  const messages = createConversation();
  const state: ConversationState = {};

  const approvalGate: ApprovalGate = async (payload) => {
    console.log("\n[orchestrator] Proposed deployment (will be created in DISABLED state):");
    console.log(JSON.stringify(payload, null, 2));
    const approval = await input.question(
      '\nType "APPROVE" to deploy this exact plan to the target tenant, anything else to decline: ',
    );
    return approval.trim().toUpperCase() === "APPROVE" ? "approve" : "decline";
  };

  console.log("Security Template Deployment Agent — prototype console. Type 'exit' to quit.\n");

  // eslint-disable-next-line no-constant-condition
  while (true) {
    const userInput = await input.question("you> ");
    if (userInput.trim().toLowerCase() === "exit") break;

    const reply = await runTurn(userInput, messages, state, approvalGate);
    console.log(`\nagent> ${reply}\n`);
  }

  input.close();
}
