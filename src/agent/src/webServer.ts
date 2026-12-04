/**
 * Minimal web front-end for the orchestrator agent, for local prototype testing in a browser
 * instead of the CLI. Single global conversation (no multi-user/session handling — this is a
 * local single-operator prototype, not a production multi-tenant service).
 *
 * Endpoints:
 *   GET  /                 -> static chat UI (public/index.html)
 *   GET  /api/events       -> Server-Sent Events stream for async notifications (auth prompts,
 *                             approval requests) that happen *during* a pending /api/chat call.
 *   POST /api/chat         -> { message: string } runs one conversation turn and returns
 *                             { reply: string } once the model finishes (after any tool calls,
 *                             including a full device-code sign-in or approval round-trip).
 *   POST /api/approve      -> { decision: "approve" | "decline" } resolves the pending approval
 *                             request raised via the SSE "approval_request" event.
 */
import path from "node:path";
import express from "express";
import dotenv from "dotenv";

dotenv.config();

import { createConversation, runTurn, type ApprovalGate, type ConversationState } from "./conversationEngine";
import { setAuthPromptHandler, type AuthPromptInfo } from "./graphAuth";

const PORT = Number(process.env.PORT ?? 3000);

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, "..", "public")));

// --- SSE plumbing -----------------------------------------------------------------------------

type SseClient = express.Response;
const sseClients = new Set<SseClient>();

function broadcast(event: string, data: unknown): void {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const client of sseClients) {
    client.write(payload);
  }
}

app.get("/api/events", (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();
  res.write(`event: connected\ndata: {}\n\n`);
  sseClients.add(res);
  req.on("close", () => sseClients.delete(res));
});

// --- Device-code auth prompt -> browser -------------------------------------------------------

setAuthPromptHandler((info: AuthPromptInfo) => {
  broadcast("auth_prompt", info);
});

// --- Human approval gate: pushed to browser via SSE, resolved via POST /api/approve -----------

let pendingApproval: { resolve: (decision: "approve" | "decline") => void } | undefined;

app.post("/api/approve", (req, res) => {
  const decision = req.body?.decision === "approve" ? "approve" : "decline";
  if (!pendingApproval) {
    res.status(409).json({ error: "No approval is currently pending." });
    return;
  }
  pendingApproval.resolve(decision);
  pendingApproval = undefined;
  res.json({ ok: true });
});

const approvalGate: ApprovalGate = (payload) => {
  broadcast("approval_request", payload);
  return new Promise((resolve) => {
    pendingApproval = { resolve };
  });
};

// --- Chat -------------------------------------------------------------------------------------

const messages = createConversation();
const state: ConversationState = {};

app.post("/api/chat", async (req, res) => {
  const text = String(req.body?.message ?? "").trim();
  if (!text) {
    res.status(400).json({ error: "message is required" });
    return;
  }
  try {
    broadcast("status", { phase: "thinking" });
    const reply = await runTurn(text, messages, state, approvalGate);
    res.json({ reply });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    broadcast("error", { message });
    res.status(500).json({ error: message });
  }
});

app.listen(PORT, () => {
  // eslint-disable-next-line no-console
  console.log(`Security Template Deployment Agent — web UI listening on http://localhost:${PORT}`);
});
