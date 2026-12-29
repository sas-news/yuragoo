// One speech bubble: measures itself, asks bubblePlace for the free spot
// around its speaker's seat and draws the silhouette — a chamfered rect +
// tail spike as ONE stroked SVG path, so every edge gets the same outline.
// It never travels once placed.
import { type CSSProperties, useLayoutEffect, useRef, useState } from "react";
import type { PlayerId } from "@yuragoo/game-core";
import {
  BUBBLE_CUT,
  boxAt,
  chamferedBubblePath,
  type Rect,
  spikePath,
  tailFor,
} from "./bubblePath";
import { overlapArea, placeBubble } from "./bubblePlace";
import styles from "./BubbleLayer.module.css";
import { slotColor } from "./slots";

export interface Bubble {
  readonly postId: string;
  readonly playerId: PlayerId;
  readonly slot: number;
  readonly text: string;
}

interface Placement {
  readonly cx: number; // bubble center, layer px
  readonly cy: number;
  readonly w: number; // measured box
  readonly h: number;
  readonly frame: string; // union path: chamfered rect + tail spike
  readonly spike: string; // slot-colored tail triangle ("" when no tail)
  readonly deg: number; // tail direction, screen deg (0 = +x, 90 = +y)
}

export interface BubbleViewProps {
  readonly bubble: Bubble;
  readonly reduced: boolean;
  // Boxes of every bubble currently up, shared by the layer.
  readonly placed: Map<string, Rect>;
  readonly onDone: (postId: string) => void;
}

const union = (rects: readonly Rect[]): Rect | null => {
  if (rects.length === 0) return null;
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  return {
    x,
    y,
    w: Math.max(...rects.map((r) => r.x + r.w)) - x,
    h: Math.max(...rects.map((r) => r.y + r.h)) - y,
  };
};

// What the bubble must keep readable, read off the real layout: anything in
// the arena tagged data-avoid ("chrome", or "seat" with its data-player).
const readArena = (layer: HTMLElement) => {
  const origin = layer.getBoundingClientRect();
  const seats: { player: string; rect: Rect }[] = [];
  const chrome: Rect[] = [];
  for (const el of layer.parentElement?.querySelectorAll<HTMLElement>("[data-avoid]") ?? []) {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    const rect = { x: r.x - origin.x, y: r.y - origin.y, w: r.width, h: r.height };
    if (el.dataset.avoid === "seat") seats.push({ player: el.dataset.player ?? "", rect });
    else chrome.push(rect);
  }
  return { w: origin.width, h: origin.height, seats, chrome };
};

export function BubbleView({ bubble, reduced, placed, onDone }: BubbleViewProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [place, setPlace] = useState<Placement | null>(null);
  const { postId, playerId } = bubble;

  useLayoutEffect(() => {
    const el = ref.current;
    const layer = el?.parentElement;
    if (el === null || layer === null || layer === undefined) return;
    let size = "";
    const measure = (): void => {
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      // Only a real reflow (late font) may re-place it: bubbles never move.
      if (w < 2 || h < 2 || size === `${w}x${h}`) return;
      size = `${w}x${h}`;
      const arena = readArena(layer);
      const mid = { x: arena.w / 2, y: arena.h / 2 };
      const chip =
        union(arena.seats.filter((s) => s.player === playerId).map((s) => s.rect)) ??
        boxAt({ x: mid.x, y: arena.h * 0.78 }, { w: 1, h: 1 });
      const near = Math.min(arena.w, arena.h);
      const center = placeBubble(chip, { w, h }, arena, {
        seats: arena.seats.filter((s) => s.player !== playerId).map((s) => s.rect),
        bubbles: [...placed].filter(([id]) => id !== postId).map(([, rect]) => rect),
        chrome: arena.chrome,
        face: boxAt(mid, { w: near * 0.3, h: near * 0.2 }),
      });
      const box = boxAt(center, { w, h });
      placed.set(postId, box);
      // No free spot left (small screens): the newest words win.
      for (const [id, other] of [...placed]) {
        if (id !== postId && overlapArea(box, other) > 0) onDone(id);
      }
      const seatLocal = { x: chip.x + chip.w / 2 - box.x, y: chip.y + chip.h / 2 - box.y };
      const chipLocal = { ...chip, x: chip.x - box.x, y: chip.y - box.y };
      const tail = tailFor(seatLocal, { w, h }, chipLocal);
      setPlace({
        cx: center.x,
        cy: center.y,
        w,
        h,
        frame: chamferedBubblePath(w, h, BUBBLE_CUT, tail),
        spike: tail === null ? "" : spikePath(tail, { w, h }),
        deg: tail?.deg ?? 0,
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => {
      observer.disconnect();
      placed.delete(postId);
    };
  }, [postId, playerId, placed, onDone]);

  const style = {
    left: `${place?.cx ?? 0}px`,
    top: `${place?.cy ?? 0}px`,
    visibility: place === null ? "hidden" : "visible",
    "--bubble-color": slotColor(bubble.slot),
  } as CSSProperties;

  return (
    <div
      ref={ref}
      className={styles.bubble}
      style={style}
      data-testid={`bubble-${postId}`}
      data-slot={bubble.slot}
      data-tail-angle={place === null ? undefined : Math.round(place.deg)}
      data-motion={reduced ? "reduced" : "pop"}
      onAnimationEnd={() => onDone(postId)}
    >
      {place === null ? null : (
        <svg
          className={styles.frame}
          viewBox={`0 0 ${place.w} ${place.h}`}
          preserveAspectRatio="none"
          aria-hidden="true"
          data-testid="bubble-frame"
        >
          <path className={styles.shadow} d={place.frame} transform="translate(4 5)" />
          <path className={styles.body} d={place.frame} />
          {place.spike === "" ? null : (
            <path className={styles.tailFill} data-testid="bubble-tail" d={place.spike} />
          )}
          <path className={styles.outline} data-testid="bubble-outline" d={place.frame} />
        </svg>
      )}
      <span className={styles.text}>{bubble.text}</span>
    </div>
  );
}
