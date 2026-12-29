// The bottom-left log's box. It only ever takes the room the seats leave:
// a seat standing in the bottom band narrows the log to its left, and when
// too little is left the log steps aside — the bubbles already show posts.
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import arena from "./arena.module.css";
import { feedWidth } from "./feed-width";
import type { SeatMap } from "./seats";

export function FeedCorner({
  seats,
  children,
}: {
  readonly seats: SeatMap;
  readonly children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const box = ref.current?.parentElement;
    if (box) setWidth(feedWidth(seats, box.clientWidth, box.clientHeight));
  }, [seats]);
  return (
    <div
      ref={ref}
      className={arena.feedWrap}
      data-avoid="chrome"
      style={width === 0 ? { visibility: "hidden", inlineSize: 0 } : { inlineSize: `${width}px` }}
    >
      {children}
    </div>
  );
}
