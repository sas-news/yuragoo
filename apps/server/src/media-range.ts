// Static Assets answers every request with the whole file. Video needs
// partial responses: without them the seek bar jumps back to the start and
// iPhone Safari may refuse to play at all.
export interface AssetFetcher {
  fetch(request: Request): Promise<Response>;
}

const RANGE = /^bytes=(\d*)-(\d*)$/;

export const serveMedia = async (request: Request, assets: AssetFetcher): Promise<Response> => {
  const wanted = RANGE.exec(request.headers.get("range")?.trim() ?? "");
  // The validators are dropped with the range: a 304 has no body to slice.
  const full = await assets.fetch(
    wanted === null ? request : new Request(request.url, { method: "GET" }),
  );
  const headers = new Headers(full.headers);
  headers.set("accept-ranges", "bytes");
  const [, first = "", last = ""] = wanted ?? [];
  if (wanted === null || full.status !== 200 || (first === "" && last === "")) {
    return new Response(full.body, { status: full.status, headers });
  }
  const bytes = await full.arrayBuffer();
  const size = bytes.byteLength;
  const start = first === "" ? Math.max(0, size - Number(last)) : Number(first);
  const end = first === "" || last === "" ? size - 1 : Math.min(size - 1, Number(last));
  headers.delete("content-length");
  if (start > end) {
    headers.set("content-range", `bytes */${size}`);
    return new Response(null, { status: 416, headers });
  }
  headers.set("content-range", `bytes ${start}-${end}/${size}`);
  return new Response(request.method === "HEAD" ? null : bytes.slice(start, end + 1), {
    status: 206,
    headers,
  });
};
