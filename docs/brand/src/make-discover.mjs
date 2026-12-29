// Discover / App Directory image assets (docs/discover/assets):
//   - icon-1024.png / icon-512.png   square, opaque, 512+ (portal icon)
//   - cover-1024x576.png             16:9, >=1024 wide (Activity shelf cover art;
//                                    Discord also shows it at 13:11, so every
//                                    meaningful element lives in the centred
//                                    13:11 safe area — see README)
//   - background-1920x1080.png       Activity grid backdrop, art at the edges
//   - background-1024x576.png        spec-minimum fallback
//   - audit/*.png                    downscaled review copies (small-size
//                                    legibility, 13:11 crop, 64px icon)
//
// The icon is a VECTOR re-render of the same rest pose the game draws:
// the silhouette comes from @yuragoo/creature's canonicalPose (the exact
// panel replay used in the kamishibai ending), with the face geometry
// copied from apps/web/src/results/Panel.tsx. Captures cannot be used for
// the icon because the live renderer draws its orbit guide lines on top
// of the blob — at 512-1024px those read as scratches. The cover/background
// still use the real renderer captures (docs/brand/src/captures/*.png).
//
// Fonts: M PLUS Rounded 1c (the app's display face) from Google Fonts,
// waited on via document.fonts.ready — same convention as make-brand.mjs.
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { canonicalPose } from "@yuragoo/creature";
import { cap, FONT, FONT_LINK, pull, rings } from "./creature.mjs";

const dir = dirname(fileURLToPath(import.meta.url));
const brandDir = resolve(dir, "..");
const assetsDir = resolve(dir, "../../discover/assets");
const auditDir = resolve(assetsDir, "audit");
mkdirSync(auditDir, { recursive: true });

const INK = "#402f3b";
const MUTED = "#715e6b";
const CREAM = "#fff7e8";
const MINT_DEEP = "#1f8f74";

// ---- icon: vector rest pose (silhouette from the real replay pipeline) ----
const pose = canonicalPose([0.25, 0.25, 0.25, 0.25]);
const xs = pose.contour.map((p) => p.x);
const ys = pose.contour.map((p) => p.y);
const minX = Math.min(...xs);
const maxX = Math.max(...xs);
const minY = Math.min(...ys);
const maxY = Math.max(...ys);
// S = px per rig unit; body spans ~78% of the 1024 canvas.
const S = (1024 * 0.78) / Math.max(maxX - minX, maxY - minY);
const OXC = 512 - ((minX + maxX) / 2) * S;
const OYC = 512 - ((minY + maxY) / 2) * S;
const rig = (x, y) => [OXC + x * S, OYC + y * S];
const bodyPath = `${pose.contour
  .map(
    (p, i) =>
      `${i === 0 ? "M" : "L"} ${rig(p.x, p.y)
        .map((v) => v.toFixed(1))
        .join(" ")}`,
  )
  .join(" ")} Z`;
// Face geometry mirrors apps/web/src/results/Panel.tsx (SCALE -> S).
const face = rig(pose.centroid.x + pose.gaze.x * 0.16, pose.centroid.y + pose.gaze.y * 0.16);
const [fx, fy] = face;
const eye = (side) => {
  const cx = fx + side * 0.32 * S;
  const cy = fy - 0.1 * S;
  // Real eye whites are flat-sided polygons (not ellipses); 7-gon reads true.
  const pts = Array.from({ length: 7 }, (_, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / 7;
    return `${(cx + Math.cos(a) * 0.19 * S).toFixed(1)} ${(cy + Math.sin(a) * 0.215 * S).toFixed(1)}`;
  });
  const pr = 0.088 * S;
  return `<g><path d="M ${pts.join(" L ")} Z" fill="#f0fef7"/>
    <path d="M ${cx} ${cy - pr * 1.15} L ${cx + pr * 0.8} ${cy} L ${cx} ${cy + pr * 1.15} L ${cx - pr * 0.8} ${cy} Z" fill="${INK}"/></g>`;
};
const mouthY = fy + 0.31 * S;
const mouthR = 0.12 * S;
const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" role="img" aria-label="ゆらぐー！">
  <title>ゆらぐー！ アプリアイコン</title>
  <defs>
    <radialGradient id="halo" cx="50%" cy="44%" r="58%">
      <stop offset="0%" stop-color="#dff9ef" stop-opacity="0.95"/>
      <stop offset="100%" stop-color="${CREAM}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="body" x1="18%" y1="8%" x2="82%" y2="96%">
      <stop offset="0%" stop-color="#a9e9d6"/>
      <stop offset="55%" stop-color="#9ee6cf"/>
      <stop offset="100%" stop-color="#8bdfc7"/>
    </linearGradient>
  </defs>
  <rect width="1024" height="1024" fill="${CREAM}"/>
  <circle cx="512" cy="494" r="430" fill="url(#halo)"/>
  <path d="${bodyPath}" fill="url(#body)"/>
  <ellipse cx="${(fx - 0.3 * S).toFixed(1)}" cy="${(fy - 0.36 * S).toFixed(1)}" rx="${(0.42 * S).toFixed(1)}" ry="${(0.26 * S).toFixed(1)}" fill="#daf7ec" opacity="0.95" transform="rotate(-16 ${fx.toFixed(1)} ${fy.toFixed(1)})"/>
  ${eye(-1)}${eye(1)}
  <path d="M ${(fx + 0.098 * S).toFixed(1)} ${mouthY.toFixed(1)} A ${mouthR.toFixed(1)} ${mouthR.toFixed(1)} 0 0 1 ${(fx - 0.098 * S).toFixed(1)} ${mouthY.toFixed(1)}" fill="none" stroke="${INK}" stroke-width="${(0.035 * S).toFixed(1)}" stroke-linecap="round"/>
