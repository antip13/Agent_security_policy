/**
 * Tenant agent: verifies connectivity to a customer tenant via Microsoft Graph (delegated auth,
 * device-code flow for this local prototype) and performs a lightweight fit/gap check — does an
 * existing Conditional Access policy already overlap with the one we're about to propose?
 */
import { getAccessToken } from "./graphAuth";

async function graphGet(path: string): Promise<Record<string, unknown>> {
  const accessToken = await getAccessToken();
  const response = await fetch(`https://graph.microsoft.com/v1.0${path}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) {
    throw new Error(`Graph GET ${path} failed: ${response.status} ${await response.text()}`);
  }
  return (await response.json()) as Record<string, unknown>;
}

export interface TenantSnapshot {
  organizationDisplayName: string;
  tenantId: string;
  existingConditionalAccessPolicyNames: string[];
  subscribedSkuNames: string[];
}

export async function verifyTenantConnection(): Promise<TenantSnapshot> {
  const org = (await graphGet("/organization")).value as Array<Record<string, unknown>>;
  const orgEntry = org?.[0] ?? {};
  const policies = (await graphGet("/identity/conditionalAccess/policies")).value as Array<
    Record<string, unknown>
  >;
  const skus = (await graphGet("/subscribedSkus")).value as Array<Record<string, unknown>>;

  return {
    organizationDisplayName: String(orgEntry.displayName ?? "unknown"),
    tenantId: String(orgEntry.id ?? "unknown"),
    existingConditionalAccessPolicyNames: (policies ?? []).map((policy) => String(policy.displayName ?? "")),
    subscribedSkuNames: (skus ?? []).map((sku) => String(sku.skuPartNumber ?? "")),
  };
}

export function findOverlap(snapshot: TenantSnapshot, candidateDisplayName: string): string | undefined {
  return snapshot.existingConditionalAccessPolicyNames.find(
    (name) => name.trim().toLowerCase() === candidateDisplayName.trim().toLowerCase(),
  );
}
