// src/components/comments/CommentsWrapper.tsx
import type React from "react";
import { lazy, Suspense, useCallback, useEffect, useState } from "react";

const CommentForm = lazy(() => import("./CommentForm"));
const CommentList = lazy(() => import("./CommentList"));

export interface CommentData {
  id: string;
  nickname: string;
  email: string;
  website?: string;
  content: string;
  createdAt: Date;
  avatar: string;
  likes: number;
  isLiked: boolean;
  parentId?: string;
  level: number;
  children: CommentData[]; // 用于构建树形结构
  commentType: "blog" | "telegram";
  identifier: string;
  isAdmin?: boolean;
}

interface Props {
  identifier: string;
  commentType: "telegram" | "blog";
  displayMode?: "full" | "compact" | "guestbook";
}

const getDeviceId = (): string => {
  const key = "comment_device_id";
  let deviceId = localStorage.getItem(key);
  if (!deviceId) {
    deviceId = crypto.randomUUID();
    localStorage.setItem(key, deviceId);
  }
  return deviceId;
};

const CommentsWrapper: React.FC<Props> = ({
  identifier,
  commentType,
  displayMode = "full",
}) => {
  const [comments, setComments] = useState<CommentData[]>([]);
  const [loading, setLoading] = useState(true);
  const [deviceId, setDeviceId] = useState<string | null>(null);

  useEffect(() => {
    setDeviceId(getDeviceId());
  }, []);

  const fetchComments = useCallback(async () => {
    if (!deviceId) return;
    setLoading(true);
    try {
      const url = `/api/comments?identifier=${encodeURIComponent(identifier)}&commentType=${commentType}&deviceId=${deviceId}`;
      const response = await fetch(url);
      if (!response.ok) throw new Error("Failed to fetch comments");

      const results = await response.json();
      const commentMap = new Map<string, CommentData>();

      results.forEach(
        (
          c: CommentData & {
            objectId?: string;
            parent?: { objectId?: string };
          },
        ) => {
          const commentId = c.id || c.objectId || "";
          if (!commentId) return;

          commentMap.set(commentId, {
            ...c,
            id: commentId,
            createdAt: new Date(c.createdAt),
            likes: c.likes || 0,
            isLiked: c.isLiked || false,
            parentId: c.parent?.objectId || c.parentId,
            children: [],
            level: 0,
            commentType,
            identifier,
          });
        },
      );

      const rootComments: CommentData[] = [];
      commentMap.forEach((comment) => {
        if (comment.parentId && commentMap.has(comment.parentId)) {
          commentMap.get(comment.parentId)?.children.push(comment);
        } else {
          rootComments.push(comment);
        }
      });

      // 递归为子评论排序
      const sortChildren = (nodes: CommentData[]) => {
        nodes.forEach((node) => {
          if (node.children.length > 0) {
            node.children.sort(
              (a, b) => a.createdAt.getTime() - b.createdAt.getTime(),
            );
            sortChildren(node.children);
          }
        });
      };
      sortChildren(rootComments);

      // 如果是 guestbook 模式，我们直接使用树形结构的顶层评论
      if (displayMode === "guestbook") {
        rootComments.sort(
          (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
        );
        setComments(rootComments);
      } else {
        // 其他模式下，扁平化处理
        const flattenedComments: CommentData[] = [];
        const flatten = (comment: CommentData, level: number) => {
          const { children, ...rest } = comment;
          flattenedComments.push({ ...rest, level } as CommentData);
          for (const child of children) {
            flatten(child, level + 1);
          }
        };
        const sortedComments = [...rootComments].sort(
          (a, b) => a.createdAt.getTime() - b.createdAt.getTime(),
        );
        for (const comment of sortedComments) {
          flatten(comment, 0);
        }
        setComments(flattenedComments);
      }
    } catch (error) {
      console.error("Error fetching comments:", error);
    } finally {
      setLoading(false);
    }
  }, [identifier, commentType, deviceId, displayMode]);

  useEffect(() => {
    if (deviceId) {
      fetchComments();
    }
  }, [deviceId, fetchComments]);

  const handleCommentAdded = useCallback(() => {
    setTimeout(() => {
      fetchComments();
    }, 500);
  }, [fetchComments]);

  const handleLike = useCallback(
    async (commentId: string) => {
      if (!deviceId) return;

      // 乐观更新 UI
      const updateLikesRecursively = (nodes: CommentData[]): CommentData[] => {
        return nodes.map((node) => {
          if (node.id === commentId) {
            const isLiked = !node.isLiked;
            const likes = node.likes + (isLiked ? 1 : -1);
            return { ...node, isLiked, likes };
          }
          if (node.children && node.children.length > 0) {
            return { ...node, children: updateLikesRecursively(node.children) };
          }
          return node;
        });
      };
      setComments((prevComments) => updateLikesRecursively(prevComments));

      try {
        const response = await fetch("/api/comments/like", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ commentId, commentType, deviceId }),
        });
        if (!response.ok) throw new Error("Like operation failed");
        // 可选: 用后端返回的数据再次更新，确保数据同步
        // const result = await response.json();
        // fetchComments(); // 或者直接重新获取
      } catch (error) {
        console.error("Error liking comment:", error);
        fetchComments(); // 如果失败，则回滚
      }
    },
    [deviceId, commentType, fetchComments],
  );

  if (displayMode === "guestbook") {
    return (
      <div className="not-prose">
        <div className="text-center mb-10">
          <button
            type="button"
            className="btn btn-primary rounded-full px-7 shadow-[var(--card-shadow)] transition-transform duration-200 hover:-translate-y-0.5 gap-2"
            onClick={() => {
              const dialog = document.getElementById(
                "guestbook_modal",
              ) as HTMLDialogElement | null;
              if (dialog && typeof dialog.showModal === "function") {
                dialog.showModal();
              }
            }}
          >
            <i className="ri-quill-pen-line" />
            在留言板上留下我的卡片
          </button>
        </div>

        <dialog
          id="guestbook_modal"
          className="modal modal-bottom sm:modal-middle"
        >
          <div className="modal-box rounded-t-2xl sm:rounded-2xl">
            <form method="dialog">
              <button
                type="submit"
                className="btn btn-sm btn-circle btn-ghost absolute right-2 top-2"
                aria-label="关闭弹窗"
              >
                ✕
              </button>
            </form>
            <h3 className="font-bold text-lg mb-4">创建新留言</h3>
            <Suspense fallback={null}>
              <CommentForm
                identifier={identifier}
                commentType={commentType}
                onCommentAdded={() => {
                  handleCommentAdded();
                  const modal = document.getElementById(
                    "guestbook_modal",
                  ) as HTMLDialogElement | null;
                  if (modal) modal.close();
                }}
                displayMode="full"
              />
            </Suspense>
          </div>
          <form method="dialog" className="modal-backdrop">
            <button type="submit">close</button>
          </form>
        </dialog>

        <Suspense fallback={null}>
          <CommentList
            comments={comments}
            onLike={handleLike}
            onCommentAdded={handleCommentAdded}
            displayMode="guestbook"
            isLoading={loading}
          />
        </Suspense>
      </div>
    );
  }

  // --- 默认和紧凑模式 UI ---
  if (displayMode === "full") {
    return (
      <div className="not-prose">
        <div className="comment-stationery-box relative mt-6 rounded-[1.5rem] p-5 sm:p-7 pt-8 sm:pt-9">
          <div className="comment-protruding-tab inline-flex items-center gap-2 rounded-full px-4 py-1 text-xs sm:text-sm font-semibold">
            <span className="mint-stripe-mark" aria-hidden="true" />
            <span>发表评论</span>
            <span className="opacity-55 font-round text-[11px] hidden sm:inline">
              · Leave a Comment
            </span>
          </div>

          <Suspense fallback={null}>
            <CommentForm
              identifier={identifier}
              commentType={commentType}
              onCommentAdded={handleCommentAdded}
              displayMode={displayMode}
              loading={loading}
            />
          </Suspense>
        </div>

        <Suspense fallback={null}>
          <CommentList
            comments={comments}
            onLike={handleLike}
            onCommentAdded={handleCommentAdded}
            displayMode={displayMode}
            isLoading={loading}
          />
        </Suspense>

        <div className="mt-6 text-xs text-base-content/50 text-right">
          本评论区由{" "}
          <a
            href="https://github.com/EveSunMaple"
            className="text-primary hover:underline"
            target="_blank"
            rel="noopener noreferrer"
          >
            EveSunMaple
          </a>{" "}
          自主开发
        </div>
      </div>
    );
  }

  return (
    <div className="not-prose">
      <Suspense fallback={null}>
        <CommentForm
          identifier={identifier}
          commentType={commentType}
          onCommentAdded={handleCommentAdded}
          displayMode={displayMode}
          loading={loading}
        />
      </Suspense>
      <Suspense fallback={null}>
        <CommentList
          comments={comments}
          onLike={handleLike}
          onCommentAdded={handleCommentAdded}
          displayMode={displayMode}
          isLoading={loading}
        />
      </Suspense>
    </div>
  );
};

export default CommentsWrapper;
