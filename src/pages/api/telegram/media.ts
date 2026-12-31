import type { APIContext } from "astro";
import { LRUCache } from "lru-cache";
import { getCollection, isMongoConfigured } from "@/lib/mongodb.server";
import {
  buildTelegramFileDownloadUrl,
  getTelegramBotToken,
  resolveTelegramFilePath,
  telegramBotFetch,
} from "@/lib/telegram/bot";

const FILE_ID_PATTERN = /^[A-Za-z0-9_-]{20,200}$/;

const knownFileCache = new LRUCache<string, string>({
  max: 1000,
  ttl: 1000 * 60 * 60 * 24, // 24 小时白名单缓存
});

function inferContentType(
  filePath: string,
  headerType?: string | null,
  storedMime?: string,
): string {
  if (
    headerType &&
    !headerType.includes("octet-stream") &&
    (headerType.startsWith("image/") || headerType.startsWith("video/"))
  ) {
    return headerType;
  }
  if (storedMime && storedMime !== "application/octet-stream") {
    return storedMime;
  }
  const lower = filePath.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".gif")) return "image/gif";
  if (lower.endsWith(".mp4")) return "video/mp4";
  return "image/jpeg";
}

async function verifyKnownFileId(fileId: string): Promise<{
  allowed: boolean;
  mimeType?: string;
}> {
  const cachedMime = knownFileCache.get(fileId);
  if (cachedMime) {
    return { allowed: true, mimeType: cachedMime };
  }

  if (!isMongoConfigured()) {
    return { allowed: false };
  }

  const collection = await getCollection("telegram_media");
  const record = await collection.findOne(
    { fileId },
    { projection: { _id: 1, mimeType: 1 } },
  );

  if (!record) {
    return { allowed: false };
  }

  const mime = record.mimeType || "image/jpeg";
  knownFileCache.set(fileId, mime);
  return { allowed: true, mimeType: mime };
}

export async function GET({ request }: APIContext): Promise<Response> {
  const url = new URL(request.url);
  const fileId = url.searchParams.get("fileId")?.trim() ?? "";

  if (!FILE_ID_PATTERN.test(fileId)) {
    return new Response("Invalid fileId", { status: 400 });
  }

  if (!getTelegramBotToken()) {
    return new Response("Bot token not configured", { status: 503 });
  }

  try {
    const verification = await verifyKnownFileId(fileId);
    if (!verification.allowed) {
      return new Response("Media not found", { status: 404 });
    }

    const filePath = await resolveTelegramFilePath(fileId);
    if (!filePath) {
      return new Response("Unable to resolve Telegram file", { status: 502 });
    }

    const downloadUrl = buildTelegramFileDownloadUrl(filePath);
    if (!downloadUrl) {
      return new Response("Bot token not configured", { status: 503 });
    }

    const upstream = await telegramBotFetch(downloadUrl);
    if (!upstream.ok) {
      return new Response("Failed to fetch Telegram media", { status: 502 });
    }

    const bodyBuffer = await upstream.arrayBuffer();
    const contentType = inferContentType(
      filePath,
      upstream.headers.get("content-type"),
      verification.mimeType,
    );

    const headers: Record<string, string> = {
      "Content-Type": contentType,
      "Content-Length": String(bodyBuffer.byteLength),
      "Cache-Control": "public, max-age=31536000, s-maxage=31536000, immutable",
      "CDN-Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    };

    return new Response(bodyBuffer, {
      status: 200,
      headers,
    });
  } catch (error) {
    console.error("Error proxying Telegram HD media:", error);
    return new Response("Internal Server Error", { status: 500 });
  }
}
