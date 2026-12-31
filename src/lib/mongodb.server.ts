import { type Collection, type Db, MongoClient, ObjectId } from "mongodb";

const rawUri = (
  import.meta.env.MONGODB_URI ??
  process.env.MONGODB_URI ??
  ""
).trim();

const MONGO_URI_PATTERN = /^mongodb(\+srv)?:\/\//i;

export function isMongoConfigured(): boolean {
  return MONGO_URI_PATTERN.test(rawUri);
}

let client: MongoClient | null = null;
let db: Db | undefined;
let connectPromise: Promise<Db> | null = null;

export async function getDb(): Promise<Db> {
  if (!isMongoConfigured()) {
    throw new Error(
      "MONGODB_URI is not configured or does not start with mongodb:// or mongodb+srv://",
    );
  }
  if (db) {
    return db;
  }
  if (!connectPromise) {
    connectPromise = (async () => {
      if (!client) {
        client = new MongoClient(rawUri, {
          maxPoolSize: 5,
          serverSelectionTimeoutMS: 3000,
          connectTimeoutMS: 3000,
        });
      }
      await client.connect();
      db = client.db();
      return db;
    })().catch((err) => {
      connectPromise = null;
      throw err;
    });
  }
  return connectPromise;
}

export async function getCollection<T extends keyof Collections>(
  name: T,
): Promise<Collection<Collections[T]>> {
  const database = await getDb();
  return database.collection<Collections[T]>(name);
}

export function toObjectId(id: string): ObjectId {
  return new ObjectId(id);
}

export interface Comment {
  _id?: ObjectId | string;
  objectId?: string;
  slug: string;
  username?: string;
  nickname?: string;
  email: string;
  content: string;
  html?: string;
  parent?: ObjectId | string | null;
  ip?: string;
  ua?: string;
  status?: "approved" | "pending" | "spam";
  isAdmin?: boolean;
  avatar?: string;
  website?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface CommentLike {
  _id?: ObjectId | string;
  objectId?: string;
  comment: ObjectId | string;
  ip?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface TelegramComment {
  _id?: ObjectId | string;
  objectId?: string;
  postId: string;
  username: string;
  nickname?: string;
  email: string;
  content: string;
  html?: string;
  parent?: ObjectId | string | null;
  ip?: string;
  ua?: string;
  status?: "approved" | "pending" | "spam";
  isAdmin?: boolean;
  avatar?: string;
  website?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface TelegramCommentLike {
  _id?: ObjectId | string;
  objectId?: string;
  comment: ObjectId | string;
  telegramId?: number;
  username?: string;
  firstName?: string;
  lastName?: string;
  ip?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface PostLikes {
  _id?: ObjectId | string;
  objectId?: string;
  postId: string;
  likes: number;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface PostViews {
  _id?: ObjectId | string;
  objectId?: string;
  slug: string;
  views: number;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface DailyViews {
  _id?: ObjectId | string;
  objectId?: string;
  date: string;
  views: number;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface TelegramMedia {
  _id?: ObjectId | string;
  channel: string;
  messageId: string;
  fileId: string;
  fileUniqueId?: string;
  mediaType: "image" | "video";
  width?: number;
  height?: number;
  mimeType?: string;
  mediaGroupId?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface Collections {
  comments: Comment;
  comment_likes: CommentLike;
  telegram_comments: TelegramComment;
  telegram_comment_likes: TelegramCommentLike;
  post_likes: PostLikes;
  post_views: PostViews;
  daily_views: DailyViews;
  telegram_media: TelegramMedia;
}

export async function closeConnection(): Promise<void> {
  if (client) {
    await client.close();
    client = null;
    db = undefined;
  }
}

process.on("SIGINT", async () => {
  await closeConnection();
  process.exit(0);
});

process.on("SIGTERM", async () => {
  await closeConnection();
  process.exit(0);
});
