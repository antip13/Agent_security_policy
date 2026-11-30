import { app, HttpRequest, HttpResponseInit, InvocationContext } from "@azure/functions";
import type { CanonicalPlan } from "@stda/shared";
import { createEvidenceStore } from "../lib/evidenceStore";
import { createGraphWriter } from "../lib/graphWriter";

/**
 * GET /verify?tenantId=...&candidateId=... — reads back the worker-created object and compares it
 * field-by-field against the approved canonical payload. Writes the pass/fail result to evidence.
 */
export async function verifyHandler(
  request: HttpRequest,
  context: InvocationContext,
): Promise<HttpResponseInit> {
  const tenantId = request.query.get("tenantId");
  const candidateId = request.query.get("candidateId");
  if (!tenantId || !candidateId) {
    return { status: 400, jsonBody: { error: "tenantId and candidateId query parameters are required." } };
  }

  try {
    const store = createEvidenceStore();
    const deployment = await store.getDeployment(tenantId, candidateId);
    if (!deployment || !deployment.createdObjectId) {
      return { status: 404, jsonBody: { error: "No deployed object found for this candidate." } };
    }

    const body = (await request.json().catch(() => undefined)) as { approvedPlan?: CanonicalPlan } | undefined;
    const writer = createGraphWriter();
    const current = await writer.getPolicyById(deployment.createdObjectId);

    const expected = body?.approvedPlan?.payloads?.[candidateId] as Record<string, unknown> | undefined;
    const mismatchDetails: string[] = [];
    if (expected) {
      for (const [key, value] of Object.entries(expected)) {
        if (JSON.stringify(current[key]) !== JSON.stringify(value)) {
          mismatchDetails.push(`Field "${key}" does not match approved payload.`);
        }
      }
    }

    const record = {
      tenantId,
      candidateId,
      objectId: deployment.createdObjectId,
      verifiedAtUtc: new Date().toISOString(),
      matchesApprovedPayload: mismatchDetails.length === 0,
      mismatchDetails: mismatchDetails.length > 0 ? mismatchDetails : undefined,
    };
    await store.saveVerification(record);

    return { status: 200, jsonBody: record };
  } catch (error) {
    context.error("Verification failed", error);
    return { status: 500, jsonBody: { error: (error as Error).message } };
  }
}

app.http("verify", {
  methods: ["GET"],
  authLevel: "function",
  route: "verify",
  handler: verifyHandler,
});
