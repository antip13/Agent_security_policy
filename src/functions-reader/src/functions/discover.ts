import { app, HttpRequest, HttpResponseInit, InvocationContext } from "@azure/functions";
import { canonicalize, sha256Hex, type DiscoverySnapshot } from "@stda/shared";
import { createGraphReader } from "../lib/graphReader";
import { requireOnboarded } from "../lib/onboarding";

/**
 * GET /discover?tenantId=... — reads current Conditional Access policies and subscribed SKUs using
 * the reader managed identity only (Policy.Read.All, LicenseAssignment.Read.All). Produces a
 * minimized DiscoverySnapshot; raw Graph responses are not persisted as-is.
 */
export async function discoverHandler(
  request: HttpRequest,
  context: InvocationContext,
): Promise<HttpResponseInit> {
  const tenantId = request.query.get("tenantId");
  if (!tenantId) {
    return { status: 400, jsonBody: { error: "tenantId query parameter is required." } };
  }

  try {
    const onboarding = requireOnboarded(tenantId);
    const graphReader = createGraphReader();

    const [policies, skus] = await Promise.all([
      graphReader.getConditionalAccessPolicies(),
      graphReader.getSubscribedSkus(),
    ]);

    const snapshot: Omit<DiscoverySnapshot, "snapshotHash"> = {
      tenantId,
      collectedAtUtc: new Date().toISOString(),
      readerIdentityId: process.env.READER_MANAGED_IDENTITY_CLIENT_ID ?? "unknown",
      // NOTE: this scaffold intentionally leaves full field mapping from raw Graph objects to the
      // minimized ConditionalAccessPolicySummary/SubscribedSkuSummary shapes as a TODO — the Graph
      // response shape must be mapped and fingerprinted per docs/architecture.md §3 step 2.
      existingPolicies: [],
      subscribedSkus: [],
      objectIdMapping: [],
      pilotGroupObjectId: onboarding.pilotGroupObjectId,
      emergencyAccessExclusionObjectIds: onboarding.emergencyAccessExclusionObjectIds,
    };
    void policies;
    void skus;

    const snapshotHash = sha256Hex(canonicalize(snapshot));
    return { status: 200, jsonBody: { ...snapshot, snapshotHash } };
  } catch (error) {
    context.error("Discovery failed", error);
    return { status: 400, jsonBody: { error: (error as Error).message } };
  }
}

app.http("discover", {
  methods: ["GET"],
  authLevel: "function",
  route: "discover",
  handler: discoverHandler,
});
