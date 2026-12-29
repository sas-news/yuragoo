// Regression (Discover-prep QA): a well-formed 64-hex room id that this
// namespace never issued must be answered as an unknown room (404), not as
// an uncaught 500. Before the roomStub guard, ns.idFromString() on such an
// id produced "Durable Object ID is not valid for this namespace" and Hono
// turned it into a bare "Internal Server Error" — the browser showed the raw
// `http-500` string in the invite error copy.
import { SELF } from "cloudflare:test";
import { expect, test } from "vitest";

const BASE = "https://auth.test";
const GOOD_ORIGIN = "http://localhost:5173"; // in the test ALLOWED_ORIGINS binding

const post = (path: string, body: unknown): Promise<Response> =>
  SELF.fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: GOOD_ORIGIN },
    body: JSON.stringify(body),
  });

// Syntactically valid (ROOM_ID_PATTERN) but never allocated by GAME_ROOM.
const FOREIGN_ID = "0000000000000000000000000000000000000000000000000000000000000001";

test("failure: an unissued room id is unknown-room 404 on join", async () => {
  const res = await post(`/api/rooms/${FOREIGN_ID}/join`, { inviteSecret: "x" });
  expect(res.status).toBe(404);
  expect(((await res.json()) as { error: string }).error).toBe("unknown-room");
});

test("failure: an unissued room id is unknown-room 404 on reconnect/ticket", async () => {
  const reconnect = await post(`/api/rooms/${FOREIGN_ID}/reconnect`, {
    sessionToken: "x",
    reconnectToken: "y",
  });
  expect(reconnect.status).toBe(404);
  const ticket = await post(`/api/rooms/${FOREIGN_ID}/ticket`, { sessionToken: "x" });
  expect(ticket.status).toBe(404);
});

test("failure: a malformed room id is unknown-room 404", async () => {
  const res = await post("/api/rooms/not-a-room-id/join", { inviteSecret: "x" });
  expect(res.status).toBe(404);
});
