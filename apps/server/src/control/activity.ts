// Anonymous activity counters (2026-11-05): how many Discord Activity joins
// succeeded/failed and how many distinct rooms got a join, per UTC day.
//
// Contract: NUMBERS ONLY. Nothing here can identify a person or a game:
// - the room is represented by sha256(day + roomId) sliced short, so the
//   same room cannot be linked across days and the value never leaves this
//   DO except as a COUNT;
// - rows are purged after ACTIVITY_RETENTION_DAYS, like the receipts;
// - the public payload exposes only the PREVIOUS UTC day (the same boundary
//   the game aggregates use) and never per-room or per-user data.
import { utcDay } from "./budgets";

export const ACTIVITY_RETENTION_DAYS = 30;
const ROOM_HASH_MAX = 64;

export interface DayActivity {
  readonly date: string;
  readonly discordJoins: number;
  readonly discordJoinFailures: number;
  readonly roomsWithJoins: number;
}

export interface ActivityInput {
  readonly joinOk: boolean;
  readonly roomHash?: string;
  readonly nowMs: number;
}

export const ACTIVITY_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS activity_days (
    day TEXT PRIMARY KEY,
    discord_joins INTEGER NOT NULL DEFAULT 0,
    discord_join_failures INTEGER NOT NULL DEFAULT 0
  )`,
  // One row per (UTC day, room) that got at least one successful join. The
  // hash is day-scoped so rows cannot be joined across days; only COUNT(*)
  // is ever read.
  `CREATE TABLE IF NOT EXISTS activity_rooms (
    day TEXT NOT NULL,
    room_hash TEXT NOT NULL,
    PRIMARY KEY (day, room_hash)
  )`,
];

export const recordActivity = (sql: SqlStorage, input: ActivityInput): void => {
  const { joinOk, nowMs } = input;
  const day = utcDay(nowMs);
  sql.exec(
    "INSERT INTO activity_days (day, discord_joins, discord_join_failures) VALUES (?, ?, ?) " +
      "ON CONFLICT(day) DO UPDATE SET " +
      "discord_joins = discord_joins + excluded.discord_joins, " +
      "discord_join_failures = discord_join_failures + excluded.discord_join_failures",
    day,
    joinOk ? 1 : 0,
    joinOk ? 0 : 1,
  );
  if (joinOk && typeof input.roomHash === "string" && input.roomHash !== "") {
    if (input.roomHash.length > ROOM_HASH_MAX) throw new RangeError("roomHash too long");
    sql.exec(
      "INSERT OR IGNORE INTO activity_rooms (day, room_hash) VALUES (?, ?)",
      day,
      input.roomHash,
    );
  }
  const cutoff = utcDay(nowMs - ACTIVITY_RETENTION_DAYS * 86_400_000);
  sql.exec("DELETE FROM activity_rooms WHERE day < ?", cutoff);
  sql.exec("DELETE FROM activity_days WHERE day < ?", cutoff);
};

export const readActivityDay = (sql: SqlStorage, day: string): DayActivity => {
  const row = sql
    .exec<{ j: number | null; f: number | null }>(
      "SELECT discord_joins AS j, discord_join_failures AS f FROM activity_days WHERE day = ?",
      day,
    )
    .toArray()[0];
  const rooms = sql
    .exec<{ n: number | null }>("SELECT COUNT(*) AS n FROM activity_rooms WHERE day = ?", day)
    .toArray()[0];
  return {
    date: day,
    discordJoins: row?.j ?? 0,
    discordJoinFailures: row?.f ?? 0,
    roomsWithJoins: rooms?.n ?? 0,
  };
};

// The public view is yesterday only (same UTC-day boundary as the game
// aggregates). `today` stays internal so ops can still inspect a live day.
export const readActivity = (
  sql: SqlStorage,
  nowMs: number,
): { today: DayActivity; yesterday: DayActivity } => ({
  today: readActivityDay(sql, utcDay(nowMs)),
  yesterday: readActivityDay(sql, utcDay(nowMs - 86_400_000)),
});
