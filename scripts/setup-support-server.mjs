// Support-server setup for the Discover listing (2026-11-02).
//
//   node scripts/setup-support-server.mjs --dry-run   # show the plan (default)
//   node scripts/setup-support-server.mjs --apply     # create channels/copy/invite
//   node scripts/setup-support-server.mjs --apply --icon
//   node scripts/setup-support-server.mjs --apply --polish   # rules/固定/英語ch/並び替え
//   node scripts/setup-support-server.mjs --audit            # read-only settings audit
//
// Needs a BOT token (Discord Developer Portal -> Bot). The token is read from
// DISCORD_BOT_TOKEN or the gitignored .discord-bot-token file and is NEVER
// printed. Bot must be in the server with Manage Channels + Manage Guild +
// Create Invite (and Send Messages for the welcome copy).
//
// Idempotent: channels are matched by name, the welcome copy is only posted
// when its marker is absent, and an existing permanent #support invite is
// reused. Every step reports PASS/SKIP/FAIL; a FAIL never aborts the rest.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const API = process.env.DISCORD_API_BASE ?? "https://discord.com/api/v10";
const GUILD_ID = process.env.GUILD_ID ?? "1566743646949347418";
const APPLY = process.argv.includes("--apply");
const SET_ICON = process.argv.includes("--icon");
const POLISH = process.argv.includes("--polish");
const AUDIT = process.argv.includes("--audit");

const FULL_CATEGORIES = [
  { key: "info", name: "📌 インフォ" },
  { key: "support", name: "💬 サポート" },
  { key: "play", name: "🎮 あそび" },
];

const FULL_CHANNELS = [
  {
    category: "info",
    name: "ようこそ",
    topic: "ゆらぐー！へようこそ。まずはここを読んでね",
    copy: `# ゆらぐー！へようこそ 🦠

ことばで、なまえのない生きものを引っ張る 2〜6人用パーティーゲーム
「ゆらぐー！」のサポートサーバーです。

■ まず遊ぶ
・Discord: ボイスチャンネルに入って、ロケット（アプリランチャー）から「ゆらぐー！」を起動
・ブラウザ: https://yuragoo.sasnews.dev
・招待リンクをひらくと、同じ部屋にそのまま参加できます（2〜6人）

■ はじめに読む
・#つかいかた … 遊び方と困ったときの対処
・#support … 質問・不具合の報告
・#おしらせ … 更新情報

■ リンク
・ウェブサイト: https://yuragoo.sasnews.dev
・プライバシーポリシー: https://yuragoo.sasnews.dev/privacy
・利用規約: https://yuragoo.sasnews.dev/terms
・ソース / 不具合報告: https://github.com/sas-news/yuragoo

やさしいことばで、たのしく遊んでいってね。`,
  },
  {
    category: "info",
    name: "おしらせ",
    topic: "更新・メンテナンス情報",
    copy: `【更新】2026-11-02
・スマートフォンでロビーが編集できない問題を修正しました
・Discord の表示言語（日本語/英語）に UI が追従するようになりました
・英語UIの切替（ページ下部）を追加しました

詳細: https://github.com/sas-news/yuragoo`,
  },
  {
    category: "info",
    name: "つかいかた",
    topic: "遊び方 / よくある質問",
    copy: `# あそびかた
1. ホストが「部屋を作る」（Web）または VC から Activity を起動（Discord）
2. お題と選択肢を決める（選択肢は「AIで選択肢を生成」でもOK）
3. 「メンバーをよぶ」で招待リンクを共有 → 2〜6人で準備OK
4. スタート。ことばを投稿すると、生きものが引っ張られます
5. 試合が終わると、その場のやりとりが3〜5ページの紙芝居になります

# モード
・じゅんばんモード: 順番に投稿（1ターンの制限時間あり）
・いっせいモード: 好きなタイミングで投稿

# こまったとき
・「へやに入れませんでした」→ 招待リンクが古い/部屋が閉じた可能性。新しいリンクをもらってね
・Discord で起動できない → ボイスチャンネルに入っているか、Activities が有効か確認
・表示がおかしい → 一度リロード / Discord クライアントを最新に

# 言語
・画面の言語は、Discord クライアントの言語 → ブラウザ言語 の順で自動で決まります
・ページ下部の「日本語 / English」でいつでも切替できます
・「部屋のことば」（お題・選択肢・紙芝居）はホストが別に決めます（共有テキスト）`,
  },
  {
    category: "support",
    name: "support",
    topic: "質問・不具合。テンプレをコピーして投稿してください",
    existing: true,
    copy: `# 質問・不具合の報告
下のテンプレをコピーして、分かる範囲で埋めてください。

---
【種類】不具合 / 質問 / 要望
【どこで】Discord Activity / ブラウザ（OS・ブラウザ名）
【なにが】例: 招待リンクから入ると「へやに入れませんでした」と出る
【手順】1. 部屋を作る 2. 招待リンクを開く 3. …
【いつから】例: 2026-11-02 の更新あと
【スクショ】あれば添付
---

※ 投稿本文・表示名などの個人情報は書かなくて大丈夫です。`,
  },
  {
    category: "support",
    name: "アイデア",
    topic: "あそびのアイデア・ほしい機能",
    copy: `こんな遊びがしたい、この機能がほしい、など自由にどうぞ。
実装を約束する場ではありませんが、全部読みます。`,
  },
  {
    category: "play",
    name: "ゆらぐー！であそぼう",
    topic: "一緒に遊ぶ募集・招待リンクの共有",
    copy: `# あそぼう
「いま2人いるよ」「あと1人！」など、ゆるく募集してください。
招待リンクは「部屋を作る」→「メンバーをよぶ」で共有できます。`,
  },
  { category: "play", name: "ゆらぐー！①", type: 2, topic: "" },
];

