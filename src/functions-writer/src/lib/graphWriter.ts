import { DefaultAzureCredential } from "@azure/identity";

const WRITE_SCOPES = ["https://graph.microsoft.com/.default"];

export interface GraphWriteResult {
  requestId: string;
  createdObjectId?: string;
  httpStatus: number;
  outcome: "created" | "unknown";
}

export interface GraphWriter {
  createDisabledPolicy(payload: Record<string, unknown>, idempotencyKey: string): Promise<GraphWriteResult>;
  patchToReportOnly(objectId: string): Promise<void>;
  getPolicyById(objectId: string): Promise<Record<string, unknown>>;
  disablePolicy(objectId: string): Promise<void>;
  deletePolicy(objectId: string): Promise<void>;
}

/**
 * The only component in the system permitted to call
 * `Policy.ReadWrite.ConditionalAccess`. Every mutating call here is restricted to: create with
 * `state: "disabled"`, PATCH a worker-created object to `enabledForReportingButNotEnforced`,
 * disable, or delete a worker-created object. There is no code path that can create or PATCH to
 * `state: "enabled"`.
 */
export function createGraphWriter(): GraphWriter {
  const credential = new DefaultAzureCredential({
    managedIdentityClientId: process.env.WRITER_MANAGED_IDENTITY_CLIENT_ID,
  });

  async function getToken(): Promise<string> {
    const token = await credential.getToken(WRITE_SCOPES);
    if (!token) {
      throw new Error("Writer identity failed to acquire a Graph token.");
    }
    return token.token;
  }

  return {
    async createDisabledPolicy(payload, idempotencyKey) {
      const accessToken = await getToken();
      // Defense in depth: this function only ever sends "disabled", regardless of caller input.
      const safePayload = { ...payload, state: "disabled" as const };
      const response = await fetch("https://graph.microsoft.com/v1.0/identity/conditionalAccess/policies", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
          "client-request-id": idempotencyKey,
        },
        body: JSON.stringify(safePayload),
      });
      if (response.status >= 500 || response.status === 408 || response.status === 429) {
        // Ambiguous outcome: freeze rather than retry blindly (control test #8).
        return { requestId: idempotencyKey, httpStatus: response.status, outcome: "unknown" };
      }
      if (!response.ok) {
        throw new Error(`Graph create policy failed: ${response.status} ${await response.text()}`);
      }
      const body = (await response.json()) as { id: string };
      return { requestId: idempotencyKey, createdObjectId: body.id, httpStatus: response.status, outcome: "created" };
    },

    async patchToReportOnly(objectId) {
      const accessToken = await getToken();
      const response = await fetch(
        `https://graph.microsoft.com/v1.0/identity/conditionalAccess/policies/${objectId}`,
        {
          method: "PATCH",
          headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
          // Defense in depth: this is the ONLY state value this method will ever send.
          body: JSON.stringify({ state: "enabledForReportingButNotEnforced" }),
        },
      );
      if (!response.ok) {
        throw new Error(`Graph report-only PATCH failed: ${response.status} ${await response.text()}`);
      }
    },

    async getPolicyById(objectId) {
      const accessToken = await getToken();
      const response = await fetch(
        `https://graph.microsoft.com/v1.0/identity/conditionalAccess/policies/${objectId}`,
        { headers: { Authorization: `Bearer ${accessToken}` } },
      );
      if (!response.ok) {
        throw new Error(`Graph GET policy failed: ${response.status} ${await response.text()}`);
      }
      return (await response.json()) as Record<string, unknown>;
    },

    async disablePolicy(objectId) {
      const accessToken = await getToken();
      const response = await fetch(
        `https://graph.microsoft.com/v1.0/identity/conditionalAccess/policies/${objectId}`,
        {
          method: "PATCH",
          headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
          body: JSON.stringify({ state: "disabled" }),
        },
      );
      if (!response.ok) {
        throw new Error(`Graph recovery PATCH failed: ${response.status} ${await response.text()}`);
      }
    },

    async deletePolicy(objectId) {
      const accessToken = await getToken();
      const response = await fetch(
        `https://graph.microsoft.com/v1.0/identity/conditionalAccess/policies/${objectId}`,
        { method: "DELETE", headers: { Authorization: `Bearer ${accessToken}` } },
      );
      if (!response.ok && response.status !== 404) {
        throw new Error(`Graph delete policy failed: ${response.status} ${await response.text()}`);
      }
    },
  };
}
