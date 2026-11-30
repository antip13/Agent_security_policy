export type DeploymentCandidateStatus =
  | "pending"
  | "deployed"
  | "verified"
  | "verification-mismatch"
  | "frozen-unknown-outcome"
  | "report-only"
  | "recovered";

export interface DeploymentRecord {
  tenantId: string;
  candidateId: string;
  approvalId: string;
  graphRequestId: string;
  createdObjectId?: string;
  status: DeploymentCandidateStatus;
  deployedAtUtc: string;
  idempotencyKey: string;
}

export interface VerificationRecord {
  tenantId: string;
  candidateId: string;
  objectId: string;
  verifiedAtUtc: string;
  matchesApprovedPayload: boolean;
  mismatchDetails?: string[];
}

export interface RecoveryRecord {
  tenantId: string;
  candidateId: string;
  objectId: string;
  action: "disabled" | "deleted";
  approvalId: string;
  recoveredAtUtc: string;
}

/**
 * Minimal, non-sensitive record written to the customer-owned evidence store. No credentials,
 * tokens, or raw tenant exports are ever persisted here — only hashes, IDs, and pass/fail results.
 */
export interface EvidencePackage {
  tenantId: string;
  planHash: string;
  approvalId: string;
  candidateIds: string[];
  deployments: DeploymentRecord[];
  verifications: VerificationRecord[];
  recoveries: RecoveryRecord[];
  exportedAtUtc: string;
}
