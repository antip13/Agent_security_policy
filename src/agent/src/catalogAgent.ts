/**
 * Catalog agent: reads template metadata directly from the ALSO Security Policy Templates
 * Navigator's underlying GitHub source repos (org "CoC-MS"), not the Navigator's own web UI.
 *
 * Scope for this prototype: Conditional Access templates only, from the "Business Premium" (BP)
 * tier of the Conditional Access repo. Other platforms/tiers can be added later by changing
 * CATALOG_REPO_OWNER / CATALOG_REPO_NAME / CATALOG_FOLDER_PATH.
 */

export interface CatalogTemplate {
  /** Stable id derived from the filename, e.g. "BP-ALSO-CA000". */
  id: string;
  /** Human-readable name parsed out of the filename. */
  displayName: string;
  /** Path to the file within the source repo. */
  path: string;
  /** Raw GitHub API download URL for the file content. */
  downloadUrl: string;
  /** SHA of the blob as reported by GitHub, used as a simple integrity/version marker. */
  sha: string;
}

interface GitHubContentEntry {
  type: string;
  name: string;
  path: string;
  sha: string;
  download_url: string | null;
}

const DEFAULT_OWNER = process.env.CATALOG_REPO_OWNER ?? "CoC-MS";
const DEFAULT_REPO = process.env.CATALOG_REPO_NAME ?? "ALSO-Microsoft-Security-Conditional-Access";
const DEFAULT_FOLDER = process.env.CATALOG_FOLDER_PATH ?? "ALSO_CA_BP/ConditionalAccess";

/**
 * Turns a filename like "BP-ALSO-CA000-Global-AllApps-AnyPlatform-Grant-RequireMFA.json" into a
 * short id ("BP-ALSO-CA000") and a readable display name ("Global / AllApps / AnyPlatform / Grant
 * / RequireMFA").
 */
function parseFilename(filename: string): { id: string; displayName: string } {
  const withoutExt = filename.replace(/\.json$/i, "");
  const parts = withoutExt.split("-");
  const id = parts.slice(0, 3).join("-");
  const displayName = parts.slice(3).join(" / ") || withoutExt;
  return { id, displayName };
}

export async function listCatalogTemplates(options?: {
  owner?: string;
  repo?: string;
  folderPath?: string;
}): Promise<CatalogTemplate[]> {
  const owner = options?.owner ?? DEFAULT_OWNER;
  const repo = options?.repo ?? DEFAULT_REPO;
  const folderPath = options?.folderPath ?? DEFAULT_FOLDER;

  const url = `https://api.github.com/repos/${owner}/${repo}/contents/${folderPath}`;
  const response = await fetch(url, {
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": "stda-agent-prototype",
    },
  });
  if (!response.ok) {
    throw new Error(`GitHub contents API failed for ${owner}/${repo}/${folderPath}: ${response.status} ${await response.text()}`);
  }
  const entries = (await response.json()) as GitHubContentEntry[];

  return entries
    .filter((entry) => entry.type === "file" && entry.name.endsWith(".json") && entry.download_url)
    .map((entry) => {
      const { id, displayName } = parseFilename(entry.name);
      return {
        id,
        displayName,
        path: entry.path,
        downloadUrl: entry.download_url as string,
        sha: entry.sha,
      };
    });
}

/**
 * The source repo stores these Graph API exports as UTF-16 JSON files (with a BOM), not UTF-8, so
 * plain `response.json()` / `response.text()` mis-decodes them. Decode the raw bytes explicitly.
 */
export async function fetchTemplateContent(template: CatalogTemplate): Promise<Record<string, unknown>> {
  const response = await fetch(template.downloadUrl, {
    headers: { "User-Agent": "stda-agent-prototype" },
  });
  if (!response.ok) {
    throw new Error(`Failed to fetch template content for ${template.id}: ${response.status} ${await response.text()}`);
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  const isUtf16Le = bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe;
  const isUtf16Be = bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff;
  const text = isUtf16Le
    ? new TextDecoder("utf-16le").decode(bytes.subarray(2))
    : isUtf16Be
      ? new TextDecoder("utf-16be").decode(bytes.subarray(2))
      : new TextDecoder("utf-8").decode(bytes).replace(/^\uFEFF/, "");
  return JSON.parse(text) as Record<string, unknown>;
}
