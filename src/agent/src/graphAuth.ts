/**
 * Shared Microsoft Graph delegated auth (device-code flow) used by both the tenant-verify and
 * deploy tool-agents, so they share one cached credential/token per process instead of prompting
 * the user to sign in twice. The auth-prompt handler is pluggable so different front-ends (CLI
 * stdout vs. a web UI pushing to the browser) can display the device code their own way.
 */
import { DeviceCodeCredential, type TokenCredential } from "@azure/identity";

export const GRAPH_SCOPES = ["https://graph.microsoft.com/.default"];

export interface AuthPromptInfo {
  message: string;
  verificationUri: string;
  userCode: string;
}

let authPromptHandler: (info: AuthPromptInfo) => void = (info) => {
  // eslint-disable-next-line no-console
  console.log(`\n[auth] ${info.message}\n`);
};

export function setAuthPromptHandler(handler: (info: AuthPromptInfo) => void): void {
  authPromptHandler = handler;
}

let cachedCredential: TokenCredential | undefined;

/**
 * Lazily creates a single shared DeviceCodeCredential so the user only has to complete the
 * device-code sign-in once per process, regardless of how many tool calls need a token.
 */
export function getCredential(): TokenCredential {
  if (!cachedCredential) {
    const tenantId = process.env.TARGET_TENANT_ID;
    const clientId = process.env.AGENT_CLIENT_ID;
    if (!clientId) {
      throw new Error(
        "AGENT_CLIENT_ID is not set. Create an Entra app registration (public client) and set AGENT_CLIENT_ID " +
          "(and optionally TARGET_TENANT_ID) before running the agent. See src/agent/README.md.",
      );
    }
    cachedCredential = new DeviceCodeCredential({
      tenantId: tenantId ?? "organizations",
      clientId,
      userPromptCallback: (info) => {
        authPromptHandler({
          message:
            info.message ?? `To sign in, visit ${info.verificationUri} and enter code ${info.userCode}`,
          verificationUri: info.verificationUri,
          userCode: info.userCode,
        });
      },
    });
  }
  return cachedCredential;
}

export async function getAccessToken(): Promise<string> {
  const token = await getCredential().getToken(GRAPH_SCOPES);
  if (!token) {
    throw new Error("Failed to acquire a Microsoft Graph token.");
  }
  return token.token;
}
