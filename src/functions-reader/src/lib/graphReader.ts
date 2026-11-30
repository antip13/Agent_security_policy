import { DefaultAzureCredential } from "@azure/identity";

/**
 * Wraps a managed-identity-backed Graph client for the reader app. Only read scopes are ever
 * requested — there is no code path in this app capable of acquiring a write-capable token.
 */
const READ_SCOPES = ["https://graph.microsoft.com/.default"];

export interface GraphReader {
  getConditionalAccessPolicies(): Promise<unknown[]>;
  getSubscribedSkus(): Promise<unknown[]>;
}

export function createGraphReader(): GraphReader {
  const credential = new DefaultAzureCredential({
    managedIdentityClientId: process.env.READER_MANAGED_IDENTITY_CLIENT_ID,
  });

  async function getToken(): Promise<string> {
    const token = await credential.getToken(READ_SCOPES);
    if (!token) {
      throw new Error("Reader identity failed to acquire a Graph token.");
    }
    return token.token;
  }

  async function graphGet(path: string): Promise<{ value?: unknown[] } & Record<string, unknown>> {
    const accessToken = await getToken();
    const response = await fetch(`https://graph.microsoft.com/v1.0${path}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!response.ok) {
      throw new Error(`Graph GET ${path} failed: ${response.status} ${await response.text()}`);
    }
    return (await response.json()) as { value?: unknown[] };
  }

  return {
    async getConditionalAccessPolicies() {
      const result = await graphGet("/identity/conditionalAccess/policies");
      return result.value ?? [];
    },
    async getSubscribedSkus() {
      const result = await graphGet("/subscribedSkus");
      return result.value ?? [];
    },
  };
}
