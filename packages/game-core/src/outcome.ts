// Game outcomes and host settlement claims. The outcome is the single
// immutable result of a match: decided exactly once, at settle time. A
// winner is only produced from a SettleClaim whose slot maps back to the
// roster, and a newest post still unanswered at the cutoff forces a noContest
// regardless of what the host claims — no stale AI winners, ever.
import { GameRuleError, type GameState, type PlayerId, type PostedInput } from "./state";

export type NoContestReason = "timeout" | "aborted" | "budget" | "pending";

export type GameOutcome =
  | { readonly kind: "winner"; readonly playerId: PlayerId; readonly slot: number }
  | { readonly kind: "draw" }
  | { readonly kind: "noContest"; readonly reason: NoContestReason };

// What the host may claim at settle time. "pending" is deliberately absent
// from the claimable reasons: it is forced by resolveOutcome, never claimed.
export type SettleClaim =
  | { readonly kind: "winner"; readonly slot: number }
  | { readonly kind: "draw" }
  | { readonly kind: "noContest"; readonly reason: "timeout" | "aborted" | "budget" };

const CLAIMABLE_NO_CONTEST: ReadonlySet<string> = new Set(["timeout", "aborted", "budget"]);

// Posts whose missing evaluation still blocks a verdict. Every evaluation
// reads all posts up to its own, so once a NEWER post is evaluated an older
// unanswered one has been judged with it: one dropped AI answer early in a
// match must not void the whole game. Only posts after the newest verdict
// are open.
export const openPosts = (state: GameState): readonly PostedInput[] => {
  const cutoff = state.settleCutoffSeq ?? state.seq;
  const judged = state.posts.reduce(
    (max, p) => (p.status === "evaluated" && p.seq <= cutoff ? Math.max(max, p.seq) : max),
    0,
  );
  return state.posts.filter((p) => p.status === "pending" && p.seq > judged && p.seq <= cutoff);
};

// resolveOutcome maps a host claim to the final outcome for a "complete"
// state. Open posts (see openPosts) inside settleCutoffSeq always force noContest/pending — the host cannot
// win on top of an unfinished evaluation. When the cutoff was never pinned
// (a hand-built state) every post counts as inside the window.
export const resolveOutcome = (state: GameState, claim: SettleClaim): GameOutcome => {
  if (openPosts(state).length > 0) {
    return { kind: "noContest", reason: "pending" };
  }
  switch (claim.kind) {
    case "winner": {
      if (!Number.isSafeInteger(claim.slot)) {
        throw new GameRuleError("bad-state", "winner claim slot must be a safe integer");
      }
      const player = state.roster[claim.slot];
      if (player === undefined || player.slot !== claim.slot) {
        throw new GameRuleError("bad-state", `winner claim slot ${claim.slot} not in roster`);
      }
      return { kind: "winner", playerId: player.id, slot: claim.slot };
    }
    case "draw":
      return { kind: "draw" };
    case "noContest":
      if (!CLAIMABLE_NO_CONTEST.has(claim.reason)) {
        throw new GameRuleError("bad-state", `noContest reason "${claim.reason}" is not claimable`);
      }
      return { kind: "noContest", reason: claim.reason };
    default:
      throw new GameRuleError("bad-state", "malformed settle claim");
  }
};
