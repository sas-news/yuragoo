// Platform bootstrap (Task 34): picks the running platform from an
// explicit signal — never from iframe detection alone. ?platform=discord
// (or the embedded-app-sdk injecting its frame_id query) selects the
// Discord adapter; everything else stays the browser adapter. The SDK
// is loaded lazily so the plain web build never downloads it.
import {
  BrowserAdapter,
  DiscordAdapter,
  classifyDiscordError,
  discordErrorCopy,
  establishDiscordSession,
  readUserLocale,
  type ClassifiedError,
  type DiscordSdkLike,
  type DiscordSession,
  type PlatformAdapter,
} from "@yuragoo/platform";
import { apiOrigin, type JoinedSession } from "../lobby/room-session";

export type PlatformKind = "browser" | "discord";

// Detection: an explicit ?platform=discord param OR the Activity query
// params the Discord client injects (frame_id + instance_id). The param
// check alone decides — window.top comparisons proved flaky across
// Discord desktop embeds, so iframe-ness never decides by itself.
const discordParam = (): boolean => {
  const q = new URLSearchParams(window.location.search);
  return q.get("platform") === "discord" || q.has("frame_id");
};

export const platformKind = (): PlatformKind => (discordParam() ? "discord" : "browser");

export const platformAdapter = (): PlatformAdapter =>
  platformKind() === "discord" ? DiscordAdapter : BrowserAdapter;

// The injected SDK factory — tests/e2e swap in DiscordSDKMock; production
// lazy-imports the real package so browser bundles never fetch it.
export type SdkFactory = (clientId: string) => Promise<DiscordSdkLike>;

declare global {
  interface Window {
    __yuragooSdkFactory?: SdkFactory;
    __yuragooPlatform?: {
      bootPlatform: typeof bootPlatform;
      watchLayout: typeof import("@yuragoo/platform").watchLayout;
      DISCORD_EVENTS: typeof import("@yuragoo/platform").DISCORD_EVENTS;
    };
  }
}

const realSdkFactory: SdkFactory = async (clientId) => {
  const m = await import("@discord/embedded-app-sdk");
  return new m.DiscordSDK(clientId) as unknown as DiscordSdkLike;
};

// The application id is build config (it ships in the Activity URL), and
// the e2e bundle's deterministic dummy lets adapter specs run the gate.
export const discordClientId = (): string =>
  import.meta.env.VITE_DISCORD_CLIENT_ID ?? (import.meta.env.MODE === "e2e" ? "e2e-client" : "");

// The gate hands off with history.pushState (a full navigation rewrites
// document.referrer and breaks the RPC bridge — Task 47e), so the page and
// this module lifetime survive the gate. ONE module-level memo is shared by
// bootPlatform AND the lobby's share button: a second DiscordSDK instance
// would post commands on a bridge that never ran ready()/authenticate(),
// which is exactly why the invite modal used to error every time.
let sdkPromise: Promise<DiscordSdkLike> | null = null;
export const getDiscordSdk = (clientId: string): Promise<DiscordSdkLike> => {
  sdkPromise ??= (window.__yuragooSdkFactory ?? realSdkFactory)(clientId);
  return sdkPromise;
};

export interface PlatformBoot {
  readonly kind: PlatformKind;
  readonly adapter: PlatformAdapter;
  readonly sdk: DiscordSdkLike | null;
  readonly session: DiscordSession | null;
  // Discord client locale (null on the browser / older clients) — the UI
  // language hint the gate hands to i18n's applyHint.
  readonly locale: string | null;
}

export interface BootResult {
  readonly boot: PlatformBoot;
  readonly error: ClassifiedError | null;
}

// The shared post step for the server exchange — the endpoint lives on
// the worker (Task 35), not the SDK, so it goes through the same origin
// resolution as every other room call.
const exchangeToken =
  (origin: string) =>
  async (code: string): Promise<string> => {
    const res = await fetch(`${origin}/api/discord/token`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code }),
    });
    if (!res.ok) throw new Error(`discord-auth-${res.status}`);
    const body = (await res.json()) as { access_token?: unknown };
    if (typeof body.access_token !== "string" || body.access_token === "") {
      throw new Error("discord-auth-empty");
    }
    return body.access_token;
  };

// Boot the platform once per page load. On discord the full auth chain
// runs here so every later screen can assume a verified session — a
// failure surfaces as a classified error the caller can render + retry.
// The SDK comes from getDiscordSdk, not a fresh factory call: a second
// DiscordSDK instance would post commands on a bridge that never ran
// ready()/authenticate() (the share button's every-click failure).
export const bootPlatform = async (
  clientId: string,
  onStage?: (stage: string) => void,
): Promise<BootResult> => {
  const kind = platformKind();
  const adapter = platformAdapter();
  if (kind === "browser") {
    return { boot: { kind, adapter, sdk: null, session: null, locale: null }, error: null };
  }
  if (clientId === "") {
    // No application id configured — the Activity can never authorize.
    return {
      boot: { kind, adapter, sdk: null, session: null, locale: null },
      error: { kind: "unavailable", retryable: false },
    };
  }
  try {
    onStage?.("sdk-load");
    const sdk = await Promise.race([
      getDiscordSdk(clientId),
      new Promise<never>((_r, reject) =>
        setTimeout(() => reject(new Error("timeout:sdk-load")), 15_000),
      ),
    ]);
    const session = await establishDiscordSession({
      sdk,
      clientId,
      exchangeToken: exchangeToken(apiOrigin()),
      // exactOptionalPropertyTypes: spread so an absent hook stays absent.
      ...(onStage === undefined ? {} : { stage: onStage }),
      deadlineMs: 30_000,
    });
    // readUserLocale is optional + deadline-bounded, so a slow/old client
    // never delays the join; the gate applies the hint once it lands.
    const locale = await readUserLocale(sdk);
    return { boot: { kind, adapter, sdk, session, locale }, error: null };
  } catch (error) {
    return {
      boot: { kind, adapter, sdk: null, session: null, locale: null },
      error: classifyDiscordError(error),
    };
  }
};

// Soft Japanese copy for a classified failure — one place so retry UIs
// never hand-roll messages.
export const platformErrorText = (error: ClassifiedError): string => discordErrorCopy(error.kind);

// Re-exports so screens import one module.
export type { DiscordSession, JoinedSession };
