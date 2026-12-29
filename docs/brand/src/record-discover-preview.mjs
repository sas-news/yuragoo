// Activity shelf preview video (Discord Activities -> Art Assets):
// 640x360, mp4 (H.264), under 10 seconds, under 1 MB.
//
// Three clips, all from the REAL product:
//   A) /dev/creature with the lab chrome completely hidden — only the
//      stage, title card and the genuine rest -> pull -> rest physics.
//      (The old preview showed the lab header/slider buttons for its
//      first seconds; this script hides every non-stage child AND trims
//      the recorded lead-in from the tail, so no dev UI can leak.)
//   B) /play live: three seats throw words and the creature reacts.
//   C) End card: the reviewed icon asset + "2〜6人" + the public URL.
//
// Prereq: e2e bundle served on :4180
//   cd apps/web && bun run build:e2e && bunx vite preview --port 4180 --strictPort
// Run: bun docs/brand/src/record-discover-preview.mjs
//      (writes docs/discover/assets/preview-640x360.mp4)
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { FONT, FONT_LINK } from "./creature.mjs";

const dir = dirname(fileURLToPath(import.meta.url));
const assetsDir = resolve(dir, "../../discover/assets");
const rawDir = resolve(dir, "../../../tmp/discover-preview");
mkdirSync(assetsDir, { recursive: true });
mkdirSync(rawDir, { recursive: true });
for (const f of readdirSync(rawDir, { withFileTypes: true })) {
  if (f.isFile()) unlinkSync(join(rawDir, f.name));
}

const W = 640;
const H = 360;
const PREVIEW = "http://localhost:4180";
const iconData = `data:image/png;base64,${readFileSync(resolve(assetsDir, "icon-1024.png")).toString("base64")}`;

const browser = await chromium.launch();
const ffprobeDuration = (file) =>
  Number(
    execFileSync("ffprobe", [
      "-v",
      "error",
      "-show_entries",
      "format=duration",
      "-of",
      "csv=p=0",
      file,
    ]).toString(),
  );

// Record a clip, then keep only its last `tailSeconds` (the lead-in is page
// load / first paint, never product UI). `speed` < 1 = slightly faster.
const clip = async (name, run, { tailSeconds, speed = 1 } = {}) => {
  const context = await browser.newContext({
    viewport: { width: W, height: H },
    recordVideo: { dir: rawDir, size: { width: W, height: H } },
    locale: "ja-JP",
  });
  const page = await context.newPage();
  const video = page.video();
  await run(page);
  await context.close();
  const webm = await video.path();
  const duration = ffprobeDuration(webm);
  const tail = Math.min(tailSeconds * speed, Math.max(0, duration - 0.1));
  const vf = `setpts=${speed}*PTS,scale=${W}:${H}:flags=lanczos`;
  execFileSync("ffmpeg", [
    "-y",
    "-v",
    "error",
    "-sseof",
    `-${tail.toFixed(2)}`,
    "-i",
    webm,
    "-vf",
    vf,
    "-c:v",
    "libx264",
    "-preset",
    "slow",
    "-crf",
    "23",
    "-pix_fmt",
    "yuv420p",
    "-an",
    resolve(rawDir, `${name}.mp4`),
  ]);
  console.log("clip", name, `${duration.toFixed(2)}s -> last ${tail.toFixed(2)}s`);
};

const loadFont = async (page) => {
  await page.addStyleTag({
    url: "https://fonts.googleapis.com/css2?family=M+PLUS+Rounded+1c:wght@700;800&display=swap",
  });
  await page.evaluate(() => document.fonts.ready);
};

// A — creature only. Every sibling of the stage is removed and the stage
// is pinned to the viewport, so the lab header/buttons/sliders cannot show.
await clip(
  "a-title",
  async (page) => {
    await page.goto(`${PREVIEW}/dev/creature`, { waitUntil: "networkidle" });
    await page.waitForFunction(() => window.__YURAGOO_LAB_E2E__ !== undefined);
    await page.addStyleTag({
      content: `html,body{margin:0!important;padding:0!important;overflow:hidden!important;background:#fff7e8!important}
        ::-webkit-scrollbar{display:none!important}
        main[class] > *:not([class*=stageWrap]){display:none!important}
        [class*=stageWrap]{position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;
          transform:scale(1.32);transform-origin:50% 46%}
        [class*=stageWrap] [role=status]{display:none!important}`,
    });
    await page.evaluate(() => {
      document.body.insertAdjacentHTML(
        "beforeend",
        `<div id="cap-title" style="position:fixed;left:0;right:0;bottom:14px;text-align:center;
          font-family:'M PLUS Rounded 1c',sans-serif;font-size:54px;font-weight:800;color:#402f3b;
          opacity:0;transition:opacity .45s">ゆらぐー！</div>`,
      );
    });
    await loadFont(page);
    const set = (weights, expression) =>
      page.evaluate(([w, e]) => window.__YURAGOO_LAB_E2E__.set(w, e), [weights, expression]);
    await set([25, 25, 25, 25], "rest");
    await page.waitForTimeout(900);
    await page.evaluate(() => {
      document.getElementById("cap-title").style.opacity = "1";
    });
    await page.waitForTimeout(1100);
    await set([6, 74, 12, 8], "engaged");
    await page.waitForTimeout(1500);
    await set([22, 26, 26, 26], "rest");
    await page.waitForTimeout(600);
  },
  { tailSeconds: 4.4 },
);

