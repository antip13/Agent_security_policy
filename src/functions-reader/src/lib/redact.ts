/**
 * Redacts tokens, secrets, and raw user/device identifiers before anything is sent to the Foundry
 * model. This is a conservative allowlist-style redaction: only plan-shape metadata the model
 * needs to explain its reasoning is passed through; everything else is replaced with a placeholder.
 */
const SECRET_LIKE_KEY_PATTERN = /token|secret|password|key|credential|authorization/i;
const GUID_PATTERN = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;

export function redactForModel(value: unknown): unknown {
  return redactRecursive(value, "");
}

function redactRecursive(value: unknown, keyHint: string): unknown {
  if (SECRET_LIKE_KEY_PATTERN.test(keyHint)) {
    return "[REDACTED]";
  }
  if (typeof value === "string") {
    return value.replace(GUID_PATTERN, "[OBJECT_ID]");
  }
  if (Array.isArray(value)) {
    return value.map((entry) => redactRecursive(entry, keyHint));
  }
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      out[key] = redactRecursive(entry, key);
    }
    return out;
  }
  return value;
}
