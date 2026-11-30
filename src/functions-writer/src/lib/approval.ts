import { canonicalize, hashExcluding, sha256Hex, type ApprovalRecord, type ApprovalValidationResult } from "@stda/shared";

const DEFAULT_EXPIRY_MINUTES = 30;

export interface CreateApprovalInput {
  tenantId: string;
  operation: ApprovalRecord["operation"];
  planHash: string;
  manifestCommitShas: Record<string, string>;
  candidateIds: string[];
  pilotGroupObjectId: string;
  emergencyAccessExclusionObjectIds: string[];
  discoverySnapshotHash: string;
  approverObjectId: string;
  approverAppRoles: string[];
  targetObjectId?: string;
}

export class ApprovalError extends Error {}

/**
 * Creates a bound approval record. Enforces the SecurityApprover app role server-side — this
 * check never delegates to model output or client-supplied claims.
 */
export function createApproval(input: CreateApprovalInput): ApprovalRecord {
  const requiredRole = process.env.SECURITY_APPROVER_APP_ROLE ?? "SecurityApprover";
  if (!input.approverAppRoles.includes(requiredRole)) {
    throw new ApprovalError(`Approver does not hold the required app role: ${requiredRole}`);
  }
  if (!input.pilotGroupObjectId || input.emergencyAccessExclusionObjectIds.length === 0) {
    throw new ApprovalError("Approval rejected: pilot group or emergency-access exclusions missing.");
  }

  const expiryMinutes = Number(process.env.APPROVAL_EXPIRY_MINUTES ?? DEFAULT_EXPIRY_MINUTES);
  const createdAtUtc = new Date();
  const expiresAtUtc = new Date(createdAtUtc.getTime() + expiryMinutes * 60_000);

  const base: Omit<ApprovalRecord, "approvalId"> = {
    tenantId: input.tenantId,
    operation: input.operation,
    planHash: input.planHash,
    manifestCommitShas: input.manifestCommitShas,
    candidateIds: input.candidateIds,
    pilotGroupObjectId: input.pilotGroupObjectId,
    emergencyAccessExclusionObjectIds: input.emergencyAccessExclusionObjectIds,
    discoverySnapshotHash: input.discoverySnapshotHash,
    approverObjectId: input.approverObjectId,
    approverAppRole: requiredRole as "SecurityApprover",
    createdAtUtc: createdAtUtc.toISOString(),
    expiresAtUtc: expiresAtUtc.toISOString(),
    targetObjectId: input.targetObjectId,
  };

  const approvalId = sha256Hex(canonicalize(base) + createdAtUtc.toISOString());
  return { ...base, approvalId };
}

/**
 * Re-validates an approval immediately before use by the deployment/report-only/recovery worker.
 * This is the single authorization gate — nothing downstream executes without a `valid: true`
 * result from this function.
 */
export function validateApproval(
  approval: ApprovalRecord,
  currentPlanHash: string,
  nowUtc: Date = new Date(),
): ApprovalValidationResult {
  const reasons: string[] = [];

  if (approval.consumedAtUtc) {
    reasons.push("Approval has already been consumed (replay rejected).");
  }
  if (new Date(approval.expiresAtUtc).getTime() < nowUtc.getTime()) {
    reasons.push("Approval has expired.");
  }
  if (approval.approverAppRole !== (process.env.SECURITY_APPROVER_APP_ROLE ?? "SecurityApprover")) {
    reasons.push("Approval was not granted by a holder of the required app role.");
  }
  if (approval.planHash !== currentPlanHash) {
    reasons.push("Approval hash does not match the current plan hash (payload altered or stale).");
  }

  return { valid: reasons.length === 0, reasons };
}

export function recomputePlanHashForApprovalCheck(plan: Record<string, unknown>): string {
  return hashExcluding(plan, ["planHash", "explanation"]);
}
