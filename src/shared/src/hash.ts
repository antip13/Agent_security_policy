import { createHash } from "node:crypto";

/**
 * Deterministically serializes a value to JSON with sorted object keys, so that two
 * structurally-equal objects always hash to the same value regardless of key insertion order.
 * This is the single canonicalization routine used for plan hashes, approval binding, and
 * discovery snapshot hashes — reader and writer MUST both use this function.
 */
export function canonicalize(value: unknown): string {
  return JSON.stringify(sortKeysDeep(value));
}

function sortKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortKeysDeep);
  }
  if (value !== null && typeof value === "object") {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      sorted[key] = sortKeysDeep((value as Record<string, unknown>)[key]);
    }
    return sorted;
  }
  return value;
}

export function sha256Hex(input: string | Buffer): string {
  return createHash("sha256").update(input).digest("hex");
}

/**
 * Hashes a value after excluding the given top-level keys (used to hash a plan/approval
 * excluding its own hash field).
 */
export function hashExcluding(value: Record<string, unknown>, excludeKeys: string[]): string {
  const clone: Record<string, unknown> = { ...value };
  for (const key of excludeKeys) {
    delete clone[key];
  }
  return sha256Hex(canonicalize(clone));
}
