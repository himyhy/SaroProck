import { getCollection, isMongoConfigured } from "@/lib/mongodb.server";
import type { TelegramPost } from "@/types";

export function normalizeChannelName(raw: string | undefined | null): string {
  return (raw ?? "").trim().replace(/^@+/, "").toLowerCase();
}

export function buildHdMediaUrl(fileId: string, cdnBase?: string): string {
  const path = `/api/telegram/media?fileId=${encodeURIComponent(fileId)}`;
  const trimmedBase = cdnBase?.trim().replace(/\/+$/, "");
  return trimmedBase ? `${trimmedBase}${path}` : path;
}

/**
 * 批量从 MongoDB 读取 Bot API 已同步的高清 file_id，
 * 优先替换 Telegram 网页预览（800px 压缩图），未入库项保持原样无缝回退。
 */
export async function applyHdMediaToPosts(
  posts: TelegramPost[],
  channel: string,
  cdnBase?: string,
): Promise<TelegramPost[]> {
  if (!posts.length || !isMongoConfigured()) {
    return posts;
  }

  const normalizedChannel = normalizeChannelName(channel);
  if (!normalizedChannel) {
    return posts;
  }

  const messageIdSet = new Set<string>();
  for (const post of posts) {
    if (post.id) {
      messageIdSet.add(String(post.id));
    }
    for (const item of post.media) {
      if (item.messageId) {
        messageIdSet.add(String(item.messageId));
      }
    }
  }

  const messageIds = Array.from(messageIdSet);
  if (messageIds.length === 0) {
    return posts;
  }

  try {
    const collection = await getCollection("telegram_media");
    const records = await collection
      .find({
        channel: normalizedChannel,
        messageId: { $in: messageIds },
      })
      .toArray();

    if (records.length === 0) {
      return posts;
    }

    const recordMap = new Map(records.map((rec) => [rec.messageId, rec]));

    return posts.map((post) => {
      if (post.media.length > 0) {
        const upgradedMedia = post.media.map((item) => {
          const lookupId = item.messageId || post.id;
          const record = lookupId ? recordMap.get(String(lookupId)) : undefined;
          if (!record || !record.fileId) {
            return item;
          }

          if (record.mediaType === "image" && item.type === "image") {
            return {
              ...item,
              // 保留原有 800px 轻缩略图供列表秒开，url 指向按需加载的高清原图
              thumbnail: item.thumbnail || item.url,
              url: buildHdMediaUrl(record.fileId, cdnBase),
              isHd: true,
            };
          }

          if (record.mediaType === "video" && item.type === "video") {
            return {
              ...item,
              url: buildHdMediaUrl(record.fileId, cdnBase),
              isHd: true,
            };
          }

          return item;
        });

        return { ...post, media: upgradedMedia };
      }

      // 兜底：若用户以“原图文件（Document）”发送图片导致 t.me/s/ 未输出 photo_wrap，仍自动补齐展示
      const fallbackRecord = recordMap.get(String(post.id));
      if (fallbackRecord && fallbackRecord.mediaType === "image") {
        return {
          ...post,
          media: [
            {
              type: "image",
              url: buildHdMediaUrl(fallbackRecord.fileId, cdnBase),
              messageId: fallbackRecord.messageId,
              isHd: true,
            },
          ],
        };
      }

      return post;
    });
  } catch (error) {
    console.error("Failed to apply HD Telegram media from MongoDB:", error);
    return posts;
  }
}
