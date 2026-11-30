import { app, HttpRequest, HttpResponseInit, InvocationContext } from "@azure/functions";
import type { ApprovalRecord } from "@stda/shared";
import { createApproval } from "../lib/approval";
import { createEvidenceStore } from "../lib/evidenceStore";

interface ApprovalRequestBody extends Omit<ApprovalRecord, "approvalId" | "createdAtUtc" | "expiresAtUtc" | "approverAppRole"> {
  approverAppRoles: string[];
}

/**
 * POST /approvals — the only entry point that can mint an ApprovalRecord. Requires the caller's
 * verified app roles (expected to be forwarded from the Entra-authenticated console's validated
 * token claims, via API Management/EasyAuth — not accepted as free-form client input in the real
 * deployment; this scaffold accepts it in the body for local testing only).
 */
export async function approvalsHandler(
  request: HttpRequest,
  context: InvocationContext,
): Promise<HttpResponseInit> {
  try {
    const body = (await request.json()) as ApprovalRequestBody;
    const approval = createApproval({
      tenantId: body.tenantId,
      operation: body.operation,
      planHash: body.planHash,
      manifestCommitShas: body.manifestCommitShas,
      candidateIds: body.candidateIds,
      pilotGroupObjectId: body.pilotGroupObjectId,
      emergencyAccessExclusionObjectIds: body.emergencyAccessExclusionObjectIds,
      discoverySnapshotHash: body.discoverySnapshotHash,
      approverObjectId: body.approverObjectId,
      approverAppRoles: body.approverAppRoles,
      targetObjectId: body.targetObjectId,
    });

    const store = createEvidenceStore();
    await store.saveApproval(approval);

    return { status: 201, jsonBody: approval };
  } catch (error) {
    context.error("Approval creation failed", error);
    return { status: 400, jsonBody: { error: (error as Error).message } };
  }
}

app.http("approvals", {
  methods: ["POST"],
  authLevel: "function",
  route: "approvals",
  handler: approvalsHandler,
});
