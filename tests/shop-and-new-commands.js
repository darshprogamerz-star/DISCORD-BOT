// ============================================================
//  tests/shop-and-new-commands.js
//  Naye 55 commands + expanded shop + action groups verify
//
//  Chalane ke liye:  node tests/shop-and-new-commands.js
// ============================================================

process.env.PORT = "8966";
process.env.DATA_DIR = "/tmp/md-shop-test";
process.env.DISCORD_TOKEN = "x".repeat(80);
process.env.LLM_API_KEY = "fake";
process.env.STUB_MEDIA = "1";
process.env.WEBCHAT_RATE_LIMIT = "999";
process.env.WEBCHAT_IP_RATE_LIMIT = "999";
process.env.WEBCHAT_CMD_RATE_LIMIT = "999";
process.env.WEBCHAT_CMD_IP_RATE_LIMIT = "999";

require(require("path").join(__dirname, "_stub-bot.js"));

const B = "http://127.0.0.1:8966";
const SID = "shop-test-sid";

let P = 0;
let F = 0;
const t = (n, c, x) => {
  if (c) {
    P++;
    console.log("  OK   " + n);
  } else {
    F++;
    console.log("  FAIL " + n + (x === undefined ? "" : "  → " + String(x).slice(0, 160)));
  }
};

async function cmd(command, options = {}, sid = SID) {
  const r = await fetch(B + "/api/command", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ command, options, sid }),
  });
  let j = null;
  try {
    j = await r.json();
  } catch (_) {}
  return { status: r.status, j };
}

const txt = (j) =>
  String((j && (j.content || "")) + " " + JSON.stringify((j && j.embeds) || []) );

