// Custom video player for the intro on the home page. The browser's
// native control chrome clashes with the paper-theatre look, so the video is
// rendered without `controls`: a tap-to-play poster overlay, then a slim ink
// control bar (play/pause, time, seek, mute, fullscreen). The film's words
// are Japanese and already on screen, so subtitles show for English only.
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale, useT } from "../i18n";
import styles from "./IntroVideo.module.css";

export interface IntroVideoProps {
  readonly src: string;
  readonly poster: string;
  readonly label: string;
}

const clock = (seconds: number): string => {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
};

const PlayIcon = ({ big = false }: { readonly big?: boolean }) => (
  <svg className={big ? styles.bigIcon : styles.icon} viewBox="0 0 24 24" aria-hidden="true">
    <path d="M8 5v14l11-7-11-7Z" fill="currentColor" />
  </svg>
);

const PauseIcon = () => (
  <svg className={styles.icon} viewBox="0 0 24 24" aria-hidden="true">
    <path d="M7 5h4v14H7zM14 5h4v14h-4z" fill="currentColor" />
  </svg>
);

const ReplayIcon = () => (
  <svg className={styles.bigIcon} viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 5V2L7 6.5 12 11V8a5 5 0 1 1-5 5H5a7 7 0 1 0 7-8Z" fill="currentColor" />
  </svg>
);

const SoundIcon = ({ muted }: { readonly muted: boolean }) => (
  <svg className={styles.icon} viewBox="0 0 24 24" aria-hidden="true">
    <path d="M4 9v6h4l5 4V5L8 9H4Z" fill="currentColor" />
    {muted ? (
      <path d="m16 9 5 5m0-5-5 5" stroke="currentColor" strokeWidth="1.8" fill="none" />
    ) : (
      <path
        d="M16 8.5a4.5 4.5 0 0 1 0 7M18.5 6a7.5 7.5 0 0 1 0 12"
        stroke="currentColor"
        strokeWidth="1.6"
        fill="none"
        strokeLinecap="round"
      />
    )}
  </svg>
);

const FullscreenIcon = () => (
  <svg className={styles.icon} viewBox="0 0 24 24" aria-hidden="true">
    <path
      d="M5 10V5h5M14 5h5v5M19 14v5h-5M10 19H5v-5"
      stroke="currentColor"
      strokeWidth="1.8"
      fill="none"
      strokeLinecap="round"
    />
  </svg>
);

export function IntroVideo(props: IntroVideoProps) {
  const t = useT();
  const locale = useLocale();
  const playerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [ended, setEnded] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (video === null) return;
    const onTime = (): void => setCurrent(video.currentTime);
    const onDuration = (): void =>
      setDuration(Number.isFinite(video.duration) ? video.duration : 0);
    const onPlay = (): void => {
      setPlaying(true);
      setEnded(false);
    };
    const onPause = (): void => setPlaying(false);
    const onEnded = (): void => {
      setPlaying(false);
      setEnded(true);
    };
    const onVolume = (): void => setMuted(video.muted);
    video.addEventListener("timeupdate", onTime);
    video.addEventListener("durationchange", onDuration);
    video.addEventListener("loadedmetadata", onDuration);
    video.addEventListener("play", onPlay);
    video.addEventListener("pause", onPause);
    video.addEventListener("ended", onEnded);
    video.addEventListener("volumechange", onVolume);
    return () => {
      video.removeEventListener("timeupdate", onTime);
      video.removeEventListener("durationchange", onDuration);
      video.removeEventListener("loadedmetadata", onDuration);
      video.removeEventListener("play", onPlay);
      video.removeEventListener("pause", onPause);
      video.removeEventListener("ended", onEnded);
      video.removeEventListener("volumechange", onVolume);
    };
  }, []);

  const play = useCallback((): void => {
    void videoRef.current?.play().catch(() => undefined);
  }, []);
  const toggle = useCallback((): void => {
    const video = videoRef.current;
    if (video === null) return;
    if (video.paused) play();
    else video.pause();
  }, [play]);
  const replay = useCallback((): void => {
    const video = videoRef.current;
    if (video === null) return;
    video.currentTime = 0;
    play();
  }, [play]);
  const seek = (value: number): void => {
    const video = videoRef.current;
    if (video === null) return;
    video.currentTime = value;
    setCurrent(value);
  };
  const toggleMute = (): void => {
    const video = videoRef.current;
    if (video === null) return;
    video.muted = !video.muted;
  };
  const fullscreen = (): void => {
    const player = playerRef.current;
    if (player === null) return;
    if (document.fullscreenElement !== null) {
      void document.exitFullscreen().catch(() => undefined);
    } else {
      void player.requestFullscreen?.().catch(() => undefined);
    }
  };

  return (
    <div ref={playerRef} className={styles.player} data-testid="intro-player">
      <div className={styles.screen}>
        <video
          ref={videoRef}
          className={styles.video}
          data-testid="intro-video"
          poster={props.poster}
          preload="none"
          playsInline
          aria-label={props.label}
          onClick={toggle}
        >
          <source src={props.src} type="video/mp4" />
          <track kind="captions" src="/intro/yuragoo.ja.vtt" srcLang="ja" label="日本語" />
          <track
            kind="subtitles"
            src="/intro/yuragoo.en.vtt"
            srcLang="en"
            label="English"
            default={locale === "en"}
          />
        </video>
        {!playing && (
          <button
            type="button"
            className={styles.overlay}
            onClick={ended ? replay : play}
            aria-label={ended ? t("もう一度再生") : t("再生")}
            data-testid="intro-play"
          >
            <span className={styles.overlayDisc}>{ended ? <ReplayIcon /> : <PlayIcon big />}</span>
          </button>
        )}
      </div>
      <div className={styles.controls}>
        <button
          type="button"
          className={styles.ctrl}
          onClick={toggle}
          aria-label={playing ? t("一時停止") : t("再生")}
          data-testid="intro-toggle"
        >
          {playing ? <PauseIcon /> : <PlayIcon />}
        </button>
        <span className={styles.time}>
          {clock(current)} / {clock(duration)}
        </span>
        <input
          className={styles.seek}
          type="range"
          min={0}
          max={duration > 0 ? duration : 0}
          step={0.1}
          value={current}
          onChange={(event) => seek(Number(event.target.value))}
          aria-label={t("再生位置")}
        />
        <button
          type="button"
          className={styles.ctrl}
          onClick={toggleMute}
          aria-label={muted ? t("ミュート解除") : t("ミュート")}
        >
          <SoundIcon muted={muted} />
        </button>
        <button type="button" className={styles.ctrl} onClick={fullscreen} aria-label={t("全画面")}>
          <FullscreenIcon />
        </button>
      </div>
    </div>
  );
}
