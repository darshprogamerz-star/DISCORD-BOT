// ============================================================
//  tests/relationship-stages.js — rishta stages + XP + GIF
//
//  Ye test 4 cheezein check karta hai:
//   1. STAGES sahi define hain
//   2. Level → stage mapping sahi
//   3. Prompt mein stage rules inject hote hain
//   4. GIF cooldown (har baat par GIF nahi)
//
//  Chalane ke liye:  node tests/relationship-stages.js
// ============================================================

const path = require("path");
const fs = require("fs");
const ROOT = path.join(__dirname, "..");

const P = require(path.join(ROOT, "lib", "personality.js"));
const M = require(path.join(ROOT, "lib", "media.js"));
const S = require(path.join(ROOT, "lib", "store.js"));

let p = 0;
let f = 0;
const t = (n, c, x) => {
  if (c) p++;
  else {
    f++;
    console.log("  FAIL " + n + (x === undefined ? "" : "  " + x));
  }
};

// ── 1. STAGES ──
console.log("── STAGES ──");
t("5 stages", P.STAGES.length === 5, P.STAGES.length);
const ids = P.STAGES.map((s) => s.id);
t("order sahi", ids.join(",") === "stranger,friend,bestfriend,girlfriend,wife", ids.join(","));
P.STAGES.forEach((s) => {
  t(`${s.id} ka title`, !!s.title, s.title);
  t(`${s.id} ka emoji`, !!s.emoji, s.emoji);
  t(`${s.id} ke rules`, Array.isArray(s.rules) && s.rules.length > 0);
  t(`${s.id} ka vibe`, !!s.vibe);
});

// ── 2. LEVEL → STAGE ──
console.log("── LEVEL MAPPING ──");
const map = [
  [1, "stranger"], [2, "stranger"],
  [3, "friend"], [4, "friend"],
  [5, "bestfriend"], [7, "bestfriend"],
  [8, "girlfriend"], [11, "girlfriend"],
  [12, "wife"], [20, "wife"], [99, "wife"],
];
map.forEach(([lv, exp]) => {
  const got = P.stageFor({ level: lv });
  t(`level ${lv} → ${exp}`, got.id === exp, got.id);
});

// proposal accept → girlfriend minimum
t("isBf + level 1 → girlfriend", P.stageFor({ level: 1, isBf: true }).id === "girlfriend");
t("isBf + level 12 → wife", P.stageFor({ level: 12, isBf: true }).id === "wife");

// ── 3. PET NAMES ──
console.log("── PET NAMES ──");
t("stranger: koi pet name nahi", P.STAGES[0].petNames.length === 0);
t("stranger: touch nahi", P.STAGES[0].touchOk === false);
t("friend: touch nahi", P.STAGES[1].touchOk === false);
t("bestfriend: touch ok", P.STAGES[2].touchOk === true);
t("girlfriend: 'jaan' hai", P.STAGES[3].petNames.includes("jaan"));
t("wife: 'mera sab kuch'", P.STAGES[4].petNames.includes("mera sab kuch"));

// ── 4. PROMPT INJECTION ──
console.log("── PROMPT ──");
const u1 = { name: "X", level: 1, hearts: 0, streak: 0, facts: [] };
const u12 = { name: "X", level: 12, hearts: 0, streak: 0, facts: [] };
const s1 = P.buildSystemPrompt({ isNsfw: false, user: u1, facts: [] });
const s12 = P.buildSystemPrompt({ isNsfw: false, user: u12, facts: [] });

t("stage rules block", s1.includes("IS STAGE KE RULES"));
t("stranger title", s1.includes("Stranger"));
t("wife title", s12.includes("Wife"));
t("stranger: pet name block", s1.includes("MAT use karo"));
t("stranger: touch block", s1.includes("Physical affection"));
t("wife: ghar baatein", s12.includes("ghar"));
t("wife: trust", s12.includes("TRUST"));
t("anti-drift rule", s1.includes("TOPIC PAR RAHO"));
t("samajhne ka rule", s1.includes("EXACT BAAT SAMJHO"));
t("confuse hone par poochho", s1.includes("SAWAAL poochho"));

// stage ke hisaab se prompt ALAG hona chahiye
t("prompts alag hain", s1 !== s12);

