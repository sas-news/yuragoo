import { expect, test } from "bun:test";
import { serveMedia } from "../../apps/server/src/media-range";

const assets = {
  fetch: async () => new Response("0123456789", { headers: { "content-type": "video/mp4" } }),
};
const get = (range?: string) =>
  serveMedia(
    new Request("https://x.test/intro/a.mp4", range === undefined ? {} : { headers: { range } }),
    assets,
  );

test("a plain request gets the whole file and advertises ranges", async () => {
  const res = await get();
  expect([res.status, res.headers.get("accept-ranges")]).toEqual([200, "bytes"]);
  expect(await res.text()).toBe("0123456789");
});

test("open, closed and suffix ranges return just those bytes", async () => {
  for (const [range, body, span] of [
    ["bytes=0-1", "01", "0-1"],
    ["bytes=7-", "789", "7-9"],
    ["bytes=-3", "789", "7-9"],
    ["bytes=8-99", "89", "8-9"],
  ] as const) {
    const res = await get(range);
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe(`bytes ${span}/10`);
    expect(res.headers.get("content-type")).toBe("video/mp4");
    expect(await res.text()).toBe(body);
  }
});

test("a range past the end is refused with the real size", async () => {
  const res = await get("bytes=10-");
  expect([res.status, res.headers.get("content-range")]).toEqual([416, "bytes */10"]);
});
