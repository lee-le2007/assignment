import { GetSecretValueCommand } from "@aws-sdk/client-secrets-manager";
import { ConditionalCheckFailedException, type UpdateItemCommand } from "@aws-sdk/client-dynamodb";
import type { ChatCompletion } from "openai/resources/chat/completions";
import { describe, expect, it, vi } from "vitest";
import type { SuggestRequest } from "../../src/lib/ai/contract";
import { claimDailySlot } from "./counter";
import { buildModelRequest, MODEL_ID, ModelReplyError, readModelAnswer, suggestWithModel } from "./model";
import { createKeyLoader, SecretNotSetError } from "./secret";

const REQUEST: SuggestRequest = {
  columns: [
    { columnIndex: 1, header: "Bộ nhớ", samples: ["16", "32"] },
    { columnIndex: 4, header: "Ghi chú", samples: ["pin yếu"] },
  ],
  takenRoles: ["model"],
};

type FinishReason = ChatCompletion["choices"][number]["finish_reason"];

function fakeCompletion(finishReason: FinishReason, content: string | null, refusal: string | null = null): ChatCompletion {
  return {
    id: "c1",
    object: "chat.completion",
    created: 0,
    model: MODEL_ID,
    choices: [{ index: 0, finish_reason: finishReason, logprobs: null, message: { role: "assistant", content, refusal } }],
    usage: { prompt_tokens: 800, completion_tokens: 90, total_tokens: 890 },
  };
}

describe("model request", () => {
  it("asks the model for a strict JSON-schema reply, with a token cap", () => {
    const params = buildModelRequest(REQUEST);
    expect(params.model).toBe(MODEL_ID);
    expect(params.max_completion_tokens).toBe(3000);
    expect(params.response_format).toMatchObject({ type: "json_schema", json_schema: { strict: true } });
    const user = params.messages[1];
    expect(user.role).toBe("user");
    expect(JSON.parse(String(user.content))).toEqual({ takenFields: ["model"], columns: REQUEST.columns });
  });
});

describe("readModelAnswer", () => {
  const good = JSON.stringify({ suggestions: [{ columnIndex: 1, role: "ram", reason: "numbers sized like GB" }] });

  it("reads a complete answer and its token usage", () => {
    expect(readModelAnswer(fakeCompletion("stop", good), REQUEST)).toEqual({
      suggestions: [{ columnIndex: 1, role: "ram", reason: "numbers sized like GB" }],
      inputTokens: 800,
      outputTokens: 90,
    });
  });

  it.each([
    ["a reply cut at the token cap", fakeCompletion("length", good)],
    ["filtered content", fakeCompletion("content_filter", good)],
    ["a refusal, even with valid text", fakeCompletion("stop", good, "I can't help with that")],
    ["no text", fakeCompletion("stop", null)],
    ["text that is not JSON", fakeCompletion("stop", "{oops")],
    ["JSON of another shape", fakeCompletion("stop", '{"columns": []}')],
    ["no choice at all", { ...fakeCompletion("stop", good), choices: [] }],
  ])("rejects %s", (_label, completion) => {
    expect(() => readModelAnswer(completion, REQUEST)).toThrow(ModelReplyError);
  });

  it("drops suggestions for columns that were not asked about", () => {
    const reply = JSON.stringify({ suggestions: [{ columnIndex: 0, role: "serial", reason: "" }] });
    expect(readModelAnswer(fakeCompletion("stop", reply), REQUEST).suggestions).toEqual([]);
  });

  it("sends one request", async () => {
    const complete = vi.fn(async () => fakeCompletion("stop", good));
    await suggestWithModel(complete, REQUEST);
    expect(complete).toHaveBeenCalledTimes(1);
  });
});

describe("createKeyLoader", () => {
  const secretClient = (...values: (string | Error)[]) => {
    const send = vi.fn<(command: GetSecretValueCommand) => Promise<{ SecretString?: string }>>(async () => {
      const value = values.shift();
      if (value instanceof Error) throw value;
      return { SecretString: value };
    });
    return { send };
  };

  it("reads the key once and reuses it", async () => {
    const client = secretClient("sk-test-1\n");
    const load = createKeyLoader(client, "arn:secret");
    expect(await load()).toBe("sk-test-1");
    expect(await load()).toBe("sk-test-1");
    expect(client.send).toHaveBeenCalledTimes(1);
  });

  it("refuses the placeholder and reads again on the next call", async () => {
    const client = secretClient("placeholder-x", "sk-test-2");
    const load = createKeyLoader(client, "arn:secret");
    await expect(load()).rejects.toBeInstanceOf(SecretNotSetError);
    expect(await load()).toBe("sk-test-2");
  });

  it("refuses a key with a space or line break inside, naming why", async () => {
    const load = createKeyLoader(secretClient("sk-proj-abc\ndef"), "arn:secret");
    await expect(load()).rejects.toMatchObject({ name: "SecretNotSetError", reason: "secret_malformed" });
  });

  it("does not cache a failed read", async () => {
    const client = secretClient(new Error("throttled"), "sk-test-3");
    const load = createKeyLoader(client, "arn:secret");
    await expect(load()).rejects.toThrow("throttled");
    expect(await load()).toBe("sk-test-3");
  });
});

describe("claimDailySlot", () => {
  const NOW = Date.UTC(2026, 11, 25, 23, 59);

  it("counts the call in one conditional update keyed on the UTC day", async () => {
    const send = vi.fn<(command: UpdateItemCommand) => Promise<object>>(async () => ({}));
    expect(await claimDailySlot({ send } as never, "counter", 200, NOW)).toBe("ok");
    const input = send.mock.calls[0][0].input;
    expect(input.Key).toEqual({ pk: { S: "calls#2026-12-25" } });
    expect(input.ConditionExpression).toBe("attribute_not_exists(calls) OR calls < :cap");
    expect(input.ExpressionAttributeValues?.[":cap"]).toEqual({ N: "200" });
  });

  it("reports the cap as spent when the condition fails", async () => {
    const send = vi.fn(async () => Promise.reject(new ConditionalCheckFailedException({ message: "cap", $metadata: {} })));
    expect(await claimDailySlot({ send } as never, "counter", 200, NOW)).toBe("exhausted");
  });

  it("throws any other error instead of treating it as room to spend", async () => {
    const send = vi.fn(async () => Promise.reject(new Error("throttled")));
    await expect(claimDailySlot({ send } as never, "counter", 200, NOW)).rejects.toThrow("throttled");
  });
});
