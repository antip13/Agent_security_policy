# Architecture & Technical Design — Security Template Deployment Agent (Prototype)

> **Status note:** this replaces an earlier dual-Azure-Function design (reader/planner Function App +
> isolated deployment-worker Function App, both behind an operator web console). That design is preserved
> for reference in git history / `infra/` but was abandoned for the first testable prototype — it required
> too much infrastructure (storage, managed identities, Function Apps, Bicep) relative to the value of an
> early functional test. The current prototype is a **single local CLI** backed by one Azure AI Foundry
> model deployment. Sections below describe what actually exists today.

Companion to `Security Template Deployment Agent - Revised.pdf` (v2), scoped down to an implementable
first slice of that design.

## 1. Topology

```
┌─────────────────────────────────────────────────────────────────────────┐
│                     Operator terminal (src/agent CLI)                    │
│                                                                            │
│   ┌───────────────────────────────────────────────────────────────────┐  │
│   │ Orchestrator agent  (src/agent/src/orchestrator.ts)                │  │
│   │ Azure AI Foundry chat model (gpt-4.1-mini), tool/function calling  │  │
│   │                                                                     │  │
│   │  - Decides which tool-agent to call based on the conversation      │  │
│   │  - Never deploys without a live "APPROVE" typed by the human       │  │
│   │    (gate is enforced in CLI code, not left to the model)           │  │
│   └───────┬───────────────────────┬───────────────────────┬───────────┘  │
│           ▼                       ▼                       ▼              │
│  ┌─────────────────┐   ┌─────────────────────┐   ┌──────────────────┐   │
│  │ Catalog agent    │   │ Tenant agent         │   │ Deploy agent      │   │
│  │ catalogAgent.ts  │   │ tenantAgent.ts        │   │ deployAgent.ts    │   │
│  │                  │   │ Device-code delegated │   │ Device-code       │   │
│  │ Lists/fetches CA │   │ Graph auth            │   │ delegated Graph   │   │
│  │ templates        │   │                       │   │ auth              │   │
│  └────────┬─────────┘   └──────────┬────────────┘   └─────────┬────────┘   │
└───────────┼────────────────────────┼──────────────────────────┼────────────┘
            ▼                        ▼                          ▼
 ┌────────────────────┐   ┌───────────────────────┐   ┌───────────────────────────┐
 │ GitHub (CoC-MS org) │   │ Microsoft Graph v1.0   │   │ Microsoft Graph v1.0       │
 │ ALSO-Microsoft-     │   │ /organization          │   │ /identity/conditionalAccess│
 │ Security-Conditional│   │ /identity/conditional  │   │ /policies  (POST, disabled │
 │ -Access repo        │   │ Access/policies (GET)  │   │ only)                     │
 │ (Navigator's real   │   │ /subscribedSkus        │   │                           │
 │ template source)    │   │                        │   │                           │
 └────────────────────┘   └───────────────────────┘   └───────────────────────────┘
```

Everything lives in one Node.js process started from a terminal. There is no web console, no Azure
Functions, no customer-owned storage account, and no evidence store yet — the conversation transcript
*is* the audit trail for this prototype. See §6 for what that defers.

## 2. Component responsibilities

| Component | File | Responsibility | Explicitly excluded |
|---|---|---|---|
| Orchestrator (main agent) | `src/agent/src/orchestrator.ts` | Chat loop with the human; decides which tool to call via OpenAI-style function calling; intercepts every `deploy_template` call and blocks on a literal `APPROVE` typed by the human before invoking the deploy tool-agent. | Cannot call Microsoft Graph directly — all Graph access is behind the tenant/deploy tool-agents. |
| Catalog tool-agent | `src/agent/src/catalogAgent.ts` | Lists Conditional Access templates live from the real Navigator source repo (`CoC-MS/ALSO-Microsoft-Security-Conditional-Access`, Business Premium tier) via the GitHub Contents API; fetches a chosen template's raw (UTF-16-encoded) JSON and decodes it. | No write access anywhere; read-only GitHub calls. |
| Tenant tool-agent | `src/agent/src/tenantAgent.ts` | Signs in to the target customer tenant via `DeviceCodeCredential` (delegated, not managed identity — there is no hosted identity in this architecture); reads org info, existing Conditional Access policy names, and licensed SKUs for a basic overlap/fit check. | Only Graph `GET`s; cannot create or modify anything. |
| Deploy tool-agent | `src/agent/src/deployAgent.ts` | Strips read-only/export-only fields (`@odata.*`, `id`, `createdDateTime`, …) from the source template and `POST`s the result to Graph. Hard-codes `state: "disabled"` on every create — there is no code path in this file that can produce an `enabled` policy. | Never called by the orchestrator without a prior live human approval prompt (enforced in `orchestrator.ts`, not in this file and not by the model). |
| Foundry client | `src/agent/src/foundryClient.ts` | Thin wrapper constructing the Azure OpenAI (`AzureOpenAI`) client against the provisioned Foundry resource/deployment. | No business logic. |
| Shared reference logic (not wired in yet) | `src/shared`, `src/functions-reader/src/lib`, `src/functions-writer/src/lib` | Canonical types, hash-pinned catalog manifest pattern, and the original managed-identity Graph reader/writer — kept as reference for the guardrail patterns (e.g. "always disabled on create") reused in `deployAgent.ts`. | Not currently imported by `src/agent`; the manifest in `catalog/manifest.json` is placeholder data and is not used by this prototype. |

## 3. Data flow (current prototype)

