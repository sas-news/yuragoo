// Pure bubble-geometry invariants: tail spikes that aim at the seat and
// stop short of the chip, and a well-formed chamfered path. tailFor inputs
// are box-local. Placement is covered by bubble-place.test.ts.
import { describe, expect, test } from "bun:test";
import {
  boxAt,
  chamferedBubblePath,
  spikePath,
  tailFor,
} from "../../../apps/web/src/game/bubblePath";
import type { Pt, Rect } from "../../../apps/web/src/game/bubblePath";
import { placeBubble } from "../../../apps/web/src/game/bubblePlace";

const CHIP_SIZE = { w: 112, h: 160 };
const NOWHERE: Rect = { x: -10, y: -10, w: 0, h: 0 };
const ARENA = { w: 1000, h: 500 };
const BUBBLE = { w: 200, h: 60 };

// A four-seat ring like /dev/game: top / right / bottom / left.
const SEATS = {
  top: { x: 500, y: 38 },
  right: { x: 920, y: 250 },
  bottom: { x: 500, y: 440 },
  left: { x: 80, y: 250 },
} satisfies Record<string, Pt>;

const place = (seat: Pt): Rect =>
  boxAt(
    placeBubble(boxAt(seat, CHIP_SIZE), BUBBLE, ARENA, {
      seats: [],
      bubbles: [],
      chrome: [],
      face: NOWHERE,
    }),
    BUBBLE,
  );

// Same box-local conversion BubbleView performs before calling tailFor.
const tail = (seat: Pt, box: Rect) =>
  tailFor(
    { x: seat.x - box.x, y: seat.y - box.y },
    BUBBLE,
    boxAt({ x: seat.x - box.x, y: seat.y - box.y }, CHIP_SIZE),
  );

describe("tailFor", () => {
  test("spike sits on the seat-facing edge and stops short of the chip", () => {
    const box = place(SEATS.bottom);
    const t = tail(SEATS.bottom, box);
    expect(t).not.toBeNull();
    if (t === null) return;
    // The bottom seat's bubble sits above its chip -> spike exits the
    // bottom edge, protruding down toward the seat.
    expect(t.edge).toBe("bottom");
    expect(t.tip.y).toBeGreaterThan(BUBBLE.h);
    // The tip never reaches the chip's rim (keeps ~6px clearance).
    const chip = boxAt({ x: SEATS.bottom.x - box.x, y: SEATS.bottom.y - box.y }, CHIP_SIZE);
    expect(t.tip.y).toBeLessThan(chip.y);
  });

  test("tip direction matches the seat direction within 20 degrees", () => {
    for (const [name, seat] of Object.entries(SEATS)) {
      const box = place(seat);
      const t = tail(seat, box);
      expect(t, name).not.toBeNull();
      if (t === null) continue;
      const want =
        (Math.atan2(seat.y - (box.y + BUBBLE.h / 2), seat.x - (box.x + BUBBLE.w / 2)) * 180) /
        Math.PI;
      const diff = Math.abs(((t.deg - want + 540) % 360) - 180);
      expect(Math.abs(t.deg - want) < 20 || diff < 20, name).toBe(true);
    }
  });
});

describe("chamferedBubblePath", () => {
  test("emits a closed path that includes the tail tip", () => {
    const box = place(SEATS.top);
    const t = tail(SEATS.top, box);
    expect(t).not.toBeNull();
    if (t === null) return;
    const d = chamferedBubblePath(BUBBLE.w, BUBBLE.h, 14, t);
    expect(d.startsWith("M")).toBe(true);
    expect(d.endsWith("Z")).toBe(true);
    expect(d).toContain(`${Math.round(t.tip.x * 10) / 10}`);
  });

  test("plain frame is a centered octagon", () => {
    const d = chamferedBubblePath(BUBBLE.w, BUBBLE.h, 14, null);
    const pts = d
      .slice(1, -1)
      .split("L")
      .map((p) => p.trim().split(" ").map(Number));
    expect(pts.length).toBe(8);
    const cx = pts.reduce((s, p) => s + (p[0] ?? 0), 0) / 8;
    const cy = pts.reduce((s, p) => s + (p[1] ?? 0), 0) / 8;
    expect(cx).toBeCloseTo(BUBBLE.w / 2, 4);
    expect(cy).toBeCloseTo(BUBBLE.h / 2, 4);
  });

  test("spike path is a triangle reaching the tip", () => {
    const box = place(SEATS.left);
    const t = tail(SEATS.left, box);
    expect(t).not.toBeNull();
    if (t === null) return;
    const d = spikePath(t, BUBBLE);
    expect(d).toContain(`${Math.round(t.tip.x * 10) / 10}`);
    expect(d.split("L").length - 1).toBe(2);
  });
});
