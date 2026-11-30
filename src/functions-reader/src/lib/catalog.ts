import { readFile } from "node:fs/promises";
import { sha256Hex, type CatalogManifest, type TemplateCandidate } from "@stda/shared";

export class ManifestValidationError extends Error {}

/**
 * Loads the reviewed manifest from catalog/manifest.json and validates it structurally. This does
 * NOT fetch the upstream GitHub content — see fetchAndVerifyTemplate for the tamper-detection step.
 */
export async function loadManifest(manifestPath: string): Promise<CatalogManifest> {
  const raw = await readFile(manifestPath, "utf-8");
  const manifest = JSON.parse(raw) as CatalogManifest;
  if (!Array.isArray(manifest.candidates) || manifest.candidates.length === 0) {
    throw new ManifestValidationError("Manifest has no candidates.");
  }
  for (const candidate of manifest.candidates) {
    if (!candidate.pinnedCommitSha || candidate.pinnedCommitSha.startsWith("REPLACE_WITH")) {
      throw new ManifestValidationError(
        `Candidate ${candidate.id} has not been pinned to a reviewed commit.`,
      );
    }
    if (!candidate.contentSha256 || candidate.contentSha256.startsWith("REPLACE_WITH")) {
      throw new ManifestValidationError(`Candidate ${candidate.id} has no recorded content hash.`);
    }
  }
  return manifest;
}

export function findCandidate(manifest: CatalogManifest, candidateId: string): TemplateCandidate {
  const candidate = manifest.candidates.find((entry) => entry.id === candidateId);
  if (!candidate) {
    throw new ManifestValidationError(`Candidate ${candidateId} is not allowlisted.`);
  }
  return candidate;
}

/**
 * Fetches the pinned-commit raw content of a template from GitHub and verifies its SHA-256 against
 * the reviewed manifest entry. Throws on any mismatch — this is the source-tamper-detection control
 * (see docs/pilot-evidence-plan.md, control test #2).
 */
export async function fetchAndVerifyTemplate(
  owner: string,
  repo: string,
  candidate: TemplateCandidate,
): Promise<unknown> {
  const url = `https://raw.githubusercontent.com/${owner}/${repo}/${candidate.pinnedCommitSha}/${candidate.templatePath}`;
  const response = await fetch(url);
  if (!response.ok) {
    throw new ManifestValidationError(
      `Failed to fetch pinned template ${candidate.id} at commit ${candidate.pinnedCommitSha}: ${response.status}`,
    );
  }
  const text = await response.text();
  const actualHash = sha256Hex(text);
  if (actualHash !== candidate.contentSha256) {
    throw new ManifestValidationError(
      `Content hash mismatch for ${candidate.id}: expected ${candidate.contentSha256}, got ${actualHash}. Refusing to use unverified content.`,
    );
  }
  return JSON.parse(text);
}