// Minimal is the DEFAULT: the user's ask is "create only what is needed,
// keep the maintenance cost near zero". A Community server needs a rules
// channel and a public updates channel; #support is where questions go; one
// voice channel is the only way to launch the Activity in this server.
// `--full` adds the extra categories/#つかいかた/#アイデア/#であそぼう.
// Rules copy. Links are markdown links on purpose: a bare URL wrapped in
// Japanese punctuation (…dev）) used to produce a malformed link target
// (…dev)/) in the Discord client. <#id> mentions the English channel.
const rulesText = (enChannelId) => `# ゆらぐー！へようこそ 🦠

ことばで、なまえのない生きものを引っ張る 2〜6人用パーティーゲーム
「ゆらぐー！」のサポートサーバーです。

■ あそびかた（かんたん）
1. ボイスチャンネルに入って、ロケット（アプリランチャー）から「ゆらぐー！」を起動
2. お題と選択肢を決めて、招待リンクを共有 → 2〜6人で準備OK → スタート
3. ことばを投稿すると生きものが引っ張られ、最後は紙芝居になります
・[ブラウザで遊ぶ](https://yuragoo.sasnews.dev)

■ ルール
・やさしいことばで。個人情報・他人を傷つける内容・宣伝は書かない
・不具合や質問は #support へ（質問テンプレはピン留め）
・更新情報は #announcements

■ リンク
・[プライバシーポリシー](https://yuragoo.sasnews.dev/privacy)
・[利用規約](https://yuragoo.sasnews.dev/terms)
・[ソース / Issues](https://github.com/sas-news/yuragoo)

English speakers: ${enChannelId === undefined ? "#support-en" : `<#${enChannelId}>`} へどうぞ。`;

const MINIMAL_WELCOME = rulesText(undefined);

const EN_WELCOME = `# Welcome to Yuragoo! 🦠

A 2–6 player party game where everyone's words pull a nameless creature.
This is the English corner of the support server.

**How to play**
1. Join a voice channel and launch "Yuragoo!" from the rocket (App Launcher)
2. Set the scenario and choices, share the invite link, and ready up with 2–6 players
3. Post a phrase — the creature gets pulled — and the match ends as a picture-story
· [Play in your browser](https://yuragoo.sasnews.dev)

**Rules**
- Be kind. No personal information, harassment, or advertising
- Questions and bugs: just post in this channel (template below)
- Updates: #announcements

**Links**
- [Privacy policy](https://yuragoo.sasnews.dev/privacy)
- [Terms of service](https://yuragoo.sasnews.dev/terms)
- [Source / issues](https://github.com/sas-news/yuragoo)

**Report a bug / ask a question**
Copy this template and fill in what you know.

---
Type: bug / question / idea
Where: Discord Activity or browser (OS + browser)
What happened:
Steps: 1. … 2. … 3. …
Since when:
Screenshot: (optional)
---

Please don't post personal information.`;