// ── 5. XP CURVE ──
console.log("── XP CURVE ──");
t("xpNeeded export", typeof S.xpNeeded === "function");
t("level 1 = 75", S.xpNeeded(1) === 75, S.xpNeeded(1));
t("level 5 = 255", S.xpNeeded(5) === 255, S.xpNeeded(5));

// milestones (12 xp/message, naye curve se)
let xp = 0;
let level = 1;
let msgs = 0;
const marks = {};
while (level < 13) {
  xp += 12;
  msgs++;
  while (xp >= S.xpNeeded(level)) {
    xp -= S.xpNeeded(level);
    level++;
    marks[level] = msgs;
  }
}
t("Friend ~17 msgs", marks[3] <= 20, marks[3]);
t("BestFriend ~48 msgs", marks[5] <= 55, marks[5]);
t("Girlfriend ~123 msgs", marks[8] <= 135, marks[8]);
t("Wife ~275 msgs", marks[12] <= 300, marks[12]);

// ── 6. GIF COOLDOWN ──
console.log("── GIF COOLDOWN ──");
const botSrc = fs.readFileSync(path.join(ROOT, "bot.js"), "utf8");
t("webGifCooldown map", botSrc.includes("webGifCooldown"));
// 🎛️ Panel se gifCooldownMin badla ja sakta hai — ab runtime se aata hai
t("gif cooldown runtime se", botSrc.includes("RT.flag(\"gifCooldownMin\")") && botSrc.includes("3"));
t("user gif bypass", botSrc.includes("userWantsGif"));
t("cooldown log", botSrc.includes("web gif: cooldown"));

// prompt mein "har 2-3 message par GIF" nahi hona chahiye
const cfg = fs.readFileSync(path.join(ROOT, "config.js"), "utf8");
t("purana 'har 2-3' hata", !cfg.includes("Har 2-3 messages par"));
t("naya 'SPAM' warning", cfg.includes("spam"));
t("pehle 5-6 messages GIF nahi", cfg.includes("Pehle 5-6 messages"));

// ── 7. detectEmotion ──
console.log("── EMOTION DETECT ──");
const noEmo = ["kya kar rahe ho", "haan theek hai", "ok", "hmm", "aaj school gaya", "theek hai"];
noEmo.forEach((x) => t(`"${x}" = no emotion`, M.detectEmotion(x) === null, M.detectEmotion(x)?.emotion));

const yesEmo = [
  ["i love you", "love"], ["miss you", "missing"], ["khush hoon", "happy"],
  ["sorry yaar", "sorry"], ["ro raha hoon", "sad"],
];
yesEmo.forEach(([x, emo]) => {
  const got = M.detectEmotion(x);
  t(`"${x}" = ${emo}`, got?.emotion === emo, got?.emotion || "null");
});

// word boundary — "khaya" mein "haya" (shy) nahi
t("khaya ≠ haya(shy)", M.detectEmotion("khana khaya")?.emotion !== "shy");

// ── 8. STAGE UP MESSAGE ──
console.log("── STAGE UP MSG ──");
t("stageUpMsg in bot.js", botSrc.includes("function stageUpMsg"));
t("friend msg", botSrc.includes("Ab hum DOST hain"));
t("bestfriend msg", botSrc.includes("BEST FRIENDS hain"));
t("girlfriend msg", botSrc.includes("GIRLFRIEND hoon"));
t("wife msg", botSrc.includes("WIFE-HUSBAND"));

// chat response mein stage fields
t("web: stage field", botSrc.includes("stageTitle:"));
t("web: stageUp field", botSrc.includes("stageUp:"));
t("web: level field", botSrc.includes("level: user.level"));

// ── 9. WEB UI ──
console.log("── WEB UI ──");
const W = require(path.join(ROOT, "lib", "webchat.js"));
const html = W.page();
t("stage badge element", html.includes('id="stage"'));
t("stage card css", html.includes("stagecard"));
t("applyStage()", html.includes("function applyStage"));
t("addStageUp()", html.includes("function addStageUp"));
t("sparkle anim", html.includes("sparkle"));
t("pop anim", html.includes("stagePop"));

console.log("\nPASS: " + p + " | FAIL: " + f);
process.exit(f ? 1 : 0);