// B — real /play: three seats post, the creature is pulled by the words.
await clip(
  "b-play",
  async (page) => {
    await page.goto(`${PREVIEW}/play?mode=live&players=4&live=20`, { waitUntil: "networkidle" });
    await loadFont(page);
    await page.getByRole("button", { name: "はじめる" }).click();
    await page.waitForTimeout(1200);
    const input = page.getByTestId("game-input");
    const send = page.getByTestId("send-button");
    const seats = page.locator('button[aria-label*="の席をえらぶ"]');
    for (const [seat, text] of [
      [0, "プリンたべたい！"],
      [1, "しょっぱいのもいい"],
      [2, "はやくたべよ〜"],
    ]) {
      await seats.nth(seat).click();
      await input.click();
      await input.pressSequentially(text, { delay: 30 });
      await send.click();
      await page.waitForTimeout(700);
    }
    await page.waitForTimeout(1900);
  },
  { tailSeconds: 3.2, speed: 0.9 },
);

// C — end card: the reviewed icon (no guide lines) + participants + URL.
await clip(
  "c-end",
  async (page) => {
    await page.setContent(`${FONT_LINK}<style>
      body{margin:0;width:${W}px;height:${H}px;background:#fff7e8;display:flex;flex-direction:column;
        align-items:center;justify-content:center;font-family:${FONT};overflow:hidden}
      .wob{animation:wob 2.4s ease-in-out infinite;transform-origin:50% 60%}
      @keyframes wob{0%,100%{transform:scaleX(1) scaleY(1)}45%{transform:scaleX(1.12) scaleY(.93)}}
      .in{animation:in .5s ease-out both}
      @keyframes in{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
    </style><body><div style="display:flex;align-items:center;gap:20px">
      <img src="${iconData}" width="150" height="150" class="wob" style="border:2px solid #402f3b;display:block"/>
      <div class="in">
        <div style="font-size:32px;font-weight:800;color:#402f3b">2〜6人であそべるよ</div>
        <div style="font-size:21px;font-weight:700;color:#1f8f74;margin-top:8px">yuragoo.sasnews.dev</div>
      </div>
    </div></body>`);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(1600);
  },
  { tailSeconds: 1.3 },
);

await browser.close();

const list = resolve(rawDir, "list.txt");
writeFileSync(
  list,
  ["a-title", "b-play", "c-end"].map((n) => `file '${resolve(rawDir, `${n}.mp4`)}'`).join("\n"),
);
const out = resolve(assetsDir, "preview-640x360.mp4");
execFileSync("ffmpeg", [
  "-y",
  "-v",
  "error",
  "-f",
  "concat",
  "-safe",
  "0",
  "-i",
  list,
  "-vf",
  `scale=${W}:${H}:flags=lanczos`,
  "-c:v",
  "libx264",
  "-preset",
  "slow",
  "-crf",
  "24",
  "-pix_fmt",
  "yuv420p",
  "-movflags",
  "+faststart",
  "-an",
  out,
]);
const seconds = Number(
  execFileSync("ffprobe", [
    "-v",
    "error",
    "-show_entries",
    "format=duration,size",
    "-of",
    "default=noprint_wrappers=1",
    out,
  ])
    .toString()
    .replace(/[^\d.\n]/g, "")
    .split("\n")
    .filter(Boolean)[0],
);
const kb = Math.round(statSync(out).size / 1024);
console.log(`wrote ${out} (${seconds.toFixed(2)}s, ${kb} KB)`);
if (seconds >= 10) console.warn("over Discord's 10 second cap");
if (kb > 1024) console.warn("over Discord's 1 MB cap");
