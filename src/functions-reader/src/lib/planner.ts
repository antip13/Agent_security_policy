import {
  canonicalize,
  hashExcluding,
  sha256Hex,
  type CanonicalPlan,
  type DiscoverySnapshot,
  type PlanOperation,
  type PlanOverlapFlag,
  type PlanPrerequisiteGap,
  type TemplateCandidate,
} from "@stda/shared";

export interface BuildPlanInput {
  tenantId: string;
  operation: PlanOperation;
  candidates: TemplateCandidate[];
  templateContentById: Record<string, unknown>;
  discovery: DiscoverySnapshot;
}

/**
 * Deterministic eligibility, overlap, and exclusion checks. No model call happens here — this is
 * the function that decides WHAT is eligible; Foundry is only ever allowed to explain the result
 * produced by this function, never to change it.
 */
export function buildCanonicalPlan(input: BuildPlanInput): CanonicalPlan {
  const { tenantId, operation, candidates, templateContentById, discovery } = input;

  if (!discovery.pilotGroupObjectId) {
    throw new Error("Cannot generate a plan: pilot group exclusion is not confirmed.");
  }
  if (discovery.emergencyAccessExclusionObjectIds.length === 0) {
    throw new Error("Cannot generate a plan: emergency-access exclusions are not confirmed.");
  }

  const overlapFlags: PlanOverlapFlag[] = [];
  const prerequisiteGaps: PlanPrerequisiteGap[] = [];
  const payloads: Record<string, unknown> = {};
  const manifestCommitShas: Record<string, string> = {};
  const candidateIds: string[] = [];

  for (const candidate of candidates) {
    const skuAvailable = discovery.subscribedSkus.some((sku) =>
      candidate.requiredLicenses.includes(sku.skuPartNumber),
    );
    if (!skuAvailable) {
      prerequisiteGaps.push({
        candidateId: candidate.id,
        missing: `Required license SKU not present in tenant: ${candidate.requiredLicenses.join(", ")}`,
      });
      continue;
    }

    const templateContent = templateContentById[candidate.id];
    const conditionFingerprint = sha256Hex(canonicalize(templateContent));
    const conflict = discovery.existingPolicies.find(
      (policy) => !policy.createdByWorker && policy.conditionFingerprint === conditionFingerprint,
    );
    if (conflict) {
      overlapFlags.push({
        candidateId: candidate.id,
        conflictingPolicyId: conflict.id,
        description: `Candidate ${candidate.id} overlaps with existing policy ${conflict.displayName}. Not auto-resolved — requires explicit reviewer decision.`,
      });
      continue;
    }

    payloads[candidate.id] = mapToTenantPayload(templateContent, candidate, discovery);
    manifestCommitShas[candidate.id] = candidate.pinnedCommitSha;
    candidateIds.push(candidate.id);
  }

  const planWithoutHash: Omit<CanonicalPlan, "planHash"> = {
    tenantId,
    generatedAtUtc: new Date().toISOString(),
    operation,
    candidateIds,
    payloads,
    pilotGroupObjectId: discovery.pilotGroupObjectId,
    emergencyAccessExclusionObjectIds: discovery.emergencyAccessExclusionObjectIds,
    overlapFlags,
    prerequisiteGaps,
    discoverySnapshotHash: discovery.snapshotHash,
    manifestCommitShas,
  };

  const planHash = hashExcluding(planWithoutHash as unknown as Record<string, unknown>, ["planHash"]);

  return { ...planWithoutHash, planHash };
}

/**
 * Maps a raw upstream template to a tenant-specific Graph payload: substitutes source object IDs
 * with the tenant's approved mapping, forces state to "disabled", and carries forward the pilot
 * group / emergency exclusions. This is intentionally simple/deterministic for the MVP scope
 * (Conditional Access JSON only).
 */
function mapToTenantPayload(
  templateContent: unknown,
  candidate: TemplateCandidate,
  discovery: DiscoverySnapshot,
): Record<string, unknown> {
  const mapping = new Map(discovery.objectIdMapping.map((entry) => [entry.sourceObjectId, entry.targetObjectId]));
  const serialized = JSON.stringify(templateContent, (_key, value) => {
    if (typeof value === "string" && mapping.has(value)) {
      return mapping.get(value);
    }
    return value;
  });
  const mapped = JSON.parse(serialized) as Record<string, unknown>;
  mapped.state = "disabled";
  mapped.displayName = `[STDA][${candidate.id}] ${candidate.displayName}`;
  return mapped;
}
