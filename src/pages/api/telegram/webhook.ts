import { timingSafeEqual } from "node:crypto";
import type { APIContext } from "astro";
import { getCollection, isMongoConfigured } from "@/lib/mongodb.server";
import { getServerEnv, sendTelegramMessage } from "@/lib/telegram/bot";
import { normalizeChannelName } from "@/lib/telegram/hdMedia";

interface TelegramPhotoSize {
  file_id: string;
  file_unique_id?: string;
  width?: number;
  height?: number;
  file_size?: number;
}

interface TelegramDocument {
  file_id: string;
  file_unique_id?: string;
  mime_type?: string;
  file_size?: number;
}

interface TelegramVideo {
  file_id: string;
  file_unique_id?: string;
  width?: number;
  height?: number;
  mime_type?: string;
  file_size?: number;
}

interface TelegramChat {
  id: number;
  type?: string;
  username?: string;
}

interface TelegramForwardOrigin {
  type?: string;
  chat?: TelegramChat;
  message_id?: number;
}

interface TelegramMessage {
  message_id: number;
  chat: TelegramChat;
  from?: { id: number; username?: string };
  text?: string;
  media_group_id?: string;
  photo?: TelegramPhotoSize[];
  document?: TelegramDocument;
  video?: TelegramVideo;
  forward_origin?: TelegramForwardOrigin;
  forward_from_chat?: TelegramChat;
  forward_from_message_id?: number;
}

interface TelegramUpdate {
  update_id?: number;
  channel_post?: TelegramMessage;
  edited_channel_post?: TelegramMessage;
  message?: TelegramMessage;
}

const MAX_BOT_DOWNLOAD_BYTES = 20 * 1024 * 1024; // Bot API getFile 单文件上限 20MB

