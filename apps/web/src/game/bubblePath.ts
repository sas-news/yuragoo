// Pure speech-bubble geometry. `tailFor` aims the rim spike at the seat
// chip but stops short; `chamferedBubblePath` emits rect + spike as one
// path -> uniform outline. Where the bubble goes is bubblePlace's job.

export interface Pt {
  readonly x: number;
  readonly y: number;
}
export interface Size {
  readonly w: number;
  readonly h: number;
}
export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}
export type Edge = "top" | "right" | "bottom" | "left";

export const BUBBLE_CUT = 14;
export const TAIL_DEPTH = 20;
export const TAIL_SPREAD = 16;
export const ARENA_MARGIN = 10;
const TAIL_CLEARANCE = 6; // the spike tip stops this far short of the chip
const EPS = 0.001;

export const clamp = (v: number, lo: number, hi: number): number =>
  Math.min(Math.max(v, lo), Math.max(lo, hi));

export const boxAt = (c: Pt, s: Size): Rect => ({
  x: c.x - s.w / 2,
  y: c.y - s.h / 2,
  w: s.w,
  h: s.h,
});
export const growRect = (r: Rect, m: number): Rect => ({
  x: r.x - m,
  y: r.y - m,
  w: r.w + 2 * m,
  h: r.h + 2 * m,
});

export interface Tail {
  readonly edge: Edge;
  readonly at: number; // coordinate along the edge, box-local px
  readonly spread: number; // spike base half-width (shrinks on short edges)
  readonly tip: Pt; // spike tip, box-local px — aimed at the chip
  readonly deg: number; // base -> tip direction, screen deg (0 = +x)
}

// Ray-vs-rect entry distance (slab test); Infinity when the ray misses.
const rayRect = (o: Pt, d: Pt, r: Rect): number => {
  const slab = (p: number, v: number, lo: number, hi: number): readonly [number, number] => {
    if (Math.abs(v) < 1e-9)
      return p >= lo && p <= hi ? [-Infinity, Infinity] : [Infinity, -Infinity];
    const t0 = (lo - p) / v;
    const t1 = (hi - p) / v;
    return t0 <= t1 ? [t0, t1] : [t1, t0];
  };
  const [a0, a1] = slab(o.x, d.x, r.x, r.x + r.w);
  const [b0, b1] = slab(o.y, d.y, r.y, r.y + r.h);
  const t0 = Math.max(a0, b0);
  const t1 = Math.min(a1, b1);
  return t1 >= Math.max(0, t0) ? Math.max(0, t0) : Number.POSITIVE_INFINITY;
};

// Tail spike on the rim edge the seat ray exits through — the point nearest
// the seat. All inputs are bubble-box local (origin = box top-left).
export const tailFor = (seat: Pt, size: Size, chip: Rect, cut = BUBBLE_CUT): Tail | null => {
  const hx = size.w / 2;
  const hy = size.h / 2;
  const len = Math.hypot(seat.x - hx, seat.y - hy);
  if (len < EPS) return null;
  const ux = (seat.x - hx) / len;
  const uy = (seat.y - hy) / len;
  const tx = Math.abs(ux) > EPS ? hx / Math.abs(ux) : Number.POSITIVE_INFINITY;
  const ty = Math.abs(uy) > EPS ? hy / Math.abs(uy) : Number.POSITIVE_INFINITY;
  const edge: Edge = tx <= ty ? (ux >= 0 ? "right" : "left") : uy >= 0 ? "bottom" : "top";
  const t = Math.min(tx, ty);
  // The base must fit the edge's straight run — shrink the spread on short
  // edges (a one-line bubble is only ~56px tall).
  const along = edge === "left" || edge === "right" ? size.h : size.w;
  const spread = Math.max(4, Math.min(TAIL_SPREAD, (along - 2 * cut) / 2 - 1));
  const lo = cut + spread;
  const at =
    edge === "left" || edge === "right"
      ? clamp(hy + uy * t, lo, Math.max(lo, size.h - lo))
      : clamp(hx + ux * t, lo, Math.max(lo, size.w - lo));
  const base: Pt =
    edge === "top" || edge === "bottom"
      ? { x: at, y: edge === "top" ? 0 : size.h }
      : { x: edge === "left" ? 0 : size.w, y: at };
  const bx = seat.x - base.x;
  const by = seat.y - base.y;
  const blen = Math.hypot(bx, by) || 1;
  const hit = rayRect(base, { x: bx / blen, y: by / blen }, chip);
  const depth = clamp(
    (Number.isFinite(hit) ? hit : TAIL_DEPTH + TAIL_CLEARANCE) - TAIL_CLEARANCE,
    4,
    TAIL_DEPTH,
  );
  return {
    edge,
    at,
    spread,
    tip: { x: base.x + (bx / blen) * depth, y: base.y + (by / blen) * depth },
    deg: (Math.atan2(by, bx) * 180) / Math.PI,
  };
};

const r1 = (v: number): string => `${Math.round(v * 10) / 10}`;

// Chamfered rectangle + tail spike as ONE closed path: stroke it once and
// every edge — corners and tail union alike — gets the same outline width.
export const chamferedBubblePath = (
  w: number,
  h: number,
  cut = BUBBLE_CUT,
  tail?: Tail | null,
): string => {
  const out: string[] = [`${r1(cut)} 0`];
  const pt = (x: number, y: number): void => {
    out.push(`${r1(x)} ${r1(y)}`);
  };
  // Spike base points follow the clockwise traversal direction (bottom and
  // left run backwards) so the path never folds over itself.
  const seg = (edge: Edge, toX: number, toY: number): void => {
    if (tail?.edge === edge) {
      const dir = edge === "top" || edge === "right" ? 1 : -1;
      const c1 = tail.at - dir * tail.spread;
      const c2 = tail.at + dir * tail.spread;
      const horiz = edge === "top" || edge === "bottom";
      if (horiz) pt(c1, edge === "top" ? 0 : h);
      else pt(edge === "left" ? 0 : w, c1);
      pt(tail.tip.x, tail.tip.y);
      if (horiz) pt(c2, edge === "top" ? 0 : h);
      else pt(edge === "left" ? 0 : w, c2);
    }
    pt(toX, toY);
  };
  seg("top", w - cut, 0);
  pt(w, cut);
  seg("right", w, h - cut);
  pt(w - cut, h);
  seg("bottom", cut, h);
  pt(0, h - cut);
  seg("left", 0, cut);
  return `M${out.join(" L")} Z`;
};

// The slot-colored fill for just the spike — a triangle drawn under the
// union stroke so the tail keeps the same teal rim as the body.
export const spikePath = (tail: Tail, size: Size): string => {
  const horiz = tail.edge === "top" || tail.edge === "bottom";
  const edgeY = tail.edge === "top" ? 0 : size.h;
  const edgeX = tail.edge === "left" ? 0 : size.w;
  const b1 = horiz
    ? `${r1(tail.at - tail.spread)} ${r1(edgeY)}`
    : `${r1(edgeX)} ${r1(tail.at - tail.spread)}`;
  const b2 = horiz
    ? `${r1(tail.at + tail.spread)} ${r1(edgeY)}`
    : `${r1(edgeX)} ${r1(tail.at + tail.spread)}`;
  return `M${b1} L${r1(tail.tip.x)} ${r1(tail.tip.y)} L${b2} Z`;
};
