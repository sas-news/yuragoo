// Discover / App Directory screenshots: the REAL product UI driven through
// real room sockets (no fabricated DOM, no staging mocks in the page itself).
// Four browser contexts join one room over the wrangler worker, the host
// arms the lobby through the real editors, the match is played through the
// real input docks, and the post-game kamishibai ending is the server's own
// ordered frames. Captured at 1600x900 CSS px, DPR 1.5 (= 2400x1350) and
// downscaled to 1920x1080 PNG — 16:9 like the Discover media carousel.
//
// Seats use obvious dummy names (ホスト/あおめ/みかん/そら). The invite
// secret lives in the URL fragment only and never renders in the UI; the
// script asserts that before every shot.
//
// AI stand-ins: the worker is started with JEV_UPSTREAM_URL / GENERATION_
// UPSTREAM_URL pointing at the deterministic local fixtures this script
// serves (ports 8795/8796), so evaluation/story text is fixture output —
// never a paid provider call. Everything else (sockets, ordering, spring
// physics, panel replay) is the production path.
//
// Prereqs (same convention as capture-creature.mjs):
//   1) e2e bundle served on :4180
//      cd apps/web && bun run build:e2e && bunx vite preview --port 4180 --strictPort
//   2) worker on :8790 with the fixture upstreams
//      bunx wrangler dev apps/server/src/index.ts --port 8790 --ip 127.0.0.1 \
//        --var APP_ENV:local --var ROOM_HEARTBEAT_MS:250 --var ROOM_LEASE_MS:2000 \
//        --var JEV_API_KEY:e2e-test-key --var JEV_UPSTREAM_URL:http://127.0.0.1:8795/systemone \
//        --var GENERATION_UPSTREAM_URL:http://127.0.0.1:8796/choices --compatibility-date 2026-08-22
//   3) PLAYWRIGHT_BROWSERS_PATH as usual; run: bun docs/brand/src/capture-discover.mjs
import { chromium } from "playwright";
import { createServer } from "node:http";
import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, unlinkSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const dir = dirname(fileURLToPath(import.meta.url));
const shotsDir = resolve(dir, "../../discover/assets/screenshots");
const rawDir = resolve(dir, "../../../tmp/discover-capture");
mkdirSync(shotsDir, { recursive: true });
mkdirSync(rawDir, { recursive: true });
for (const name of readdirSync(shotsDir)) {
  if (name.endsWith(".png")) unlinkSync(resolve(shotsDir, name));
}

const PREVIEW = "http://localhost:4180";
const API = "http://127.0.0.1:8790";
const FONT_URL =
  "https://fonts.googleapis.com/css2?family=M+PLUS+Rounded+1c:wght@400;700;800&display=swap";
const W = 1600;
const H = 900;
const DPR = 1.5;
const SEATS = ["ホスト", "あおめ", "みかん", "そら"];

// ---- deterministic stand-ins for the two paid providers -------------------
const STORY_TITLE = "よるのおやつ、そのあと";
const STORY_CAPTIONS = [
  "みんなの ことばが、いきものを つつんだ。",
  "いちばん おおかったのは、やさしい こたえ。",
  "ゆらぐー！は、すこしだけ そちらへ のびた。",
  "よるのおやつは、みんなの ものに なった。",
  "まだ だれも、こたえを しらない。",
  "それでも、よるは つづいていく。",
];

const serve = (port, handler) =>
  new Promise((resolvePort, reject) => {
    const server = createServer((req, res) => {
      const chunks = [];
      req.on("data", (c) => chunks.push(c));
      req.on("end", () => handler(req, Buffer.concat(chunks).toString("utf8"), res));
    });
    server.once("error", (error) => {
      if (error.code !== "EADDRINUSE") reject(error);
      console.warn(`port ${port} busy — reusing the fixture already listening`);
      resolvePort({ close: () => Promise.resolve() });
    });
    server.listen(port, "127.0.0.1", () => resolvePort(server));
  });

// Jev stand-in: contract-shaped answer that always favours criteria[0], so
// every evaluation produces one readable, committed pull direction.
const jevFixture = await serve(8795, (_req, body, res) => {
  try {
    const parsed = JSON.parse(body);
    const ids = Object.keys(parsed.questions?.attraction?.criteria ?? {});
    const probabilities = {};
    const rest = ids.length > 1 ? 0.3 / (ids.length - 1) : 0;
    for (const [i, id] of ids.entries()) probabilities[id] = i === 0 ? 0.7 : rest;
    res.setHeader("content-type", "application/json");
    res.end(
      JSON.stringify({
        model: "jev-1.13.0",
        answers: {
          attraction: { type: "choice", choice: ids[0] ?? "a", confidence: 0.5, probabilities },
        },
        usage: { input_tokens: 12, output_tokens: 6 },
      }),
    );
  } catch {
    res.statusCode = 400;
    res.end("bad-fixture-request");
  }
});

