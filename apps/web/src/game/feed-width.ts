// How wide the bottom-left log may be beside the seats (arena px); 0 = no
// readable room left.
import type { SeatMap } from "./seats";

const FEED_MAX = 340;
const FEED_MIN = 150;
const FEED_BAND = 190; // tallest the log gets, plus its margin
const SEAT_HALF = 92; // half of the widest name pill
const EDGE = 10;

export const feedWidth = (seats: SeatMap, arenaW: number, arenaH: number): number => {
  const rail = Object.values(seats)
    .filter((s) => s.y + 80 > arenaH - FEED_BAND)
    .reduce((x, s) => Math.min(x, s.x - SEAT_HALF), arenaW * 0.46 + EDGE);
  const free = Math.min(FEED_MAX, rail - EDGE * 2);
  return free < FEED_MIN ? 0 : free;
};
