// Home (`/`): the product entry — creature + title stay, plus the real
// room-create flow. 「部屋を作る」 posts /api/rooms and navigates straight
// into the new room's lobby with the invite secret riding the URL
// fragment (RoomPage reads and erases it before joining).
import { useState } from "react";
import { gameRulesVersion } from "@yuragoo/game-core";
import { HomeCreature } from "./home/HomeCreature";
import { useT } from "./i18n";
import { StatsLink } from "./info/Stats";
import { DISCORD_DIRECTORY_URL } from "./platform/discord-link";
import { DiscordMark } from "./ui/DiscordMark";
import { IntroVideo } from "./ui/IntroVideo";
import { LanguageSwitch } from "./ui/LanguageSwitch";
import { LinkButton } from "./ui/LinkButton";
import { apiOrigin, createRoom } from "./lobby/room-session";
import { Button } from "./ui/Button";
import { LegalFoot } from "./ui/LegalLinks";
import styles from "./App.module.css";

export function App() {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onCreate = (): void => {
    if (busy) return;
    setBusy(true);
    setError(null);
    void createRoom(apiOrigin())
      .then(({ roomId, inviteSecret }) => {
        // The fragment is the only place a raw invite secret may ride —
        // the environment params (?api/?hb) carry along so the room page
        // talks to the same worker.
        window.location.assign(`/r/${roomId}${window.location.search}#${inviteSecret}`);
      })
      .catch((e: Error) => {
        setBusy(false);
        setError(t("へやをつくれませんでした（{detail}）", { detail: e.message }));
      });
  };

  return (
    <main className="app-shell">
      <header className="status-strip header-row">
        <h1>ゆらぐー！</h1>
        <span>rules v{gameRulesVersion}</span>
        <span className="header-end">
          <LanguageSwitch />
        </span>
      </header>
      <div className="stage-area">
        <HomeCreature />
      </div>
      <section className={styles.entry} aria-label={t("はじめる")}>
        <p className={styles.lead}>
          {t("なまえのない生命体を、みんなのひとことで引っ張るパーティーゲーム。")}
        </p>
        <Button variant="big" onClick={onCreate} disabled={busy} data-testid="create-room">
          {busy ? t("つくっています…") : t("部屋を作る")}
        </Button>
        <LinkButton
          variant="bigDiscord"
          href={DISCORD_DIRECTORY_URL}
          target="_blank"
          rel="noreferrer noopener"
          data-testid="play-discord"
        >
          <DiscordMark />
          {t("Discordで遊ぶ")}
        </LinkButton>
        <p className={styles.hint}>{t("アプリを追加して、ボイスチャンネルから起動します")}</p>
        <details className={styles.intro}>
          <summary className={styles.introSummary}>{t("紹介動画を見る（30秒）")}</summary>
          <IntroVideo
            src="/intro/fablessbridge.mp4"
            poster="/intro/fablessbridge-poster.jpg"
            captions="/intro/fablessbridge.ja.vtt"
            label={t("紹介動画")}
          />
          <p className={styles.credit}>
            <a
              href="https://x.com/FablessBridge/status/2120854923957129459"
              target="_blank"
              rel="noreferrer noopener"
            >
              {t("動画: FablessBridge さん（X）")}
            </a>
          </p>
        </details>
        {error !== null && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
      </section>
      <LegalFoot>
        <StatsLink />
      </LegalFoot>
    </main>
  );
}
