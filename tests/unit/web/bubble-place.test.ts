// Bubble placement: words on screen must stay readable. A bubble prefers
// the inward side of its seat and goes around seats, other bubbles, the
// corner chrome and the creature's face when they are in the way.
import { describe, expect, test } from "bun:test";
import { boxAt, type Rect } from "../../../apps/web/src/game/bubblePath";
import { overlapArea, placeBubble } from "../../../apps/web/src/game/bubblePlace";
import { feedWidth } from "../../../apps/web/src/game/feed-width";

const ARENA = { w: 1280, h: 790 };
const LONG = { w: 340, h: 112 };
const chip = (x: number, y: number): Rect => ({ x: x - 56, y: y - 32, w: 112, h: 104 });
const face = boxAt({ x: 640, y: 395 }, { w: 237, h: 158 });

const place = (own: Rect, over: Partial<Parameters<typeof placeBubble>[3]> = {}): Rect =>
  boxAt(placeBubble(own, LONG, ARENA, { seats: [], bubbles: [], chrome: [], face, ...over }), LONG);

describe("placeBubble", () => {
  test("two players side by side: neither bubble covers the other nor the face", () => {
    const left = chip(300, 395);
    const right = chip(980, 395);
    const first = place(left, { seats: [right] });
    const second = place(right, { seats: [left], bubbles: [first] });
    expect(overlapArea(first, second)).toBe(0);
    for (const b of [first, second]) {
      expect(overlapArea(b, face)).toBe(0);
      expect(overlapArea(b, left)).toBe(0);
      expect(overlapArea(b, right)).toBe(0);
    }
  });

  test("six players talking at once all stay readable on a desktop", () => {
    const seats = [0, 1, 2, 3, 4, 5].map((i) => {
      const a = -Math.PI / 2 + (i * Math.PI) / 3;
      return chip(640 + 340 * Math.cos(a), 385 + 300 * Math.sin(a));
    });
    const up: Rect[] = [];
    for (const own of seats)
      up.push(place(own, { seats: seats.filter((s) => s !== own), bubbles: up }));
    for (const [i, a] of up.entries()) {
      for (const b of up.slice(i + 1)) expect(overlapArea(a, b)).toBe(0);
      for (const s of seats) expect(overlapArea(a, s)).toBe(0);
    }
  });

  test("stays inside the arena and off the corner chrome", () => {
    const chrome: Rect = { x: 10, y: 600, w: 340, h: 180 };
    const b = place(chip(300, 520), { chrome: [chrome] });
    expect(overlapArea(b, chrome)).toBe(0);
    expect(b.x).toBeGreaterThanOrEqual(9.5);
    expect(b.y + b.h).toBeLessThanOrEqual(ARENA.h - 9.5);
  });
});

describe("feedWidth", () => {
  test("full width with a clear corner, narrower beside a bottom seat", () => {
    expect(feedWidth({ a: { x: 300, y: 395 } }, 1280, 790)).toBe(340);
    expect(feedWidth({ a: { x: 340, y: 640 } }, 1280, 790)).toBe(228);
  });
  test("steps aside when a seat stands in the corner", () => {
    expect(feedWidth({ a: { x: 120, y: 640 } }, 1280, 790)).toBe(0);
  });
});
