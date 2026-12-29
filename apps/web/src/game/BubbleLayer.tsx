// Speech-bubble overlay for the party table: each fresh post pops one
// readable bubble beside its poster's seat (placement and drawing live in
// BubbleView / bubblePlace). Lifecycle: pop-in ~380ms, hold ~4.5s, pop-out
// ~320ms, then unmount. A `seen` set keeps replayed state from respawning;
// a new post from the same player replaces their bubble, and a bubble that
// would have to be covered leaves early instead.
// Reduced motion: same anchor, fade only.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Player, PostedInput } from "@yuragoo/game-core";
import type { Rect } from "./bubblePath";
import styles from "./BubbleLayer.module.css";
import { type Bubble, BubbleView } from "./BubbleView";

export interface BubbleLayerProps {
  readonly posts: readonly PostedInput[];
  readonly roster: readonly Player[];
}

const MAX_GRAPHEMES = 80;

const segmenter =
  typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter("ja", { granularity: "grapheme" })
    : null;

// Grapheme-aware truncation: never splits a cluster (か+゙, emoji, …).
const truncate = (text: string): string => {
  const parts =
    segmenter === null ? Array.from(text) : Array.from(segmenter.segment(text), (s) => s.segment);
  return parts.length > MAX_GRAPHEMES ? `${parts.slice(0, MAX_GRAPHEMES - 1).join("")}…` : text;
};

const reducedMotionQuery = "(prefers-reduced-motion: reduce)";

export function BubbleLayer({ posts, roster }: BubbleLayerProps) {
  const seenRef = useRef<Set<string>>(new Set());
  const [placed] = useState(() => new Map<string, Rect>());
  const [bubbles, setBubbles] = useState<readonly Bubble[]>([]);
  const [reduced, setReduced] = useState(() => window.matchMedia(reducedMotionQuery).matches);

  useEffect(() => {
    const media = window.matchMedia(reducedMotionQuery);
    const onChange = () => setReduced(media.matches);
    onChange();
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    const fresh = posts.filter((post) => !seenRef.current.has(post.postId));
    if (fresh.length === 0) return;
    for (const post of fresh) seenRef.current.add(post.postId);
    const spawned: Bubble[] = fresh.map((post) => ({
      postId: post.postId,
      playerId: post.playerId,
      slot: roster.find((p) => p.id === post.playerId)?.slot ?? -1,
      text: truncate(post.text),
    }));
    // A new post from the same player replaces their bubble outright.
    const latest = new Map(spawned.map((b) => [b.playerId, b]));
    setBubbles((prev) => [...prev.filter((b) => !latest.has(b.playerId)), ...latest.values()]);
  }, [posts, roster]);

  const onDone = useCallback((postId: string): void => {
    setBubbles((prev) => prev.filter((b) => b.postId !== postId));
  }, []);

  return (
    <div className={styles.layer} aria-hidden="true">
      {bubbles.map((bubble) => (
        <BubbleView
          key={bubble.postId}
          bubble={bubble}
          reduced={reduced}
          placed={placed}
          onDone={onDone}
        />
      ))}
    </div>
  );
}
