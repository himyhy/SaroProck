// src/components/comments/CommentForm.tsx
import type React from "react";
import { useEffect, useRef, useState } from "react";
import { useUser } from "@/hooks/useUser";

interface Props {
  identifier: string;
  commentType: "telegram" | "blog";
  onCommentAdded: () => void;
  parentId?: string;
  displayMode?: "full" | "compact";
  loading?: boolean;
  isReply?: boolean;
  onCancelReply?: () => void;
}

const CUTE_REACTIONS = [
  "☘️",
  "✨",
  "🌸",
  "🍵",
  "🐾",
  "🫶",
  "💡",
  "🎉",
  "🌿",
  "☁️",
  "🍬",
  "🧸",
  "(｡･ω･｡)",
  "(๑•̀ㅂ•́)و✧",
  "( ´ ▽ ` )ﾉ",
  "(つ✧ω✧)つ",
  "(●'◡'●)",
  "ヾ(≧▽≦*)o",
];

const CommentForm: React.FC<Props> = ({
  identifier,
  commentType,
  parentId,
  onCommentAdded,
  displayMode = "full",
  loading = false,
  isReply = false,
  onCancelReply,
}) => {
  const { user, isLoggedIn, logout, isLoading: isUserLoading } = useUser();
  const [content, setContent] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [showStickers, setShowStickers] = useState(false);
  const [redirectHref, setRedirectHref] = useState("/login");
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setRedirectHref(
        `/login?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`,
      );
    }
  }, []);

  const insertReaction = (token: string) => {
    const el = textareaRef.current;
    if (!el) {
      setContent((prev) => `${prev}${token}`);
      return;
    }

    const start = el.selectionStart ?? content.length;
    const end = el.selectionEnd ?? content.length;
    const next = `${content.slice(0, start)}${token}${content.slice(end)}`;
    setContent(next);
    requestAnimationFrame(() => {
      el.focus();
      const caret = start + token.length;
      el.setSelectionRange(caret, caret);
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isLoggedIn || !user || content.trim() === "") return;
    setSubmitting(true);

    try {
      const response = await fetch("/api/comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier,
          commentType,
          content,
          parentId,
          // 如果是访客(非管理员)，则传递用户信息
          // 如果是管理员，后端会通过 cookie 识别，这里 userInfo 为 null
          userInfo: user.isAdmin ? null : user,
        }),
      });

      const result = await response.json();

      if (response.ok && result.success) {
        onCommentAdded();
        setContent("");
        setShowStickers(false);
        if (isReply && onCancelReply) {
          onCancelReply();
        }
      } else {
        console.error("Error submitting comment:", result.message);
      }
    } catch (error) {
      console.error("Network error submitting comment:", error);
    } finally {
      setSubmitting(false);
    }
  };

  // 在用户信息加载时，显示加载状态
  if (isUserLoading) {
    return null;
  }

  const stickerDrawer = showStickers ? (
    <div className="comment-sticker-tray flex flex-wrap gap-1.5 rounded-2xl p-2.5">
      {CUTE_REACTIONS.map((item) => (
        <button
          key={item}
          type="button"
          className="comment-sticker-chip rounded-xl px-2.5 py-1 text-xs sm:text-sm transition-transform duration-150 hover:scale-105 cursor-pointer"
          onClick={() => insertReaction(item)}
        >
          {item}
        </button>
      ))}
    </div>
  ) : null;

  if (isReply) {
    return (
      <form onSubmit={handleSubmit} className="reply-form space-y-2.5">
        <textarea
          ref={textareaRef}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          className="comment-warm-input textarea rounded-2xl h-20 w-full text-sm px-3.5 py-2.5"
          required
          minLength={2}
          placeholder="写下你的温柔回复..."
        />
        {stickerDrawer}
        <div className="flex justify-between items-center gap-2">
          <button
            type="button"
            onClick={() => setShowStickers((prev) => !prev)}
            className="btn btn-ghost btn-xs rounded-full gap-1 text-base-content/70"
            aria-expanded={showStickers}
          >
            <i className="ri-emotion-happy-line text-sm text-primary" />
            <span>小表情</span>
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onCancelReply}
              className="btn btn-ghost btn-sm rounded-full"
            >
              <i className="ri-close-line" />
              取消
            </button>
            <button
              type="submit"
              className="btn btn-primary btn-sm rounded-full px-4 gap-1"
              disabled={submitting}
            >
              {submitting ? (
                <>
                  <span className="loading loading-spinner loading-xs" />
                  发送中...
                </>
              ) : (
                <>
                  <i className="ri-send-plane-2-line" />
                  回复
                </>
              )}
            </button>
          </div>
        </div>
      </form>
    );
  }

  if (isLoggedIn && user) {
    // 根据不同的 displayMode 返回不同的表单
    if (displayMode === "compact") {
      return (
        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <input
            type="text"
            placeholder="留下你的想法..."
            className="comment-warm-input input input-sm w-full rounded-full px-3.5 text-xs"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            required
          />
          <button
            type="submit"
            className="btn btn-primary btn-sm btn-circle shrink-0"
            disabled={submitting || loading}
            aria-label="发送评论"
          >
            {loading || submitting ? (
              <span className="loading loading-spinner loading-xs" />
            ) : (
              <i className="ri-send-plane-2-line" />
            )}
          </button>
          <div className="avatar w-8 h-8 shrink-0">
            <div className="rounded-full">
              <img src={user.avatar} alt={user.nickname} />
            </div>
          </div>
        </form>
      );
    }

    return (
      <div className="loggedIn-form">
        <div className="flex items-center gap-3 mb-4">
          <div className="avatar w-10 h-10">
            <div className="rounded-full ring-2 ring-[var(--mint-line)] ring-offset-1 ring-offset-[var(--color-base-100)]">
              <img src={user.avatar} alt={user.nickname} />
            </div>
          </div>
          <div className="flex-grow min-w-0">
            <p className="font-semibold text-sm flex items-center gap-2 truncate">
              <span>{user.nickname}</span>
              {user.isAdmin && (
                <span className="badge badge-primary badge-xs">博主</span>
              )}
            </p>
            <p className="text-xs text-base-content/55 truncate">
              {user.email}
            </p>
          </div>
          <button
            type="button"
            onClick={logout}
            className="btn btn-ghost btn-xs sm:btn-sm rounded-full text-base-content/65"
          >
            <i className="ri-logout-circle-line" />
            登出
          </button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-3">
          <textarea
            ref={textareaRef}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            className="comment-warm-input textarea rounded-2xl h-28 w-full px-4 py-3 text-sm leading-relaxed"
            required
            minLength={2}
            placeholder="写点什么吧，支持 Markdown 语法..."
          />
          {stickerDrawer}
          <div className="flex flex-wrap justify-between items-center gap-2 pt-1">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowStickers((prev) => !prev)}
                className={`btn btn-xs sm:btn-sm rounded-full gap-1.5 border ${
                  showStickers
                    ? "bg-[var(--mint-soft)] border-[var(--mint)] text-[var(--color-primary)]"
                    : "btn-ghost border-transparent text-base-content/70"
                }`}
                aria-expanded={showStickers}
              >
                <i className="ri-emotion-happy-line text-base text-primary" />
                <span>HY 的小表情</span>
              </button>
              <span className="text-xs text-base-content/45 hidden sm:inline">
                支持 Markdown
              </span>
            </div>
            <button
              type="submit"
              className="btn btn-primary btn-sm rounded-full px-5 gap-1.5"
              disabled={submitting || loading}
            >
              {submitting ? (
                <>
                  <span className="loading loading-spinner loading-xs" />
                  发送中...
                </>
              ) : (
                <>
                  <i className="ri-send-plane-2-line" />
                  发表评论
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    );
  }

  // 未登录状态
  return (
    <div className="loggedOut-form flex flex-col items-center justify-center text-center py-6 px-4 space-y-4">
      <div className="w-11 h-11 rounded-2xl bg-[var(--mint-soft)] border border-[var(--mint-line)] flex items-center justify-center text-[var(--color-primary)]">
        <i className="ri-chat-smile-3-line text-xl" aria-hidden="true" />
      </div>
      <div className="space-y-1">
        <p className="font-note text-base text-base-content/85 text-balance">
          为了更好地交流，请先留下你的足迹
        </p>
        <p className="text-xs text-base-content/55">
          只需填写昵称与邮箱，即可在文章和留言板互动
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
        <a
          href={redirectHref}
          className="comment-login-pill inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-sm font-semibold transition-all duration-200 hover:-translate-y-0.5"
        >
          <i className="ri-user-smile-line text-base" aria-hidden="true" />
          <span>登录以发表评论</span>
        </a>
      </div>
    </div>
  );
};

export default CommentForm;
