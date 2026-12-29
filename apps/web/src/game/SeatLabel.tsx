// Name + goal under a seat icon. The icon must stay on its post even at the
// screen edge, so the label alone slides inward until it is fully readable.
import { useLayoutEffect, useRef, useState } from "react";
import { slotBadge } from "./slots";
import styles from "./PlayerSeats.module.css";
import type { SeatGoal } from "./PlayerSeats";

const EDGE = 4;

export function SeatLabel({
  playerId,
  slot,
  name,
  goal,
  x,
}: {
  readonly playerId: string;
  readonly slot: number;
  readonly name: string;
  readonly goal: SeatGoal | undefined;
  readonly x: number; // the seat's anchor, arena px
}) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const [shift, setShift] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el === null) return;
    const settle = (): void => {
      const arenaW = el.closest("ul")?.clientWidth ?? 0;
      if (arenaW === 0) return;
      const half = el.offsetWidth / 2;
      const over = Math.max(0, x + half + EDGE - arenaW);
      setShift(Math.round(Math.max(half + EDGE - x, -over)));
    };
    settle();
    const observer = new ResizeObserver(settle); // late font, new name
    observer.observe(el);
    return () => observer.disconnect();
  }, [x]);
  return (
    <span
      ref={ref}
      className={styles.who}
      style={shift === 0 ? undefined : { transform: `translateX(${shift}px)` }}
      data-avoid="seat"
      data-player={playerId}
    >
      <span className={styles.name} title={name}>
        <span className={styles.tag} aria-hidden="true">
          {slotBadge(slot)}
        </span>
        <span className={styles.nameText}>{name}</span>
      </span>
      {goal === undefined ? null : (
        <span
          className={styles.goal}
          data-testid={`seat-goal-${playerId}`}
          title={`${goal.symbol} ${goal.label}`}
        >
          {goal.symbol} {goal.label}
        </span>
      )}
    </span>
  );
}
