// UI language (2026-10-27): the product must be playable in English for the
// App Directory listing. Three entry points have to agree:
//   1. browser locale auto-detection (no query, no stored choice),
//   2. ?lang=ja|en,
//   3. the footer switch, which also clears ?lang= so the choice sticks.
// The Discord client-locale hint itself is covered by tests/unit/platform/locale
// and the adapter spec (a real Activity can't be launched from e2e).
import { expect, test } from "@playwright/test";

const setNavigatorLocale = async (page: import("@playwright/test").Page, tags: string[]) => {
  await page.addInitScript((list) => {
    Object.defineProperty(navigator, "languages", { get: () => list });
    Object.defineProperty(navigator, "language", { get: () => list[0] });
  }, tags);
};

test("default: an English browser gets the English UI, ja browser Japanese", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("create-room")).toHaveText("部屋を作る"); // config pins ja-JP
  await expect(page.locator("html")).toHaveAttribute("lang", "ja");

  await setNavigatorLocale(page, ["en-US", "en"]);
  await page.evaluate(() => localStorage.removeItem("yuragoo:lang"));
  await page.reload();
  await expect(page.getByTestId("create-room")).toHaveText("Create a room");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
});

test("footer switch flips the UI and survives a reload", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("create-room")).toHaveText("部屋を作る");

  await page.getByTestId("lang-en").click();
  await expect(page.getByTestId("create-room")).toHaveText("Create a room");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByTestId("lang-en")).toHaveAttribute("aria-pressed", "true");

  await page.reload();
  await expect(page.getByTestId("create-room")).toHaveText("Create a room");

  await page.getByTestId("lang-ja").click();
  await expect(page.getByTestId("create-room")).toHaveText("部屋を作る");
});

test("?lang=en wins on load, and the switch removes it so the pick sticks", async ({ page }) => {
  await page.goto("/?lang=en");
  await expect(page.getByTestId("create-room")).toHaveText("Create a room");

  await page.getByTestId("lang-ja").click();
  await expect(page.getByTestId("create-room")).toHaveText("部屋を作る");
  expect(new URL(page.url()).searchParams.has("lang")).toBe(false);

  await page.reload();
  await expect(page.getByTestId("create-room")).toHaveText("部屋を作る");
});

test("the room language setting is separate from the viewer's UI language", async ({ page }) => {
  // The lobby carries two different things: the ROOM language (shared scenario
  // /choices/ending text, host-owned) and the per-viewer UI language (footer).
  // An English UI must not silently flip the shared room language.
  await page.goto("/");
  await page.getByTestId("lang-en").click();
  await page.getByTestId("create-room").click();
  await page.waitForURL(/\/r\//);
  await page.getByLabel(/Name/).fill("Lang QA");
  await page.getByRole("button", { name: "Join the room" }).click();

  const lobby = page.locator("main");
  await expect(lobby.getByText("Room language")).toBeVisible();
  // Room default stays Japanese even though the viewer UI is English.
  await expect(lobby.getByRole("button", { name: "Japanese" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  // ...and the footer UI switch is still reachable inside the lobby.
  await expect(page.getByTestId("lang-ja")).toBeVisible();
});
