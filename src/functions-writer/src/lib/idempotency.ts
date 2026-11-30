import { sha256Hex } from "@stda/shared";

/**
 * Derives a stable idempotency key from the approval hash and candidate ID, so a retried deploy
 * request for the same approved candidate can never create a duplicate policy (control test #9).
 */
export function deriveIdempotencyKey(approvalId: string, candidateId: string): string {
  return sha256Hex(`${approvalId}::${candidateId}`);
}
