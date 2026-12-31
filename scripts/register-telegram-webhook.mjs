import fs from "node:fs";
import path from "node:path";
import { ProxyAgent, fetch as undiciFetch } from "undici";

function loadDotEnv() {
  const envPath = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIndex = trimmed.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    const rawVal = trimmed.slice(eqIndex + 1).trim();
    const val = rawVal.replace(/^["']|["']$/g, "");
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

loadDotEnv();

const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
const secret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
const webhookUrl =
  process.argv[2]?.trim() ||
  process.env.TELEGRAM_WEBHOOK_URL?.trim() ||
  "https://www.bcd.moe/api/telegram/webhook";
const apiBase =
  process.env.TELEGRAM_BOT_API_BASE?.trim().replace(/\/+$/, "") ||
  "https://api.telegram.org";
const proxyUrl = process.env.HTTP_PROXY?.trim();
const dispatcher = proxyUrl ? new ProxyAgent(proxyUrl) : undefined;

if (!token) {
  console.error("缺少环境变量 TELEGRAM_BOT_TOKEN");
  process.exit(1);
}

if (!secret) {
  console.error("缺少环境变量 TELEGRAM_WEBHOOK_SECRET");
  process.exit(1);
}

async function main() {
  console.log(`正在注册 Webhook -> ${webhookUrl}`);

  const setRes = await undiciFetch(`${apiBase}/bot${token}/setWebhook`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      url: webhookUrl,
      secret_token: secret,
      allowed_updates: ["channel_post", "edited_channel_post", "message"],
      drop_pending_updates: false,
    }),
    dispatcher,
  });

  const setResult = await setRes.json();
  console.log("setWebhook 结果:", JSON.stringify(setResult, null, 2));

  const infoRes = await undiciFetch(`${apiBase}/bot${token}/getWebhookInfo`, {
    dispatcher,
  });
  const infoResult = await infoRes.json();
  console.log("当前 Webhook 状态:", JSON.stringify(infoResult, null, 2));
}

main().catch((err) => {
  console.error("注册 Webhook 失败:", err);
  process.exit(1);
});
