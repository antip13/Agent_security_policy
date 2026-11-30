import type {
  ApprovalRecord,
  DeploymentRecord,
  RecoveryRecord,
  VerificationRecord,
} from "@stda/shared";

/**
 * Minimal evidence/state store abstraction. Backed by an in-memory map in this scaffold; replace
 * with Azure Table Storage (customer-owned Storage account, see docs/architecture.md §1) before
 * the pilot. No credentials, tokens, or raw tenant exports are ever written through this
 * interface — only hashes, IDs, and pass/fail results.
 */
export interface EvidenceStore {
  saveApproval(approval: ApprovalRecord): Promise<void>;
  getApproval(approvalId: string): Promise<ApprovalRecord | undefined>;
  markApprovalConsumed(approvalId: string): Promise<void>;
  saveDeployment(record: DeploymentRecord): Promise<void>;
  getDeployment(tenantId: string, candidateId: string): Promise<DeploymentRecord | undefined>;
  saveVerification(record: VerificationRecord): Promise<void>;
  saveRecovery(record: RecoveryRecord): Promise<void>;
}

const approvals = new Map<string, ApprovalRecord>();
const deployments = new Map<string, DeploymentRecord>();
const verifications: VerificationRecord[] = [];
const recoveries: RecoveryRecord[] = [];

function deploymentKey(tenantId: string, candidateId: string): string {
  return `${tenantId}::${candidateId}`;
}

export function createEvidenceStore(): EvidenceStore {
  return {
    async saveApproval(approval) {
      approvals.set(approval.approvalId, approval);
    },
    async getApproval(approvalId) {
      return approvals.get(approvalId);
    },
    async markApprovalConsumed(approvalId) {
      const approval = approvals.get(approvalId);
      if (approval) {
        approval.consumedAtUtc = new Date().toISOString();
      }
    },
    async saveDeployment(record) {
      deployments.set(deploymentKey(record.tenantId, record.candidateId), record);
    },
    async getDeployment(tenantId, candidateId) {
      return deployments.get(deploymentKey(tenantId, candidateId));
    },
    async saveVerification(record) {
      verifications.push(record);
    },
    async saveRecovery(record) {
      recoveries.push(record);
    },
  };
}
