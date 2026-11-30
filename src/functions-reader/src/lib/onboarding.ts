export interface OnboardingRecord {
  tenantId: string;
  adminConsentGranted: boolean;
  pilotGroupObjectId: string;
  emergencyAccessExclusionObjectIds: string[];
  licenseAttestationConfirmed: boolean;
}

/**
 * Discovery and plan generation are blocked until onboarding is complete (PDF §5 step 1 /
 * docs/delivery-plan.md W1 task 1). This is a minimal in-repo stub; replace with a read from the
 * evidence Storage account before the pilot.
 *
 * TODO: back this with Azure Table Storage (see docs/architecture.md §1) instead of an in-memory map.
 */
const onboardingStore = new Map<string, OnboardingRecord>();

export function recordOnboarding(record: OnboardingRecord): void {
  onboardingStore.set(record.tenantId, record);
}

export function requireOnboarded(tenantId: string): OnboardingRecord {
  const record = onboardingStore.get(tenantId);
  if (!record) {
    throw new Error(`Tenant ${tenantId} has not completed onboarding. Discovery/plan generation blocked.`);
  }
  if (!record.adminConsentGranted) {
    throw new Error(`Tenant ${tenantId} onboarding is incomplete: admin consent not granted.`);
  }
  if (!record.pilotGroupObjectId) {
    throw new Error(`Tenant ${tenantId} onboarding is incomplete: pilot group not confirmed.`);
  }
  if (record.emergencyAccessExclusionObjectIds.length === 0) {
    throw new Error(`Tenant ${tenantId} onboarding is incomplete: emergency-access exclusions not confirmed.`);
  }
  if (!record.licenseAttestationConfirmed) {
    throw new Error(`Tenant ${tenantId} onboarding is incomplete: license attestation not confirmed.`);
  }
  return record;
}
