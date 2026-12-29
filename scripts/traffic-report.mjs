// Traffic snapshot for the Discover listing (2026-11-05).
//
//   node scripts/traffic-report.mjs            # last 7 days
//   node scripts/traffic-report.mjs --days 3   # last 3 days
//
// Reads the Cloudflare OAuth session from XDG_CONFIG_HOME (or ~/.config) the
// same way wrangler does and queries the zone GraphQL analytics API. Never
// prints the token. If .discord-bot-token exists it also prints the app's
// install counts (organic adoption) and the support-server member count.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const ZONE_NAME = "sasnews.dev";
const HOST = process.env.HOST ?? "yuragoo.sasnews.dev";
const APP_ID = "1553394215029968926";
const SUPPORT_INVITE = "jtd7kMFSnQ";
const daysArg = process.argv.indexOf("--days");
const DAYS = daysArg >= 0 ? Number(process.argv[daysArg + 1]) : 7;

// Token lookup: explicit XDG, then the workspace copy this repo keeps for
// headless deploys, then the normal user config. Wrangler refreshes the copy
// it uses, so the workspace one may be the freshest.
const configHomes = [
  process.env.XDG_CONFIG_HOME,
  join(ROOT, "tmp/wrangler-home"),
  join(homedir(), ".config"),
].filter((p) => p !== undefined);
const readToml = (path) => {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return "";
  }
};
let oauthToken;
for (const home of configHomes) {
  const candidate = readToml(join(home, ".wrangler/config/default.toml")).match(
    /oauth_token\s*=\s*"([^"]+)"/,
  )?.[1];
  if (candidate !== undefined && candidate !== "") {
    oauthToken = candidate;
    break;
  }
}
if (oauthToken === undefined) {
  console.error("No Cloudflare OAuth session (run `bunx wrangler login` first).");
  process.exit(2);
}

const cf = async (query, variables) => {
  const res = await fetch("https://api.cloudflare.com/client/v4/graphql", {
    method: "POST",
    headers: { authorization: `Bearer ${oauthToken}`, "content-type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  return res.json();
};

// zone id for the custom domain
const zones = await fetch(
  `https://api.cloudflare.com/client/v4/zones?name=${encodeURIComponent(ZONE_NAME)}`,
  { headers: { authorization: `Bearer ${oauthToken}` } },
).then((r) => r.json());
const zoneId = zones.result?.[0]?.id;
if (zoneId === undefined) {
  console.error("zone not found for", ZONE_NAME);
  process.exit(2);
}

const now = new Date();
const from = new Date(now.getTime() - DAYS * 86_400_000).toISOString();
const to = now.toISOString();
const data = await cf(
  `query($zone:String!,$from:Time!,$to:Time!,$host:String!){
     viewer { zones(filter:{zoneTag:$zone}) {
       httpRequestsAdaptiveGroups(limit:1000, filter:{datetime_geq:$from, datetime_leq:$to, clientRequestHTTPHost:$host}) {
         count dimensions { datetime clientRequestPath edgeResponseStatus clientCountryName }
       }
     } }
   }`,
  { zone: zoneId, from, to, host: HOST },
);
if (data.errors !== undefined && data.errors !== null && data.errors.length > 0) {
  console.error("analytics error:", data.errors.map((e) => e.message).join("; "));
  console.error("(the OAuth session may be expired — run `bunx wrangler whoami` once to refresh)");
  process.exit(2);
}
const groups = data.data?.viewer?.zones?.[0]?.httpRequestsAdaptiveGroups ?? [];
if (groups.length === 0) {
  console.log(`No requests recorded for ${HOST} in the last ${DAYS} days.`);
  process.exit(0);
}

const sum = (pred) => groups.filter(pred).reduce((acc, g) => acc + g.count, 0);
const dayOf = (g) => g.dimensions.datetime.slice(0, 10);
const pathOf = (g) => g.dimensions.clientRequestPath;
const byDay = {};
for (const g of groups) byDay[dayOf(g)] = (byDay[dayOf(g)] ?? 0) + g.count;
const countries = {};
for (const g of groups) {
  countries[g.dimensions.clientCountryName] =
    (countries[g.dimensions.clientCountryName] ?? 0) + g.count;
}
const rooms = new Set();
for (const g of groups) {
  const m = pathOf(g).match(/^\/(?:api\/rooms|r)\/([0-9a-f]{64})/);
  if (m) rooms.add(m[1]);
}

console.log(`\n${HOST} — last ${DAYS} days (Cloudflare zone analytics)`);
console.log(`requests total : ${groups.reduce((a, g) => a + g.count, 0)}`);
console.log(`by day (UTC)   : ${JSON.stringify(byDay)}`);
console.log(`home views     : ${sum((g) => pathOf(g) === "/")}`);
console.log(`room creations : ${sum((g) => pathOf(g) === "/api/rooms")}`);
console.log(`browser joins  : ${sum((g) => /^\/api\/rooms\/[0-9a-f]{64}\/join$/.test(pathOf(g)))}`);
console.log(`discord token  : ${sum((g) => pathOf(g) === "/api/discord/token")}`);
console.log(
  `discord joins  : ${sum((g) => pathOf(g) === "/api/rooms/discord/join" && g.dimensions.edgeResponseStatus === 200)} ok / ` +
    `${sum((g) => pathOf(g) === "/api/rooms/discord/join" && g.dimensions.edgeResponseStatus !== 200)} failed`,
);
console.log(`ws upgrades    : ${sum((g) => g.dimensions.edgeResponseStatus === 101)}`);
console.log(`distinct rooms : ${rooms.size}`);
console.log(
  `4xx / 5xx      : ${sum((g) => g.dimensions.edgeResponseStatus >= 400 && g.dimensions.edgeResponseStatus < 500)} / ${sum((g) => g.dimensions.edgeResponseStatus >= 500)}`,
);
console.log(`countries      : ${JSON.stringify(countries)}`);

// Discord-side adoption (organic installs) + support server size.
let botToken = process.env.DISCORD_BOT_TOKEN?.trim() ?? "";
if (botToken === "") {
  try {
    botToken = readFileSync(join(ROOT, ".discord-bot-token"), "utf8").trim();
  } catch {
    /* optional */
  }
}
if (botToken !== "") {
  const app = await fetch(`https://discord.com/api/v10/applications/${APP_ID}`, {
    headers: { authorization: `Bot ${botToken}` },
  })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
  if (app !== null) {
    console.log(`\nDiscord app`);
    console.log(`installed guilds   : ${app.approximate_guild_count ?? "?"}`);
    console.log(`user installs      : ${app.approximate_user_install_count ?? "?"}`);
    console.log(`tags               : ${(app.tags ?? []).join(", ")}`);
  }
} else {
  console.log("\n(no .discord-bot-token — skipped Discord install counts)");
}
const invite = await fetch(`https://discord.com/api/v10/invites/${SUPPORT_INVITE}?with_counts=true`)
  .then((r) => (r.ok ? r.json() : null))
  .catch(() => null);
if (invite?.guild) {
  console.log(
    `support server     : ${invite.guild.name} / members ${invite.approximate_member_count}`,
  );
}
console.log("");
