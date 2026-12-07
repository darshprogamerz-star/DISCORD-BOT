// ============================================================
//  tests/webchat-real-mode.js
//  🌍 Real mode button — anime ↔ real insaan switch
//
//  Verify karta hai:
//    1. Button page par hai (HTML + CSS + JS wiring)
//    2. /api/real se session state persist hoti hai
//    3. Real ON → persona mein REAL block, anime layer band
//    4. Real ON → photo AI-generated REAL (Pollinations flux), anime source NAHI
//    5. Real ON → koi anime GIF nahi
//    6. Real OFF → wapas anime (anime source, anime persona)
//    7. Real + NSFW → real NSFW photo, koi anime/hentai source nahi
//    8. Discord ke code par koi asar nahi (sirf website)
//
//  Chalane ke liye:  node tests/webchat-real-mode.js
// ============================================================

process.env.PORT = "8967";
process.env.DATA_DIR = "/tmp/md-real-test";
process.env.DISCORD_TOKEN = "x".repeat(80);
process.env.LLM_API_KEY = "fake";
process.env.STUB_MEDIA = "1";
process.env.WEBCHAT_RATE_LIMIT = "999";
process.env.WEBCHAT_IP_RATE_LIMIT = "999";
process.env.WEBCHAT_CMD_RATE_LIMIT = "999";
process.env.WEBCHAT_CMD_IP_RATE_LIMIT = "999";

const STUB = require(require("path").join(__dirname, "_stub-bot.js"));

const B = "http://127.0.0.1:8967";
let P = 0;
let F = 0;
const t = (n, c, x) => {
  if (c) {
    P++;
    console.log("  OK   " + n);
  } else {
    F++;
    console.log("  FAIL " + n + (x === undefined ? "" : "  → " + String(x).slice(0, 180)));
  }
};

