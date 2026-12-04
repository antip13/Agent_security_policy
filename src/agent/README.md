# Security Template Deployment Agent — simplified prototype

A single local CLI, not a cloud service. This replaces the earlier dual Azure-Function prototype,
which required too much infrastructure for an early functional test.

## What it is

One **orchestrator agent** (an Azure OpenAI chat model with function/tool-calling) that calls three
tool-agents:

| Tool-agent | File | Does |
|---|---|---|
| Catalog | `src/catalogAgent.ts` | Lists/fetches real Conditional Access templates live from the Navigator's underlying GitHub source repo (`CoC-MS/ALSO-Microsoft-Security-Conditional-Access`). |
| Tenant verify | `src/tenantAgent.ts` | Signs in to the target customer tenant (device-code, delegated Graph auth) and reads existing Conditional Access policies, org info, and licensed SKUs. |
| Deploy | `src/deployAgent.ts` | Creates the approved template as a **disabled** Conditional Access policy via Graph. Guardrails are enforced in code, not just prompted: read-only export fields are stripped, and `state` is always hard-set to `"disabled"` regardless of the source file. |

The orchestrator (`src/orchestrator.ts`) never deploys anything without an explicit, live
`APPROVE` typed by the human operator at the point of deployment — this check is in the CLI code
itself, not left to the model's judgement.

## Prerequisites

1. An Azure AI Foundry (Azure OpenAI) resource with a chat-capable model deployed. Already
   provisioned for this prototype: `stda-foundry-65hq0j` (`swedencentral`), model deployment
   `gpt-4.1-mini`.
2. An Entra ID app registration configured as a public client (device-code flow), with delegated
   Graph permissions `Policy.Read.All`, `Policy.ReadWrite.ConditionalAccess`, `Organization.Read.All`,
   `User.Read`. Already created: app id `8ae74fbe-fd97-4ca3-aaa5-21a793b3fe16`.
   - **`Policy.ReadWrite.ConditionalAccess` requires tenant-admin consent.** This sandbox's signed-in
     user is not a Global Admin, so consent could not be granted here. In a real customer tenant, a
     tenant admin must consent once (e.g. via the Entra admin center "Grant admin consent" button,
     or by visiting the consent URL printed on first sign-in) before the `deploy_template` tool will
     succeed. `list_templates`, `verify_tenant`, and `get_template_plan` work without it.

## Setup

```powershell
cp src/agent/.env.example src/agent/.env
# then edit src/agent/.env and set FOUNDRY_API_KEY (and TARGET_TENANT_ID if you want to pin a tenant)
npm install
npm run build --workspace=src/agent
npm run start --workspace=src/agent
```

## Example session

```
you> I want to deploy the require-MFA baseline CA policy for a new customer tenant
agent> (lists templates, asks which tenant to verify against, ...)
you> use tenant contoso.onmicrosoft.com, template BP-ALSO-CA000
agent> (calls verify_tenant -> device code prompt -> shows org + existing policies)
agent> (calls get_template_plan -> shows sanitized plan, notes it will be created disabled)
agent> I'm ready to deploy BP-ALSO-CA000. Say "deploy it" to proceed.
you> deploy it
[orchestrator] Proposed deployment (will be created in DISABLED state): { ... }
Type "APPROVE" to deploy this exact plan to the target tenant, anything else to decline: APPROVE
agent> Deployed. Graph object id: ...
```

## What's intentionally out of scope for this prototype

- Only Conditional Access templates (matches the existing Graph writer's guardrail pattern).
- No persistence/evidence store — everything lives in the terminal session.
- No Copilot Studio / web UI — the CLI *is* the human-approval UI for now.
- No drift monitoring loop.
