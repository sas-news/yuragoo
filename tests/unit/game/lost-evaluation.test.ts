// One AI answer that never arrives must cost one post at most — not the
// whole match, and not the player's voice.
import { expect, test } from "bun:test";
import { openPosts, reduce } from "@yuragoo/game-core";
import { closeAt, live, post, rejected, settleAs } from "./rules-helpers";

test("happy: a dropped evaluation behind a newer verdict does not void the match", () => {
  // Given an early post whose evaluation never landed and a later one that did
  let s = post(live(4).state, "aiko", 6_000).state;
  s = post(s, "ren", 9_000).state;
  s = reduce(s, { type: "evaluated", postId: "p2" }).state;
  const done = closeAt(s, 125_000);
  // Then the later verdict (which read both posts) decides
  expect(openPosts(done)).toEqual([]);
  expect(settleAs(done, { kind: "winner", slot: 1 }, 126_000).state.outcome?.kind).toBe("winner");
  // But an unanswered NEWEST post still blocks: no stale winner
  const open = closeAt(post(s, "mugi", 12_000).state, 125_000);
  expect(openPosts(open).map((p) => p.postId)).toEqual(["p3"]);
});

test("happy: a LIVE evaluation that never lands stops muting its player", () => {
  const s = post(live(2).state, "aiko", 6_000).state;
  // Inside the window the one-pending-post cap holds…
  rejected(s, { type: "post", playerId: "aiko", text: "まだ？", nowMs: 20_999 }, "pending-slot");
  // …but a lost answer must not silence the player for the whole match.
  expect(post(s, "aiko", 21_000).state.posts).toHaveLength(2);
});
