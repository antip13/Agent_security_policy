import { PublicClientApplication, type Configuration, type AccountInfo } from "@azure/msal-browser";

/**
 * MSAL configuration for the operator console. The console itself requests only delegated
 * `openid profile` plus the API scopes needed to call the reader/planner and deployment-worker
 * Function Apps — it never requests Microsoft Graph write scopes directly. All Conditional Access
 * write authorization is enforced server-side by functions-writer (see docs/architecture.md §4).
 */
const msalConfig: Configuration = {
  auth: {
    clientId: import.meta.env.VITE_CONSOLE_CLIENT_ID ?? "REPLACE_WITH_CONSOLE_APP_REGISTRATION_CLIENT_ID",
    authority: `https://login.microsoftonline.com/${
      import.meta.env.VITE_TENANT_ID ?? "REPLACE_WITH_NON_PRODUCTION_TENANT_ID"
    }`,
    redirectUri: window.location.origin,
  },
  cache: {
    cacheLocation: "sessionStorage",
  },
};

export const apiScopes = [
  import.meta.env.VITE_READER_API_SCOPE ?? "api://REPLACE_WITH_READER_APP_ID/access_as_user",
  import.meta.env.VITE_WRITER_API_SCOPE ?? "api://REPLACE_WITH_WRITER_APP_ID/access_as_user",
];

export const msalInstance = new PublicClientApplication(msalConfig);

export async function signIn(): Promise<AccountInfo> {
  await msalInstance.initialize();
  const result = await msalInstance.loginPopup({ scopes: ["openid", "profile"] });
  return result.account;
}

export async function getApiToken(scope: string): Promise<string> {
  const account = msalInstance.getAllAccounts()[0];
  if (!account) {
    throw new Error("No signed-in account. Call signIn() first.");
  }
  const result = await msalInstance.acquireTokenSilent({ scopes: [scope], account });
  return result.accessToken;
}
