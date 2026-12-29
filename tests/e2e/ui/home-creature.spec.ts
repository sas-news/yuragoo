// Home creature interaction (2026-11-17): the landing creature leans toward
// the pointer and reacts to taps. Reduced motion keeps it static.
import { expect, test, type Page } from "@playwright/test";

interface PoseSummary {
  readonly dominantAngleRad: number | null;
  readonly dominance: number;
}

const readPose = (page: Page): Promise<PoseSummary | null> =>
  page.evaluate(() => {
    const canvas = document.querySelector("canvas") as
      | (HTMLCanvasElement & {
          __yuragooCreatureRuntime?: { readPoseSummary: () => PoseSummary };
        })
      | null;
    return canvas?.__yuragooCreatureRuntime?.readPoseSummary() ?? null;
  });

test("pointer follow: the creature leans toward the pointer and reacts to a tap", async ({
  page,
}) => {
  await page.goto("/");
  await page.waitForSelector('[data-testid="creature-stage"][data-status="ready"]', {
    timeout: 20_000,
  });
  const stage = await page.getByTestId("creature-stage").boundingBox();
  expect(stage).not.toBeNull();
  if (stage === null) return;

  // Right side of the stage → dominant attractor is 0 rad (right).
  await page.mouse.move(stage.x + stage.width * 0.92, stage.y + stage.height / 2, { steps: 8 });
  await expect
    .poll(async () => {
      const pose = await readPose(page);
      return pose === null ? 99 : Math.abs(pose.dominantAngleRad ?? 99);
    })
    .toBeLessThan(0.45);
  const pose = await readPose(page);
  expect(pose?.dominance ?? 0).toBeGreaterThan(0.5);
  await expect(page.getByTestId("creature-status")).toHaveText("こっちを みている");

  // A tap produces the ripple + engaged face immediately.
  await page.mouse.click(stage.x + stage.width * 0.3, stage.y + stage.height * 0.7);
  await expect(page.getByTestId("creature-ripple")).toHaveCount(1);
  await expect(page.getByTestId("creature-status")).toHaveText("ちょっと うれしそう");
});

test("reduced motion: the creature stays still and the status is calm", async ({ browser }) => {
  const context = await browser.newContext({
    locale: "ja-JP",
    viewport: { width: 1280, height: 900 },
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  await page.goto("/");
  await page.waitForSelector('[data-testid="creature-stage"][data-status="ready"]', {
    timeout: 20_000,
  });
  const before = await readPose(page);
  const stage = await page.getByTestId("creature-stage").boundingBox();
  expect(stage).not.toBeNull();
  if (stage === null) return;
  await page.mouse.move(stage.x + stage.width * 0.9, stage.y + stage.height / 2, { steps: 8 });
  await page.waitForTimeout(700);
  const after = await readPose(page);
  expect(after?.dominantAngleRad).toBe(before?.dominantAngleRad);
  await expect(page.getByTestId("creature-status")).toHaveText("おちついている");
  await context.close();
});
