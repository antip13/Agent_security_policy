/**
 * A single reviewed, allowlisted template candidate from catalog/manifest.json.
 * Mirrors the schema documented in catalog/README.md.
 */
export interface TemplateCandidate {
  id: string;
  displayName: string;
  category: "conditional-access";
  templatePath: string;
  pinnedCommitSha: string;
  contentSha256: string;
  license: string;
  prerequisites: string[];
  requiredLicenses: string[];
  deploymentState: "disabled";
  reportOnlyEligible: boolean;
  notes?: string;
}

export interface CatalogManifest {
  manifestVersion: string;
  reviewedBy: string;
  reviewedOn: string | null;
  sourceRepository: {
    name: string;
    url: string;
    navigatorUrl: string;
    allowlisted: boolean;
  };
  candidates: TemplateCandidate[];
}
