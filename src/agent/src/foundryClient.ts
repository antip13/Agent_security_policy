/**
 * Thin wrapper around the Azure OpenAI chat-completions API, hosted on the AI Foundry resource
 * provisioned for this prototype (one resource, one model deployment — see README.md).
 */
import { AzureOpenAI } from "openai";
import type { ChatCompletionMessageParam, ChatCompletionTool } from "openai/resources/chat/completions";

export function getFoundryDeploymentName(): string {
  return process.env.FOUNDRY_DEPLOYMENT ?? "gpt-4.1-mini";
}

export function createFoundryClient(): AzureOpenAI {
  const endpoint = process.env.FOUNDRY_ENDPOINT;
  const apiKey = process.env.FOUNDRY_API_KEY;
  const deployment = getFoundryDeploymentName();
  if (!endpoint || !apiKey) {
    throw new Error("FOUNDRY_ENDPOINT and FOUNDRY_API_KEY must be set. See src/agent/README.md.");
  }
  return new AzureOpenAI({
    endpoint,
    apiKey,
    deployment,
    apiVersion: "2024-10-21",
  });
}

export type { ChatCompletionMessageParam, ChatCompletionTool };
