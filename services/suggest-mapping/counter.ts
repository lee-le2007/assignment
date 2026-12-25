import { ConditionalCheckFailedException, UpdateItemCommand, type DynamoDBClient } from "@aws-sdk/client-dynamodb";

const TWO_DAYS_SECONDS = 2 * 24 * 60 * 60;

/**
 * Counts one call against today's (UTC) budget in a single conditional update, so concurrent requests cannot
 * both take the last slot. A refused condition means the budget is spent; any other error is thrown.
 */
export async function claimDailySlot(
  client: Pick<DynamoDBClient, "send">,
  table: string,
  dailyCap: number,
  nowMs: number,
): Promise<"ok" | "exhausted"> {
  const day = new Date(nowMs).toISOString().slice(0, 10);
  try {
    await client.send(
      new UpdateItemCommand({
        TableName: table,
        Key: { pk: { S: `calls#${day}` } },
        UpdateExpression: "ADD calls :one SET expiresAt = if_not_exists(expiresAt, :expires)",
        ConditionExpression: "attribute_not_exists(calls) OR calls < :cap",
        ExpressionAttributeValues: {
          ":one": { N: "1" },
          ":cap": { N: String(dailyCap) },
          ":expires": { N: String(Math.floor(nowMs / 1000) + TWO_DAYS_SECONDS) },
        },
      }),
    );
    return "ok";
  } catch (error) {
    if (error instanceof ConditionalCheckFailedException) return "exhausted";
    throw error;
  }
}
