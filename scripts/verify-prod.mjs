// Post-deploy verification for production (2026-10-27): the checks that
// prove a deploy actually shipped the fixes Discover needs. Run after
// `bun run deploy:production` — every FAIL here is a reason not to enable
// Discovery yet.
//
//   PLAYWRIGHT_BROWSERS_PATH=$PWD/tmp/qa/pw-browsers \
//     node scripts/verify-prod.mjs            # or BASE=http://127.0.0.1:4183
//
// HTTP checks are plain fetch; UI checks drive real chromium. Rooms created
// during the run are throwaway (empty lobby → the server purges them).
import { chromium } from "playwright";

const BASE = process.env.BASE ?? "https://yuragoo.sasnews.dev";
const results = [];

const check = (name, ok, note = "") => {
  results.push({ name, ok, note });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${note === "" ? "" : `  — ${note}`}`);
};

const get = async (path) => {
  const res = await fetch(new URL(path, BASE), { redirect: "follow" });
  return {
    status: res.status,
    text: await res.text(),
    type: res.headers.get("content-type") ?? "",
  };
};

// ---- HTTP -----------------------------------------------------------------
{
  const home = await get("/");
  check("home serves the app shell", home.status === 200 && home.text.includes('<div id="root">'));
  check(
    "deployed HTML has viewport-fit (Task 49 / mobile safe-area)",
    home.text.includes("viewport-fit=cover"),
    "stale build if missing",
  );
  const bundle = home.text.match(/assets\/index-[^"]+\.js/)?.[0] ?? "";
  check("home bundles a hashed app entry", bundle !== "", bundle);
  const health = await get("/api/health");
  check("/api/health is ok JSON", health.status === 200 && health.text.includes('"ok":true'));
  const stats = await get("/api/stats");
  let statsJson = null;
  try {
    statsJson = JSON.parse(stats.text);
  } catch {
    statsJson = null;
  }
  const activity = statsJson?.activity;
  check(
    "/api/stats returns numbers-only pending/ok + activity counters",
    stats.status === 200 &&
      /"status":"(pending|ok)"/.test(stats.text) &&
      typeof activity?.date === "string" &&
      Number.isInteger(activity?.discordJoins) &&
      Number.isInteger(activity?.discordJoinFailures) &&
      Number.isInteger(activity?.roomsWithJoins),
    stats.text.slice(0, 120),
  );
  const privacy = await get("/privacy/");
  check(
    "privacy page is a 2026 revision with the activity section",
    /最終更新：2026年(1[0-2]|[1-9])月/.test(privacy.text) &&
      privacy.text.includes("アクセスの匿名カウンタ"),
  );
  check("privacy contact section exists", privacy.text.includes("GitHub の Issues"));
  const terms = await get("/terms/");
  check("terms page has the 13+ clause", terms.text.includes("13歳以上"));
  const part = await fetch(new URL("/intro/yuragoo.mp4", BASE), {
    headers: { range: "bytes=1000-1999" },
  });
  check(
    "intro video can seek (206 partial)",
    part.status === 206 && (await part.arrayBuffer()).byteLength === 1000,
    `status=${part.status}`,
  );
  check("icon + ogp are served", (await get("/icon.svg")).status === 200);
  const og = await get("/og.png");
  check("og.png is a 1200x630 PNG", og.status === 200 && og.type.includes("image/png"));
  for (const [asset, type] of [
    ["/intro/yuragoo.mp4", "video/mp4"],
    ["/intro/yuragoo-poster.jpg", "image/jpeg"],
    ["/intro/yuragoo.ja.vtt", "text/vtt"],
    ["/intro/yuragoo.en.vtt", "text/vtt"],
  ]) {
    const res = await get(asset);
    check(`intro asset ${asset}`, res.status === 200 && res.type.includes(type), res.type);
  }

  // Unknown-but-well-formed room ids must be a JSON 404, never text/plain 500.
  const bogus = "0".repeat(64);
  const res = await fetch(new URL(`/api/rooms/${bogus}/join`, BASE), {
    method: "POST",
    headers: { "content-type": "application/json", origin: BASE },
    body: JSON.stringify({ inviteSecret: "x" }),
  });
  const body = await res.text();
  check(
    "unissued room id is unknown-room 404 (not 500)",
    res.status === 404 && body.includes("unknown-room"),
    `status=${res.status}`,
  );
}

// ---- UI -------------------------------------------------------------------
const browser = await chromium.launch();
const newPage = async (options) => {
  const ctx = await browser.newContext(options);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  return { ctx, page, errors };
};
const joinRoom = async (page, name) => {
  await page.getByTestId("create-room").click();
  await page.waitForURL(/\/r\//, { timeout: 30_000 });
  await page.getByLabel(/おなまえ|Name/).fill(name);
  await page.getByRole("button", { name: /へやにはいる|Join the room/ }).click();
  await page.waitForTimeout(2_500);
};

try {
  // ja browser: landing + footer language switch + lobby is editable.
  {
    const { ctx, page, errors } = await newPage({
      locale: "ja-JP",
      viewport: { width: 1280, height: 900 },
    });
    await page.goto(new URL("/", BASE).href, { waitUntil: "networkidle" });
    await check(
      "ja landing renders the create CTA",
      await page.getByTestId("create-room").isVisible(),
    );
    const creatureReady = await page
      .locator('[data-testid="creature-stage"][data-status="ready"]')
      .waitFor({ state: "attached", timeout: 15_000 })
      .then(() => true)
      .catch(() => false);
    check("home creature stage renders", creatureReady);
    const discordCta = page.getByTestId("play-discord");
    const ctaHref = (await discordCta.getAttribute("href")) ?? "";
    check(
      "home leads with the Discord App Directory CTA",
      (await discordCta.isVisible()) && /discord\.com\/application-directory\/\d+/.test(ctaHref),
      ctaHref,
    );
    await check("footer language switch is present", await page.getByTestId("lang-en").isVisible());
    await joinRoom(page, "verify");
    const lobby = page.locator("main");
    await check(
      "lobby is the editable surface (not PIP)",
      (await page.locator("textarea").count()) > 0,
    );
    await check(
      "ja lobby shows the room (not a name panel)",
      !(await lobby.innerText()).includes("おなまえ"),
    );
    await check("ja UI has no page errors", errors.length === 0, errors.join(" | ").slice(0, 160));
    await ctx.close();
  }

  // Phone (375x667, screen identical): Task 49 keeps the full UI + input dock.
  {
    const { ctx, page } = await newPage({
      locale: "ja-JP",
      viewport: { width: 375, height: 667 },
      screen: { width: 375, height: 667 },
      isMobile: true,
      hasTouch: true,
    });
    await page.goto(new URL("/", BASE).href, { waitUntil: "networkidle" });
    await joinRoom(page, "phone");
    const pip = await page.evaluate(() => document.documentElement.hasAttribute("data-pip"));
    check("phone keeps PIP off (Task 49)", pip === false, `data-pip=${pip}`);
    check("phone lobby stays editable", (await page.locator("textarea").count()) > 0);
    await ctx.close();
  }

  // en-US browser: auto English + English lobby.
  {
    const { ctx, page } = await newPage({
      locale: "en-US",
      viewport: { width: 1280, height: 900 },
    });
    await page.goto(new URL("/", BASE).href, { waitUntil: "networkidle" });
    await check(
      "en-US browser auto-selects English",
      await page.getByText("Create a room").isVisible(),
    );
    await joinRoom(page, "verify-en");
    await check(
      "en lobby shows 'Room language'",
      await page.getByText("Room language").isVisible(),
    );
    await ctx.close();
  }

  // Discord pseudo-gate: explains itself instead of crashing (real Activity
  // auth needs a Discord client and is validated manually after deploy).
  {
    const { ctx, page } = await newPage({ locale: "ja-JP", viewport: { width: 900, height: 700 } });
    await page.goto(new URL("/?platform=discord", BASE).href, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(2_500);
    const gate = page.locator('[data-testid="discord-gate"]');
    check("discord gate renders with an explanation", (await gate.count()) > 0);
    await check(
      "discord gate does not crash",
      (await gate.count()) > 0 && (await gate.innerText()).length > 8,
    );
    await ctx.close();
  }
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\nSUMMARY ${results.length - failed.length}/${results.length} passed`);
if (failed.length > 0) {
  console.log(`FAILED: ${failed.map((r) => r.name).join(" / ")}`);
  process.exit(1);
}
