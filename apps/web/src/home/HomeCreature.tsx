// Home creature interaction (2026-11-17): the landing creature is the product,
// so it reacts instead of standing still.
// - mouse: leans toward the pointer (four canonical attractors, soft spring)
// - touch/no-pointer: every few seconds it looks somewhere and changes mood
// - tap/click: ripple at the finger + "engaged" face (immediate feedback)
// - prefers-reduced-motion: no timers, no pointer following, tap only changes
//   the face (the renderer itself is already reduced by CreatureStage).
import { useCallback, useEffect, useRef, useState } from "react";
import {
  type CreatureExpression,
  type CreaturePresentation,
  DEFAULT_PRESENTATION,
} from "@yuragoo/creature";
import { useT } from "../i18n";
import { CreatureStage } from "../game/CreatureStage";
import styles from "./HomeCreature.module.css";

const SLOT_ANGLES = [-Math.PI / 2, 0, Math.PI / 2, Math.PI] as const;
const IDLE_MS = 2600;
const IDLE_AFTER_POINTER_MS = 2400;
const TAP_HOLD_MS = 1300;
const RIPPLE_MS = 750;
const ENGAGED_DISTANCE = 0.42;
const ANGLE_EPSILON = 0.03;
const IDLE_EXPRESSIONS: readonly CreatureExpression[] = ["rest", "hesitating", "engaged", "bored"];

const presentationFor = (
  angleRad: number,
  expression: CreatureExpression,
): CreaturePresentation => ({
  samples: SLOT_ANGLES.map((slot) => ({
    angleRad: slot,
    weight: 0.04 + Math.max(0, Math.cos(slot - angleRad)) ** 2,
  })),
  expression,
  reducedMotion: false,
});

const randomAngle = (): number => Math.random() * Math.PI * 2;
const randomExpression = (): CreatureExpression =>
  IDLE_EXPRESSIONS[Math.floor(Math.random() * IDLE_EXPRESSIONS.length)] ?? "rest";

interface Ripple {
  readonly id: number;
  readonly x: number;
  readonly y: number;
}

interface Pose {
  readonly angle: number;
  readonly expression: CreatureExpression;
}

export function HomeCreature() {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [presentation, setPresentation] = useState<CreaturePresentation>(DEFAULT_PRESENTATION);
  const [ripples, setRipples] = useState<readonly Ripple[]>([]);
  const [reduced, setReduced] = useState(
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const [reaction, setReaction] = useState<"idle" | "pointer" | "tap">("idle");
  const t = useT();
  const lastPointerAt = useRef(0);
  const tapUntil = useRef(0);
  const lastPose = useRef<Pose>({ angle: -Math.PI / 2, expression: "rest" });
  const rippleSeq = useRef(0);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = (): void => setReduced(media.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (reduced) {
      setPresentation(DEFAULT_PRESENTATION);
      setReaction("idle");
    }
  }, [reduced]);

  useEffect(
    () => () => {
      for (const timer of timers.current) window.clearTimeout(timer);
    },
    [],
  );

  const applyPose = useCallback((angle: number, expression: CreatureExpression): void => {
    const previous = lastPose.current;
    if (previous.expression === expression && Math.abs(previous.angle - angle) < ANGLE_EPSILON) {
      return;
    }
    lastPose.current = { angle, expression };
    setPresentation(presentationFor(angle, expression));
  }, []);

  const pointAt = useCallback((clientX: number, clientY: number) => {
    const rect = wrapRef.current?.getBoundingClientRect();
    if (rect === undefined || rect.width === 0 || rect.height === 0) return null;
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const dx = x - rect.width / 2;
    const dy = y - rect.height / 2;
    return {
      x,
      y,
      angle: Math.atan2(dy, dx),
      distance: Math.min(1, Math.hypot(dx, dy) / (Math.max(rect.width, rect.height) / 2)),
    };
  }, []);

  const spawnRipple = useCallback((x: number, y: number): void => {
    rippleSeq.current += 1;
    const id = rippleSeq.current;
    setRipples((prev) => [...prev, { id, x, y }]);
    const timer = window.setTimeout(() => {
      setRipples((prev) => prev.filter((ripple) => ripple.id !== id));
    }, RIPPLE_MS);
    timers.current.push(timer);
  }, []);

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (reduced || event.pointerType === "touch") return;
    const point = pointAt(event.clientX, event.clientY);
    if (point === null) return;
    lastPointerAt.current = Date.now();
    if (Date.now() < tapUntil.current) return;
    setReaction("pointer");
    applyPose(point.angle, point.distance < ENGAGED_DISTANCE ? "engaged" : "rest");
  };

  const onPointerLeave = (): void => {
    lastPointerAt.current = 0;
    setReaction("idle");
  };

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>): void => {
    const point = pointAt(event.clientX, event.clientY);
    if (point === null) return;
    spawnRipple(point.x, point.y);
    tapUntil.current = Date.now() + TAP_HOLD_MS;
    setReaction("tap");
    applyPose(point.angle, "engaged");
    const reset = window.setTimeout(() => setReaction("idle"), TAP_HOLD_MS);
    timers.current.push(reset);
    if (reduced) {
      const timer = window.setTimeout(() => {
        lastPose.current = { angle: -Math.PI / 2, expression: "rest" };
        setPresentation(DEFAULT_PRESENTATION);
      }, TAP_HOLD_MS);
      timers.current.push(timer);
    } else {
      lastPointerAt.current = Date.now();
    }
  };

  useEffect(() => {
    if (reduced) return;
    const interval = window.setInterval(() => {
      if (Date.now() < tapUntil.current) return;
      const pointerRecent =
        lastPointerAt.current !== 0 && Date.now() - lastPointerAt.current < IDLE_AFTER_POINTER_MS;
      if (pointerRecent) return;
      setReaction("idle");
      applyPose(randomAngle(), randomExpression());
    }, IDLE_MS);
    return () => window.clearInterval(interval);
  }, [applyPose, reduced]);

  return (
    <div
      ref={wrapRef}
      className={styles.wrap}
      data-testid="home-creature"
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
      onPointerDown={onPointerDown}
    >
      <CreatureStage
        visualState="normal"
        presentation={presentation}
        statusText={
          reduced
            ? t("おちついている")
            : reaction === "tap"
              ? t("ちょっと うれしそう")
              : reaction === "pointer"
                ? t("こっちを みている")
                : t("ゆらゆら している")
        }
      />
      <div className={styles.ripples} aria-hidden="true">
        {ripples.map((ripple) => (
          <span
            key={ripple.id}
            className={styles.ripple}
            data-testid="creature-ripple"
            style={{ left: ripple.x, top: ripple.y }}
          />
        ))}
      </div>
    </div>
  );
}
