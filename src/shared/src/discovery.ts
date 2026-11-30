/**
 * Minimized, read-only snapshot of the customer tenant collected by the reader identity.
 * Only the fields needed for eligibility/overlap/exclusion checks are retained — this is
 * intentionally not a full tenant export.
 */
export interface ConditionalAccessPolicySummary {
  id: string;
  displayName: string;
  state: "enabled" | "disabled" | "enabledForReportingButNotEnforced";
  /** Normalized condition/grant/session fingerprint used for overlap detection, not raw policy JSON. */
  conditionFingerprint: string;
  createdByWorker: boolean;
}

export interface SubscribedSkuSummary {
  skuId: string;
  skuPartNumber: string;
  /** Tenant-wide presence only — does NOT imply per-user entitlement. */
  enabledUnits: number;
  consumedUnits: number;
}

export interface ObjectIdMappingEntry {
  /** Object ID as referenced inside the upstream template (user/group/role placeholder). */
  sourceObjectId: string;
  /** Tenant-specific approved object ID it maps to. */
  targetObjectId: string;
  objectType: "user" | "group" | "role" | "namedLocation";
}

export interface DiscoverySnapshot {
  tenantId: string;
  collectedAtUtc: string;
  readerIdentityId: string;
  existingPolicies: ConditionalAccessPolicySummary[];
  subscribedSkus: SubscribedSkuSummary[];
  objectIdMapping: ObjectIdMappingEntry[];
  pilotGroupObjectId: string;
  emergencyAccessExclusionObjectIds: string[];
  /** SHA-256 of this snapshot's canonical JSON, computed once discovery completes. */
  snapshotHash: string;
}
