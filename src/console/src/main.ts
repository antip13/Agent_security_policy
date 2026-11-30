import { signIn } from "./auth";
import { readerApi, writerApi } from "./api";

let latestPlan: Record<string, unknown> | undefined;
let latestApprovalId: string | undefined;
let tenantId = import.meta.env.VITE_TENANT_ID ?? "";

function byId(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el;
}

function show(id: string, value: unknown): void {
  byId(id).textContent = typeof value === "string" ? value : JSON.stringify(value, null, 2);
}

byId("sign-in").addEventListener("click", async () => {
  try {
    const account = await signIn();
    byId("signed-out").setAttribute("hidden", "true");
    byId("signed-in").removeAttribute("hidden");
    byId("user-name").textContent = account.username;
    tenantId = account.tenantId;
  } catch (error) {
    alert(`Sign-in failed: ${(error as Error).message}`);
  }
});

byId("run-discover").addEventListener("click", async () => {
  try {
    const discovery = await readerApi.discover(tenantId);
    show("discover-output", discovery);
  } catch (error) {
    show("discover-output", `Error: ${(error as Error).message}`);
  }
});

byId("run-plan").addEventListener("click", async () => {
  try {
    const discoveryText = byId("discover-output").textContent ?? "{}";
    const discovery = JSON.parse(discoveryText);
    const plan = await readerApi.generatePlan({
      operation: "import-disabled",
      candidateIds: ["BP-CA200", "BP-CA002"],
      discovery,
    });
    latestPlan = plan as Record<string, unknown>;
    show("plan-output", plan);
    byId("run-approve-deploy").removeAttribute("disabled");
  } catch (error) {
    show("plan-output", `Error: ${(error as Error).message}`);
  }
});

byId("run-approve-deploy").addEventListener("click", async () => {
  if (!latestPlan) return;
  try {
    // NOTE: in the real deployment, approverAppRoles comes from the signed-in user's validated
    // token claims (enforced by EasyAuth/API Management + the server-side role check in
    // functions-writer), never typed/selected client-side as this scaffold implies.
    const approval = await writerApi.createApproval({
      tenantId,
      operation: "import-disabled",
      planHash: latestPlan.planHash,
      manifestCommitShas: latestPlan.manifestCommitShas,
      candidateIds: latestPlan.candidateIds,
      pilotGroupObjectId: latestPlan.pilotGroupObjectId,
      emergencyAccessExclusionObjectIds: latestPlan.emergencyAccessExclusionObjectIds,
      discoverySnapshotHash: latestPlan.discoverySnapshotHash,
      approverObjectId: "current-user-object-id",
      approverAppRoles: ["SecurityApprover"],
    });
    latestApprovalId = (approval as { approvalId: string }).approvalId;

    const deployment = await writerApi.deploy({ approvalId: latestApprovalId, plan: latestPlan });
    show("deploy-output", deployment);
    byId("run-verify").removeAttribute("disabled");
  } catch (error) {
    show("deploy-output", `Error: ${(error as Error).message}`);
  }
});

byId("run-verify").addEventListener("click", async () => {
  if (!latestPlan) return;
  try {
    const candidateIds = latestPlan.candidateIds as string[];
    const results = await Promise.all(candidateIds.map((id) => writerApi.verify(tenantId, id)));
    show("verify-output", results);
  } catch (error) {
    show("verify-output", `Error: ${(error as Error).message}`);
  }
});
