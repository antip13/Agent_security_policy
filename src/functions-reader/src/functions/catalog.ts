import { app, HttpRequest, HttpResponseInit, InvocationContext } from "@azure/functions";
import { loadManifest } from "../lib/catalog";

/**
 * GET /catalog — returns the reviewed, allowlisted template manifest. Does not fetch upstream
 * content; use POST /plan to trigger the tamper-checked fetch-and-verify step.
 */
export async function catalogHandler(
  _request: HttpRequest,
  context: InvocationContext,
): Promise<HttpResponseInit> {
  try {
    const manifestPath = process.env.CATALOG_MANIFEST_PATH ?? "../../catalog/manifest.json";
    const manifest = await loadManifest(manifestPath);
    return { status: 200, jsonBody: manifest };
  } catch (error) {
    context.error("Failed to load catalog manifest", error);
    return { status: 500, jsonBody: { error: (error as Error).message } };
  }
}

app.http("catalog", {
  methods: ["GET"],
  authLevel: "function",
  route: "catalog",
  handler: catalogHandler,
});
