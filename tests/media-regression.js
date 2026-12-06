// ============================================================
//  tests/media-regression.js — media.js + booru regression
//
//  Yahan wo checks hain jo pehle /tmp mein the (wipe ho gaye the).
//  Ab permanent — har change par chalao.
//
//  Chalane ke liye:  node tests/media-regression.js
// ============================================================

const path = require("path");
const fs = require("fs");
const ROOT = path.join(__dirname, "..");
const M = require(path.join(ROOT, "lib", "media.js"));
const media = fs.readFileSync(path.join(ROOT, "lib", "media.js"), "utf8");
const bot = fs.readFileSync(path.join(ROOT, "bot.js"), "utf8");
const cfg = require(path.join(ROOT, "config.js"));

let p = 0;
let f = 0;
const t = (n, c, x) => {
  if (c) p++;
  else {
    f++;
    console.log("  FAIL " + n + (x === undefined ? "" : "  " + x));
  }
};

// ── exports ──
console.log("── EXPORTS ──");
const EXPORTS = [
  "fetchWaifu", "fetchWaifuBestFacets", "fetchWaifuTheme", "fetchNekosBest",
  "fetchPurrbotSfw", "sfwImage", "nsfwImage", "sfwGif", "searchGif",
  "fetchGelbooruNsfw", "fetchRule34Nsfw", "fetchYandereNsfw", "fetchE621Nsfw",
  "fetchTbibNsfw", "fetchDanbooruNsfw", "fetchNekosMoe", "fetchKonachan",
  "fetchHitomiNsfw", "fetchNekohouseNsfw", "fetchNekosFun", "fetchPurrbotNsfw",
  "booruTags", "booruKeyStatus", "keyTest", "cleanCred", "cleanUid",
  "getLastError", "noteError", "detectEmotion",
];
for (const k of EXPORTS) t(`export ${k}`, typeof M[k] === "function");

// ── constants ──
console.log("── CONSTANTS ──");
for (const k of ["NEKOS_BEST_ALL", "PURRBOT_NSFW_VALID", "NSFW_SOURCE_STATUS",
  "STATUS_META", "NEKOS_FUN_NSFW", "BOORU_TAGS", "EMOTION_MAP",
  "GIFUKAI_ACTIONS", "OTAKUGIFS_ACTIONS"]) {
  t(`const ${k}`, M[k] != null);
}

// ── purrbot ──
console.log("── PURRBOT ──");
t("13 valid endpoints", M.PURRBOT_NSFW_VALID.size === 13);
{
  const bad = [];
  for (const [c, ps] of Object.entries(M.PURRBOT_NSFW))
    for (const x of ps) if (!M.PURRBOT_NSFW_VALID.has(x)) bad.push(c + "→" + x);
  t("no invalid paths", bad.length === 0, bad.join(","));
}

// ── registry ──
console.log("── REGISTRY ──");
t("33 sources", Object.keys(M.NSFW_SOURCE_STATUS).length === 33,
  Object.keys(M.NSFW_SOURCE_STATUS).length);
t("waifu.best alive", M.NSFW_SOURCE_STATUS["waifu.best"]?.status === "alive");
t("waifu.im dead", M.NSFW_SOURCE_STATUS["waifu.im"]?.status === "dead");
t("rule34 keyed", M.NSFW_SOURCE_STATUS.rule34?.status === "keyed");
t("gelbooru keyed", M.NSFW_SOURCE_STATUS.gelbooru?.status === "keyed");

// ── booruTags (space join, AND limit) ──
console.log("── BOORUTAGS ──");
t("space join", M.booruTags("boobs").includes(" "));
t("no plus", !M.booruTags("boobs").includes("+"));
t("max 2 tags", M.booruTags("boobs").split(" ").length === 3);
t("encoded has %20", encodeURIComponent(M.booruTags("boobs")).includes("%20"));
t("encoded no %2B", !encodeURIComponent(M.booruTags("boobs")).includes("%2B"));
t("fallback", M.booruTags(null) === "rating:explicit 1girl");
t("case-insensitive", M.booruTags("BOOBS") === M.booruTags("boobs"));

// ── cleanCred/cleanUid ──
console.log("── CREDENTIALS ──");
t("snippet → key", M.cleanCred("&api_key=abc&user_id=456") === "abc");
t("snippet → uid", M.cleanUid("&api_key=abc&user_id=456") === "456");
t("quotes stripped", M.cleanCred('"abc"') === "abc");
t("newline stripped", M.cleanCred("abc\n") === "abc");
t("spaces stripped", M.cleanCred("  abc  ") === "abc");
t("null → empty", M.cleanCred(null) === "");

// ── booruKeyStatus no leak ──
console.log("── KEY STATUS ──");
{
  const ks = M.booruKeyStatus();
  const dump = JSON.stringify(ks);
  t("has gelbooru", typeof ks.gelbooru === "object");
  t("has rule34", typeof ks.rule34 === "object");
  t("keyLen field", "keyLen" in ks.rule34);
  t("isHex field", "isHex" in ks.rule34);
  t("no key leak", !/[a-f0-9]{32,}/i.test(dump));
}

// ── urls/sources ──
console.log("── SOURCES ──");
t("waifu.best base", media.includes("api.waifu.best"));
t("no waifu.im", !media.includes("api.waifu.im"));
t("nekos.best", media.includes("nekos.best"));
t("purrbot sfw", media.includes("purrbot.site/v2/img/sfw"));
t("purrbot nsfw", media.includes("purrbot.site/v2/img/nsfw"));
t("yande.re", media.includes("yande.re/post.json"));
t("e621", media.includes("e621.net/posts.json"));
t("danbooru", media.includes("danbooru.donmai.us/posts.json"));
t("gifukai", media.includes("gifukai"));
t("otakugifs", media.includes("otakugifs"));

// ── chain ──
console.log("── CHAIN ──");
{
  const c = media.slice(media.indexOf("const attempts = ["), media.indexOf("for (const [name, fn] of attempts)"));
  const names = [...c.matchAll(/\["([^"]+)",/g)].map((m) => m[1]).filter((x) => x !== "animated");
  t("14 sources", names.length === 14, names.length + ": " + names.join(","));
  t("waifu.best in chain", names.includes("waifu.best"));
  t("no waifu.im in chain", !names.includes("waifu.im"));
}

// ── booru fetch functions use jsonLoose ──
console.log("── JSONLOOSE ──");
t("jsonLoose defined", media.includes("async function jsonLoose"));
t("success:false trapped", media.includes("parsed.success === false"));
t("AUTH error thrown", media.includes('throw new Error("AUTH: '));

// ── config keys ──
console.log("── CONFIG ──");
t("gelbooruApiKey", cfg.gelbooruApiKey !== undefined);
t("gelbooruUserId", cfg.gelbooruUserId !== undefined);
t("rule34ApiKey", cfg.rule34ApiKey !== undefined);
t("rule34UserId", cfg.rule34UserId !== undefined);
t("waifuBestToken", cfg.waifuBestToken !== undefined);

// ── bot.js wiring ──
console.log("── BOT WIRING ──");
t("keytest cmd", bot.includes('.setName("keytest")'));
t("keytest handler", bot.includes('if (cmd === "keytest")'));
t("M.keyTest call", bot.includes("M.keyTest(src)"));
t("getLastError used", bot.includes("M.getLastError?."));

console.log("\nPASS: " + p + " | FAIL: " + f);
process.exit(f ? 1 : 0);
