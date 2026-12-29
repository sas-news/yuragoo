// Home CTAs (2026-11-17): the browser action stays the primary (big) button —
// it must never look like web play is unavailable — and the Discord promo is
// a blurple link below it. The FablessBridge intro uses a custom player (no
// native browser chrome) inside a collapsed disclosure.
import { expect, test } from "@playwright/test";

const DIRECTORY = /^https:\/\/discord\.com\/application-directory\/\d+$/;

test("home: browser action stays primary, Discord promo sits below it", async ({ page }) => {
  await page.goto("/");
  const create = page.getByTestId("create-room");
  const discord = page.getByTestId("play-discord");
  await expect(create).toBeVisible();
  await expect(create).toHaveText("部屋を作る");
  await expect(discord).toBeVisible();
  await expect(discord).toHaveText("Discordで遊ぶ");
  const createBox = await create.boundingBox();
  const discordBox = await discord.boundingBox();
  expect(createBox).not.toBeNull();
  expect(discordBox).not.toBeNull();
  expect((createBox?.y ?? 0) < (discordBox?.y ?? 0)).toBe(true);
  await expect(discord).toHaveAttribute("href", DIRECTORY);
  await expect(discord).toHaveAttribute("target", "_blank");
  await expect(discord).toHaveAttribute("rel", /noreferrer/);
  // Same chamfered plate as the browser action above (equal height), only
  // the fill changes: Discord blurple via the ::after plate.
  const createBoxFinal = await create.boundingBox();
  const discordBoxFinal = await discord.boundingBox();
  expect(Math.abs((createBoxFinal?.height ?? 0) - (discordBoxFinal?.height ?? 0))).toBeLessThan(2);
  const plate = await discord.evaluate((el) => getComputedStyle(el, "::after").backgroundColor);
  expect(plate).toBe("rgb(88, 101, 242)");
  // The Discord mark rides inside the link.
  expect(await discord.locator("svg").count()).toBe(1);
});

test("home: intro video is collapsed, custom-played and credited", async ({ page }) => {
  await page.goto("/");
  const video = page.getByTestId("intro-video");
  // No native browser controls — the player is ours.
  await expect(video).not.toHaveAttribute("controls");
  await expect(video).toHaveAttribute("poster", "/intro/fablessbridge-poster.jpg");
  await expect(video.locator("source")).toHaveAttribute("src", "/intro/fablessbridge.mp4");
  await expect(video.locator("track")).toHaveAttribute("src", "/intro/fablessbridge.ja.vtt");

  const summary = page.getByText("紹介動画を見る（30秒）");
  await expect(summary).toBeVisible();
  await expect(video).toBeHidden();
  await summary.click();
  await expect(video).toBeVisible();
  await expect(page.getByTestId("intro-play")).toBeVisible();
  await expect(page.getByLabel("再生位置")).toBeVisible();

  await page.getByTestId("intro-play").click();
  await expect(page.getByTestId("intro-play")).toHaveCount(0);
  await expect(page.getByTestId("intro-toggle")).toHaveAttribute("aria-label", "一時停止");
  await expect.poll(() => video.evaluate((el) => !(el as HTMLVideoElement).paused)).toBe(true);

  await expect(page.getByRole("link", { name: "動画: FablessBridge さん（X）" })).toHaveAttribute(
    "href",
    /x\.com\/FablessBridge\/status\//,
  );
});

test("home: the CTA is localised", async ({ page }) => {
  await page.goto("/?lang=en");
  await expect(page.getByTestId("create-room")).toHaveText("Create a room");
  await expect(page.getByTestId("play-discord")).toHaveText("Play on Discord");
  await expect(page.getByText("Watch the intro (30s)")).toBeVisible();
});
