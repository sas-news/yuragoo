// Anonymous activity counters (2026-11-05): the public stats must show how
// many Discord Activity joins succeeded/failed and how many distinct rooms
// got a join, as NUMBERS ONLY and only for the previous UTC day.
//
// Two layers are pinned here:
// 1. the ControlPlane counters themselves (dedupe by day-scoped room hash);
// 2. the join route's hook — a real join and a rejected join both land in the
//    counters (the route is the only producer; a broken hook would leave the
//    public stats permanently at zero).
import { SELF } from "cloudflare:test";
import { afterEach, expect, test } from "vitest";
import { injectDiscordApiDeps } from "../../apps/server/src/auth/discord-membership";
import { utcDay } from "../../apps/server/src/control/budgets";
import { controlStub } from "./budget-helpers";
import { BASE, GOOD_ORIGIN } from "./ws-helpers";

afterEach(() => injectDiscordApiDeps(null));

const joinPost = (body: unknown): Promise<Response> =>
  SELF.fetch(`${BASE}/api/rooms/discord/join`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: GOOD_ORIGIN },
    body: JSON.stringify(body),
  });

const fakeDiscord = (user: Record<string, unknown> | null): void => {
  injectDiscordApiDeps({
    clientId: "cid",
    clientSecret: "csec",
    fetch: (async (input: string) => {
      if (String(input).endsWith("/users/@me")) {
        return user === null
          ? new Response("{}", { status: 401 })
          : new Response(JSON.stringify(user), {
              status: 200,
              headers: { "content-type": "application/json" },
            });
      }
      return new Response("{}", { status: 404 });
    }) as never,
  });
};

const ALICE = { id: "900", username: "alice", global_name: "Alice", avatar: null };

test("counters: joins/failures/rooms are numbers and day-scoped", async () => {
  const day = Date.parse("2026-10-01T12:00:00Z");
  const probe = Date.parse("2026-10-02T00:00:00Z");
  const cp = controlStub();
  await cp.recordActivity({ joinOk: true, roomHash: "h1", nowMs: day });
  await cp.recordActivity({ joinOk: true, roomHash: "h1", nowMs: day });
  await cp.recordActivity({ joinOk: true, roomHash: "h2", nowMs: day });
  await cp.recordActivity({ joinOk: false, nowMs: day });

  const stats = await cp.publicStats({ nowMs: probe });
  expect(stats.status).toBe("pending");
  expect(stats.activity).toEqual({
    date: "2026-10-01",
    discordJoins: 3,
    discordJoinFailures: 1,
    roomsWithJoins: 2,
  });
  // The next day's bucket is empty: buckets never bleed.
  const next = await cp.publicStats({ nowMs: Date.parse("2026-10-03T00:00:00Z") });
  expect(next.activity.discordJoins).toBe(0);
  expect(next.activity.roomsWithJoins).toBe(0);
});

test("today's counters stay hidden until the UTC day flips", async () => {
  const cp = controlStub();
  await cp.recordActivity({ joinOk: true, roomHash: "today-room", nowMs: Date.now() });
  const now = await cp.publicStats({ nowMs: Date.now() });
  expect(now.activity.date).not.toBe(utcDay(Date.now()));
  expect(now.activity.discordJoins).toBe(0);
  const tomorrow = await cp.publicStats({ nowMs: Date.now() + 86_400_000 });
  expect(tomorrow.activity.date).toBe(utcDay(Date.now()));
  expect(tomorrow.activity.discordJoins).toBe(1);
});

test("route hook: a real join and a rejected join are both counted", async () => {
  const cp = controlStub();
  const tomorrow = (): number => Date.now() + 86_400_000;
  // Earlier tests in this file already wrote today's bucket — measure deltas.
  const before = await cp.publicStats({ nowMs: tomorrow() });
  fakeDiscord(ALICE);
  // Same instance twice = one room, two joins.
  for (let i = 0; i < 2; i += 1) {
    const res = await joinPost({ instanceId: "inst-activity-a", accessToken: "tok-1" });
    expect(res.status).toBe(200);
  }
  const afterOk = await cp.publicStats({ nowMs: tomorrow() });
  expect(afterOk.activity.discordJoins - before.activity.discordJoins).toBe(2);
  expect(afterOk.activity.roomsWithJoins - before.activity.roomsWithJoins).toBe(1);
  expect(afterOk.activity.discordJoinFailures - before.activity.discordJoinFailures).toBe(0);

  // A rejected credential is a join failure (403 discord-auth).
  fakeDiscord(null);
  const denied = await joinPost({ instanceId: "inst-activity-b", accessToken: "expired" });
  expect(denied.status).toBe(403);
  const afterFail = await cp.publicStats({ nowMs: tomorrow() });
  expect(afterFail.activity.discordJoinFailures - afterOk.activity.discordJoinFailures).toBe(1);
  expect(afterFail.activity.discordJoins - afterOk.activity.discordJoins).toBe(0);
});
