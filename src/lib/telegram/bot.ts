import { LRUCache } from "lru-cache";
import { ProxyAgent, fetch as undiciFetch } from "undici";

const filePathCache = new LRUCache<string, string>({
  max: 500,
  ttl: 1000 * 60 * 45, // Telegram file_path 至少有效 1 小时，缓存 45 分钟
});

export function getServerEnv(name: string): string | undefined {
  const fromImportMeta = (
    import.meta.env as Record<string, string | undefined>
  )[name];
  const fromProcess =
    typeof process !== "undefined" ? process.env?.[name] : undefined;
  const value = (fromImportMeta ?? fromProcess)?.trim();
  return value || undefined;
}

export function getTelegramBotToken(): string | undefined {
  return getServerEnv("TELEGRAM_BOT_TOKEN");
}

function getApiBase(): string {
  return (
    getServerEnv("TELEGRAM_BOT_API_BASE")?.replace(/\/+$/, "") ||
    "https://api.telegram.org"
  );
}

function getProxyDispatcher(): ProxyAgent | undefined {
  const proxyUrl = getServerEnv("HTTP_PROXY");
  return proxyUrl ? new ProxyAgent(proxyUrl) : undefined;
}

export async function telegramBotFetch(
  url: string,
  init: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
  } = {},
) {
  const dispatcher = getProxyDispatcher();
  return undiciFetch(url, {
    ...init,
    dispatcher,
  });
}

export async function resolveTelegramFilePath(
  fileId: string,
): Promise<string | null> {
  const cached = filePathCache.get(fileId);
  if (cached) return cached;

  const token = getTelegramBotToken();
  if (!token) return null;

  const url = `${getApiBase()}/bot${token}/getFile?file_id=${encodeURIComponent(fileId)}`;
  const res = await telegramBotFetch(url);
  if (!res.ok) {
    return null;
  }

  const data = (await res.json()) as {
    ok?: boolean;
    result?: { file_path?: string };
  };

  const filePath = data?.ok ? data.result?.file_path : undefined;
  if (!filePath) return null;

  filePathCache.set(fileId, filePath);
  return filePath;
}

export function buildTelegramFileDownloadUrl(filePath: string): string | null {
  const token = getTelegramBotToken();
  if (!token) return null;

  const cleanPath = filePath.replace(/^\/+/, "");
  const rawUrl = `${getApiBase()}/file/bot${token}/${cleanPath}`;
  const proxyPrefix = getServerEnv("TELEGRAM_FILE_PROXY_BASE")?.replace(
    /\/+$/,
    "",
  );
  return proxyPrefix ? `${proxyPrefix}/${rawUrl}` : rawUrl;
}

export async function sendTelegramMessage(
  chatId: number | string,
  text: string,
  replyToMessageId?: number,
): Promise<void> {
  const token = getTelegramBotToken();
  if (!token) return;

  try {
    const url = `${getApiBase()}/bot${token}/sendMessage`;
    await telegramBotFetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        ...(replyToMessageId ? { reply_to_message_id: replyToMessageId } : {}),
      }),
    });
  } catch (error) {
    console.error("Failed to send Telegram reply:", error);
  }
}