1. **List** — operator asks the orchestrator what's available; it calls `list_templates`, which hits the
   GitHub Contents API for the pinned repo/folder and returns `{id, displayName}` pairs (34 Business
   Premium Conditional Access templates as of this writing).
2. **Verify tenant** — orchestrator calls `verify_tenant`; this triggers an interactive device-code sign-in
   (`https://microsoft.com/devicelogin` + a code printed to the console) against
   `https://graph.microsoft.com/.default` with the delegated scopes consented on the
   `stda-agent-prototype` Entra app registration. Returns org display name/ID, existing Conditional Access
   policy display names, and subscribed SKU part numbers.
3. **Plan** — orchestrator calls `get_template_plan` for a chosen template id: fetches the raw template,
   strips read-only fields, hard-sets `state: "disabled"`, and checks the sanitized `displayName` against
   the tenant's existing policy names (case-insensitive) to flag an obvious naming collision.
4. **Approve** — the orchestrator prints the full sanitized JSON payload that would be sent, then blocks on
   `rl.question(...)` until the operator types exactly `APPROVE`. Anything else is treated as a decline and
   reported back to the model as a tool result (`{outcome: "declined", ...}`) so it cannot be hidden from
   the conversation.
5. **Deploy** — only after approval, `deployConditionalAccessPolicy()` re-sanitizes the template (defense
   in depth — sanitization is not trusted to have already happened) and issues
   `POST /identity/conditionalAccess/policies` with a `client-request-id` derived from a fresh UUID.
   5xx/408/429 responses are reported as `outcome: "ambiguous"` rather than assumed to have failed, since a
   retry against an ambiguous outcome could create a duplicate policy.
6. **Report** — the orchestrator relays the Graph response (created object ID, or decline reason, or
   ambiguous-outcome warning) back to the operator in the same terminal session. There is no persistence
   step yet (see §6).

## 4. Identity & permission model

| Identity | Type | Permissions | Used by |
|---|---|---|---|
| `stda-agent-prototype` Entra app registration | Public client (device-code flow), delegated | `Policy.Read.All`, `Policy.ReadWrite.ConditionalAccess`, `Organization.Read.All`, `User.Read` | `tenantAgent.ts`, `deployAgent.ts` |
| Signed-in operator | Human, delegated | Whatever role the operator has in the target tenant | Device-code sign-in prompt |

There is no managed identity and no service principal with standing credentials in this architecture —
every Graph call runs as the signed-in human, scoped to what that human (and the admin-consented app
registration) is allowed to do. This is a deliberate simplification for the prototype: it removes the need
for app-role grants, Key Vault, and per-tenant managed-identity provisioning, at the cost of requiring an
interactive sign-in per session and **tenant-admin consent** for
`Policy.ReadWrite.ConditionalAccess` before the deploy tool-agent will succeed in a given tenant. This
consent could not be granted in the prototype's own sandbox tenant because the signed-in account is not a
Global Admin there — it must be granted once by an admin in each real customer tenant this is pointed at.

## 5. Safety properties enforced in code (not by the model)

- `deployAgent.sanitizeConditionalAccessPolicy()` is pure deterministic logic: it strips a fixed list of
  read-only fields and unconditionally overwrites `state` to `"disabled"`. There is no parameter, prompt,
  or model output that can change this — the LLM never sees a code path that produces `"enabled"`.
- The human-approval gate lives in `orchestrator.ts`'s `executeTool()` for the `deploy_template` case, as a
  blocking `readline` prompt requiring the exact string `APPROVE`. The model can *request* the tool call,
  but the actual Graph `POST` only happens after that prompt resolves to approval.
- Idempotency: every deploy attempt sends a fresh `client-request-id`; ambiguous (5xx/timeout/throttled)
  responses are surfaced as `outcome: "ambiguous"` rather than silently retried or assumed successful.
- Device-code credentials are cached in-process only (`cachedCredential` module-level variable) and never
  written to disk; the Foundry API key and app registration client ID are read from `.env` (gitignored,
  not committed — see `src/agent/.env.example` for the template).

## 6. Deferred from the fuller design (tracked, not forgotten)

The items below are in the original PDF design and the prior Function-App architecture, but are **not**
implemented in this CLI prototype:

- **Evidence/governance store** — no Azure Storage/Dataverse persistence of plans, approvals, execution
  logs, or rollback metadata yet. Today's audit trail is the terminal transcript only.
- **Operator web console / Copilot Studio UI** — the CLI prompt *is* the UI for now; no MSAL.js sign-in,
  no `SecurityApprover` app role, no multi-user workflow.
- **Drift monitoring** — no scheduled re-check of deployed policies against source templates.
- **Catalog source pinning** — reads `main` branch live rather than a reviewed, hash-pinned commit SHA per
  template; acceptable for a prototype, not for production (upstream changes would silently change what
  gets proposed).
- **Scopes beyond Conditional Access** — Intune, Purview, Defender for Cloud, and Azure Resource Graph
  discovery/deployment are not implemented; only the Conditional Access template family is wired up.
- **Managed identity / service-principal deployment path** — intentionally dropped for this prototype (see
  §4); would need to be reintroduced for any always-on/unattended deployment mode.

## 7. Open items requiring approval before broader build proceeds (per PDF §6–7)

- Confirm `Policy.ReadWrite.ConditionalAccess` delegated-consent flow against a real target tenant (this
  sandbox's signed-in account cannot grant it to validate end-to-end here).
- Legal/RAI sign-off on Foundry model region, data processing, and retention settings.
- Decide on an evidence/governance store and retention policy before any non-prototype rollout.

