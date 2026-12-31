import { type CollectionEntry, getCollection } from "astro:content";
import { formatWordCount } from "@/lib/readingMetrics";

export interface SidebarBlogData {
  latestPosts: CollectionEntry<"blog">[];
  stats: {
    articles: number;
    words: string;
  };
}

let cachedPromise: Promise<SidebarBlogData> | null = null;

function countWords(text: string): number {
  const cleaned = text
    .replace(/[\u3000-\u303F\uFF00-\uFFEF]/g, "")
    .replace(/[`*~_#+\-![\]{}()>|]/g, "");
  const cjkChars = cleaned.match(/[\u4e00-\u9fa5]/g)?.length || 0;
  const otherWords =
    cleaned.replace(/[\u4e00-\u9fa5]/g, " ").match(/\b\w+\b/g)?.length || 0;
  return cjkChars + otherWords;
}

export function getSidebarBlogData(): Promise<SidebarBlogData> {
  if (!cachedPromise) {
    cachedPromise = (async () => {
      const allPosts = await getCollection(
        "blog",
        ({ data }: CollectionEntry<"blog">) => data.draft !== true,
      );

      const latestPosts = [...allPosts]
        .sort(
          (a, b) =>
            new Date(b.data.pubDate).getTime() -
            new Date(a.data.pubDate).getTime(),
        )
        .slice(0, 5);

      const totalWords = allPosts.reduce(
        (acc: number, post: CollectionEntry<"blog">) =>
          acc + countWords(post.body),
        0,
      );

      return {
        latestPosts,
        stats: {
          articles: allPosts.length,
          words: formatWordCount(totalWords),
        },
      };
    })().catch((err) => {
      cachedPromise = null;
      throw err;
    });
  }

  return cachedPromise;
}
