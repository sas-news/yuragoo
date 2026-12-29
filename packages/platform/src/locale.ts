// Discord UI-language hint (2026-10-27 fix): the Activity's viewer locale is
// the Discord CLIENT language, which is not what navigator.language reports
// inside the embedded iframe (that follows the host/OS language), so an
// English-Discord user on a Japanese machine used to get the Japanese UI.
// The SDK exposes it as commands.userSettingsGetLocale() after ready(); the
// old code read a non-existent `sdk.userLocale` property, so the hint never
// fired (see bootstrap.ts). Optional on older clients and never worth failing
// a boot over: everything degrades to null and the UI keeps its resolution
// chain (?lang= -> storage -> hint -> navigator -> en).
import type { DiscordSdkLike } from "./discord";

export const USER_LOCALE_TIMEOUT_MS = 3_000;

const withTimeout = <T>(work: Promise<T>, ms: number, label: string): Promise<T> =>
  Promise.race([
    work,
    new Promise<never>((_resolve, reject) =>
      (globalThis as { setTimeout?: (fn: () => void, ms: number) => unknown }).setTimeout?.(
        () => reject(new Error(`timeout:${label}`)),
        ms,
      ),
    ),
  ]);

export const readUserLocale = async (
  sdk: Pick<DiscordSdkLike, "commands">,
  timeoutMs: number = USER_LOCALE_TIMEOUT_MS,
): Promise<string | null> => {
  const getLocale = sdk.commands.userSettingsGetLocale;
  if (typeof getLocale !== "function") return null;
  try {
    const res = await withTimeout(getLocale(), timeoutMs, "user-locale");
    const locale = res?.locale;
    return typeof locale === "string" && locale !== "" ? locale : null;
  } catch {
    // Older client, bridge hiccup or slow answer — the hint is optional.
    return null;
  }
};
