export type PlanOperation = "import-disabled" | "report-only";

export interface PlanOverlapFlag {
  candidateId: string;
  conflictingPolicyId: string;
  description: string;
}

export interface PlanPrerequisiteGap {
  candidateId: string;
  missing: string;
}

/**
 * The canonical, deterministic change plan. This is the object that gets hashed and bound to an
 * approval — nothing downstream of plan generation may alter its shape or values without
 * invalidating the hash.
 */
export interface CanonicalPlan {
  tenantId: string;
  generatedAtUtc: string;
  operation: PlanOperation;
  /** Exactly the allowlisted candidate IDs selected for this plan (subset of the 3-candidate pool). */
  candidateIds: string[];
  /** Fully resolved, tenant-specific payload per candidate, ready for Graph POST/PATCH. */
  payloads: Record<string, unknown>;
  pilotGroupObjectId: string;
  emergencyAccessExclusionObjectIds: string[];
  overlapFlags: PlanOverlapFlag[];
  prerequisiteGaps: PlanPrerequisiteGap[];
  discoverySnapshotHash: string;
  manifestCommitShas: Record<string, string>;
  /** SHA-256 over the canonical JSON serialization of this plan (excluding this field itself). */
  planHash: string;
  /** Optional, additive, cited explanation. Never read by the approval/deploy path. */
  explanation?: {
    summary: string;
    citations: string[];
    unsupportedClaims: string[];
  };
}
