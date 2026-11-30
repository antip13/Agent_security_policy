export type ApprovalOperation = "import-disabled" | "report-only" | "delete";

/**
 * An approval record binds a human decision to an exact plan hash, tenant, commit, scope, and
 * expiry. The writer Function treats this as the *only* authorization input — model output can
 * never satisfy these checks.
 */
export interface ApprovalRecord {
  approvalId: string;
  tenantId: string;
  operation: ApprovalOperation;
  /** Must equal CanonicalPlan.planHash for the plan being approved. */
  planHash: string;
  manifestCommitShas: Record<string, string>;
  candidateIds: string[];
  pilotGroupObjectId: string;
  emergencyAccessExclusionObjectIds: string[];
  discoverySnapshotHash: string;
  approverObjectId: string;
  approverAppRole: "SecurityApprover";
  createdAtUtc: string;
  /** createdAtUtc + 30 minutes, enforced server-side. */
  expiresAtUtc: string;
  /** Set when deploy/report-only/recover consumes this approval, to prevent replay. */
  consumedAtUtc?: string;
  /** Only present for report-only/delete approvals, naming the worker-created object it applies to. */
  targetObjectId?: string;
}

export interface ApprovalValidationResult {
  valid: boolean;
  reasons: string[];
}
