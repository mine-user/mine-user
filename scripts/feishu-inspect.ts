import { FeishuClient } from "../server/integrations/feishu/client";
import { getFeishuBitableConfig, getFeishuConfig } from "../server/integrations/feishu/config";
import { listBitableRecords } from "../server/integrations/feishu/bitable";

async function main() {
  const config = getFeishuConfig();
  const bitable = getFeishuBitableConfig(config);
  const client = new FeishuClient(config);
  const records = await listBitableRecords(client, bitable.appToken, bitable.tableId);

  const sampleFields = records[0]?.fields ?? {};
  const fieldSummary = Object.entries(sampleFields).map(([name, value]) => ({
    name,
    valueType: value === null ? "null" : Array.isArray(value) ? "array" : typeof value,
  }));

  console.log("Feishu connection successful.");
  console.log(`Bitable records: ${records.length}`);
  console.log("Fields found on the first record:");
  for (const field of fieldSummary) {
    console.log(`- ${field.name}: ${field.valueType}`);
  }
  if (records.length === 0) {
    console.log("The table is empty; add a sample record before configuring the content mapper.");
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Unknown Feishu connection error.";
  console.error(message);
  process.exitCode = 1;
});
