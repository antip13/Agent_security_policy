import type { CanonicalPlan } from "@stda/shared";
import { redactForModel } from "./redact";

export interface PlanExplanation {
  summary: string;
  citations: string[];
  unsupportedClaims: string[];
}

/**
 * Calls the approved Azure AI Foundry model deployment to produce a grounded, cited explanation of
 * an already-finalized CanonicalPlan. This function is additive only: its output is attached to
 * `plan.explanation` and is never consulted by the approval or deployment path. If it throws or is
 * unavailable, plan generation still succeeds without an explanation.
 *
 * TODO: wire to the approved Foundry endpoint/deployment once model, region, quota, and
 * data-processing settings are signed off (see docs/architecture.md §6).
 */
export async function explainPlan(plan: CanonicalPlan): Promise<PlanExplanation> {
  const endpoint = process.env.FOUNDRY_ENDPOINT;
  const deployment = process.env.FOUNDRY_DEPLOYMENT_NAME;
  if (!endpoint || endpoint.startsWith("REPLACE_WITH") || !deployment || deployment.startsWith("REPLACE_WITH")) {
    return {
      summary: "Foundry explanation unavailable: model endpoint not configured for this environment.",
      citations: [],
      unsupportedClaims: [],
    };
  }

  const redactedPlan = redactForModel(plan);

  // Placeholder for the actual Foundry Agent Service call. Left unimplemented intentionally —
  // see docs/delivery-plan.md task 4 and the AI-vs-rules experiment in
  // docs/pilot-evidence-plan.md §2 before wiring this into the critical path.
  void redactedPlan;
  void endpoint;
  void deployment;

  return {
    summary: "Foundry explanation not yet implemented in this scaffold.",
    citations: [],
    unsupportedClaims: [],
  };
}
