// Discord entry gate (Task 34): when the page boots inside an Activity,
// the SDK auth chain runs here before any game UI — ready -> authorize
// -> server exchange -> authenticate -> instance join. Failures render
// the classified copy with a retry button; success stashes the room
// session and hands off to RoomPage IN PLACE — a real navigation would
// rewrite document.referrer to our own proxy URL, and the SDK's RPC
// bridge uses it as postMessage's targetOrigin: every later command
// (ready, shareLink) would be silently dropped (Task 47e).
import { lazy, Suspense, useEffect, useState } from "react";
import type { ClassifiedError, DiscordSession } from "@yuragoo/platform";
import { useI18nControls, useT } from "../i18n";
import { apiOrigin, saveSession } from "../lobby/room-session";
import { Button } from "../ui/Button";
import { LanguageSwitch } from "../ui/LanguageSwitch";
import { bootPlatform, platformErrorText } from "./bootstrap";

export interface DiscordGateProps {
  readonly clientId: string;
}

// POST /api/rooms/discord/join (Task 35 contract): the verified access
// token + activity instance id are the whole proof — no invite secret,
// no self-declared name. The response hands back the seat credentials.
interface JoinedDiscord {
  readonly roomId: string;
  readonly playerId: string;
  readonly sessionToken: string;
  readonly reconnectToken: string;
  readonly lobbyWaiting: boolean;
  readonly displayName: string | null;
}

const joinDiscordRoom = async (session: DiscordSession): Promise<JoinedDiscord> => {
  const res = await fetch(`${apiOrigin()}/api/rooms/discord/join`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      instanceId: session.instanceId,
      accessToken: session.accessToken,
    }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
    throw new Error(typeof body?.error === "string" ? body.error : `http-${res.status}`);
  }
  return (await res.json()) as JoinedDiscord;
};

const RoomPageLazy = lazy(() => import("../lobby/RoomPage"));

export function DiscordGate({ clientId }: DiscordGateProps) {
  const t = useT();
  const { applyHint } = useI18nControls();
  const [error, setError] = useState<ClassifiedError | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [joinedRoomId, setJoinedRoomId] = useState<string | null>(null);

  // attempt re-arms the auth chain on retry.
  // biome-ignore lint/correctness/useExhaustiveDependencies: retry counter
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const { boot, error: bootError } = await bootPlatform(clientId);
      if (cancelled) return;
      // The client's own UI locale (not the OS/browser one, which is what
      // navigator gives us inside the iframe) — a soft hint only, never
      // stomping ?lang=/storage. bootstrap asks userSettingsGetLocale()
      // during the boot chain; null on older clients.
      applyHint(boot.locale);
      if (bootError !== null || boot.session === null) {
        setError(bootError ?? { kind: "unavailable", retryable: false });
        return;
      }
      const joined = await joinDiscordRoom(boot.session).catch(
        (e: unknown): Error => (e instanceof Error ? e : new Error(String(e))),
      );
      if (cancelled) return;
      if (joined instanceof Error) {
        setError({ kind: "auth", retryable: true });
        console.log("[discord-gate] join failed", joined.message);
        return;
      }
      saveSession(joined.roomId, {
        playerId: joined.playerId,
        sessionToken: joined.sessionToken,
        reconnectToken: joined.reconnectToken,
        displayName: joined.displayName,
        lobbyWaiting: joined.lobbyWaiting,
      });
      // SPA hand-off: pushState keeps document.referrer pointed at the
      // Discord client — the SDK bridge lives on it — and keeps the whole
      // injected query (frame_id/instance_id/platform) on the URL so
      // platformKind()/new SDK constructions still resolve. The gate's
      // authenticated SDK instance also survives on this page.
      window.history.pushState(null, "", `/r/${joined.roomId}${window.location.search}`);
      setJoinedRoomId(joined.roomId);
    })();
    return () => {
      cancelled = true;
    };
  }, [clientId, attempt]);

  if (joinedRoomId !== null) {
    return (
      <Suspense fallback={<main>{t("読み込み中…")}</main>}>
        <RoomPageLazy />
      </Suspense>
    );
  }
  return (
    <main className="app-shell" data-testid="discord-gate">
      <header className="status-strip header-row">
        <h1>ゆらぐー！</h1>
        <span className="header-end">
          <LanguageSwitch />
        </span>
      </header>
      {error === null ? (
        <p className="status-strip" data-testid="discord-booting">
          {t("Discordと つながっています…")}
        </p>
      ) : (
        <section className="status-strip" aria-live="polite">
          <p data-testid="discord-error">{t(platformErrorText(error))}</p>
          {error.retryable && (
            <Button
              data-testid="discord-retry"
              onClick={() => {
                setError(null);
                setAttempt((n) => n + 1);
              }}
            >
              {t("もういちど")}
            </Button>
          )}
        </section>
      )}
    </main>
  );
}
