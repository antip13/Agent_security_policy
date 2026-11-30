import { apiScopes, getApiToken } from "./auth";

const READER_BASE_URL = import.meta.env.VITE_READER_API_BASE_URL ?? "http://localhost:7071/api";
const WRITER_BASE_URL = import.meta.env.VITE_WRITER_API_BASE_URL ?? "http://localhost:7072/api";

async function callJson<T>(baseUrl: string, scope: string, path: string, init?: RequestInit): Promise<T> {
  const token = await getApiToken(scope);
  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      ...(init?.headers ?? {}),
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
  });
  if (!response.ok) {
    throw new Error(`${path} failed: ${response.status} ${await response.text()}`);
  }
  return (await response.json()) as T;
}

export const readerApi = {
  getCatalog: () => callJson(READER_BASE_URL, apiScopes[0], "/catalog"),
  discover: (tenantId: string) =>
    callJson(READER_BASE_URL, apiScopes[0], `/discover?tenantId=${encodeURIComponent(tenantId)}`),
  generatePlan: (body: unknown) =>
    callJson(READER_BASE_URL, apiScopes[0], "/plan", { method: "POST", body: JSON.stringify(body) }),
};

export const writerApi = {
  createApproval: (body: unknown) =>
    callJson(WRITER_BASE_URL, apiScopes[1], "/approvals", { method: "POST", body: JSON.stringify(body) }),
  deploy: (body: unknown) =>
    callJson(WRITER_BASE_URL, apiScopes[1], "/deploy", { method: "POST", body: JSON.stringify(body) }),
  verify: (tenantId: string, candidateId: string) =>
    callJson(
      WRITER_BASE_URL,
      apiScopes[1],
      `/verify?tenantId=${encodeURIComponent(tenantId)}&candidateId=${encodeURIComponent(candidateId)}`,
    ),
  reportOnly: (body: unknown) =>
    callJson(WRITER_BASE_URL, apiScopes[1], "/report-only", { method: "POST", body: JSON.stringify(body) }),
  recover: (body: unknown) =>
    callJson(WRITER_BASE_URL, apiScopes[1], "/recover", { method: "POST", body: JSON.stringify(body) }),
};