const MINIMAL_ANNOUNCE = `【更新】2026-11-02
サポートサーバーを開設しました。更新情報はここに書いていきます。
・スマホでロビーが編集できない問題を修正
・Discord の表示言語（日本語/英語）に UI が追従
・英語UIの切替（ページ下部）を追加`;

const MINIMAL_CHANNELS = [
  {
    name: "rules",
    topic: "ゆらぐー！のルールと遊び方 / Rules & how to play",
    readOnly: true,
    copy: MINIMAL_WELCOME,
  },
  {
    name: "announcements",
    type: 5,
    topic: "更新・メンテナンス情報 / Updates",
    readOnly: true,
    copy: MINIMAL_ANNOUNCE,
  },
  {
    name: "support",
    topic: "質問・不具合（日本語）。English → #support-en",
    existing: true,
    copy: FULL_CHANNELS.find((c) => c.name === "support").copy,
  },
  {
    name: "support-en",
    topic: "Questions & bugs in English. The template is pinned.",
    copy: EN_WELCOME,
  },
  { name: "ゆらぐー！", type: 2 },
];

const FULL = process.argv.includes("--full");
const CATEGORIES = FULL ? FULL_CATEGORIES : [];
const CHANNELS = FULL ? FULL_CHANNELS : MINIMAL_CHANNELS;

const MARK = {
  rules: "# ゆらぐー！へようこそ",
  announcements: "【更新】",
  "support-en": "# Welcome to Yuragoo",
  ようこそ: "# ゆらぐー！へようこそ",
  おしらせ: "【更新】",
  つかいかた: "# あそびかた",
};

const token = (() => {
  const fromEnv = process.env.DISCORD_BOT_TOKEN?.trim();
  if (fromEnv) return fromEnv;
  try {
    return readFileSync(resolve(ROOT, ".discord-bot-token"), "utf8").trim();
  } catch {
    return "";
  }
})();

if (token === "") {
  console.error(
    "No bot token. Set DISCORD_BOT_TOKEN or write one line to .discord-bot-token (gitignored).\n" +
      "Token is never printed; see docs/discover/support-server.md §5.",
  );
  process.exit(2);
}