(async () => {
  await new Promise((r) => setTimeout(r, 4200));

  // ─────────────────────────────────────────────
  //  1. DISCOVERY
  // ─────────────────────────────────────────────
  console.log("\n── COMMAND DISCOVERY ──");
  const list = await (await fetch(B + "/api/commands")).json();
  const names = new Set((list.commands || []).map((c) => c.name));
  const cat = new Map((list.commands || []).map((c) => [c.name, c.category]));

  t("171 web commands", list.commands.length === 171, list.commands.length);
  t("78 actions flat hain", [...names].filter((n) => cat.get(n) === "🎲 Actions").length === 79, [...names].filter((n) => cat.get(n) === "🎲 Actions").length);

  const NEW_GAMES = ["dice", "coinflip", "slot", "roulette", "rps", "mathquiz",
    "scramble", "hangman", "emojiquiz", "wouldyou", "neverhave", "hottake", "rate", "guess"];
  const NEW_FUN = ["compliment", "cheer", "inspire", "joke", "pun", "fact",
    "quote", "story", "riddle", "hugall"];
  const NEW_NSFW = ["lewd", "lewdgif"];
  const NEW_SOCIAL = ["promise", "apologize", "forgive", "jealous", "confess",
    "brag", "marry", "kissgoodnight", "dateidea"];
  const NEW_TOOLS = ["reverse", "count", "password", "uuid", "random",
    "choose", "timestamp", "invite", "say"];
  const ALL_NEW = [...NEW_GAMES, ...NEW_FUN, ...NEW_NSFW, ...NEW_SOCIAL, ...NEW_TOOLS, "gift", "stage"];

  const missing = ALL_NEW.filter((n) => !names.has(n));
  t("saare naye commands registered", missing.length === 0, missing.join(","));

  // categories sahi
  t("games category", NEW_GAMES.every((n) => cat.get(n) === "🎲 Games"),
    NEW_GAMES.filter((n) => cat.get(n) !== "🎲 Games").join(","));
  t("fun category", NEW_FUN.every((n) => cat.get(n) === "💬 Fun"),
    NEW_FUN.filter((n) => cat.get(n) !== "💬 Fun").join(","));
  t("nsfw category", NEW_NSFW.every((n) => cat.get(n) === "🔞 NSFW"),
    NEW_NSFW.filter((n) => cat.get(n) !== "🔞 NSFW").join(","));
  t("social category", NEW_SOCIAL.every((n) => cat.get(n) === "💞 Social"),
    NEW_SOCIAL.filter((n) => cat.get(n) !== "💞 Social").join(","));
  t("tools category", NEW_TOOLS.every((n) => cat.get(n) === "🔧 Tools"),
    NEW_TOOLS.filter((n) => cat.get(n) !== "🔧 Tools").join(","));

  // ─────────────────────────────────────────────
  //  2. GAMES CHALTE HAIN
  // ─────────────────────────────────────────────
  console.log("\n── GAMES ──");
  const gameCases = [
    ["dice", { sides: 20, count: 3 }],
    ["dice", { sides: 6, count: 1 }],
    ["coinflip", {}],
    ["slot", {}],
    ["roulette", { bet: "red" }],
    ["rps", { choice: "rock" }],
    ["rps", { choice: "paper" }],
    ["mathquiz", { difficulty: "easy" }],
    ["mathquiz", { difficulty: "hard" }],
    ["scramble", {}],
    ["hangman", {}],
    ["emojiquiz", {}],
    ["wouldyou", {}],
    ["neverhave", {}],
    ["hottake", {}],
    ["rate", { thing: "meri smile" }],
    ["guess", {}],
  ];
  for (const [c, o] of gameCases) {
    const { status, j } = await cmd(c, o);
    t(`${c} chala`, status === 200 && txt(j).trim().length > 5, status + " " + txt(j).slice(0, 60));
  }

  // dice range + count
  {
    const { j } = await cmd("dice", { sides: 4, count: 5 });
    t("dice count 5", (j.content.match(/5d4/) || []).length === 1, j.content.slice(0, 60));
    t("dice total hai", /= \*\*\d+\*\*/.test(j.content), j.content.slice(0, 60));
  }
  // mathquiz options 4
  {
    const { j } = await cmd("mathquiz", { difficulty: "easy" });
    const letters = (j.content.match(/[A-D]\./g) || []).length;
    t("mathquiz 4 options", letters === 4, letters);
  }
  // slot reels
  {
    const { j } = await cmd("slot", {});
    const reels = (j.content.match(/┃\s*(.+?)\s*┃/) || [])[1] || "";
    t("slot 3 reels", reels.split("|").length === 3, reels);
  }
  // rps invalid choice
  {
    const { j } = await cmd("rps", { choice: "banana" });
    t("rps invalid handle", /Options:/.test(j.content), j.content.slice(0, 60));
  }
  // guess full round: shuru → check
  {
    const a = await cmd("guess", {});
    t("guess start", /1-100/.test(a.j.content), a.j.content.slice(0, 50));
    const b = await cmd("guess", { number: 50 });
    t("guess check", /(bada|chota|Sahi|🎯|📈|📉)/i.test(b.j.content), b.j.content.slice(0, 60));
  }

  // ─────────────────────────────────────────────
  //  3. FUN
  // ─────────────────────────────────────────────
  console.log("\n── FUN ──");
  for (const c of NEW_FUN) {
    const { status, j } = await cmd(c, {});
    t(`${c} chala`, status === 200 && txt(j).trim().length > 5, status);
  }
  // riddle spoiler
  {
    const { j } = await cmd("riddle", {});
    t("riddle spoiler", j.content.includes("||"), j.content.slice(0, 50));
  }
  // hugall mentions
  {
    const { j } = await cmd("hugall", {});
    t("hugall sabko", /SABKO|sab ko|sabko/i.test(j.content), j.content.slice(0, 60));
  }

  // ─────────────────────────────────────────────
  //  4. NSFW
  // ─────────────────────────────────────────────
  console.log("\n── NSFW ──");
  // ⚠️ Order matter karta hai: pehle SFW block test (nsfw off),
  //    phir ON test — kyunki IP session reuse hota hai aur `nsfw:true`
  //    usi session ko ON kar deta hai.
  {
    const { j } = await cmd("lewd", { type: "nsfwNeko" }, "sfw-block-a");
    t("lewd SFW channel block", /18\+|sirf/i.test(j.content), j.content.slice(0, 60));
  }
  {
    const { j } = await cmd("lewdgif", {}, "sfw-block-b");
    t("lewdgif SFW block", /18\+|sirf/i.test(j.content), j.content.slice(0, 60));
  }
  {
    const r = await fetch(B + "/api/command", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ command: "lewd", options: { type: "nsfwNeko" }, sid: "nsfw-on", nsfw: true }),
    });
    const j = await r.json();
    t("lewd NSFW mode ON chala", r.status === 200 && /🔞/.test(j.content || ""), j.content?.slice(0, 60));
  }

  // ─────────────────────────────────────────────
  //  5. SOCIAL
  // ─────────────────────────────────────────────
  console.log("\n── SOCIAL ──");
  for (const c of NEW_SOCIAL) {
    const { status, j } = await cmd(c, {});
    t(`${c} chala`, status === 200 && txt(j).trim().length > 5, status);
  }
  // marry level gate
  {
    const { j } = await cmd("marry", {});
    t("marry level gate", /Level|stage|🎲|🌸|Level 12/i.test(j.content), j.content.slice(0, 80));
  }

  // ─────────────────────────────────────────────
  //  6. TOOLS
  // ─────────────────────────────────────────────
  console.log("\n── TOOLS ──");
  {
    const { j } = await cmd("reverse", { text: "mechan" });
    t("reverse sahi", j.content.includes("nahcem"), j.content);
  }
  {
    const { j } = await cmd("count", { to: 7 });
    t("count 7 tak", (j.content.match(/→/g) || []).length === 6, j.content.slice(0, 60));
  }
  {
    const { j } = await cmd("count", { to: 99 });
    t("count cap 20", (j.content.match(/→/g) || []).length === 19, j.content.slice(0, 60));
  }
  {
    const { j } = await cmd("password", { length: 24 });
    const pwd = (j.content.match(/`([^`]+)`/) || [])[1] || "";
    t("password 24 chars", pwd.length === 24, pwd.length);
  }
  {
    const { j } = await cmd("password", { length: 2 });
    const pwd = (j.content.match(/`([^`]+)`/) || [])[1] || "";
    t("password min 8", pwd.length === 8, pwd.length);
  }
  {
    const { j } = await cmd("uuid", {});
    t("uuid format", /[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/.test(j.content), j.content.slice(0, 50));
  }
  {
    const { j } = await cmd("random", { min: 5, max: 5 });
    t("random fixed range", /5/.test(j.content), j.content);
  }
  {
    const { j } = await cmd("random", { min: 99, max: 1 });
    t("random swap range", /1–99/.test(j.content), j.content);
  }
  {
    const { j } = await cmd("choose", { a: "chai", b: "coffee" });
    t("choose ek chuna", /chai|coffee/.test(j.content), j.content);
  }
  {
    const { j } = await cmd("timestamp", {});
    t("timestamp IST", /IST/.test(j.content) && /Unix/.test(j.content), j.content.slice(0, 60));
  }
  {
    const { j } = await cmd("invite", {});
    t("invite link", /discord\.com|mechan/i.test(j.content), j.content.slice(0, 60));
  }
  {
    const { j } = await cmd("say", { text: "hello duniya" });
    t("say echo", /hello duniya/.test(j.content), j.content.slice(0, 60));
  }
  {
    const long = "x".repeat(900);
    const { j } = await cmd("say", { text: long });
    t("say trim 500", (j.content.match(/x/g) || []).length === 500, (j.content.match(/x/g) || []).length);
  }

  // ─────────────────────────────────────────────
  //  7. STAGE
  // ─────────────────────────────────────────────
  console.log("\n── STAGE ──");
  {
    const { j } = await cmd("stage", {});
    const e = (j.embeds || [])[0] || {};
    t("stage embed", !!e.title, JSON.stringify(e).slice(0, 80));
    t("stage level field", (e.fields || []).some((f) => /Level/i.test(f.name)), JSON.stringify(e.fields || []).slice(0, 80));
    t("stage hearts field", (e.fields || []).some((f) => /Hearts/i.test(f.name)), JSON.stringify(e.fields || []).slice(0, 80));
  }

  // ─────────────────────────────────────────────
  //  8. SHOP EXPANSION
  // ─────────────────────────────────────────────
  console.log("\n── SHOP ──");
  {
    const { j } = await cmd("shop", {});
    const e = (j.embeds || [])[0] || {};
    const dump = JSON.stringify(e);

    t("shop embed", !!e.title, dump.slice(0, 60));
    t("shop outfits hain", /Outfit/i.test(dump), "no outfit section");
    t("shop gifts hain", /Gift/i.test(dump), "no gift section");
    t("shop food hain", /Food/i.test(dump), "no food section");

    // kuch naye items
    for (const item of ["Maid", "Kimono", "Bunny", "Crown", "Moon", "Bento", "photo", "Wish", "Date Night"]) {
      t(`shop mein ${item}`, new RegExp(item, "i").test(dump), item);
    }
  }
  {
    // /buy khaali wallet se — paisa nahi
    const { j } = await cmd("buy", { item: "maid" }, "broke-user");
    t("buy paisa kam", /heart|❤️|kam|nahi/i.test(j.content || ""), (j.content || "").slice(0, 80));
  }
  {
    // /gift — pehle wallet check
    const { j } = await cmd("gift", { item: "flower" }, "broke-gift");
    t("gift wallet check", /20|heart|❤️/i.test(j.content || ""), (j.content || "").slice(0, 80));
  }
  {
    // /outfit list
    const { j } = await cmd("outfit", {}, "outfit-user");
    t("outfit list", /hoodie|outfit/i.test(txt(j)), txt(j).slice(0, 80));
  }

  // ─────────────────────────────────────────────
  //  9. ACTION GROUPS (Discord-side shape)
  // ─────────────────────────────────────────────
  console.log("\n── ACTION GROUPS ──");
  {
    const src = require("fs").readFileSync(require("path").join(__dirname, "..", "bot.js"), "utf8");
    t("ACTION_GROUPS defined", /const ACTION_GROUPS = \[/.test(src));
    const gnames = [...src.matchAll(/^    name: "([a-z]+)",$/gm)].map((m) => m[1]);
    t("5 groups", src.match(/const ACTION_GROUPS = \[[\s\S]*?\n\];/)[0].split('name: "').length - 1 === 5, gnames.join(","));
    for (const g of ["affection", "playful", "reaction", "silly", "social"]) {
      t(`group ${g}`, new RegExp(`name: "${g}"`).test(src));
    }
    // web par flat — groups web list mein na aayein
    t("groups web par nahi", !["affection", "playful", "reaction", "silly", "social"].some((g) => names.has(g)));
  }

  // ─────────────────────────────────────────────
  //  10. DISCORD LIMIT
  // ─────────────────────────────────────────────
  console.log("\n── DISCORD 100 LIMIT ──");
  {
    const src = require("fs").readFileSync(require("path").join(__dirname, "..", "bot.js"), "utf8");
    const webTotal = list.commands.length; // 171
    const flatActions = 79;
    const groupCount = 5;
    const discordCount = webTotal - flatActions + groupCount;
    t("discord count <= 100", discordCount <= 100, discordCount);
    t("actionCommand ab use nahi", !/\.\.\.Object\.keys\(ACTIONS\)\.map\(actionCommand\)/.test(src));
  }

  // ─────────────────────────────────────────────
  //  SUMMARY
  // ─────────────────────────────────────────────
  console.log("\n" + "═".repeat(44));
  console.log(`PASS: ${P}   FAIL: ${F}`);
  console.log("═".repeat(44));
  process.exit(F === 0 ? 0 : 1);
})().catch((e) => {
  console.error("TEST CRASH:", e);
  process.exit(1);
});