// Generation stand-in: lobby choices (unused — the host types them) and the
// post-game story (title + one caption per eventId the schema allows).
const genFixture = await serve(8796, (_req, body, res) => {
  let count = 4;
  let panelIds = null;
  try {
    const props = JSON.parse(body).response_format?.json_schema?.properties;
    count = props?.choices?.maxItems ?? 4;
    const ids = props?.panels?.items?.properties?.eventId?.enum;
    if (Array.isArray(ids) && ids.every((id) => typeof id === "number")) panelIds = ids;
  } catch {
    // shape miss still gets a shaped answer below
  }
  res.setHeader("content-type", "application/json");
  if (panelIds !== null) {
    res.end(
      JSON.stringify({
        response: {
          title: STORY_TITLE,
          panels: panelIds.map((eventId) => ({
            eventId,
            caption: STORY_CAPTIONS[eventId % STORY_CAPTIONS.length],
          })),
        },
      }),
    );
    return;
  }
  res.end(
    JSON.stringify({
      response: {
        choices: Array.from({ length: count }, (_, i) => `フィクスチャ案${i + 1}`),
      },
    }),
  );
});

// ---- Playwright helpers ----------------------------------------------------
const browser = await chromium.launch();
const contexts = [];

const openPage = async () => {
  const context = await browser.newContext({
    viewport: { width: W, height: H },
    deviceScaleFactor: DPR,
    locale: "ja-JP",
  });
  contexts.push(context);
  const page = await context.newPage();
  return page;
};

const loadBrandFont = async (page) => {
  await page.addStyleTag({ url: FONT_URL });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400); // one re-layout after swap
};

const waitSeats = (page, n) =>
  page.waitForFunction(
    (count) => document.querySelectorAll("[data-player-id]").length >= count,
    n,
    { timeout: 30_000 },
  );

// Never ship a shot that could leak the fragment secret or an invite URL.
const assertNoSecret = async (page, secret) => {
  const visible = await page.evaluate(() => document.body.innerText);
  if (secret.length > 0 && visible.includes(secret)) {
    throw new Error("invite secret is visible in the UI — refusing to shoot");
  }
};

const shoot = async (page, name) => {
  await page.evaluate(() => document.fonts.ready);
  const raw = resolve(rawDir, `${name}-raw.png`);
  await page.screenshot({ path: raw });
  execFileSync("ffmpeg", [
    "-y",
    "-v",
    "error",
    "-i",
    raw,
    "-vf",
    "scale=1920:1080:flags=lanczos",
    "-pix_fmt",
    "rgb24",
    resolve(shotsDir, `${name}-1920x1080.png`),
  ]);
  console.log("wrote", `${name}-1920x1080.png`);
};

const sendCommand = (page, type, payload) =>
  page.evaluate(({ t, p }) => window.__roomConn.send(t, p), { t: type, p: payload });

const waitTilts = (page, min) =>
  page.waitForFunction(
    (n) =>
      [...document.querySelectorAll("[data-testid='feed-line']")].filter((el) =>
        el.textContent?.includes("かたより"),
      ).length >= n,
    min,
    { timeout: 30_000 },
  );

// ---- the capture run ------------------------------------------------------
const room = await (
  await fetch(`${API}/api/rooms`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
  })
).json();
const roomUrl = (name) =>
  `${PREVIEW}/r/${room.roomId}?api=${encodeURIComponent(API)}&hb=250&name=${encodeURIComponent(name)}#${room.inviteSecret}`;

const pages = [];
for (const [i, name] of SEATS.entries()) {
  const page = await openPage();
  await page.goto(roomUrl(name), { waitUntil: "networkidle" });
  await waitSeats(page, i + 1);
  await loadBrandFont(page);
  pages.push(page);
}
const host = pages[0];

