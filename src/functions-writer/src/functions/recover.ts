import { app, HttpRequest, HttpResponseInit, InvocationContext } from "@azure/functions";
import { validateApproval } from "../lib/approval";
import { createEvidenceStore } from "../lib/evidenceStore";
import { createGraphWriter } from "../lib/graphWriter";

interface RecoverRequestBody {
  approvalId: string;
  candidateId: string;
  action: "disable" | "delete";
}

/**
 * POST /recover — disables (or, with a distinct approval, deletes) a worker-created report-only
 * object. Only ever acts on objects this worker created (tracked via the deployment record); never
 * touches pre-existing customer policies.
 */
export async function recoverHandler(
  request: HttpRequest,
  context: InvocationContext,
): Promise<HttpResponseInit> {
  try {
    const body = (await request.json()) as RecoverRequestBody;
    const store = createEvidenceStore();

    const approval = await store.getApproval(body.approvalId);
    if (!approval) {
      return { status: 404, jsonBody: { error: "Approval not found." } };
    }
    const expectedOperation = body.action === "delete" ? "delete" : "report-only";
    if (approval.operation !== expectedOperation && approval.operation !== "import-disabled") {
      return { status: 400, jsonBody: { error: `Approval is not scoped for a ${body.action} recovery action.` } };
    }

    const deployment = await store.getDeployment(approval.tenantId, body.candidateId);
    if (!deployment?.createdObjectId) {
      return { status: 404, jsonBody: { error: "No worker-created object found for this candidate." } };
    }
    if (approval.targetObjectId && approval.targetObjectId !== deployment.createdObjectId) {
      return { status: 403, jsonBody: { error: "Approval targetObjectId does not match the worker-created object." } };
    }

    const validation = validateApproval(approval, approval.planHash);
    if (!validation.valid) {
      return { status: 403, jsonBody: { error: "Approval validation failed.", reasons: validation.reasons } };
    }

    const writer = createGraphWriter();
    if (body.action === "delete") {
      await writer.deletePolicy(deployment.createdObjectId);
      deployment.status = "recovered";
      await store.saveRecovery({
        tenantId: approval.tenantId,
        candidateId: body.candidateId,
        objectId: deployment.createdObjectId,
        action: "deleted",
        approvalId: approval.approvalId,
        recoveredAtUtc: new Date().toISOString(),
      });
    } else {
      await writer.disablePolicy(deployment.createdObjectId);
      deployment.status = "recovered";
      await store.saveRecovery({
        tenantId: approval.tenantId,
        candidateId: body.candidateId,
        objectId: deployment.createdObjectId,
        action: "disabled",
        approvalId: approval.approvalId,
        recoveredAtUtc: new Date().toISOString(),
      });
    }
    await store.saveDeployment(deployment);
    await store.markApprovalConsumed(approval.approvalId);

    return { status: 200, jsonBody: { tenantId: approval.tenantId, candidateId: body.candidateId, action: body.action } };
  } catch (error) {
    context.error("Recovery failed", error);
    return { status: 500, jsonBody: { error: (error as Error).message } };
  }
}

app.http("recover", {
  methods: ["POST"],
  authLevel: "function",
  route: "recover",
  handler: recoverHandler,
});
