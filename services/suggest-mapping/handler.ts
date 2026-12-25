import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { SecretsManagerClient } from "@aws-sdk/client-secrets-manager";
import OpenAI from "openai";
import { createHandler } from "./core";
import { claimDailySlot } from "./counter";
import { suggestWithModel } from "./model";
import { createKeyLoader } from "./secret";

/** Lambda entry point (API Gateway HTTP API, payload v2). AWS access comes from the function's IAM role. */

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`missing environment variable ${name}`);
  return value;
}

function dailyCap(): number {
  const cap = Number(requiredEnv("DAILY_CAP"));
  if (!Number.isInteger(cap) || cap <= 0) throw new Error("DAILY_CAP must be a positive integer");
  return cap;
}

const dynamo = new DynamoDBClient({});
const secrets = new SecretsManagerClient({});
let loadKey: (() => Promise<string>) | null = null;
let openai: { key: string; client: OpenAI } | null = null;

async function openAiClient(): Promise<OpenAI> {
  loadKey ??= createKeyLoader(secrets, requiredEnv("OPENAI_SECRET_ARN"));
  const key = await loadKey();
  if (openai?.key !== key) {
    // One attempt that ends well inside the 29 s Lambda and API Gateway limits, so a slow call returns a clean 502.
    openai = { key, client: new OpenAI({ apiKey: key, timeout: 20_000, maxRetries: 0 }) };
  }
  return openai.client;
}

export const handler = createHandler({
  // Read at first use, so a missing setting fails one request with its name instead of the whole cold start.
  claimDailySlot: () => claimDailySlot(dynamo, requiredEnv("COUNTER_TABLE"), dailyCap(), Date.now()),
  suggest: async (request) => {
    const client = await openAiClient();
    return suggestWithModel((params) => client.chat.completions.create(params), request);
  },
  log: (entry) => console.log(JSON.stringify(entry)),
  now: () => Date.now(),
});