// Lobby: scenario + four choices through the real editors, everyone ready.
await host.locator("textarea").fill("よるのおやつ会議");
await host.waitForFunction(
  () =>
    document
      .querySelector('section[aria-label="シナリオ"]')
      ?.textContent?.includes("よるのおやつ会議"),
  { timeout: 20_000 },
);
for (const [i, label] of ["クッキー", "ドーナツ", "プリン", "ゼリー"].entries()) {
  await host.locator(`[data-choice-id="c${i}"] input`).fill(label);
}
await pages[1].waitForFunction(
  () =>
    ["クッキー", "ドーナツ", "プリン", "ゼリー"].every((label) =>
      document.body.innerText.includes(label),
    ),
  { timeout: 20_000 },
);
await sendCommand(host, "updateLobby", {
  mode: "live",
  seed: 7,
  // Long enough that capture latency can never race the live deadline: the
  // host ends the match explicitly, so the outcome is a real winner.
  liveSeconds: 600,
  hostDecision: true,
});
for (const page of pages) {
  await page.getByRole("button", { name: "準備OKにする" }).click();
}
await host.waitForFunction(
  () => document.querySelectorAll("[data-player-id][data-ready]").length >= 4,
  { timeout: 20_000 },
);
await assertNoSecret(host, room.inviteSecret);
// A lobby taller than the fold is still shot from the top: roster + scenario
// + choices are the story; the ready/start footer is asserted below instead.
await host.evaluate(() => window.scrollTo(0, 0));
console.log("lobby scrollHeight", await host.evaluate(() => document.documentElement.scrollHeight));
await host.screenshot({ path: resolve(rawDir, "01-lobby-fullpage.png"), fullPage: true });
await shoot(host, "01-lobby");

// Match: everyone readies -> host starts -> real turns through the docks.
await host.getByRole("button", { name: "はじめる" }).click();
for (const page of pages) await page.getByTestId("room-dock").waitFor({ timeout: 30_000 });
await loadBrandFont(host);
// LIVE mode has no turn order — every seat's dock is open, so the capture
// posts round-robin from each player's own page. Each accepted post earns
// one decisionUpdated feed line; waiting for that count is the honest
// "the server evaluated it" signal.
const posts = [
  "プリンたべたい！",
  "しょっぱいのもいい",
  "はやくたべよ〜",
  "ふわふわしてる",
  "ミントのあじ",
  "もっとひっぱって",
];
for (const [i, text] of posts.entries()) {
  const page = pages[i % pages.length];
  await page.getByTestId("game-input").fill(text);
  await page.getByTestId("send-button").click();
  await waitTilts(host, i + 1);
  await page.waitForTimeout(300);
}
// Let the spring settle on the committed pull, then shoot while a bubble is
// still on stage: the status line is the DOM proof of the pull direction.
const statusOf = () =>
  host.evaluate(() => document.querySelector("[data-testid='creature-status']")?.textContent ?? "");
try {
  await host.waitForFunction(
    () =>
      document.querySelector("[data-testid='creature-status']")?.textContent?.includes("のほうへ"),
    { timeout: 10_000 },
  );
} catch {
  console.warn("creature status never showed a direction:", await statusOf());
}
console.log(
  "status:",
  await statusOf(),
  "| feed:",
  JSON.stringify(await host.locator("[data-testid='feed-line']").allTextContents()),
);
await host.waitForTimeout(2200);
await assertNoSecret(host, room.inviteSecret);
await shoot(host, "02-game");
await host.screenshot({ path: resolve(rawDir, "02-game-late-raw.png") });

// Ending: host decision -> the server's ordered story frames -> kamishibai.
await sendCommand(host, "requestDecision", {});
await host.getByTestId("room-results").waitFor({ timeout: 30_000 });
await host.getByTestId("page-count").waitFor({ timeout: 20_000 });
await host.getByTestId("story-title").waitFor({ timeout: 20_000 });
await loadBrandFont(host);
await assertNoSecret(host, room.inviteSecret);
console.log("outcome:", await host.getByTestId("results-outcome").textContent());
const pageCount = Number(
  ((await host.getByTestId("page-count").textContent()) ?? "").split("/")[1]?.trim() ?? "1",
);
// Two stills tell the ending: the opening panel and the outcome panel.
await host.waitForTimeout(700);
await shoot(host, "03-ending-start");
for (let i = 1; i < pageCount; i += 1) {
  await host.getByTestId("panel-next").click();
  await host.waitForTimeout(500);
}
await shoot(host, "04-ending-result");

await browser.close();
await jevFixture.close();
await genFixture.close();
console.log(`done — ${SEATS.length} seats, ${pageCount} story panels`);