</svg>`;

// ---- cover: 16:9 with every meaningful element inside the 13:11 crop ----
// 13:11 of 576 tall = 681 wide -> x 172..853 stays visible in both ratios.
const cover = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 576" role="img" aria-label="ゆらぐー！ カバーアート">
  <title>ゆらぐー！ カバーアート</title>
  <rect width="1024" height="576" fill="${CREAM}"/>
  ${rings(52, 86, 74)} ${rings(986, 512, 78)} ${rings(720, 420, 96)}
  <image href="${cap("stretch")}" x="536" y="252" width="310" height="310"/>
  ${pull(300, 505, 622, 492, 460, 556, "#5f7fdb")}
  <g font-family="${FONT}">
    <text x="190" y="200" font-size="118" font-weight="800" fill="${INK}">ゆらぐー！</text>
    <text x="194" y="280" font-size="38" font-weight="700" fill="${MUTED}">ことばで引っ張る</text>
    <text x="194" y="326" font-size="38" font-weight="700" fill="${MUTED}">パーティーゲーム。</text>
    <circle cx="206" cy="372" r="9" fill="#e0709a" stroke="${INK}" stroke-width="2"/>
    <text x="228" y="382" font-size="31" font-weight="700" fill="${MINT_DEEP}">2〜6人であそべるよ</text>
  </g>
</svg>`;

// ---- background: reuse the reviewed Activity grid art at 2 densities ----
const backgroundSvg = readFileSync(resolve(brandDir, "src/background.svg"), "utf8");

const jobs = [
  { svg: icon, w: 1024, h: 1024, out: resolve(assetsDir, "icon-1024.png") },
  { svg: icon, w: 512, h: 512, out: resolve(assetsDir, "icon-512.png") },
  { svg: cover, w: 1024, h: 576, out: resolve(assetsDir, "cover-1024x576.png") },
  { svg: backgroundSvg, w: 1920, h: 1080, out: resolve(assetsDir, "background-1920x1080.png") },
  { svg: backgroundSvg, w: 1024, h: 576, out: resolve(assetsDir, "background-1024x576.png") },
];

const browser = await chromium.launch();
for (const j of jobs) {
  const page = await browser.newPage({ viewport: { width: j.w, height: j.h } });
  await page.setContent(
    `${FONT_LINK}<body style="margin:0;background:${CREAM}">${j.svg.replace("<svg ", `<svg width="${j.w}" height="${j.h}" `)}</body>`,
  );
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(250);
  const png = await page.screenshot({ type: "png" });
  // Drop the alpha channel — the portal wants opaque icons/images.
  const rgba = `${j.out}.rgba.png`;
  writeFileSync(rgba, png);
  execFileSync("ffmpeg", ["-y", "-v", "error", "-i", rgba, "-pix_fmt", "rgb24", j.out]);
  unlinkSync(rgba);
  console.log("wrote", j.out);
}
await browser.close();

// ---- audit crops: what Discord actually displays (small + 13:11) ----
const ff = (input, vf, out) =>
  execFileSync("ffmpeg", ["-y", "-v", "error", "-i", input, "-vf", vf, "-frames:v", "1", out]);
const coverPng = resolve(assetsDir, "cover-1024x576.png");
const icon1024 = resolve(assetsDir, "icon-1024.png");
ff(
  coverPng,
  "crop=681:576:172:0,scale=306:259:flags=lanczos",
  resolve(auditDir, "cover-13x11-crop.png"),
);
ff(coverPng, "scale=320:180:flags=lanczos", resolve(auditDir, "cover-320x180.png"));
ff(icon1024, "scale=64:64:flags=lanczos", resolve(auditDir, "icon-64.png"));
ff(icon1024, "scale=128:128:flags=lanczos", resolve(auditDir, "icon-128.png"));
ff(
  resolve(assetsDir, "background-1920x1080.png"),
  "scale=480:270:flags=lanczos",
  resolve(auditDir, "background-480x270.png"),
);
console.log("wrote audit crops");
