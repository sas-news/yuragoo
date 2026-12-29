// Discord UI-language hint (2026-10-27): the SDK exposes the viewer's CLIENT
// locale through commands.userSettingsGetLocale(), not a `sdk.userLocale`
// property (which the real SDK does not have — the old hint never fired).
// The helper is optional and deadline-bounded: an older client, a rejection or
// a slow bridge must degrade to null instead of delaying the boot chain.
import { describe, expect, test } from "bun:test";
import { readUserLocale, type DiscordSdkLike } from "@yuragoo/platform";

type LocaleCommand = () => Promise<{ locale?: string }>;

const sdk = (command?: LocaleCommand): DiscordSdkLike => ({
  instanceId: "instance-1",
  channelId: "channel-1",
  guildId: "guild-1",
  ready: async () => {},
  commands: {
    authorize: async () => ({ code: "c" }),
    authenticate: async () => ({}),
    shareLink: async () => ({ success: true }),
    openInviteDialog: async () => ({}),
    // exactOptionalPropertyTypes: spread so an absent command stays absent.
    ...(command === undefined ? {} : { userSettingsGetLocale: command }),
  },
  subscribe: async () => ({}),
  unsubscribe: async () => ({}),
});

describe("readUserLocale", () => {
  test("returns the client locale when the command answers", async () => {
    expect(await readUserLocale(sdk(async () => ({ locale: "en-US" })))).toBe("en-US");
    expect(await readUserLocale(sdk(async () => ({ locale: "ja" })))).toBe("ja");
  });

  test("returns null when the client has no locale command", async () => {
    expect(await readUserLocale(sdk())).toBeNull();
  });

  test("returns null on rejection instead of failing the boot", async () => {
    expect(
      await readUserLocale(
        sdk(async () => {
          throw new Error("INVALID_COMMAND");
        }),
      ),
    ).toBeNull();
  });

  test("returns null for malformed payloads", async () => {
    expect(await readUserLocale(sdk(async () => ({ locale: "" })))).toBeNull();
    expect(
      await readUserLocale(sdk(async () => ({}) as unknown as { locale?: string })),
    ).toBeNull();
    expect(
      await readUserLocale(sdk(async () => ({ locale: 42 }) as unknown as { locale?: string })),
    ).toBeNull();
  });

  test("times out to null when the bridge never answers", async () => {
    const pending = sdk(() => new Promise<{ locale?: string }>(() => {}));
    expect(await readUserLocale(pending, 20)).toBeNull();
  });
});
