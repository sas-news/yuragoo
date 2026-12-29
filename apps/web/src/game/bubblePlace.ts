// Where a speech bubble goes. The bubble hugs its speaker's seat, by
// preference on the inward side, and takes the cheapest spot around the
// chip that keeps every seat, every other bubble, the corner chrome and the
// creature's face readable. Pure px math in the arena's own coordinates.
import { ARENA_MARGIN, boxAt, clamp, growRect, type Pt, type Rect, type Size } from "./bubblePath";

export interface BubbleObstacles {
  readonly seats: readonly Rect[]; // the other players' icons and names
  readonly bubbles: readonly Rect[]; // bubbles already up — they never move
  readonly chrome: readonly Rect[]; // turn line, scenario, feed, status
  readonly face: Rect; // the creature's expression carries the game
}

// An overlapped older bubble leaves early (BubbleView), so covering one is
// cheaper than covering a seat or the chrome, which stay.
// Room between chip and bubble: REST is the look we want (the tail spans
// most of it); the others tuck in or step back when the arena is crowded.
const REST = 26;
const GAPS = [REST, 12, 44, 70, 104] as const;
const ANGLE_STEPS = 32;

const COST = {
  own: 60,
  seat: 30,
  bubble: 10,
  chrome: 20,
  face: 5,
  outward: 2,
  gap: 0.015,
} as const;

export const overlapArea = (a: Rect, b: Rect): number =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

// Touching at all is already wrong, so any overlap pays a floor on top of
// the share of the bubble it hides.
const hit = (box: Rect, rects: readonly Rect[], pad: number): number => {
  let sum = 0;
  for (const r of rects) {
    const area = overlapArea(box, growRect(r, pad));
    if (area > 0) sum += 0.35 + area / (box.w * box.h);
  }
  return sum;
};

// Center of the bubble along (ux, uy) from the chip, `gap` px clear of it.
const beside = (chip: Rect, size: Size, ux: number, uy: number, gap: number): Pt => {
  const hx = (chip.w + size.w) / 2 + gap;
  const hy = (chip.h + size.h) / 2 + gap;
  const reach = Math.min(
    Math.abs(ux) > 0.001 ? hx / Math.abs(ux) : Number.POSITIVE_INFINITY,
    Math.abs(uy) > 0.001 ? hy / Math.abs(uy) : Number.POSITIVE_INFINITY,
  );
  return { x: chip.x + chip.w / 2 + ux * reach, y: chip.y + chip.h / 2 + uy * reach };
};

export const placeBubble = (
  chip: Rect,
  size: Size,
  arena: Size,
  obstacles: BubbleObstacles,
): Pt => {
  const inward = Math.atan2(
    arena.h / 2 - (chip.y + chip.h / 2),
    arena.w / 2 - (chip.x + chip.w / 2),
  );
  let best: Pt = { x: arena.w / 2, y: arena.h / 2 };
  let bestCost = Number.POSITIVE_INFINITY;
  for (const gap of GAPS) {
    for (let i = 0; i < ANGLE_STEPS; i += 1) {
      const turn = (i * 2 * Math.PI) / ANGLE_STEPS;
      const want = beside(chip, size, Math.cos(inward + turn), Math.sin(inward + turn), gap);
      const at = {
        x: clamp(want.x, size.w / 2 + ARENA_MARGIN, arena.w - size.w / 2 - ARENA_MARGIN),
        y: clamp(want.y, size.h / 2 + ARENA_MARGIN, arena.h - size.h / 2 - ARENA_MARGIN),
      };
      const box = boxAt(at, size);
      const cost =
        COST.own * hit(box, [chip], 4) +
        COST.seat * hit(box, obstacles.seats, 6) +
        COST.bubble * hit(box, obstacles.bubbles, 8) +
        COST.chrome * hit(box, obstacles.chrome, 4) +
        COST.face * hit(box, [obstacles.face], 0) +
        (COST.outward * (1 - Math.cos(turn))) / 2 +
        COST.gap * Math.abs(gap - REST);
      if (cost < bestCost - 1e-9) {
        bestCost = cost;
        best = at;
      }
    }
  }
  return best;
};