const post = async (path, body) => {
  const r = await fetch(B + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  let j = null;
  try {
    j = await r.json();
  } catch (_) {}
  return { status: r.status, j };
};

(async () => {
  await new Promise((r) => setTimeout(r, 4200));

  const GEN = require("../lib/generate");
  const PERS = require("../lib/personality");

  // ─────────────────────────────────────────────
  //  1. UI PRESENCE
  // ─────────────────────────────────────────────
  console.log("\n── UI ──");
  const html = await (await fetch(B + "/")).text();

  t("realBtn button hai", /id="realBtn"/.test(html));
  // v2: header do rows mein — "seg" (segmented control) button
  t("realBtn segmented", /id="realBtn" class="seg"/.test(html));
  t("button anime label", /🌸 <span class="segTxt">Anime<\/span>/.test(html));
  t("seg .on CSS", /#realBtn\.on/.test(html));
  t("mode badge", /id="modeNow"/.test(html));
  t("mode badge real css", /\.modeNow\.real/.test(html));
  t("body.real CSS hai", /body\.real \.av/.test(html));
  t("applyReal() defined", /function applyReal\(\)/.test(html));
  t("setReal() defined", /function setReal\(on\)/.test(html));
  t("localStorage mechan_real", /mechan_real/.test(html));
  t("api/real fetch", /fetch\("\/api\/real"/.test(html));
  t("real state var", /var real = false/.test(html));
  t("chat body mein real", /real: real/.test(html));
  t("avatar switch", /avEl\.textContent = real \?/.test(html));

  // ─────────────────────────────────────────────
  //  2. PERSONA
  // ─────────────────────────────────────────────
  console.log("\n── PERSONA ──");
  const user = { level: 5, hearts: 120, streak: 3, name: "Rahul", outfit: "hoodie", xp: 60 };

  const animeSys = PERS.buildSystemPrompt({ isNsfw: false, user, facts: [] });
  const realSys = PERS.buildSystemPrompt({ isNsfw: false, user, facts: [], realMode: true });

  t("REAL block sirf real mode mein", !animeSys.includes("REAL MODE") && realSys.includes("REAL MODE"));
  t("real: 'koi anime nahi'", /koi anime nahi/i.test(realSys));
  t("real: anime words block list", /"anime", "waifu", "catgirl"/.test(realSys));
  t("real: ears/tail band", /"ears", "tail"/.test(realSys));
  t("real: AI/bot ban", /"virtual", "AI", "bot"/.test(realSys));
  t("real: real look (brown eyes)", realSys.includes("brown/hazel"));
  t("real: amethyst NAHI", /amethyst NAHI/.test(realSys));
  t("real: persona longer", realSys.length > animeSys.length, `${animeSys.length} vs ${realSys.length}`);

  // outfit real meaning
  const realHoodie = (realSys.match(/Tum pehni hui ho: (.*)/) || [])[1] || "";
  const animeHoodie = (animeSys.match(/Tum pehni hui ho: (.*)/) || [])[1] || "";
  t("outfit real = kapda", /beige hoodie/.test(realHoodie), realHoodie);
  t("outfit anime = pink hoodie", /pink hoodie/.test(animeHoodie), animeHoodie);
  t("REAL_OUTFITS 19 entries", Object.keys(PERS.REAL_OUTFITS).length === 19);

  // har outfit real mode mein resolve hota hai
  const allReal = Object.keys(PERS.REAL_OUTFITS).every((k) => {
    const sys = PERS.buildSystemPrompt({ isNsfw: false, user: { ...user, outfit: k }, facts: [], realMode: true });
    const line = (sys.match(/Tum pehni hui ho: (.*)/) || [])[1] || "";
    return line && !/undefined|cozy oversized pink/.test(line);
  });
  t("saare 19 outfits real mode mein", allReal);

  // ─────────────────────────────────────────────
  //  3. SELF-PHOTO PROMPT
  // ─────────────────────────────────────────────
  console.log("\n── SELF PHOTO PROMPT ──");
  const ANIME_WORDS = /anime|waifu|neko|chibi|hentai|illustration|kawaii|manga|catgirl|kitsune/i;

  t("realSelfPrompt() hai", typeof PERS.realSelfPrompt === "function");
  for (const cat of ["selfie", "cute", "neko", "maid", "uniform", "anime", "any", "unknown_cat"]) {
    const p = PERS.realSelfPrompt(cat);
    t(`prompt "${cat}" — koi anime word nahi`, !ANIME_WORDS.test(p), p.slice(0, 80));
  }
  t("selfie: realistic photo", /realistic photo/.test(PERS.realSelfPrompt("selfie")));
  t("selfie: phone camera", /smartphone/.test(PERS.realSelfPrompt("selfie")));
  t("nsfw: tasteful", /tasteful/.test(PERS.realSelfPrompt("selfie", true)));
  t("nsfw: adult woman", /adult woman/.test(PERS.realSelfPrompt("selfie", true)));
  t("nsfw mein bhi anime nahi", !ANIME_WORDS.test(PERS.realSelfPrompt("selfie", true)));

  // pollinationsRealImage — buildPrompt anime suffix bypass
  const realImg = GEN.pollinationsRealImage(PERS.realSelfPrompt("selfie"));
  const promptDecoded = decodeURIComponent(realImg.url.split("/prompt/")[1].split("?")[0]);
  t("pollinationsRealImage source", realImg.source === "pollinations-real");
  t("real image model flux", /model=flux/.test(realImg.url));
  t("real prompt mein anime suffix NAHI", !/anime style, detailed illustration/i.test(promptDecoded), promptDecoded.slice(0, 100));
  t("real prompt mein photorealistic", /realistic/.test(promptDecoded));

  // comparison — normal pollinations anime suffix lagata hai
  const animeImg = GEN.pollinationsImage("cute girl", "anime");
  const animeDecoded = decodeURIComponent(animeImg.url.split("/prompt/")[1].split("?")[0]);
  t("anime image mein anime suffix hai", /anime style/.test(animeDecoded));

  // ─────────────────────────────────────────────
  //  4. API STATE
  // ─────────────────────────────────────────────
  console.log("\n── API STATE ──");
  const s = await post("/api/command", { command: "help", options: {}, sid: "" });
  const sid = s.j.sid;
  t("session mila", !!sid);

  const on = await post("/api/real", { sid, real: true });
  t("POST /api/real true", on.status === 200 && on.j.real === true, JSON.stringify(on.j));

  let h = await (await fetch(B + "/api/history?sid=" + sid)).json();
  t("history real=true", h.real === true);

  const off = await post("/api/real", { sid, real: false });
  t("POST /api/real false", off.j.real === false);

  h = await (await fetch(B + "/api/history?sid=" + sid)).json();
  t("history real=false", h.real === false);

  const bad = await post("/api/real", { sid: "nope-nope", real: true });
  t("invalid sid → 400", bad.status === 400);

  // ─────────────────────────────────────────────
  //  5. REAL MODE PHOTOS (end-to-end)
  // ─────────────────────────────────────────────
  console.log("\n── REAL MODE PHOTOS ──");
  const s2 = await post("/api/command", { command: "help", options: {}, sid: "" });
  const sid2 = s2.j.sid;
  await post("/api/real", { sid: sid2, real: true });

  const r1 = await post("/api/chat", { message: "apni photo bhejo", sid: sid2, real: true });
  const media1 = r1.j.media || [];
  t("real mode: photo mila", media1.length >= 1, JSON.stringify(media1).slice(0, 100));
  t("real mode: pollinations URL", media1.length > 0 && media1[0].includes("image.pollinations.ai"));
  t("real mode: anime CDN nahi", !media1.some((u) => /nekos|waifu\.pics|purrbot|danbooru|gelbooru/i.test(u)));
  t("real mode: flux model", !media1.length || media1[0].includes("model=flux"));
  t("resp real=true", r1.j.real === true);

  // real + NSFW
  const r2 = await post("/api/chat", { message: "nude photo bhejo", sid: sid2, real: true, nsfw: true });
  const media2 = r2.j.media || [];
  t("real+nsfw: photo mila", media2.length >= 1, JSON.stringify(media2).slice(0, 100));
  t("real+nsfw: koi hentai source nahi", !media2.some((u) => /gelbooru|danbooru|rule34|e621|purrbot/i.test(u)));
  if (media2.length) {
    const p2 = decodeURIComponent(media2[0].split("/prompt/")[1]?.split("?")[0] || "");
    t("real+nsfw: prompt real", /realistic|adult woman/i.test(p2), p2.slice(0, 80));
    t("real+nsfw: prompt anime nahi", !ANIME_WORDS.test(p2), p2.slice(0, 80));
  }

  // ─────────────────────────────────────────────
  //  6. REAL OFF — wapas anime
  // ─────────────────────────────────────────────
  console.log("\n── REAL OFF (wapas anime) ──");
  await post("/api/real", { sid: sid2, real: false });

  const r3 = await post("/api/chat", { message: "apni photo bhejo", sid: sid2, real: false });
  const media3 = r3.j.media || [];
  t("anime mode: photo mila", media3.length >= 1, JSON.stringify(media3).slice(0, 100));
  t("anime mode: pollinations real NAHI", !media3.some((u) => u.includes("pollinations")), JSON.stringify(media3).slice(0, 100));
  t("resp real=false", r3.j.real === false);

  // GIF bhi wapas
  const r4 = await post("/api/chat", { message: "gif bhejo", sid: sid2, real: false });
  t("anime mode: gif request chali", r4.status === 200);

  // ─────────────────────────────────────────────
  //  7. REAL MODE MEIN GIF BAND
  // ─────────────────────────────────────────────
  console.log("\n── REAL MODE: GIF NAHI ──");
  await post("/api/real", { sid: sid2, real: true });
  const r5 = await post("/api/chat", { message: "gif bhejo", sid: sid2, real: true });
  const media5 = r5.j.media || [];
  t("real mode: koi gif nahi", !media5.some((u) => /\.gif(\?|$)/i.test(u)), JSON.stringify(media5).slice(0, 100));
  t("real mode gif req 200", r5.status === 200);

  // ─────────────────────────────────────────────
  //  8. COMMANDS REAL-AWARE (image commands)
  //
  //  /hug /kiss /img /waifu /neko /act /cuddleimg sab real mode
  //  mein real photo dete hain. Discord par flag nahi → anime.
  // ─────────────────────────────────────────────
  console.log("\n── REAL-AWARE COMMANDS ──");

  const s3 = await post("/api/command", { command: "help", options: {}, sid: "" });
  const sid3 = s3.j.sid;
  await post("/api/real", { sid: sid3, real: true });

  // action commands (78) — hug/kiss examples
  for (const c of ["hug", "kiss", "pat", "boop"]) {
    const rr = await post("/api/command", { command: c, options: {}, sid: sid3, real: true });
    const files = rr.j.files || [];
    t("/" + c + " real photo", files.some((u) => /pollinations/.test(u)), JSON.stringify(files).slice(0, 80));
    t("/" + c + " koi anime nahi", !files.some((u) => /nekos|purrbot|danbooru|waifu\.pics/i.test(u)));
  }

  // /img, /waifu, /neko, /act, /cuddleimg
  for (const pair of [
    ["img", { theme: "anime" }],
    ["waifu", { type: "sfw_pic" }],
    ["neko", {}],
    ["act", { action: "random" }],
    ["cuddleimg", {}],
  ]) {
    const c = pair[0];
    const o = pair[1];
    const rr = await post("/api/command", { command: c, options: o, sid: sid3, real: true });
    const files = rr.j.files || [];
    t("/" + c + " real photo", files.some((u) => /pollinations/.test(u)), JSON.stringify(files).slice(0, 80));
    t("/" + c + " no anime CDN", !files.some((u) => /nekos|purrbot|danbooru|gelbooru|waifu\.pics/i.test(u)));
  }

  // __webReal flag bot.js mein
  {
    const src = require("fs").readFileSync(require("path").join(__dirname, "..", "bot.js"), "utf8");
    t("_webReal flag set hota hai", /interaction\._webReal = true/.test(src));
    t("wantsReal helper", /function wantsReal\(/.test(src));
    t("realOrAnimeImage helper", /function realOrAnimeImage/.test(src));
    t("78 actions real-aware", /wantsReal\(interaction\)/.test(src) && /includes\(cmd\)/.test(src));
  }

  // NSFW real prompt — hoodie nahi, boudoir hai
  {
    const nsfwP = PERS.realSelfPrompt("selfie", true);
    t("NSFW prompt: no hoodie", !/hoodie/.test(nsfwP), nsfwP.slice(0, 100));
    t("NSFW prompt: boudoir", /boudoir/.test(nsfwP));
    t("NSFW prompt: adult", /adult woman/.test(nsfwP));
    t("NSFW prompt: no anime", !ANIME_WORDS.test(nsfwP));
  }

  // realSceneForTag mapping
  {
    const src = require("fs").readFileSync(require("path").join(__dirname, "..", "bot.js"), "utf8");
    t("realSceneForTag helper", /function realSceneForTag/.test(src));
    t("NSFW tag map", /boobs\|pussy\|anal\|cum\|blowjob/.test(src));
  }

  // Header — 2 rows, mode badge
  {
    t("header 2 rows", /class="hrow1"/.test(html) && /class="hrow2"/.test(html));
    t("mode badge", /id="modeNow"/.test(html));
    t("no .armed CSS", !/\.armed/.test(html));
    t("seg buttons", /class="seg"/.test(html));
  }

  // ─────────────────────────────────────────────
  //  8. DISCORD UNTOUCHED
  // ─────────────────────────────────────────────
  console.log("\n── DISCORD SAFE ──");
  {
    const src = require("fs").readFileSync(require("path").join(__dirname, "..", "bot.js"), "utf8");
    // real mode sirf web functions mein
    const handleStart = src.indexOf("async function handleCommand(");
    const handle = src.slice(handleStart);
    t("handleCommand mein real mode nahi", !/realMode|REAL_PERSONA|realSelfPrompt/.test(handle));

    // Discord chat path (message create) mein nahi
    const dcChat = src.indexOf('client.on("messageCreate"');
    t("Discord messageCreate real se untouched", dcChat > 0 && !/realMode/.test(src.slice(dcChat, dcChat + 6000)));

    // webChatEndpoint + webResolveMedia mein hai
    t("webChat mein realMode", /realMode/.test(src));
    t("webResolveMedia signature realMode", /function webResolveMedia\([\s\S]{0,120}realMode = false\)/.test(src));

    // stub par koi asar nahi — Discord persona build still works without flag
    const dcSys = PERS.buildSystemPrompt({ isNsfw: true, user, facts: ["test"] });
    t("Discord persona (no flag) anime hi hai", dcSys.includes("anime waifu") && !dcSys.includes("REAL MODE"));
  }

  // ─────────────────────────────────────────────
  console.log("\n" + "═".repeat(48));
  console.log(`PASS: ${P}   FAIL: ${F}`);
  console.log("═".repeat(48));
  process.exit(F === 0 ? 0 : 1);
})().catch((e) => {
  console.error("TEST CRASH:", e);
  process.exit(1);
});
