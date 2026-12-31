import confetti from "canvas-confetti";
// src/components/blog/LikeButton.tsx
import type React from "react";
import { useEffect, useRef, useState } from "react";

interface Props {
  postId: string;
}

const BlogLikeButton: React.FC<Props> = ({ postId }) => {
  const [likeCount, setLikeCount] = useState<number>(0);
  const [hasLiked, setHasLiked] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isClicked, setIsClicked] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const storageKey = "liked_blog_posts"; // 使用独立的 key

  useEffect(() => {
    let isMounted = true;
    const fetchInitialState = async () => {
      try {
        const response = await fetch(`/api/like?postId=${postId}`);
        if (!response.ok) throw new Error("Failed to fetch");
        const data = await response.json();
        if (isMounted) {
          setLikeCount(data.likeCount);
          // 是否点赞改为前端根据 localStorage 决定，这里只关心总数
          const likedPosts = JSON.parse(
            localStorage.getItem(storageKey) || "[]",
          );
          if (Array.isArray(likedPosts) && likedPosts.includes(postId))
            setHasLiked(true);
        }
      } catch (error) {
        console.error(`Failed to fetch likes for post ${postId}:`, error);
        const likedPosts = JSON.parse(localStorage.getItem(storageKey) || "[]");
        if (
          isMounted &&
          Array.isArray(likedPosts) &&
          likedPosts.includes(postId)
        )
          setHasLiked(true);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    fetchInitialState();

    return () => {
      isMounted = false;
    };
  }, [postId]);

  const handleClick = async () => {
    if (isSubmitting || isLoading) return;

    setIsSubmitting(true);
    const newLikedState = !hasLiked;
    setHasLiked(newLikedState);
    setLikeCount((prev) => (newLikedState ? prev + 1 : Math.max(0, prev - 1)));

    if (newLikedState) {
      setIsClicked(true);
      setTimeout(() => setIsClicked(false), 400);
      if (buttonRef.current) {
        const rect = buttonRef.current.getBoundingClientRect();
        const x = (rect.left + rect.right) / 2 / window.innerWidth;
        const y = (rect.top + rect.bottom) / 2 / window.innerHeight;
        confetti({
          particleCount: 80,
          spread: 70,
          origin: { x, y },
          colors: ["#82d2b8", "#fb7185", "#fda4af", "#fde68a"],
        });
      }
    }

    const likedPosts = new Set<string>(
      JSON.parse(localStorage.getItem(storageKey) || "[]"),
    );
    if (newLikedState) likedPosts.add(postId);
    else likedPosts.delete(postId);
    localStorage.setItem(storageKey, JSON.stringify(Array.from(likedPosts)));

    try {
      const response = await fetch("/api/like", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ postId, delta: newLikedState ? 1 : -1 }),
      });
      if (!response.ok) throw new Error("API request failed");
      const data = await response.json();
      if (data.success) setLikeCount(data.likeCount);
    } catch (error) {
      console.error("Failed to submit like:", error);
      setHasLiked(!newLikedState);
      setLikeCount((prev) => (newLikedState ? prev - 1 : prev + 1));
    } finally {
      setIsSubmitting(false);
    }
  };

  const buttonStateClasses = hasLiked
    ? "like-pill-btn is-liked"
    : "like-pill-btn";

  const formatLargeCount = (count: number) => {
    if (count < 1000) return count.toString();
    const k = count / 1000;
    if (k < 10) return `${k.toFixed(1)}k`;
    return `${Math.floor(k)}k`;
  };
  if (isLoading) return <div className="skeleton w-36 h-12 rounded-full" />;

  return (
    <button
      type="button"
      ref={buttonRef}
      className={`inline-flex items-center justify-center gap-2.5 rounded-full px-7 py-3 text-sm sm:text-base font-semibold cursor-pointer select-none transition-all duration-300 ease-out hover:-translate-y-0.5 active:scale-95 focus:outline-none ${buttonStateClasses} ${
        isClicked ? "animate-like-pulse" : ""
      }`}
      onClick={handleClick}
      disabled={isSubmitting}
      aria-label={hasLiked ? "取消点赞" : "喜欢这篇文章"}
      aria-pressed={hasLiked}
    >
      <i
        className={`${hasLiked ? "ri-heart-3-fill" : "ri-heart-3-line"} text-xl transition-transform duration-200`}
        aria-hidden="true"
      />
      <span>{hasLiked ? "已喜欢" : "喜欢"}</span>
      {likeCount > 0 && (
        <span className="like-pill-count font-round tabular-nums text-xs sm:text-sm px-2 py-0.5 rounded-full">
          {formatLargeCount(likeCount)}
        </span>
      )}
    </button>
  );
};

export default BlogLikeButton;