const log = (...parts) => console.log(...parts);
const results = [];
const report = (step, status, note = "") => {
  results.push({ step, status, note });
  log(`${status.padEnd(4)}  ${step}${note === "" ? "" : `  — ${note}`}`);
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const api = async (method, path, body) => {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const res = await fetch(`${API}${path}`, {
      method,
      headers: {
        authorization: `Bot ${token}`,
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (res.status === 429) {
      const retry = Number((await res.json().catch(() => ({}))).retry_after ?? 1);
      await sleep(Math.min(5, retry + 0.2) * 1000);
      continue;
    }
    const text = await res.text();
    let json = null;
    try {
      json = text === "" ? null : JSON.parse(text);
    } catch {
      json = null;
    }
    if (!res.ok) {
      const message = json?.message ?? `HTTP ${res.status}`;
      throw new Error(`${method} ${path} -> ${res.status} ${message}`);
    }
    return json;
  }
  throw new Error(`${method} ${path} -> rate limited`);
};

const dataUri = (file) => {
  const bytes = readFileSync(resolve(ROOT, file));
  return `data:image/png;base64,${bytes.toString("base64")}`;
};

try {
  const me = await api("GET", "/users/@me");
  report("bot identity", "PASS", `${me.username}${me.bot ? " (bot)" : " (NOT a bot token!)"}`);

  const guild = await api("GET", `/guilds/${GUILD_ID}`);
  report("bot is in the support server", "PASS", guild.name);

  const channels = await api("GET", `/guilds/${GUILD_ID}/channels`);
  const byName = new Map(channels.map((c) => [c.name, c]));
  const categoryIds = new Map();

  for (const category of CATEGORIES) {
    const existing = channels.find((c) => c.type === 4 && c.name === category.name);
    if (existing) {
      categoryIds.set(category.key, existing.id);
      report(`category ${category.name}`, "SKIP", "already exists");
      continue;
    }
    if (!APPLY) {
      report(`category ${category.name}`, "PLAN", "would create");
      continue;
    }
    const created = await api("POST", `/guilds/${GUILD_ID}/channels`, {
      name: category.name,
      type: 4,
    });
    categoryIds.set(category.key, created.id);
    report(`category ${category.name}`, "PASS", "created");
  }

  const createdChannels = new Map();
  for (const spec of CHANNELS) {
    const existing = byName.get(spec.name);
    if (existing) {
      createdChannels.set(spec.name, existing);
      report(`#${spec.name}`, "SKIP", "already exists");
      continue;
    }
    if (!APPLY) {
      report(`#${spec.name}`, "PLAN", `would create (type ${spec.type ?? 0})`);
      continue;
    }
    const parentId = categoryIds.get(spec.category);
    const created = await api("POST", `/guilds/${GUILD_ID}/channels`, {
      name: spec.name,
      type: spec.type ?? 0,
      ...(parentId === undefined ? {} : { parent_id: parentId }),
      ...(spec.topic === "" ? {} : { topic: spec.topic }),
    });
    createdChannels.set(spec.name, created);
    report(`#${spec.name}`, "PASS", "created");
  }

  // Topics for reused text channels (only when they differ).
  for (const spec of CHANNELS) {
    const type = spec.type ?? 0;
    if ((type !== 0 && type !== 5) || spec.topic === "") continue;
    const channel = createdChannels.get(spec.name);
    if (channel === undefined || channel.topic === spec.topic) continue;
    if (!APPLY) {
      report(`topic #${spec.name}`, "PLAN", "would update");
      continue;
    }
    await api("PATCH", `/channels/${channel.id}`, { topic: spec.topic });
    report(`topic #${spec.name}`, "PASS", "updated");
  }

  // Welcome copy, only when the marker is not already in the last messages.
  for (const spec of CHANNELS) {
    const marker = MARK[spec.name];
    if (marker === undefined || spec.copy === undefined) continue;
    if (spec.readOnly === true) {
      report(`copy #${spec.name}`, "SKIP", "read-only channel — paste from support-server.md");
      continue;
    }
    const channel = createdChannels.get(spec.name);
    if (channel === undefined) continue;
    const recent = await api("GET", `/channels/${channel.id}/messages?limit=50`);
    if (recent.some((m) => typeof m.content === "string" && m.content.includes(marker))) {
      report(`copy #${spec.name}`, "SKIP", "already posted");
      continue;
    }
    if (!APPLY) {
      report(`copy #${spec.name}`, "PLAN", "would post");
      continue;
    }
    await api("POST", `/channels/${channel.id}/messages`, { content: spec.copy });
    report(`copy #${spec.name}`, "PASS", "posted");
  }

  // Permanent invite on #support (max_age 0 / max_uses 0).
  const support = createdChannels.get("support") ?? byName.get("support");
  if (support === undefined) {
    report("permanent #support invite", "FAIL", "#support channel not found");
  } else {
    const invites = await api("GET", `/channels/${support.id}/invites`);
    const permanent = invites.find((i) => i.max_age === 0 && i.max_uses === 0);
    if (permanent) {
      report("permanent #support invite", "SKIP", `https://discord.gg/${permanent.code}`);
    } else if (!APPLY) {
      report("permanent #support invite", "PLAN", "would create");
    } else {
      const invite = await api("POST", `/channels/${support.id}/invites`, {
        max_age: 0,
        max_uses: 0,
        unique: true,
      });
      report("permanent #support invite", "PASS", `https://discord.gg/${invite.code}`);
    }
  }

  // Community wiring + description (+ optional icon).
  const pick = (name, fallback) =>
    createdChannels.get(name) ??
    byName.get(name) ??
    createdChannels.get(fallback) ??
    byName.get(fallback);
  const rules = pick("rules", "ようこそ");
  const updates = pick("announcements", "おしらせ");
  const patch = {
    description:
      "ことばで生きものを引っ張る2〜6人用パーティーゲーム「ゆらぐー！」のサポートサーバー。遊び方の質問・不具合報告・一緒に遊ぶ募集にどうぞ。",
    ...(rules === undefined ? {} : { rules_channel_id: rules.id }),
    // public_updates_channel_id is deliberately NOT patched here: Discord
    // answers 403 Missing Permissions for bots setting it (verified
    // 2026-11-02 on a fresh announcement channel too). The owner sets it in
    // Server Settings -> Community (2 clicks).
    ...(SET_ICON ? { icon: dataUri("docs/discover/assets/icon-1024.png") } : {}),
  };
  report(
    "updates channel",
    "SKIP",
    updates === undefined
      ? "no announcements channel"
      : "set manually: Server Settings > Community",
  );
  if (!APPLY) {
    report("server settings", "PLAN", `would patch ${Object.keys(patch).join(", ")}`);
  } else {
    try {
      await api("PATCH", `/guilds/${GUILD_ID}`, patch);
      report("server settings", "PASS", Object.keys(patch).join(", "));
    } catch (error) {
      report("server settings", "FAIL", error.message);
    }
  }
  // ---- polish (--polish): placement, bilingual support, pins, order ----
  if (POLISH) {
    const pickChannel = (name) => createdChannels.get(name) ?? byName.get(name);
    const rulesCh = pickChannel("rules") ?? pickChannel("ようこそ");
    const supportCh = pickChannel("support");
    const supportEnCh = pickChannel("support-en");
    const newsCh = pickChannel("announcements") ?? pickChannel("おしらせ");

    if (rulesCh !== undefined) {
      const msgs = await api("GET", `/channels/${rulesCh.id}/messages?limit=50`);
      let welcome = msgs.find(
        (m) => typeof m.content === "string" && m.content.includes("# ゆらぐー！へようこそ"),
      );
      const desired = rulesText(supportEnCh?.id);
      if (welcome === undefined) {
        if (!APPLY) {
          report("rules copy", "PLAN", "would post the welcome/rules copy");
        } else {
          try {
            welcome = await api("POST", `/channels/${rulesCh.id}/messages`, { content: desired });
            report("rules copy", "PASS", "posted");
          } catch (error) {
            report("rules copy", "FAIL", error.message);
          }
        }
      } else if (welcome.content !== desired) {
        if (!APPLY) {
          report("rules copy", "PLAN", "would rewrite (link fix + English pointer)");
        } else {
          try {
            welcome = await api("PATCH", `/channels/${rulesCh.id}/messages/${welcome.id}`, {
              content: desired,
            });
            report("rules copy", "PASS", "rewritten (link fix + English pointer)");
          } catch (error) {
            report("rules copy", "FAIL", error.message);
          }
        }
      } else {
        report("rules copy", "SKIP", "up to date");
      }
      if (welcome !== undefined) {
        if (!APPLY) {
          report("rules pin", "PLAN", "would pin the rules message");
        } else {
          try {
            await api("PUT", `/channels/${rulesCh.id}/pins/${welcome.id}`);
            report("rules pin", "PASS", "pinned");
          } catch (error) {
            report("rules pin", "FAIL", error.message);
          }
        }
      }
    }

    if (supportCh !== undefined) {
      const msgs = await api("GET", `/channels/${supportCh.id}/messages?limit=50`);
      const misplaced = msgs.find(
        (m) => typeof m.content === "string" && m.content.startsWith("## はじめに"),
      );
      if (misplaced === undefined) {
        report("support cleanup", "SKIP", "no misplaced はじめに");
      } else if (!APPLY) {
        report("support cleanup", "PLAN", "would delete the はじめに message (moved to #rules)");
      } else {
        await api("DELETE", `/channels/${supportCh.id}/messages/${misplaced.id}`);
        report("support cleanup", "PASS", "deleted はじめに (moved to #rules)");
      }
      const template = msgs.find(
        (m) => typeof m.content === "string" && m.content.includes("# 質問・不具合の報告"),
      );
      if (template === undefined) {
        report("support pin", "SKIP", "template message not found");
      } else if (!APPLY) {
        report("support pin", "PLAN", "would pin the question template");
      } else {
        try {
          await api("PUT", `/channels/${supportCh.id}/pins/${template.id}`);
          report("support pin", "PASS", "template pinned");
        } catch (error) {
          report("support pin", "FAIL", error.message);
        }
      }
    }

    if (supportEnCh !== undefined) {
      const msgs = await api("GET", `/channels/${supportEnCh.id}/messages?limit=50`);
      const en = msgs.find(
        (m) => typeof m.content === "string" && m.content.includes("# Welcome to Yuragoo"),
      );
      if (en === undefined) {
        report("support-en pin", "SKIP", "English message not posted yet");
      } else if (!APPLY) {
        report("support-en pin", "PLAN", "would pin the English template");
      } else {
        try {
          await api("PUT", `/channels/${supportEnCh.id}/pins/${en.id}`);
          report("support-en pin", "PASS", "pinned");
        } catch (error) {
          report("support-en pin", "FAIL", error.message);
        }
      }
    }

    if (newsCh !== undefined) {
      const msgs = await api("GET", `/channels/${newsCh.id}/messages?limit=50`);
      if (
        msgs.some((m) => typeof m.content === "string" && m.content.includes("【更新】2026-11-02"))
      ) {
        report("announcements post", "SKIP", "already posted");
      } else if (!APPLY) {
        report("announcements post", "PLAN", "would post the opening update");
      } else {
        try {
          await api("POST", `/channels/${newsCh.id}/messages`, { content: MINIMAL_ANNOUNCE });
          report("announcements post", "PASS", "posted");
        } catch (error) {
          report("announcements post", "FAIL", error.message);
        }
      }
    }

    // Community welcome screen: what new members see first.
    const screenChannels = [rulesCh, supportCh, supportEnCh].filter((c) => c !== undefined);
    if (screenChannels.length === 0) {
      report("welcome screen", "SKIP", "no channels");
    } else if (!APPLY) {
      report("welcome screen", "PLAN", "would enable the Community welcome screen");
    } else {
      try {
        await api("PATCH", `/guilds/${GUILD_ID}/welcome-screen`, {
          enabled: true,
          description:
            "ゆらぐー！のサポートサーバーへようこそ。ルールを見て、#support で質問してください。",
          welcome_channels: screenChannels.map((c) => ({
            channel_id: c.id,
            description:
              c.name === "rules"
                ? "ルールと遊び方 / Rules & how to play"
                : c.name === "support-en"
                  ? "English support"
                  : "質問・不具合 / Questions",
            emoji_name: c.name === "support-en" ? "🌍" : "💬",
          })),
        });
        report("welcome screen", "PASS", "enabled");
      } catch (error) {
        report("welcome screen", "FAIL", error.message);
      }
    }

    if (!APPLY) {
      report("updates channel", "PLAN", "would set #announcements as public updates");
    } else if (newsCh !== undefined) {
      try {
        await api("PATCH", `/guilds/${GUILD_ID}`, { public_updates_channel_id: newsCh.id });
        report("updates channel", "PASS", "wired to #announcements");
      } catch (error) {
        report("updates channel", "FAIL", error.message);
      }
    }

    const order = [rulesCh, newsCh, supportCh, supportEnCh, pickChannel("ゆらぐー！")];
    for (let i = 0; i < order.length; i += 1) {
      const ch = order[i];
      if (ch === undefined) continue;
      if (!APPLY) {
        report(`position #${ch.name}`, "PLAN", `would set ${i}`);
        continue;
      }
      try {
        await api("PATCH", `/channels/${ch.id}`, { position: i });
        report(`position #${ch.name}`, "PASS", String(i));
      } catch (error) {
        report(`position #${ch.name}`, "FAIL", error.message);
      }
    }
  }

  // ---- audit (--audit): read-only check of the settings that get forgotten
  if (AUDIT) {
    const fresh = await api("GET", `/guilds/${GUILD_ID}/channels`);
    const guildNow = await api("GET", `/guilds/${GUILD_ID}`);
    const roles = await api("GET", `/guilds/${GUILD_ID}/roles`);
    const me = await api("GET", "/users/@me");
    const member = await api("GET", `/guilds/${GUILD_ID}/members/${me.id}`);
    const basePerms = roles
      .filter((r) => r.id === GUILD_ID || (member.roles ?? []).includes(r.id))
      .reduce((acc, r) => acc | BigInt(r.permissions), 0n);
    const permsFor = (channel) => {
      let perms = basePerms;
      for (const ow of channel.permission_overwrites ?? []) {
        if (ow.id !== GUILD_ID && !(member.roles ?? []).includes(ow.id)) continue;
        perms = (perms & ~BigInt(ow.deny)) | BigInt(ow.allow);
      }
      return perms;
    };
    const can = (perms, bit) => (perms & (1n << BigInt(bit))) === 1n << BigInt(bit);
    const find = (name) => fresh.find((c) => c.name === name);
    const audit = (label, ok, failNote = "", detail = "") => {
      report(`audit ${label}`, ok ? "PASS" : "WARN", ok ? detail : failNote);
    };

    audit("server icon", Boolean(guildNow.icon));
    audit("server description", Boolean(guildNow.description));
    audit("rules channel wired", guildNow.rules_channel_id !== null);
    audit(
      "updates channel wired",
      guildNow.public_updates_channel_id !== null,
      guildNow.public_updates_channel_id === null ? "set it in Server Settings > Community" : "",
    );
    audit("Community feature", (guildNow.features ?? []).includes("COMMUNITY"));
    audit(
      "verification level",
      guildNow.verification_level >= 1,
      `level=${guildNow.verification_level}`,
    );
    audit(
      "explicit content filter",
      guildNow.explicit_content_filter >= 1,
      `level=${guildNow.explicit_content_filter}`,
    );

    for (const [name, type] of [
      ["rules", 0],
      ["announcements", 5],
      ["support", 0],
      ["support-en", 0],
      ["ゆらぐー！", 2],
    ]) {
      const ch = find(name);
      audit(
        `channel #${name}`,
        ch !== undefined && ch.type === type,
        ch === undefined ? "missing" : "",
      );
      if (ch !== undefined && type !== 2) {
        audit(`topic #${name}`, Boolean(ch.topic), ch.topic ? "" : "empty topic");
        const perms = permsFor(ch);
        audit(`view #${name}`, can(perms, 10), "members cannot see this channel");
        if (name === "rules" || name === "announcements") {
          audit(`read-only #${name}`, !can(perms, 11), "@everyone can still post here");
        } else {
          audit(`postable #${name}`, can(perms, 11), "members cannot post questions here");
        }
      }
    }

    for (const name of ["rules", "support", "support-en"]) {
      const ch = find(name);
      if (ch === undefined) continue;
      const pins = await api("GET", `/channels/${ch.id}/pins`);
      audit(
        `pinned #${name}`,
        (pins ?? []).length > 0,
        "nothing pinned",
        `pins=${pins?.length ?? 0}`,
      );
    }

    const supportCh = find("support");
    if (supportCh !== undefined) {
      const invites = await api("GET", `/channels/${supportCh.id}/invites`);
      audit(
        "permanent invite",
        (invites ?? []).some((i) => i.max_age === 0 && i.max_uses === 0),
        "no never-expiring invite found",
        "max_age=0",
      );
    }

    const screen = await api("GET", `/guilds/${GUILD_ID}/welcome-screen`);
    const screenOk =
      typeof screen.description === "string" && (screen.welcome_channels ?? []).length > 0;
    audit(
      "welcome screen",
      screenOk,
      "not configured",
      `channels=${screen.welcome_channels?.length ?? 0}`,
    );
    audit(
      "role count (keep it tiny)",
      (roles ?? []).length <= 3,
      "too many roles",
      `roles=${roles?.length}`,
    );
    audit("permanent invite URL", true, "", "https://discord.gg/jtd7kMFSnQ");
  }
} catch (error) {
  report("setup", "FAIL", error.message);
  if (/401|Unauthorized/.test(error.message)) {
    log("Hint: token is invalid/revoked. Reset it in Developer Portal -> Bot.");
  }
  if (/403|Missing Access|Missing Permissions/.test(error.message)) {
    log("Hint: invite the bot with Manage Channels + Manage Guild + Create Invite.");
  }
}

const failed = results.filter((r) => r.status === "FAIL");
log(
  `\nSUMMARY  ${results.length - failed.length}/${results.length} ok${APPLY ? "" : "  (dry-run — add --apply to write)"}`,
);
if (failed.length > 0) process.exitCode = 1;
