import { GetSecretValueCommand, type SecretsManagerClient } from "@aws-sdk/client-secrets-manager";

export class SecretNotSetError extends Error {
  constructor(readonly reason: "secret_not_set" | "secret_malformed") {
    super(`the API key secret holds no usable OpenAI key (${reason})`);
    this.name = "SecretNotSetError";
  }
}

/**
 * Reads the OpenAI API key from Secrets Manager once per container. A failed or empty read is not cached, so
 * putting the key in later works without a redeploy. The key is never logged.
 */
export function createKeyLoader(client: Pick<SecretsManagerClient, "send">, secretId: string): () => Promise<string> {
  let pending: Promise<string> | null = null;
  const load = async () => {
    const { SecretString } = await client.send(new GetSecretValueCommand({ SecretId: secretId }));
    const key = SecretString?.trim() ?? "";
    // The stack creates the secret with a random placeholder; only a real key starts with "sk-".
    if (!key.startsWith("sk-")) throw new SecretNotSetError("secret_not_set");
    // A space or line break pasted into the key would otherwise fail later as an opaque header TypeError.
    if (!/^sk-[A-Za-z0-9_-]+$/.test(key)) throw new SecretNotSetError("secret_malformed");
    return key;
  };
  return () => {
    pending ??= load().catch((error: unknown) => {
      pending = null;
      throw error;
    });
    return pending;
  };
}
