// Attractor-anchored seat geometry. A player's seat IS the attractor marker
// the creature pulls toward — 真ん中の生命体が引っ張られる先 — so the chip is
// planted on that post: ~48px outward along the radial direction, then
// clamped so the whole chip stays inside the arena and clear of the dock.
// Positions are px relative to the arena box (the stage canvas fills it, so
// canvas px == arena px).
import { useCallback, useEffect, useState } from "react";
import type { CreatureRuntime } from "@yuragoo/creature";

export interface SeatPoint {
  readonly x: number;
  readonly y: number;
}

export interface ArenaSize {
  readonly w: number;
  readonly h: number;
}

export type SeatMap = Readonly<Record<string, SeatPoint>>;

// The anchored point is the AVATAR's center — the icon sits exactly on the
// attractor post (Discord-style: icon at the seat, name centered under it).
const OUTWARD_PX = 0;
// The chip (turn wedge + 64px icon + name pill + goal) measures up to
// ~112x160px around the anchor.
const EDGE_PX = 10;
const HALF_CHIP_Y = 80;

// Narrow arenas get a taller top margin so the top seat never lands under
// the HUD/scenario strip (the strip lives at top-left ~y54-83).
const NARROW_W = 640;
const NARROW_TOP_PX = 92;
// PIP-tier arenas (Discord's pop-out, ~<=460px wide OR ~<=480px tall):
// chips shrink to a 40px icon + a slimmer name pill — keep this aligned
// with the matching @media tier in PlayerSeats.module.css.
const TINY_W = 460;
const TINY_H = 480;
const TINY_TOP_PX = 64;
const HALF_ICON_X_TINY = 20;
const HALF_CHIP_Y_TINY = 56;
const STATUS_ROW_PX = 46;
// Icon centers in the short tier: 40px icon + wedge above, name + goal below.
const SHORT_TOP_Y = 46;
const SHORT_BOTTOM_Y = 68;

// Dedicated PIP tier (html[data-pip]): the seat renders as a bare 36px
// icon centered ON the post — no name pill — so the clamp only needs the
// icon and its turn wedge inside the arena, clear of the HUD.
const PIP_ICON_HALF = 18;
const PIP_TOP_PX = 58; // HUD (~32px at top:2) + wedge (~16px) + margin
const PIP_BOTTOM_PX = 28;

// The horizontal clamp keeps only the ICON onscreen (64px wide / 48px on
// narrow arenas) — never the whole chip. A wider clamp drags edge seats
// visibly off their attractor posts toward the center (円とずれる); the
// name pill may clip a few px at the edge instead, which reads better
// than a seat floating off its post.
const HALF_ICON_X = 32;
const HALF_ICON_X_NARROW = 24;

const clamp = (value: number, lo: number, hi: number): number =>
  Math.min(Math.max(value, lo), Math.max(lo, hi));

export const seatAnchor = (
  attractor: SeatPoint,
  center: SeatPoint,
  arena: ArenaSize,
  pip = false,
): SeatPoint => {
  const dx = attractor.x - center.x;
  const dy = attractor.y - center.y;
  const len = Math.hypot(dx, dy);
  // Degenerate case (marker at the exact center): push the chip upward.
  const ux = len > 0.001 ? dx / len : 0;
  const uy = len > 0.001 ? dy / len : -1;
  // Icon-only PIP: the anchor IS the icon center — no chip extents to
  // reserve, just the icon + wedge clear of the HUD and the bottom edge.
  if (pip) {
    return {
      x: clamp(attractor.x + ux * OUTWARD_PX, PIP_ICON_HALF, arena.w - PIP_ICON_HALF),
      y: clamp(attractor.y + uy * OUTWARD_PX, PIP_TOP_PX, arena.h - PIP_BOTTOM_PX),
    };
  }
  const tiny = arena.w < TINY_W || arena.h < TINY_H;
  const topEdge = tiny ? TINY_TOP_PX : arena.w < NARROW_W ? NARROW_TOP_PX : EDGE_PX;
  const halfX = tiny ? HALF_ICON_X_TINY : arena.w < NARROW_W ? HALF_ICON_X_NARROW : HALF_ICON_X;
  const halfChipY = tiny ? HALF_CHIP_Y_TINY : HALF_CHIP_Y;
  // Landscape phones: the HUD sits left of the middle, so the top seat may
  // use the very top — reserving a row there stacked top on bottom seat.
  if (arena.h < TINY_H && arena.w >= NARROW_W) {
    return {
      x: clamp(attractor.x, halfX, arena.w - halfX),
      y: dy < -0.5 * len ? SHORT_TOP_Y : dy > 0.5 * len ? arena.h - SHORT_BOTTOM_Y : attractor.y,
    };
  }
  // Phones in portrait: the status line owns the last row above the dock.
  const bottomEdge = arena.w < NARROW_W ? STATUS_ROW_PX : EDGE_PX;
  return {
    x: clamp(attractor.x + ux * OUTWARD_PX, halfX, arena.w - halfX),
    y: clamp(attractor.y + uy * OUTWARD_PX, topEdge + halfChipY, arena.h - bottomEdge - halfChipY),
  };
};

// Roster slot i rides attractor i: the presentation's attraction samples are
// built in canonical slot order, so attractorCenters[player.slot] is that
// player's post.
export const seatAnchors = (
  roster: readonly { readonly id: string; readonly slot: number }[],
  attractors: readonly SeatPoint[],
  arena: ArenaSize,
  pip = false,
): SeatMap => {
  const center = { x: arena.w / 2, y: arena.h / 2 };
  const map: Record<string, SeatPoint> = {};
  for (const player of roster) {
    const attractor = attractors[player.slot];
    if (attractor !== undefined) map[player.id] = seatAnchor(attractor, center, arena, pip);
  }
  return map;
};

// Live seat anchors for the stage: reads the creature runtime's layout
// summary once it is ready, then re-computes whenever the arena box resizes
// (a second pass on rAF catches Pixi's own relayout, which lands a frame
// after the DOM resize).
export const useSeatAnchors = (
  roster: readonly { readonly id: string; readonly slot: number }[],
  runtime: CreatureRuntime | null,
  arenaRef: { readonly current: HTMLElement | null },
  pip = false,
): SeatMap => {
  const [anchors, setAnchors] = useState<SeatMap>({});

  const recompute = useCallback((): void => {
    const arena = arenaRef.current;
    if (arena === null || runtime === null) return;
    const { width: w, height: h } = arena.getBoundingClientRect();
    const centers = runtime.readLayoutSummary().attractorCenters;
    const next = seatAnchors(roster, centers, { w, h }, pip);
    // Edge clamps may move a seat off the canonical ring: take its post
    // along, so the marker and the pull line always end under the icon.
    runtime.setAttractorPosts(
      centers.map((c, slot) => next[roster.find((p) => p.slot === slot)?.id ?? ""] ?? c),
    );
    setAnchors(next);
  }, [arenaRef, runtime, roster, pip]);

  useEffect(() => {
    recompute();
  }, [recompute]);

  useEffect(() => {
    const arena = arenaRef.current;
    if (arena === null) return;
    const observer = new ResizeObserver(() => {
      recompute();
      requestAnimationFrame(recompute);
    });
    observer.observe(arena);
    return () => observer.disconnect();
  }, [recompute, arenaRef]);

  return anchors;
};