function safeSecretEqual(actual: string | null, expected: string): boolean {
  if (!actual) return false;
  const a = Buffer.from(actual);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function getAllowedAdminIds(): Set<string> | null {
  const raw = getServerEnv("TELEGRAM_ADMIN_IDS");
  if (!raw) return null;
  const ids = raw
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  return ids.length > 0 ? new Set(ids) : null;
}

function extractBestMedia(msg: TelegramMessage): {
  fileId: string;
  fileUniqueId?: string;
  mediaType: "image" | "video";
  width?: number;
  height?: number;
  mimeType?: string;
} | null {
  // 1. 若用户以“不压缩文件”发送图片，优先取原图文档
  if (
    msg.document?.file_id &&
    msg.document.mime_type?.startsWith("image/") &&
    (!msg.document.file_size ||
      msg.document.file_size <= MAX_BOT_DOWNLOAD_BYTES)
  ) {
    return {
      fileId: msg.document.file_id,
      fileUniqueId: msg.document.file_unique_id,
      mediaType: "image",
      mimeType: msg.document.mime_type,
    };
  }

  // 2. 标准图片 / HD 图片：取 Telegram 返回列表中尺寸最大的最后一项
  if (Array.isArray(msg.photo) && msg.photo.length > 0) {
    const largest = msg.photo.reduce(
      (best, item) => {
        const bestPixels = (best.width ?? 0) * (best.height ?? 0);
        const itemPixels = (item.width ?? 0) * (item.height ?? 0);
        return itemPixels >= bestPixels ? item : best;
      },
      msg.photo[msg.photo.length - 1],
    );

    if (largest?.file_id) {
      return {
        fileId: largest.file_id,
        fileUniqueId: largest.file_unique_id,
        mediaType: "image",
        width: largest.width,
        height: largest.height,
        mimeType: "image/jpeg",
      };
    }
  }

  // 3. 20MB 以内的短视频
  if (
    msg.video?.file_id &&
    (!msg.video.file_size || msg.video.file_size <= MAX_BOT_DOWNLOAD_BYTES)
  ) {
    return {
      fileId: msg.video.file_id,
      fileUniqueId: msg.video.file_unique_id,
      mediaType: "video",
      width: msg.video.width,
      height: msg.video.height,
      mimeType: msg.video.mime_type || "video/mp4",
    };
  }

  return null;
}

function resolveForwardedChannelOrigin(msg: TelegramMessage): {
  channel: string;
  messageId: string;
} | null {
  if (
    msg.forward_origin?.type === "channel" &&
    msg.forward_origin.chat?.username &&
    msg.forward_origin.message_id
  ) {
    return {
      channel: normalizeChannelName(msg.forward_origin.chat.username),
      messageId: String(msg.forward_origin.message_id),
    };
  }

  if (
    msg.forward_from_chat?.type === "channel" &&
    msg.forward_from_chat.username &&
    msg.forward_from_message_id
  ) {
    return {
      channel: normalizeChannelName(msg.forward_from_chat.username),
      messageId: String(msg.forward_from_message_id),
    };
  }

  return null;
}

async function saveTelegramMedia(params: {
  channel: string;
  messageId: string;
  fileId: string;
  fileUniqueId?: string;
  mediaType: "image" | "video";
  width?: number;
  height?: number;
  mimeType?: string;
  mediaGroupId?: string;
}) {
  const collection = await getCollection("telegram_media");
  const now = new Date();
  await collection.updateOne(
    { channel: params.channel, messageId: params.messageId },
    {
      $set: {
        fileId: params.fileId,
        fileUniqueId: params.fileUniqueId,
        mediaType: params.mediaType,
        width: params.width,
        height: params.height,
        mimeType: params.mimeType,
        mediaGroupId: params.mediaGroupId,
        updatedAt: now,
      },
      $setOnInsert: {
        channel: params.channel,
        messageId: params.messageId,
        createdAt: now,
      },
    },
    { upsert: true },
  );
}

export async function POST({ request }: APIContext): Promise<Response> {
  const expectedSecret = getServerEnv("TELEGRAM_WEBHOOK_SECRET");
  if (!expectedSecret) {
    return new Response(
      JSON.stringify({ ok: false, error: "Webhook secret not configured" }),
      { status: 503, headers: { "Content-Type": "application/json" } },
    );
  }

  const providedSecret = request.headers.get("x-telegram-bot-api-secret-token");
  if (!safeSecretEqual(providedSecret, expectedSecret)) {
    return new Response(JSON.stringify({ ok: false, error: "Unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  if (!isMongoConfigured()) {
    return new Response(
      JSON.stringify({ ok: false, error: "MongoDB not configured" }),
      { status: 503, headers: { "Content-Type": "application/json" } },
    );
  }

  const targetChannel = normalizeChannelName(getServerEnv("CHANNEL"));
  if (!targetChannel) {
    return new Response(
      JSON.stringify({ ok: false, error: "CHANNEL not configured" }),
      { status: 503, headers: { "Content-Type": "application/json" } },
    );
  }

  let update: TelegramUpdate;
  try {
    update = (await request.json()) as TelegramUpdate;
  } catch {
    return new Response(JSON.stringify({ ok: false, error: "Invalid JSON" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  try {
    // 1. 频道新动态 / 编辑动态自动入库
    const channelPost = update.channel_post ?? update.edited_channel_post;
    if (channelPost) {
      const postChannel = normalizeChannelName(channelPost.chat?.username);
      if (postChannel === targetChannel) {
        const media = extractBestMedia(channelPost);
        if (media) {
          await saveTelegramMedia({
            channel: postChannel,
            messageId: String(channelPost.message_id),
            mediaGroupId: channelPost.media_group_id,
            ...media,
          });
        }
      }

      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    // 2. 私聊 Bot：支持 /start /id 以及转发旧动态一键补录高清图
    const privateMsg = update.message;
    if (privateMsg && privateMsg.chat?.type === "private") {
      const senderId = privateMsg.from?.id ? String(privateMsg.from.id) : null;
      const allowedAdmins = getAllowedAdminIds();
      const text = privateMsg.text?.trim() ?? "";

      if (text === "/start" || text === "/id") {
        const idHint = senderId ? `你的 Telegram ID：${senderId}\n` : "";
        await sendTelegramMessage(
          privateMsg.chat.id,
          `你好！我是 @${targetChannel} 博客高清图同步助手。\n${idHint}直接把 @${targetChannel} 的旧动态转发给我，就能自动补录高清原图到博客。`,
          privateMsg.message_id,
        );
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      if (allowedAdmins && (!senderId || !allowedAdmins.has(senderId))) {
        return new Response(JSON.stringify({ ok: true, ignored: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      const origin = resolveForwardedChannelOrigin(privateMsg);
      if (origin && origin.channel === targetChannel) {
        const media = extractBestMedia(privateMsg);
        if (media) {
          await saveTelegramMedia({
            channel: origin.channel,
            messageId: origin.messageId,
            mediaGroupId: privateMsg.media_group_id,
            ...media,
          });

          const dimText =
            media.width && media.height
              ? `（${media.width}×${media.height}）`
              : "";
          await sendTelegramMessage(
            privateMsg.chat.id,
            `已同步 #${origin.messageId} 高清媒体${dimText}`,
            privateMsg.message_id,
          );
        }
      }
    }

    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Error handling Telegram webhook:", error);
    return new Response(
      JSON.stringify({ ok: false, error: "Internal error" }),
      {
        status: 500,
        headers: { "Content-Type": "application/json" },
      },
    );
  }
}
