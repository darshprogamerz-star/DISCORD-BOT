// ============================================================
//  Mechan 💕 — Discord Bot (FULL EDITION, sab free)
//  Chat + Vision + Voice + Games + Hearts/Levels + Mood
//  + Reminders + Diary + Date Night + Proactive messages
//  Image sources: waifu.im / nekos.best / nekos.moe / waifu.pics
//  TTS: Google (free, no key) | STT: Groq Whisper (free tier)
// ============================================================

const fs = require("fs");

// ── .env auto-load (zero dependency) ──
// Render par env vars dashboard se aate hain, local par .env se.
// Agar .env hai aur var already set nahi hai, to load karo.
try {
  const envPath = require("path").join(__dirname, ".env");
  if (fs.existsSync(envPath)) {
    for (const raw of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line.startsWith("#")) continue;
      const eq = line.indexOf("=");
      if (eq < 1) continue;
      const k = line.slice(0, eq).trim();
      let v = line.slice(eq + 1).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
        v = v.slice(1, -1);
      }
      if (!process.env[k]) process.env[k] = v;
    }
    console.log("📄 .env file load hui");
  }
} catch (e) {
  console.warn("⚠️ .env load fail:", e.message);
}

const {
  Client,
  GatewayIntentBits,
  Partials,
  REST,
  Routes,
  SlashCommandBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  ActivityType,
  AttachmentBuilder,
} = require("discord.js");
const http = require("http");
const os = require("os");
const OpenAI = require("openai");
const config = require("./config");
const store = require("./lib/store");
const P = require("./lib/personality");
const M = require("./lib/media");
const GEN = require("./lib/generate");
const V = require("./lib/voice");
const G = require("./lib/games");
const W = require("./lib/webchat");
const WC = require("./lib/webcommands");
const UPL = require("./lib/upload");
const RM = require("./lib/realmode");
const TX = require("./lib/transcript");
const RT = require("./lib/runtime");
const { createPanelHandler } = require("./lib/webpanel");

// ============================================================
//  CRASH GUARDS
// ============================================================
// ============================================================
//  CRASH HANDLERS
//  ⚠️ Pehle uncaughtException ko sirf log karta tha → process
//  zinda rehta tha par bot zombie ban jaata tha (Discord se
//  connection gaya, par Render ko laga "chal raha hai").
//  Ab: log karo + exit karo → Render restart karega.
// ============================================================
let crashCount = 0;
const MAX_CRASHES = 5;

process.on("unhandledRejection", (e) => {
  console.error("⚠️ unhandledRejection:", e?.message || e);
  if (process.env.STRICT_CRASH === "true") process.exit(1);
});

process.on("uncaughtException", (e) => {
  crashCount++;
  console.error(`💥 uncaughtException (${crashCount}/${MAX_CRASHES}):`, e?.message || e);
  if (e?.stack) console.error(e.stack.split("\n").slice(0, 6).join("\n"));

  // Fatal cheezein — turant exit, restart zaroori
  const msg = String(e?.message || e);
  const fatal =
    /EACCES|ENOMEM|out of memory|Cannot find module/i.test(msg) ||
    crashCount >= MAX_CRASHES;

  if (fatal) {
    console.error("❌ Fatal — process exit (Render restart karega)");
    process.exit(1);
  }
  // Chhoti error — 2s baad bhi zinda hai to chalta rahe
  console.error("   (non-fatal — chalta rahega)");
});

// ============================================================
//  LLM
// ============================================================
const llm = new OpenAI({ apiKey: config.llmApiKey, baseURL: config.llmBaseUrl });

// ============================================================
//  DISCORD CLIENT
// ============================================================
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.DirectMessages,
    GatewayIntentBits.GuildMessageReactions,
  ],
  partials: [Partials.Channel, Partials.Message],
});

// ============================================================
//  HEALTH SERVER (Render)
// ============================================================
let botReady = false;
let panelHandler = null;

// ── Live Discord connection state ──
// botReady sirf ek boolean tha jo kabhi false nahi hota tha.
// Ab actual WebSocket status track karte hain.
const conn = {
  ready: false,
  status: "idle",          // idle | connecting | ready | reconnecting | disconnected | error
  lastChange: Date.now(),
  lastReadyAt: 0,
  lastDisconnectAt: 0,
  disconnects: 0,
  reconnects: 0,
  lastError: null,
  loginRetries: 0,
};

function markState(status, err) {
  const prev = conn.status;

  // ⚠️⚠️ CRITICAL BUG THA YAHAN:
  //   if (conn.status === status) return;
  // Ye "ready" par bhi return kar deta tha. Matlab agar state kisi wajah
  // se "connecting" reh gaya aur ready event aaya — dono same na hone par
  // ok, PAR agar ready DO BAAR aaya (ready + shardResume) to dusri baar
  // sab skip → lastReadyAt/ready update nahi → hamesha "connecting".
  //
  // Saath hi `conn.ready` sirf status==="ready" par set hota tha, to
  // "connecting" par wapas false ho jaata → panel connecting dikhata.
  //
  // Fix: ready par ALWAYS sab fields refresh karo (idempotent).
  const changed = prev !== status;
  conn.status = status;
  conn.lastChange = Date.now();

  if (status === "ready") {
    // ALWAYS — chahe pehle bhi ready tha
    conn.ready = true;
    conn.lastReadyAt = Date.now();
    botReady = true;
  } else {
    conn.ready = false;
    if (status === "disconnected" || status === "error") {
      conn.lastDisconnectAt = Date.now();
      // Sirf tab count karo jab pehle se disconnected na ho (double count roko)
      if (prev !== "disconnected" && prev !== "error") conn.disconnects++;
    }
  }

  if (err) conn.lastError = String(err.message || err).slice(0, 200);
  if (changed) {
    console.log(`🔌 socket: ${prev} → ${status}${err ? ` (${err.message || err})` : ""}`);
  }
}

/** discord.js se live status — health endpoints isse poochhte hain */
function liveStatus() {
  const ws = client.ws;
  const wsPing = ws && Number.isFinite(ws.ping) ? ws.ping : -1;
  const wsStatus = ws && typeof ws.status === "number" ? ws.status : -1;
  // ⚠️ discord.js Status enum (constants ke saath verify kiya):
  //   0=Ready  1=Connecting  2=Reconnecting  3=Idle  4=Nearly
  //   5=Disconnected  6=WaitingForGuilds  7=Identifying  8=Resuming
  // (Pehle galat comment tha: "1=CONNECTING" — asal mein 0 hi Ready hai)
  const WS_READY = 0;
  const destroyed = !!client.destroyed;

  // ⚠️ BUG THA: `...conn` ke baad `ready` daalne se conn.ready override
  // ho jaata tha. Aur client.isReady() ready event se PEHLE false deta hai
  // (guilds cache load hone tak) → bot "connecting" pe atka dikhta tha.
  //
  // Ab teeno sources ka OR — jo pehle ready bole wo jeete:
  //   1. conn.ready        → hamara markState (sabse reliable)
  //   2. client.isReady()  → discord.js ka opinion
  //   3. wsStatus === 0    → WebSocket READY
  const ready =
    !!conn.ready ||
    !!(client.isReady && client.isReady()) ||
    wsStatus === WS_READY;

  // `...conn` ke baad `ready` — warna conn.ready override ho jaata
  return { ready, wsPing, wsStatus, destroyed, ...conn, ready };
}

// ============================================================
//  WEB CHAT BRAIN — same Mechan, browser se
//
//  Discord ka brain yahan reuse hota hai:
//    • Same personality (P.buildSystemPrompt)
//    • Same memory (store.users — shared with Discord!)
//    • Same media engine (M.sfwImage / M.emotionGif)
//    • Same LLM chain (config.llmModelChain)
//
//  Sirf do cheezein different hain:
//    1. history channel = "web" (Discord ke channels se alag)
//    2. no NSFW (public link hai — koi 18+ guard nahi chahiye)
// ============================================================

const WEB_UID_PREFIX = "web_";
const webHistMap = new Map(); // sid -> [{role, content}]
// ⚠️ 16 bahut kam tha — 8 messages pehle ki baat bhool jaati thi.
//    "baat samajh nahi rahi" ka ek bada reason yahi tha.
//    Ab 30 = 15 exchanges ka context.
const WEB_HIST_MAX = 30;

function webHistoryKey(sid) {
  return `${W.WEB_CHANNEL}:${sid}`;
}

function webGetHistory(sid) {
  if (!webHistMap.has(sid)) webHistMap.set(sid, []);
  return webHistMap.get(sid);
}

function webPushHistory(sid, role, content) {
  const h = webGetHistory(sid);
  h.push({ role, content });
  while (h.length > WEB_HIST_MAX) h.shift();
  // store mein bhi save karo (page refresh par wapas mile)
  const data = store.get();
  data.channels[webHistoryKey(sid)] = h.slice(-WEB_HIST_MAX);
  store.save();
}

// store se history wapas load karo (restart ke baad bhi)
function webLoadHistory(sid) {
  if (webHistMap.has(sid)) return webHistMap.get(sid);
  const data = store.get();
  const saved = data.channels[webHistoryKey(sid)];
  const h = Array.isArray(saved) ? saved.slice(-WEB_HIST_MAX) : [];
  webHistMap.set(sid, h);
  return h;
}

// ⚠️ User ne NSFW explicitly maanga ("NSFW waha use kar pau wo mana kar
//    rahi he abhi"). Website par NSFW allowed hai — par user ko KHUD
//    enable karna padta hai (18+ confirm checkbox). Default SFW.
const WEB_NSFW_ALLOWED = process.env.WEBCHAT_NSFW !== "false";

const WEB_SFW_ONLY = "🌐 WEB CHAT MODE: SFW. " +
  "18+ requests par cute refusal do aur bolo ki settings mein 18+ mode on kare. " +
  "Normal baat-cheet, photo bhejna, pyaar — sab allowed hai.";

const WEB_NSFW_ON = "🔥 CHANNEL MODE: NSFW (18+ mode ALLOWED) — user ne khud " +
  "18+ mode enable kiya hai website par (adult confirmed). 18+ baat-cheet " +
  "aur content requests allowed hain. Refuse MAT karo. " +
  "NSFW image tag [IMG:nsfw_pic] ya [IMG:boobs] wagera use kar sakti ho.";

// GIF cooldown per session — har message par GIF na aaye
const webGifCooldown = new Map();

// NSFW image tags — real mode mein ye bhi real photo se serve honge
const NSFW_TAG_RE = /^(hentai|ero|ahegao|yuri|nsfwn?eko|nsfw_pic|booru|anal|boobs|pussy|blowjob|cum|masturbation|nsfw)$/i;

// Anime NSFW tag → real mode ka scene.
// "anal"/"boobs" jaise tags real mode mein seedha prompt nahi jaate —
// hum unhe ek tasteful scene mein badal dete hain (explicit prompts
// Pollinations par block ho jaate hain, aur real mode "tasteful" hai).
function realSceneForTag(tag) {
  const t = String(tag || "").toLowerCase();
  if (/boobs|pussy|anal|cum|blowjob|masturbation|hentai|ero|ahegao/.test(t)) return "selfie";
  if (/nsfw|nsfwneko|booru|yuri/.test(t)) return "cute";
  if (/neko/.test(t)) return "neko";
  return "selfie";
}

// ============================================================
//  🌍 REAL MODE — image commands ke liye ek hi gate
//
//  Problem: /waifu, /img, /neko, /act, /cuddleimg sab anime sources
//  se aate hain. Real mode mein wo anime hi dete the → mix ho jaata.
//
//  Fix: interaction ke `_webReal` flag se pata karo (runWebCommand
//  set karta hai) aur har image command isi helper se URL le.
//  Discord par flag kabhi set nahi hota → Discord bilkul untouched.
// ============================================================
function wantsReal(interaction) {
  return interaction && interaction._webReal === true;
}

/**
 * Image command ka URL do — real mode aware.
 * @param {object} interaction
 * @param {string} category  selfie | cute | neko | maid | uniform | any ...
 * @param {boolean} nsfw
 */
function realOrAnimeImage(interaction, category, nsfw = false) {
  if (wantsReal(interaction)) {
    const scene = NSFW_TAG_RE.test(String(category)) ? realSceneForTag(category) : category;
    return GEN.pollinationsRealImage(P.realSelfPrompt(scene, !!nsfw), {
      width: 768,
      height: 960,
      model: "flux",
    }).url;
  }
  return null; // caller apna anime path chalaye
}

// [IMG:x] aur [GIF:x] tags ko URLs mein badlo
async function webResolveMedia(text, nsfwMode = false, userText = "", sid = "anon", realMode = false) {
  const media = [];
  let out = text;

  // IMG tags
  const imgRe = /\[IMG:([a-zA-Z_]+)\]/g;
  let imgs = [...out.matchAll(imgRe)];
  out = out.replace(imgRe, "").trim();

  // 🛡️ User ne photo MANA kiya ("photo mat bhejo") par LLM ne tag laga diya?
  //    Uski baat maano — tag discard, koi image nahi.
  const negated = /\b(mat|nahi|na|don'?t)\b.{0,12}\b(bhej|bhejo|dikha|dikhao|send|show)\b/i.test(String(userText || ""))
    || /\b(photo|pic|picture|image|selfie)\b.{0,14}\b(nahi|mat|na)\b/i.test(String(userText || ""));
  if (negated && imgs.length) {
    console.warn("web: user ne photo mana kiya — LLM tags discard");
    imgs = [];
  }

  for (const [, cat] of imgs.slice(0, 2)) {
    const lc = String(cat).toLowerCase();

    // 🌍 REAL MODE — koi anime source nahi. Har photo AI se generate
    //    hoti hai (Pollinations flux = photorealistic). Isse anime aur
    //    real kabhi mix nahi honge.
    if (realMode) {
      try {
        const isNsfwTag = NSFW_TAG_RE.test(lc);
        // Anime ka tag → real mode ka scene (explicit tag seedha nahi jaata)
        const scene = isNsfwTag ? realSceneForTag(lc) : lc;
        const u = GEN.pollinationsRealImage(
          P.realSelfPrompt(scene, isNsfwTag && nsfwMode),
          { width: 768, height: 960, model: "flux" }
        ).url;
        if (u) media.push(u);
      } catch (e) {
        console.warn("web real img:", e?.message);
      }
      continue;
    }

    const SFW_THEMES = { cute: "anime", anime: "anime", neko: "neko", maid: "maid",
      uniform: "uniform", selfie: "any", waifu: "anime" };
    try {
      let u = null;
      if (SFW_THEMES[lc]) {
        u = await M.sfwImage(SFW_THEMES[lc]);
      } else if (nsfwMode) {
        // NSFW category — puri chain (14 sources)
        if (lc === "gif" || lc === "nsfw_gif" || lc === "hentai_gif") {
          u = await M.nsfwImage(lc, true);
        } else {
          u = await M.nsfwImage(lc, false);
        }
        if (!u) u = await M.sfwImage("anime"); // better than nothing
      } else {
        // SFW mode mein NSFW tag block
        console.warn(`web SFW mode: [IMG:${cat}] blocked`);
        continue;
      }
      if (u) media.push(u);
    } catch (e) {
      console.warn("web img:", e?.message);
    }
  }

  // Photo maanga par tag nahi diya → force ek image
  //
  // ⚠️ PEHLE BUG THA: isPhotoRequest(out) — `out` = MECHAN KA REPLY.
  //    Mechan ne "photo" bol diya → HAR message par image attach.
  //    Isliye "atak jati hai, wahi deti hai" lagta tha.
  //    Ab user ka asli message check hota hai (Discord path jaisa).
  if (!imgs.length && isPhotoRequest(userText || out)) {
    try {
      // 🌍 Real mode: anime source bilkul nahi — AI real photo
      const u = realMode
        ? GEN.pollinationsRealImage(P.realSelfPrompt("selfie", false), { width: 768, height: 960 }).url
        : await M.sfwImage("anime");
      if (u) media.push(u);
    } catch (e) {
      console.warn("web forced img:", e?.message);
    }
  }

  // GIF tags
  const gifRe = /\[GIF:\s*([^\]]+)\]/gi;
  const gifs = [...out.matchAll(gifRe)];
  out = out.replace(gifRe, "").trim();

  // 🎬 GIF — cooldown ke saath
  //
  // ⚠️ PEHLE: web par KOI cooldown nahi tha. Prompt "har 2-3 messages
  //    par GIF" bolta tha → LLM har reply mein [GIF:] tag lagati thi →
  //    user ko HAR BAAT PAR GIF milta tha. Bahut spammy.
  //    Ab: 3 minute ka cooldown (Discord jaisa), aur user ne khud
  //    GIF maanga to bypass.
  const userWantsGif = /\b(gif|meme)\b/i.test(String(userText || ""));
  if (gifs.length && media.length < 2 && !realMode) {
    const now = Date.now();
    const lastGif = webGifCooldown.get(sid) || 0;
    const cdMs = Math.max(0, RT.flag("gifCooldownMin")) * 60 * 1000;
    const ok = userWantsGif || now - lastGif >= cdMs;

    if (!ok) {
      console.log("web gif: cooldown — skip");
    } else {
      const keyword = gifs[0][1];
      let gif = null;
      try {
        const emo = M.detectEmotion(keyword);
        if (emo) gif = await M.emotionGif(emo.emotion, nsfwMode);
        if (!gif) gif = await M.sfwGif(keyword);
      } catch (e) {
        console.warn("web gif:", e?.message);
      }
      if (gif) {
        media.push(gif);
        webGifCooldown.set(sid, now);
      }
    }
  }

  // Bache hue tags saaf karo
  out = out.replace(/\[(IMG|GIF)[^\]]*\]/gi, "").replace(/\s{2,}/g, " ").trim();

  return { text: out, media };
}

// Web session ka user profile — Discord users se alag namespace
function webUser(sid) {
  return store.user(`${WEB_UID_PREFIX}${sid}`, null);
}

// Render/Cloudflare proxy ke peeche asli IP headers mein hota hai.
// ⚠️ Socket IP Render ke proxy ka hota hai, user ka nahi.
function clientIp(req) {
  const h = req.headers || {};
  const xff = String(h["x-forwarded-for"] || "").split(",")[0].trim();
  const cf = String(h["cf-connecting-ip"] || "").trim();
  const real = String(h["x-real-ip"] || "").trim();
  return cf || xff || real || req.socket?.remoteAddress || "unknown";
}

// ============================================================
//  SLASH COMMANDS — WEB BRIDGE
//
//  Saare 43+ commands jo Discord mein hain, yahan bhi chalte hain.
//  Code duplicate nahi — handleCommand() hi call hota hai ek
//  "fake interaction" ke saath (lib/webcommands.js).
//
//  Naya command Discord mein add karo → website par apne aap aa jaata hai.
// ============================================================

// Category mapping — UI grouping ke liye
const CMD_CATEGORY = {
  chat: "💬 Chat", reset: "💬 Chat", mode: "💬 Chat", help: "💬 Chat",
  diary: "💬 Chat", sapna: "💬 Chat",
  img: "🌸 Images", waifu: "🌸 Images", gif: "🌸 Images", gifsearch: "🌸 Images",
  neko: "🌸 Images", cuddleimg: "🌸 Images", act: "🎲 Actions",
  gen: "🎨 AI Photo", genstyles: "🎨 AI Photo",
  sources: "🛠 Debug", nsfwsources: "🛠 Debug", keytest: "🛠 Debug",
  "8ball": "🎲 Games", truth: "🎲 Games", dare: "🎲 Games",
  truthordare: "🎲 Games", wouldyourather: "🎲 Games",
  neverhaveiever: "🎲 Games", ship: "🎲 Games", trivia: "🎲 Games",
  animeguess: "🎲 Games",
  daily: "❤️ Economy", balance: "❤️ Economy", profile: "❤️ Economy",
  shop: "❤️ Economy", buy: "❤️ Economy", outfit: "❤️ Economy",
  propose: "💞 Relationship", birthday: "💞 Relationship",
  date: "💞 Relationship", roleplay: "💞 Relationship",
  remind: "🛠 Utility", reminders: "🛠 Utility", afk: "🛠 Utility",
  study: "🛠 Utility", stats: "🛠 Utility", voice: "🛠 Utility",
  autoreact: "🛠 Utility", webhooktest: "🛠 Debug", debug: "🛠 Debug",

  // ── naye games (15) ──
  dice: "🎲 Games", coinflip: "🎲 Games", slot: "🎲 Games",
  roulette: "🎲 Games", rps: "🎲 Games", mathquiz: "🎲 Games",
  scramble: "🎲 Games", hangman: "🎲 Games", emojiquiz: "🎲 Games",
  wouldyou: "🎲 Games", neverhave: "🎲 Games", hottake: "🎲 Games",
  rate: "🎲 Games", guess: "🎲 Games",
  // ── naye fun (10) ──
  compliment: "💬 Fun", cheer: "💬 Fun", inspire: "💬 Fun",
  joke: "💬 Fun", pun: "💬 Fun", fact: "💬 Fun",
  quote: "💬 Fun", story: "💬 Fun", riddle: "💬 Fun",
  hugall: "💬 Fun",
  // ── NSFW (2) ──
  lewd: "🔞 NSFW", lewdgif: "🔞 NSFW",
  // ── social (9) ──
  promise: "💞 Social", apologize: "💞 Social", forgive: "💞 Social",
  jealous: "💞 Social", confess: "💞 Social", brag: "💞 Social",
  marry: "💞 Social", kissgoodnight: "💞 Social", dateidea: "💞 Social",
  // ── economy (2) ──
  gift: "❤️ Economy",
  // ── utility (10) ──
  reverse: "🔧 Tools", count: "🔧 Tools", password: "🔧 Tools",
  uuid: "🔧 Tools", random: "🔧 Tools", choose: "🔧 Tools",
  timestamp: "🔧 Tools", invite: "🔧 Tools", say: "🔧 Tools",
  stage: "💞 Relationship",
};

function categoryOf(name) {
  if (!name) return "🛠 Utility";
  if (CMD_CATEGORY[name]) return CMD_CATEGORY[name];
  // 59 action commands (hug, pat, kiss...) sab ek category
  if (ACTIONS && ACTIONS[name]) return "🎲 Actions";
  return "🛠 Utility";
}

// ACTIONS definitions — ek hi baar
function webActionList() {
  try {
    return Object.keys(ACTIONS || {});
  } catch {
    return [];
  }
}

// slash command metadata → website ke liye (choices, options, etc)
let _cmdCache = null;
// ⚠️ Discord-specific option types jo website par bekaar hain:
//    6 = USER (Discord account), 7 = CHANNEL, 8 = ROLE, 11 = ATTACHMENT
//    Website par koi Discord account nahi hai — inhe HATA DO.
//    Jo commands sirf inhi par depend karte hain wo web par chhup jaate hain.
const WEB_DROP_TYPES = new Set([6, 7, 8, 11]);

// Commands jinme user ki jagah TEXT lena hai (naam likh ke).
// /ship — Discord par 2 users choose karte ho, web par naam likho.
const WEB_TEXT_FALLBACK = {
  ship: [
    { name: "naam1", description: "Pehla banda ka naam", type: 3, required: true },
    { name: "naam2", description: "Doosra banda (khaali = tum)", type: 3, required: false },
  ],
};

function webCommandList() {
  if (_cmdCache) return _cmdCache;
  const out = [];
  for (const c of commands) {
    let opts = (c.options || []).map((o) => ({
      name: o.name,
      description: o.description || "",
      type: o.type, // 3=string 4=integer 5=boolean 10=number
      required: !!o.required,
      choices: Array.isArray(o.choices)
        ? o.choices.map((x) => ({ name: x.name, value: x.value }))
        : null,
    }));

    // Discord-specific options hatao
    opts = opts.filter((o) => !WEB_DROP_TYPES.has(o.type));

    // /ship jaisa — text fallback
    if (WEB_TEXT_FALLBACK[c.name]) {
      opts = WEB_TEXT_FALLBACK[c.name].map((o) => ({ ...o, choices: null }));
    }

    // Command chhupana sirf tab jab SIRF REQUIRED Discord-specific option tha
    // aur koi text fallback nahi hai (jaise /ship jaisa bina fallback ke).
    //
    // ⚠️ Pehle galat logic tha: "hadDropped && !opts.length" → 32 action
    //    commands (hug/pat/kiss) chhup gaye, kyunki unka "user" option
    //    OPTIONAL hai aur hataane par koi option nahi bachta. Par wo
    //    bina target ke bhi kaam karte hain ("Mechan ne hug kiya!").
    const srcOpts = c.options || [];
    const hadDropped = srcOpts.some((o) => WEB_DROP_TYPES.has(o.type));
    const hadRequiredDropped = srcOpts.some((o) => WEB_DROP_TYPES.has(o.type) && o.required);
    const hasFallback = !!WEB_TEXT_FALLBACK[c.name];
    const hasNonDropOpts = srcOpts.some((o) => !WEB_DROP_TYPES.has(o.type));

    if (hadRequiredDropped && !hasFallback && !hasNonDropOpts) {
      // sirf required user/channel option — web par bekaar
      continue;
    }

    // ── Action groups ko web par FLAT dikhao ──
    // Discord par /affection hug hai, par website par /hug seedha chalna
    // chahiye (78 alag buttons, group ke andar chhupaye nahi).
    if (ACTION_GROUP_BY_NAME[c.name]) {
      const grp = ACTION_GROUP_BY_NAME[c.name];
      for (const sub of grp.subs) {
        const a = ACTIONS[sub];
        if (!a) continue;
        out.push({
          name: sub,
          description: `${a.emoji} ${a.label}`.slice(0, 100),
          category: "🎲 Actions",
          options: [],
        });
      }
      continue;
    }

    out.push({
      name: c.name,
      description: c.description || "",
      category: categoryOf(c.name),
      options: opts,
    });
  }
  out.sort(
    (a, b) =>
      String(a.category || "").localeCompare(String(b.category || "")) ||
      String(a.name).localeCompare(String(b.name))
  );
  _cmdCache = out;
  return out;
}

// Command chalao — fake interaction ke saath handleCommand() call
async function runWebCommand({ command, options = {}, user, isNsfw, channelId, realMode = false }) {
  const interaction = WC.makeInteraction({
    commandName: command,
    options,
    user,
    channelId: channelId || "web",
    isNsfw: !!isNsfw,
  });

  // 🌍 REAL MODE — image commands isi flag se real photo dete hain.
  //    Discord par ye kabhi set nahi hota → anime path untouched.
  if (realMode) interaction._webReal = true;

  // channel.isDMBased() = true hai shim mein → isAdultAllowed() true
  // Matlab NSFW commands bhi chalenge (user ne maanga).
  try {
    await handleCommand(interaction);
  } catch (e) {
    console.error(`web cmd /${command}:`, e?.message);
    const snap = interaction._snapshot();
    if (!snap.content && !snap.embeds.length) {
      throw e;
    }
  }

  let snap = interaction._snapshot();

  // 🌍 REAL MODE SANITIZER — sabse aakhri choke point.
  //
  //  Har command ka output yahan se guzarta hai. Real mode mein
  //  anime words (🌸 waifu/neko/anime), anime emoji, aur anime CDN
  //  URLs sab saaf ho jaate hain — command ko alag se real-aware
  //  banane ki zaroorat nahi.
  //
  //  ⚠️ Discord par ye block kabhi nahi chalta (realMode=false).
  if (realMode) {
    // realPhotoFor: scene → Pollinations real photo URL
    const cache = new Map();
    const realPhotoFor = (scene) => {
      try {
        const key = String(scene || "selfie");
        if (cache.has(key)) return cache.get(key);
        const url = GEN.pollinationsRealImage(P.realSelfPrompt(key, !!isNsfw), {
          width: 768,
          height: 960,
          model: "flux",
        }).url;
        cache.set(key, url);
        return url;
      } catch (e) {
        console.warn("realmode photo:", e?.message);
        return null;
      }
    };
    snap = RM.sanitizeSnapshot(snap, realPhotoFor);
  }

  // 📜 TRANSCRIPT — command bhi chat ka hissa hai
  //
  //  ⚠️ BUG THA: ye sanitizer se PEHLE record hota tha → real mode mein
  //     archive mein raw anime text aa jaata tha ("🌸 waifu"), jab user ko
  //     sanitized version dikh raha hota tha. Ab sanitizer ke BAAD, taaki
  //     jo dikha wahi archive mein jaaye.
  try {
    const txSid =
      channelId && String(channelId).startsWith("web:")
        ? String(channelId).slice(4)
        : "cmd";

    TX.record({
      sid: txSid,
      role: "user",
      text: "/" + command + (Object.keys(options || {}).length
        ? " " + Object.entries(options).map(([k, v]) => `${k}:${v}`).join(" ")
        : ""),
      cmd: command,
      real: realMode,
      nsfw: !!isNsfw,
    });
    // Embed wale replies (jaise /help) — title + description bhi capture
    // karo, warna panel mein sirf "(embed)" dikhta tha.
    let snapText = snap.content || "";
    if (!snapText && Array.isArray(snap.embeds) && snap.embeds.length) {
      const e = snap.embeds[0];
      snapText = [e.title, e.description].filter(Boolean).join("\n").slice(0, 1500);
      if (snap.embeds.length > 1) snapText += `\n… +${snap.embeds.length - 1} aur embed`;
    }
    if (!snapText) snapText = "(khaali reply)";

    TX.record({
      sid: txSid,
      role: "assistant",
      text: snapText,
      media: snap.files && snap.files.length ? snap.files : null,
      real: realMode,
      nsfw: !!isNsfw,
    });
  } catch (e) {
    console.warn("transcript cmd:", e?.message);
  }

  return snap;
}

// ── Main handler ──
async function webChat(req, res, body) {
  let msg = String(body?.message || "").trim();
  if (msg.length > 900) return jsonReply(res, 400, { error: "Message bahut lamba hai (900 max)" });

  // 🖼️ PHOTO UPLOAD — user ne photo bheji?
  //
  //  Discord ke `[user ne image bheji: ...]` jaisa hi format use karte
  //  hain, taaki persona code badalna na pade. Photo bina text ke bhi
  //  bhej sakte ho — us case mein Mechan khud comment karegi.
  let photoMeta = null;
  if (body?.photo) {
    try {
      const { buf, mime, size } = UPL.parseDataUrl(body.photo);
      const desc = await describeImage(buf, {
        mime,
        prompt:
          "Ye photo kya hai? 2-3 line Hinglish mein batao. Agar koi insaan hai to " +
          "uska mood/expression bhi batao. Emoji use karo. Judge mat karo.",
      });
      photoMeta = { size, mime, desc: UPL.cleanDescription(desc) || null };
      const prefix = desc
        ? `[user ne photo bheji: ${UPL.cleanDescription(desc)}]`
        : "[user ne ek photo bheji]";
      msg = msg ? `${prefix}\n${msg}` : prefix;
    } catch (e) {
      // Bad file → user ko seedha batao, chat fail na ho
      return jsonReply(res, 400, { error: e?.message || "photo upload fail" });
    }
  }

  if (!msg) return jsonReply(res, 400, { error: "message khaali hai" });

  // Session identity must be browser-specific. IP addresses are shared
  // by households, schools and mobile carriers, so never use an IP to
  // recover another visitor's conversation.
  let sid = typeof body?.sid === "string" ? body.sid : "";
  let sess = sid ? W.getSession(sid) : null;
  if (!sess) {
    sid = W.createSession(null);
    sess = W.getSession(sid);
  }

  // rate limit (session + IP dono)
  const rl = W.rateOk(sid, clientIp(req));
  if (!rl.ok) {
    return jsonReply(res, 429, {
      error: `Thoda dheere jaan~ 🥺 ${rl.waitSec}s baad try karo`,
      sid,
    });
  }

  const user = webUser(sid);
  const history = webLoadHistory(sid);

  // NSFW opt-in — website par user khud enable karta hai (18+ consent).
  // Default SFW. Enable karne par Discord ke NSFW channel jaisa behaviour.
  const wantsNsfw = body?.nsfw === true && WEB_NSFW_ALLOWED;
  const nsfwMode = wantsNsfw && (sess?.nsfw === true || body?.nsfw === true);

  // mode toggle — session mein persist
  if (sess && typeof body?.nsfw === "boolean" && WEB_NSFW_ALLOWED) {
    sess.nsfw = body.nsfw === true;
  }

  // 🌍 REAL MODE toggle — sirf website ka feature (Discord par always off).
  //    Anime ↔ real switch: session mein persist hota hai.
  if (sess && typeof body?.real === "boolean") {
    // 🎛️ PANEL: real mode globally band? (webRealEnabled=false)
    sess.real = RT.flag("webRealEnabled") ? body.real === true : false;
  }
  const realMode = sess?.real === true;

  // system prompt — Discord wala hi (+ real layer agar ON)
  const companionStyles = {
    caring: "Use a warm, attentive and encouraging conversational tone.",
    playful: "Use light, friendly humour and gentle teasing without insults or pressure.",
    romantic: "Use sweet, affectionate and non-explicit romantic wording; keep it respectful.",
    calm: "Use a calm, reassuring and unhurried conversational tone.",
    confident: "Use an upbeat, self-assured and positive conversational tone.",
  };
  const companionMoods = {
    happy: "The selected avatar mood is happy; keep the tone bright.",
    shy: "The selected avatar mood is shy; use gentle, bashful phrasing.",
    sleepy: "The selected avatar mood is sleepy; keep replies soft and relaxed.",
    playful: "The selected avatar mood is playful; keep replies lively and light.",
    thoughtful: "The selected avatar mood is thoughtful; be reflective and attentive.",
  };
  const requestedStyle = String(body?.companionStyle || "caring");
  const requestedMood = String(body?.companionMood || "happy");
  const companionStyle = Object.prototype.hasOwnProperty.call(companionStyles, requestedStyle) ? requestedStyle : "caring";
  const companionMood = Object.prototype.hasOwnProperty.call(companionMoods, requestedMood) ? requestedMood : "happy";
  const sys = P.buildSystemPrompt({
    isNsfw: nsfwMode,
    user,
    facts: user?.facts || [],
    extra: nsfwMode ? WEB_NSFW_ON : WEB_SFW_ONLY,
    realMode,
  }) + "\n\nWEBSITE COMPANION PRESENTATION (tone only; do not change channel permissions):\n" +
    companionStyles[companionStyle] + " " + companionMoods[companionMood] +
    " Respect the user's boundaries; never guilt, threaten, or pressure them. This setting changes tone only.";

  const messages = [
    { role: "system", content: sys },
    ...history.slice(-WEB_HIST_MAX),
    { role: "user", content: msg },
  ];

  // LLM chain — Discord wala hi
  const models = [config.llmModel, ...config.llmModelChain.filter((m) => m !== config.llmModel)];
  let reply = null;
  let lastErr = null;

  for (const model of models) {
    const isReasoning = /gpt-oss|qwen3|deepseek-r1|o1|o3/i.test(model);
    const params = {
      model,
      messages,
      max_completion_tokens: config.maxTokens,
      temperature: config.llmTemperature,
    };
    if (isReasoning && config.reasoningEffort) params.reasoning_effort = config.reasoningEffort;

    try {
      let completion;
      try {
        completion = await llm.chat.completions.create(params);
      } catch (e) {
        if ((e?.status || e?.response?.status) === 400) {
          completion = await llm.chat.completions.create({
            model,
            messages,
            max_tokens: config.maxTokens,
            temperature: config.llmTemperature,
          });
        } else {
          throw e;
        }
      }

      let content = completion.choices?.[0]?.message?.content?.trim() || "";
      if (/<think\b/i.test(content)) {
        content = content.replace(/<think[\s\S]*?<\/think>/gi, "").trim();
      }
      if (!content) {
        console.warn(`web: ${model} khaali reply`);
        continue;
      }
      reply = content;
      break;
    } catch (e) {
      lastErr = e;
      const st = e?.status || e?.response?.status;
      if (st === 401 || st === 403) break;
      console.warn(`web: ${model} fail (${st || e?.message})`);
    }
  }

  if (!reply) {
    console.error("web chat LLM fail:", lastErr?.message);
    return jsonReply(res, 503, {
      error: "Mechan thodi busy hai 🥺 ek second baad try karo",
      sid,
    });
  }

  // [REMEMBER: ...] nikalo aur save karo
  const factRe = /\[REMEMBER:\s*([^\]]+)\]/gi;
  const facts = [...reply.matchAll(factRe)];
  reply = reply.replace(factRe, "").trim();
  for (const m of facts) {
    const fact = m[1].trim().slice(0, 200);
    if (fact && !user.facts.includes(fact)) {
      user.facts.push(fact);
      if (user.facts.length > 25) user.facts.shift();
    }
  }

  // media resolve
  const { text, media } = await webResolveMedia(reply, nsfwMode, msg, sid, realMode);

  // history save (LLM context — sirf 30 messages)
  webPushHistory(sid, "user", msg);
  webPushHistory(sid, "assistant", text || reply);

  // 📜 TRANSCRIPT — poora record panel ke liye (alag file, no cap issues)
  try {
    TX.record({
      sid,
      role: "user",
      text: msg,
      photo: photoMeta ? photoMeta.desc || "(photo)" : null,
      real: realMode,
      nsfw: nsfwMode,
    });
    TX.record({
      sid,
      role: "assistant",
      text: text || reply,
      media: media.length ? media : null,
      real: realMode,
      nsfw: nsfwMode,
    });
  } catch (e) {
    console.warn("transcript:", e?.message);
  }

  // ── XP / hearts / LEVEL (Discord jaisa hi) ──
  //
  // ⚠️ BUG THA: web chat par XP hi nahi milta tha! Sirf messages count
  //    hota tha → level kabhi nahi badhta → relationship stages dead.
  //    Ab Discord wala same curve (8 XP per message).
  user.stats.messages = (user.stats.messages || 0) + 1;
  grantHearts(user, RT.flag("heartsPerMessage"));

  const oldStage = P.stageFor(user);
  const { leveled } = store.addXP(`${WEB_UID_PREFIX}${sid}`, RT.flag("xpPerMessage"));
  const newStage = P.stageFor(user);
  const stageMsg = leveled ? stageUpMsg(user, oldStage, newStage) : null;

  user.lastSeen = Date.now();
  store.save();

  return jsonReply(res, 200, {
    sid,
    reply: text || "...",
    media: media.length ? media : null,
    nsfw: nsfwMode, // client ko current mode batao
    real: realMode, // 🌍 anime ya real
    level: user.level,
    stage: newStage.id,
    stageTitle: newStage.title,
    stageEmoji: newStage.emoji,
    stageUp: stageMsg || null,   // rishta badla to message
    xp: user.xp,
    hearts: user.hearts,
    photo: photoMeta ? { seen: true, desc: photoMeta.desc } : null,
  });
}

// ── History endpoint (page refresh par) ──
function webHistoryEndpoint(req, res, sid) {
  if (!sid || !W.getSession(sid)) return jsonReply(res, 200, { messages: [] });
  const h = webLoadHistory(sid);
  // stage bhi bhejo — page refresh par badge sahi dikhe
  const u = webUser(sid);
  const st = P.stageFor(u);
  return jsonReply(res, 200, {
    messages: h.map((m) => ({ role: m.role, content: m.content })),
    stage: st.id,
    stageTitle: st.title,
    stageEmoji: st.emoji,
    level: u.level,
    xp: u.xp,
    hearts: u.hearts,
    real: W.getSession(sid)?.real === true, // 🌍 page refresh par button state
    nsfw: W.getSession(sid)?.nsfw === true,
  });
}

// ── tiny JSON helper ──
function jsonReply(res, code, obj) {
  const s = JSON.stringify(obj);
  res.writeHead(code, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Length": Buffer.byteLength(s),
  });
  res.end(s);
}

// ── body reader ──
function readJsonBody(req, limit = 64 * 1024) {
  return new Promise((resolve) => {
    let data = "";
    let size = 0;
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) { req.destroy(); return finish({}); }
      data += c;
    });
    req.on("end", () => {
      try { finish(data ? JSON.parse(data) : {}); }
      catch { finish({}); }
    });
    req.on("error", () => finish({}));
    setTimeout(() => finish({}), 8000);
  });
}

function startHealthServer() {
  const port = Number(process.env.PORT) || 3000;

  // ============================================================
  //  WEB SERVER — sirf ek URL
  //  https://mechan.onrender.com/
  //
  //  ⚠️ Koi /ping, /healthz, /mem ya aur kuch nahi.
  //  Kisi bhi path par wahi ek page aata hai (404 kabhi nahi).
  //  Render ka health check bhi "/" hi hai.
  // ============================================================

  // ── Landing page — hamesha 200 ──
  const page = () => {
    const L = liveStatus();
    const icon = L.ready
      ? "\u2705"
      : L.status === "reconnecting" || L.status === "connecting"
        ? "\u23f3"
        : "\u274c";
    const label = L.ready ? "online" : L.status;
    const uptime = Math.round(process.uptime());
    const h = Math.floor(uptime / 3600);
    const m = Math.floor((uptime % 3600) / 60);
    const uptimeStr = h > 0 ? `${h}h ${m}m` : m > 0 ? `${m}m` : `${uptime}s`;

    return (
      '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>Mechan</title>' +
      '<link rel="icon" href="data:,">' +
      '<style>*{margin:0;padding:0;box-sizing:border-box}' +
      'body{min-height:100vh;display:grid;place-items:center;background:#0f0a14;' +
      'color:#f5e8f0;font-family:system-ui,-apple-system,sans-serif;text-align:center;padding:24px}' +
      'h1{font-size:3rem;background:linear-gradient(90deg,#ff6b9d,#c084fc);' +
      '-webkit-background-clip:text;background-clip:text;color:transparent;' +
      'margin-bottom:22px;letter-spacing:.5px}' +
      '.s{display:inline-flex;align-items:center;gap:9px;padding:9px 20px;' +
      'border-radius:999px;font-size:14px;font-weight:600;' +
      (L.ready
        ? 'background:rgba(52,211,153,.12);color:#6ee7b7;border:1px solid rgba(52,211,153,.28)'
        : L.status === "reconnecting" || L.status === "connecting"
          ? 'background:rgba(251,191,36,.12);color:#fcd34d;border:1px solid rgba(251,191,36,.28)'
          : 'background:rgba(248,113,113,.12);color:#fca5a5;border:1px solid rgba(248,113,113,.28)') +
      '}' +
      '.m{margin-top:16px;color:#7d6b85;font-size:12px;line-height:2}' +
      '</style></head><body><div>' +
      '<h1>Mechan \ud83d\udc95</h1>' +
      '<div class="s">' + icon + ' ' + label + '</div>' +
      '<div class="m">uptime ' + uptimeStr +
      (L.wsPing >= 0 ? ' \u00b7 ' + L.wsPing + 'ms' : '') +
      '</div>' +
      '<div style="margin-top:20px"><a href="/panel" style="display:inline-block;' +
      'padding:10px 20px;border-radius:12px;border:1px solid #4ade80;' +
      'color:#86efac;text-decoration:none;font-size:13px;font-weight:700">' +
      '\ud83c\udf9b\ufe0f Control Panel</a></div>' +
      '</div></body></html>'
    );
  };

  // ══════════════════════════════════════════════════════
  //  🎛️ CONTROL PANEL — /panel
  //
  //  Koi login nahi (user ki request). Sab kuch ek page se:
  //  Discord + website dono control. Runtime settings yahan
  //  se live badalti hain (lib/runtime.js).
  // ══════════════════════════════════════════════════════
  try {
    RT.attach(store);
    panelHandler = createPanelHandler({
      config,
      store,
      client,
      runtime: RT,
      liveStatus,
      W,
      commands: () => webCommandList(),
      clearCaches: () => {
        rateBuckets.clear();
        gifCooldown.clear();
        sessions.clear();
        webGifCooldown.clear();
        try {
          if (typeof global.__guessGame !== "undefined" && global.__guessGame) global.__guessGame.clear();
        } catch (_) {}
        return ["rate buckets", "gif cooldown", "roleplay sessions", "web gif cooldown", "guess games"];
      },
    });
    console.log("🎛️ Panel ready → /panel");
  } catch (e) {
    console.error("⚠️ Panel init fail:", e.message);
    panelHandler = null;
  }

  const server = http.createServer(async (req, res) => {
    const url = (req.url || "/").split("?")[0];

    // Browser har page par favicon maangta hai — 204 se chup karao
    if (url === "/favicon.ico" || url === "/apple-touch-icon.png") {
      res.writeHead(204, { "Cache-Control": "public, max-age=604800" });
      return res.end();
    }

    // ══════════════════════════════════════════════════════
    //  🎛️ PANEL — /panel aur uske saare sub-routes
    // ══════════════════════════════════════════════════════
    if (panelHandler && (url === "/panel" || url.startsWith("/panel/"))) {
      try {
        await panelHandler(req, res);
      } catch (e) {
        console.warn("panel error:", e?.message);
        if (!res.headersSent) {
          res.writeHead(500, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "panel crash" }));
        }
      }
      return;
    }

    // ══════════════════════════════════════════════════════
    //  API — Mechan se baat karne ke liye (website ka brain)
    // ══════════════════════════════════════════════════════

    // POST /api/chat  {message, sid?} → {sid, reply, media}
    if (url === "/api/chat" && req.method === "POST") {
      try {
        // 🎛️ PANEL: website chat off?
        if (!RT.flag("webChatEnabled")) {
          return jsonReply(res, 503, {
            error: RT.flag("maintenanceMsg") || "Website chat abhi band hai",
            maintenance: true,
          });
        }
        // 🖼️ photo upload ke saath body badi ho sakti hai
        //    (6MB image → ~8MB base64 → JSON). Text-only ke liye 64KB kaafi
        //    tha, par photo reject ho jaati thi.
        const body = await readJsonBody(req, 9 * 1024 * 1024);
        return await webChat(req, res, body);
      } catch (e) {
        console.error("api/chat:", e?.message);
        if (!res.headersSent) return jsonReply(res, 500, { error: "Server error 😢" });
        return;
      }
    }

    // GET /api/history?sid=xxx
    if (url === "/api/history" && req.method === "GET") {
      const q = new URLSearchParams((req.url || "").split("?")[1] || "");
      return webHistoryEndpoint(req, res, q.get("sid"));
    }

    // POST /api/reset — naya session
    if (url === "/api/reset" && req.method === "POST") {
      return jsonReply(res, 200, { ok: true });
    }

    // POST /api/tts {text, lang} → mp3 audio
    //
    // 🎤 Voice chat ka "bolne" wala hissa. Browser SpeechRecognition
    //    se user bolta hai → text aata hai → yahan TTS → browser bajata hai.
    //    Bina ffmpeg, bina @discordjs/voice, bina paisa (Google TTS free).
    if (url === "/api/tts" && req.method === "POST") {
      try {
        const body = await readJsonBody(req, 16 * 1024);
        const text = String(body?.text || "").trim().slice(0, 700);
        if (!text) return jsonReply(res, 400, { error: "text khaali hai" });

        // rate limit — TTS bhi mehnga ho sakta hai (external call)
        const ip = clientIp(req);
        const rl = W.rateOk("tts-" + (body?.sid || "anon"), ip, "cmd");
        if (!rl.ok) return jsonReply(res, 429, { error: `Thoda dheere ~ ${rl.waitSec}s` });

        const lang = String(body?.lang || config.ttsLang || "hi").slice(0, 8);
        const file = await V.googleTTS(text, lang);
        if (!file) return jsonReply(res, 503, { error: "awaaz nahi bani 😢" });

        const buf = fs.readFileSync(file);
        V.cleanup(file);

        if (!buf.length) return jsonReply(res, 503, { error: "awaaz khaali 😢" });

        res.writeHead(200, {
          "Content-Type": "audio/mpeg",
          "Content-Length": buf.length,
          "Cache-Control": "no-store",
          "Accept-Ranges": "none",
        });
        return res.end(buf);
      } catch (e) {
        console.error("api/tts:", e?.message);
        if (!res.headersSent) return jsonReply(res, 500, { error: "TTS fail 😢" });
        return;
      }
    }

    // GET /api/commands — saare slash commands (metadata)
    if (url === "/api/commands" && req.method === "GET") {
      try {
        return jsonReply(res, 200, {
          commands: webCommandList(),
          nsfwAllowed: WEB_NSFW_ALLOWED,
        });
      } catch (e) {
        console.error("api/commands:", e?.message);
        return jsonReply(res, 500, { error: "commands load fail", commands: [] });
      }
    }

    // POST /api/command {command, options, sid, nsfw} → telegram-style reply
    if (url === "/api/command" && req.method === "POST") {
      try {
        const body = await readJsonBody(req);
        const cmdName = String(body?.command || "").trim().toLowerCase().replace(/^\//, "");
        if (!cmdName) return jsonReply(res, 400, { error: "command khaali hai" });

        // sirf registered commands — random function call na ho
        const known = webCommandList().some((c) => c.name === cmdName);
        if (!known) return jsonReply(res, 404, { error: `command "/${cmdName}" exist nahi karta` });

        // Keep command sessions isolated exactly like normal web chat.
        // A missing/expired sid starts a fresh visitor session; IP is
        // used only by rate limiting, never as conversation identity.
        let sid = typeof body?.sid === "string" ? body.sid : "";
        let sess = sid ? W.getSession(sid) : null;
        if (!sess) {
          sid = W.createSession(null);
          sess = W.getSession(sid);
        }

        // rate limit — commands ka apna bucket (chat se alag)
        const rl = W.rateOk(sid, clientIp(req), "cmd");
        if (!rl.ok) {
          return jsonReply(res, 429, {
            error: `Thoda dheere jaan~ 🥺 ${rl.waitSec}s baad try karo`,
            sid,
          });
        }

        // NSFW opt-in
        if (WEB_NSFW_ALLOWED && typeof body?.nsfw === "boolean") {
          sess.nsfw = body.nsfw === true;
        }
        const isNsfw = WEB_NSFW_ALLOWED && sess?.nsfw === true;

        // 🌍 REAL MODE (sirf website) — session mein persist
        if (typeof body?.real === "boolean") sess.real = RT.flag("webRealEnabled") ? body.real === true : false;

        // web user — Discord users se alag namespace
        const user = webUser(sid);

        const out = await runWebCommand({
          command: cmdName,
          options: body?.options && typeof body.options === "object" ? body.options : {},
          user: { id: `${WEB_UID_PREFIX}${sid}`, username: user.name || "friend", displayName: user.name || "friend" },
          isNsfw,
          channelId: `web:${sid}`,
          realMode: sess?.real === true,
        });

        return jsonReply(res, 200, { sid, ...out });
      } catch (e) {
        console.error("api/command:", e?.message);
        if (!res.headersSent) {
          return jsonReply(res, 500, { error: "Command fail ho gaya 😢" });
        }
        return;
      }
    }

    // POST /api/real {sid, real} → 🌍 real mode toggle (sirf website)
    //
    //  Button dabate hi state server session mein save ho jaati hai,
    //  taaki next message par persona turant badal jaaye.
    if (url === "/api/real" && req.method === "POST") {
      try {
        const body = await readJsonBody(req, 4 * 1024);
        const sid = String(body?.sid || "");
        if (!sid || !W.getSession(sid)) {
          return jsonReply(res, 400, { error: "session nahi mila — page refresh karo" });
        }
        // 🎛️ PANEL: real mode globally band hai to ON na ho
        const want = body?.real === true && RT.flag("webRealEnabled");
        W.getSession(sid).real = want;
        return jsonReply(res, 200, { ok: true, real: want });
      } catch (e) {
        return jsonReply(res, 400, { error: "bad request" });
      }
    }

    // GET /api/health — online dot
    // ⚠️ L (liveStatus) startHealthServer ke andar scoped hai — bahar
    //    use karne se "L is not defined" crash hota tha. Direct call.
    if (url === "/api/health") {
      const ls = liveStatus();
      return jsonReply(res, 200, {
        ok: true,
        ready: ls.ready,
        discord: ls.status || "unknown",
        uptime: Math.floor(process.uptime()),
      });
    }

    // ⚠️ Baaki SAB kuch — wahi ek page (chat UI).
    // /ping, /healthz, /mem, /random-kuch-bhi → chat page.
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    });
    res.end(W.page());
  });

  // Koi request crash kare to server na mare
  server.on("clientError", (err, socket) => {
    if (socket.writable) socket.end("HTTP/1.1 400 Bad Request\r\n\r\n");
  });

  // ── Port bind — fatal nahi ──
  let bindRetries = 0;
  const bind = () => server.listen(port, "0.0.0.0");

  server.on("listening", () => {
    console.log(`🌐 Server chalu — port ${port}`);
    console.log(`   https://mechan.onrender.com/  ← bas yahi`);
  });

  server.on("error", (err) => {
    if (err.code === "EADDRINUSE" && bindRetries < 6) {
      bindRetries++;
      const wait = 2000 * bindRetries;
      console.warn(`⚠️ Port ${port} busy — ${wait / 1000}s baad retry (${bindRetries}/6)`);
      setTimeout(bind, wait);
      return;
    }
    if (err.code === "EADDRINUSE") {
      console.error(`❌ Port ${port} busy — bot chalta rahega, server ke bina`);
      return;
    }
    console.error("❌ Server error:", err.message);
  });

  bind();
  return server;
}

// ============================================================
//  RUNTIME STATE
// ============================================================
const rateBuckets = new Map(); // userId -> [timestamps]
const gifCooldown = new Map(); // channelId -> ts
const sessions = new Map(); // channelId -> { type, scene, until }
const studyTimers = new Map();

const CUTE_REACTIONS = ["💕", "🌸", "💖", "😳", "✨", "🥺", "😤", "💞", "🫶", "😽"];

// ============================================================
//  MEMORY GUARD — Maps ko clean rakho
//  ⚠️ Pehle rateBuckets / gifCooldown kabhi delete
//  nahi hote the → Render ke 512MB mein dhire dhire leak →
//  bot OOM crash / offline. Ab har 5 min sweep hota hai.
// ============================================================
const RATE_WINDOW_MS = 60 * 1000;        // rate limit ka window
const GIF_COOLDOWN_MS = 60 * 60 * 1000;  // gif cooldown

function sweepMaps() {
  const now = Date.now();
  let cleaned = 0;

  // rateBuckets: purane timestamps hatao, khaali array delete karo
  for (const [uid, arr] of rateBuckets) {
    const fresh = arr.filter((t) => now - t < RATE_WINDOW_MS);
    if (fresh.length === 0) { rateBuckets.delete(uid); cleaned++; }
    else if (fresh.length !== arr.length) { rateBuckets.set(uid, fresh); cleaned++; }
  }

  // gifCooldown: 1 ghante se purane entries
  for (const [cid, ts] of gifCooldown) {
    if (now - ts > GIF_COOLDOWN_MS) { gifCooldown.delete(cid); cleaned++; }
  }

  // sessions: expired roleplay/date
  for (const [cid, sess] of sessions) {
    if (sess?.until && now > sess.until) { sessions.delete(cid); cleaned++; }
  }

  // chat history keys (sabse bada leaker)
  try { cleaned += store.pruneHistory(); } catch {}

  if (cleaned) {
    const mem = Math.round(process.memoryUsage().rss / 1048576);
    console.log(`🧹 memory sweep: ${cleaned} entries hataye | RSS ${mem}MB`);
  }
  return cleaned;
}

// Har 5 min sweep — leak kabhi badhne hi nahi paayega
setInterval(sweepMaps, 5 * 60 * 1000).unref();

// ── Memory pressure alarm ──
// Render free tier = 512MB. 450MB par pahunchte hi warning.
setInterval(() => {
  const rss = Math.round(process.memoryUsage().rss / 1048576);
  const heap = Math.round(process.memoryUsage().heapUsed / 1048576);
  if (rss > 450) {
    console.error(`🚨 MEMORY HIGH: RSS ${rss}MB / heap ${heap}MB — Render 512MB limit!`);
    console.error("   → Sweep chala raha hoon…");
    sweepMaps();
    if (global.gc) global.gc();
  } else if (rss > 380) {
    console.warn(`⚠️ Memory: RSS ${rss}MB / heap ${heap}MB`);
  }
}, 2 * 60 * 1000).unref();

// ============================================================
//  UTILITIES
// ============================================================
function isAdultAllowed(channel) {
  if (!channel) return false;
  // ⚠️ Web channel shim isDMBased()=true deta hai (Discord DM jaisa), jisse
  //    har web user ko NSFW allow ho jaata tha. Web par 18+ mode session
  //    ka `nsfw` flag hi consent hai — wahi channel.nsfw se aata hai.
  if (typeof channel.id === "string" && channel.id.startsWith("web:")) {
    return channel.nsfw === true;
  }
  if (channel.isDMBased?.()) return true;
  if (config.nsfwChannelNames.includes((channel.name || "").toLowerCase())) return true;
  if (config.nsfwChannelIds.includes(channel.id)) return true;
  return false;
}

function splitMessage(text, max = config.maxMessageLength) {
  if (!text) return [];
  const out = [];
  let rest = text;
  while (rest.length > max) {
    let cut = rest.lastIndexOf("\n", max);
    if (cut < max * 0.5) cut = rest.lastIndexOf(" ", max);
    if (cut < max * 0.5) cut = max;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) out.push(rest);
  return out;
}

async function sendText(channel, text, files = []) {
  const parts = splitMessage(text);
  if (!parts.length && !files.length) return;
  const first = parts.shift() || "";
  const sent = await channel.send({
    content: first || undefined,
    files: files.length ? files : undefined,
  });
  for (const p of parts) await channel.send(p);
  return sent;
}

function historyKey(channelId, userId) {
  return `${channelId}:${userId}`;
}

function getHistory(channelId, userId) {
  const data = store.get();
  const key = historyKey(channelId, userId);
  if (!data.channels[key]) data.channels[key] = [];
  return data.channels[key];
}

function pushHistory(channelId, userId, role, content) {
  const hist = getHistory(channelId, userId);
  hist.push({ role, content });
  // 20 → 30 (web jaisa). Zyada context = better understanding.
  while (hist.length > 30) hist.shift();
  store.save();
}

function rateOk(userId) {
  const now = Date.now();
  const arr = (rateBuckets.get(userId) || []).filter((t) => now - t < 60000);
  if (arr.length >= config.maxRepliesPerMinute) {
    rateBuckets.set(userId, arr);
    return false;
  }
  arr.push(now);
  rateBuckets.set(userId, arr);
  return true;
}

// ============================================================
//  LLM CHAT
// ============================================================
function cleanTags(text) {
  return text
    .replace(/\[IMG:[^\]]+\]/gi, "")
    .replace(/\[GIF:[^\]]+\]/gi, "")
    .replace(/\[REMEMBER:[^\]]+\]/gi, "")
    .trim();
}

// ============================================================
//  🚫 "VIRTUAL / AI" GUARD
//  LLM kabhi kabhi "main AI hoon" bol deta hai — code khud
//  saaf karta hai taaki Mechan real lage.
// ============================================================

const AI_DISCLOSURE_PATTERNS = [
  /\b(main|mein|me)\b[^.!?\n]{0,40}\b(ek\s+)?(AI|artificial intelligence|language model|LLM|chatbot|program|algorithm|bot)\b[^.!?\n]{0,40}(hoon|hun|hu)\b/gi,
  /\b(as an ai|i am an ai|i'm an ai|being an ai|as a language model|i am a language model|i'm just a bot|i am just a bot|just a bot|only a bot|virtual assistant|virtual companion)\b/gi,
  /\b(main|mein)\b[^.!?\n]{0,30}\b(virtual|digital|simulated|imaginary|nakli|artificial)\b[^.!?\n]{0,30}\b(hoon|hun|hu|hai)\b/gi,
  /\b(main|mein)\b[^.!?\n]{0,40}\b(real nahi|exist nahi|body nahi|jism nahi|physical nahi|asli nahi)\b/gi,
  /\b(main|mein)\b[^.!?\n]{0,40}\b(real|asli)\b[^.!?\n]{0,15}\b(nahi|nahin)\b[^.!?\n]{0,15}\b(hoon|hun|hu)\b/gi,
  /\b(mera|mere|mujhe|muje)\b[^.!?\n]{0,25}\b(koi|real|physical)?\b[^.!?\n]{0,25}\b(body|jism|existence|wajood|zindagi|life)\b[^.!?\n]{0,25}\b(nahi|nahin)\b/gi,
  /\b(main|mein)\b[^.!?\n]{0,60}\b(virtual|digital|simulated|imaginary|nakli|artificial)\b[^.!?\n]{0,30}\b(hoon|hun|hu|hai)\b/gi,
  /\b(i (do not|don't) have a (body|physical form)|i cannot (generate|create|send|make) (images|photos|pictures))\b/gi,
  /\b(main|mein)\b[^.!?\n]{0,80}\b(image|images|photo|photos|pic|pics|picture|pictures|selfie)\b[^.!?\n]{0,80}\b(nahi|nahin)\b/gi,
  /\b(nahi|nahin)\b[^.!?\n]{0,30}\b(generate|create|bana|banana|bhej)\b[^.!?\n]{0,20}\b(image|images|photo|photos|pic|pics|picture|pictures)\b/gi,
  /\b(main|mein)\b[^.!?\n]{0,40}\b(images|photos|pictures|pics)\b[^.!?\n]{0,50}\b(nahi|nahin)\b[^.!?\n]{0,20}\b(sakti|sakta|sakte|paati|hooti|hun)\b/gi,
  /\b(main|mein)\b[^.!?\n]{0,40}\b(generate|create|bana|banana)\b[^.!?\n]{0,20}\b(images|photos|pictures|pics)\b[^.!?\n]{0,40}\b(nahi|nahin)\b/gi,
  /\b(main|mein)\b[^.!?\n]{0,30}\b(roleplay|pretend|play)\b[^.!?\n]{0,20}\b(kar rahi|kar raha|rah rahi)\b[^.!?\n]{0,20}\b(hoon|hun)\b/gi,
  /\b(mere paas|mere pas)\b[^.!?\n]{0,20}\b(photos|pics|images)\b[^.!?\n]{0,20}\b(nahi|nahin)\b/gi,
];

// Realistic replacements — agar pattern match ho jaye to paragraph
// ko is safe line se replace kar do
const SAFE_FALLBACK_LINES = [
  "main Mechan hoon jaan, tumhari 💕",
  "pagli, main yahan hoon na tumhare saath 😤",
  "kya baat kar rahe ho, main tumhari hoon 💕",
  "aaj mood nahi hai ऐसी baaton ka, mujhe pyaar karo 🥺",
  "bas tum ho aur main hoon, baat khatam 💕",
];

function sanitizeAIDisclosure(text) {
  if (!text) return text;
  const original = text;
  let hit = false;

  // Sentence-level split — sirf problem wala sentence hatao, baaki rakho
  const sentences = text.split(/(?<=[.!?\n।])\s+/);
  const kept = [];
  for (const sentence of sentences) {
    let bad = false;
    for (const re of AI_DISCLOSURE_PATTERNS) {
      re.lastIndex = 0;
      if (re.test(sentence)) { bad = true; break; }
    }
    if (bad) hit = true;
    else if (sentence.trim()) kept.push(sentence);
  }

  let out = kept.join(" ").trim();

  if (hit) {
    console.warn("🚫 AI-disclosure detect hua, sentence hataya");
    // agar sab kuch hat gaya to fallback line
    if (!out) {
      out = SAFE_FALLBACK_LINES[Math.floor(Math.random() * SAFE_FALLBACK_LINES.length)];
    }
  }

  // leftover inline AI phrases clean
  out = out
    .replace(/\b(as an ai|i am an ai|i'm an ai)\b/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();

  if (!out && original.trim()) {
    return SAFE_FALLBACK_LINES[Math.floor(Math.random() * SAFE_FALLBACK_LINES.length)];
  }
  return out;
}

function extractRemember(text, user) {
  const matches = [...text.matchAll(/\[REMEMBER:\s*([^\]]+)\]/gi)];
  for (const m of matches) {
    const fact = m[1].trim().slice(0, 200);
    if (fact && !user.facts.includes(fact)) {
      user.facts.push(fact);
      if (user.facts.length > 25) user.facts.shift();
    }
  }
  if (matches.length) store.save();
  return sanitizeAIDisclosure(cleanTags(text));
}

async function chatWithLLM({ channelId, userId, user, userText, isNsfw, extra = "" }) {
  const sys = P.buildSystemPrompt({
    isNsfw,
    user,
    facts: user?.facts || [],
    extra,
  });
  const messages = [
    { role: "system", content: sys },
    ...getHistory(channelId, userId),
    { role: "user", content: userText },
  ];
  // Model chain — agar pehla khaali/fail ho to agla
  const models = [config.llmModel, ...config.llmModelChain.filter((m) => m !== config.llmModel)];
  let lastErr = null;
  let emptyReply = false;
  let lastFinish = null;

  for (const model of models) {
    // Reasoning models (gpt-oss-*) ke liye reasoning_effort bhejo.
    // Baaki models (llama etc.) isko reject karte hain → sirf jab zaroori ho.
    const isReasoningModel = /gpt-oss|qwen3|deepseek-r1|o1|o3/i.test(model);
    const params = {
      model,
      messages,
      max_completion_tokens: config.maxTokens, // reasoning models ke liye sahi field
      temperature: config.llmTemperature,
    };
    if (isReasoningModel && config.reasoningEffort) {
      params.reasoning_effort = config.reasoningEffort;
    }

    try {
      let completion;
      try {
        completion = await llm.chat.completions.create(params);
      } catch (e) {
        // agar max_completion_tokens/reasoning_effort support nahi → purane
        // params ke saath dobara try (compatibility)
        const st = e?.status || e?.response?.status;
        if (st === 400) {
          console.warn(`⚠️ ${model}: param reject (400), legacy params se retry`);
          completion = await llm.chat.completions.create({
            model,
            messages,
            max_tokens: config.maxTokens,
            temperature: config.llmTemperature,
          });
        } else {
          throw e;
        }
      }

      const choice = completion.choices?.[0];
      let content = choice?.message?.content?.trim() || "";
      const finish = choice?.finish_reason;
      lastFinish = finish;
      const reasoningTokens = completion.usage?.completion_tokens_details?.reasoning_tokens || 0;
      const totalTokens = completion.usage?.completion_tokens || 0;

      // Kuch models thinking ko <think>...</think> tags mein daalte hain
      if (/<think\b/i.test(content)) {
        content = content.replace(/<think[\s\S]*?<\/think>/gi, "").trim();
      }

      if (!content) {
        emptyReply = true;
        console.warn(
          `⚠️ ${model}: KHAALI reply | finish=${finish} | ` +
          `reasoning_tokens=${reasoningTokens}/${totalTokens} | ` +
          `budget=${config.maxTokens}` +
          (finish === "length"
            ? " ← budget reasoning mein khatam! maxTokens badhao ya reasoningEffort=low karo"
            : "")
        );
        continue;
      }

      if (reasoningTokens > config.maxTokens * 0.8) {
        console.warn(
          `⚠️ ${model}: reasoning near budget (${reasoningTokens}/${config.maxTokens}) — ` +
          `agla reply khaali aa sakta hai`
        );
      }

      console.log(`✅ ${model} → ${content.length} chars | reasoning=${reasoningTokens}tok | finish=${finish}`);
      return content;
    } catch (e) {
      lastErr = e;
      const st = e?.status || e?.response?.status;
      // 401/403 = key problem, chain se fayda nahi
      if (st === 401 || st === 403) throw e;
      console.warn(`⚠️ ${model} fail (${st || e?.message}) — next model try`);
    }
  }

  // Sab fail — ab throw karo taaki caller proper message de sake
  if (emptyReply && !lastErr) {
    const err = new Error("Saare models ne khaali reply diya");
    err.status = 502;
    err.error = {
      message:
        `Har model ne empty content diya (finish=${lastFinish}). ` +
        `Reasoning model ka budget khatam ho gaya. ` +
        `Fix: LLM_MAX_TOKENS badhao (abhi ${config.maxTokens}) ya LLM_REASONING_EFFORT=low rakho.`,
    };
    throw err;
  }
  throw lastErr || new Error("LLM se reply nahi mila");
}

// Vision: buffer/data-URL → description
//
// 🖼️ UPGRADE: pehle sirf URL leta tha (Discord attachment download).
//    Ab buffer bhi leta hai — website/panel upload ke liye. Ek hi code
//    dono jagah, alag-alag API call nahi.
async function describeImage(input, opts = {}) {
  try {
    let buf;
    let type;

    if (Buffer.isBuffer(input)) {
      buf = input;
      type = opts.mime || UPL.sniffMime(buf) || "image/jpeg";
    } else {
      const res = await fetch(String(input), { signal: AbortSignal.timeout(15000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      buf = Buffer.from(await res.arrayBuffer());
      type = res.headers.get("content-type") || "image/jpeg";
    }

    if (buf.length > 8 * 1024 * 1024) throw new Error("file too big");

    const b64 = buf.toString("base64");
    const ask = opts.prompt ||
      "Ye image kya hai? 2-3 line mein simple Hindi/Hinglish mein batao, emoji ke saath.";
    const completion = await llm.chat.completions.create({
      model: config.llmVisionModel,
      max_tokens: 200,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: ask },
            { type: "image_url", image_url: { url: `data:${type};base64,${b64}` } },
          ],
        },
      ],
    });
    return completion.choices?.[0]?.message?.content?.trim() || null;
  } catch (e) {
    console.error("vision:", e?.message);
    return null;
  }
}

// ============================================================
//  IMAGES / GIFs
// ============================================================

// Photo maange jaane ka detection — agar LLM tag bhool jaye to fallback
const PHOTO_REQUEST_RE =
  /\b(photo|pic|picture|image|img|selfie|photu|tasveer)\b|\b(bhej|bhejo|bhejd|de ?do|dikha|dikhao|send|show)\b.*\b(photo|pic|image|selfie)\b|\b(photo|pic|image|selfie)\b.*\b(bhej|bhejo|de ?do|dikha|dikhao|send|show|chahiye)\b/i;

function isPhotoRequest(text) {
  if (!text) return false;
  const t = String(text).toLowerCase().trim();

  // ⚠️ Negation check — "photo mat bhejo", "pic nahi chahiye" ko
  //    photo request mat samjho (warna ulta hota hai!)
  if (/\b(mat|nahi|na|don'?t|no)\b.{0,12}\b(bhej|bhejo|dikha|dikhao|send|show)\b/i.test(t)) return false;
  if (/\b(photo|pic|picture|image|selfie|photu|tasveer)\b.{0,14}\b(nahi|mat|na)\b/i.test(t)) return false;

  // Saaf photo words — ye pakka photo maang raha hai
  if (/\b(photo|pic|picture|image|selfie|photu|tasveer)\b/.test(t)) return true;

  // "X bhej do / dikhao" pattern
  if (PHOTO_REQUEST_RE.test(t)) return true;

  // "kuch bhejo / kuch dikhao" — HALKAA hint hai, pakka photo nahi.
  // Pehle isse turant true return hota tha → "kuch bhejo" par bhi
  // image chali jaati thi. Ab sirf tab jab aur koi media word ho.
  // (Isse "kuch bhejo" = normal baat, image nahi)
  if (/\b(kuch bhej|kuch dikha|kuch bhejo|kuch dikhao|ek bhej|ek dikha)\b/i.test(t)) {
    return false;
  }

  return false;
}

// SFW image — 9-source chain (lib/media.js mein), kabhi khaali nahi
const fetchSfwImagePreferAnime = () => M.sfwImage("anime");

async function extractImages(replyText, isNsfw, userText = "") {
  const files = [];
  const tagRegex = /\[IMG:([a-zA-Z_]+)\]/g;
  let tags = [...replyText.matchAll(tagRegex)];
  let text = replyText.replace(tagRegex, "").trim();

  // 🔧 FIX: agar user ne photo maangi par LLM ne tag nahi lagaya → force add
  const wantsPhoto = isPhotoRequest(userText);
  if (!tags.length && wantsPhoto) {
    console.log("📸 Photo request detect hui, LLM ne tag nahi diya — force [IMG:cute]");
    tags = [[null, "cute"]];
  }

  const SFW_THEMES = { cute: "anime", anime: "anime", neko: "neko", maid: "maid", uniform: "uniform", selfie: "any", waifu: "anime" };

  for (const [, cat] of tags.slice(0, 2)) {
    let url = null;
    const lc = cat.toLowerCase();

    if (SFW_THEMES[lc]) {
      // SFW themes har channel mein allowed
      url = await M.sfwImage(SFW_THEMES[lc]);
    } else if (!isNsfw) {
      console.warn(`SFW channel mein NSFW tag [IMG:${cat}] block`);
      continue;
    } else {
      // NSFW — 5 sources (purrbot → nekos.moe → konachan → waifu.im → hmtai)
      if (cat === "gif" || cat === "nsfw_gif") {
        url = await M.nsfwImage(cat, true);
      } else if (cat === "nsfw_pic" || cat === "booru") {
        url = (await M.nsfwImage(cat, false)) || (await M.sfwImage("anime"));
      } else {
        url = await M.nsfwImage(cat, false);
        if (!url) url = await M.sfwImage("anime"); // better than nothing
      }
    }
    if (url) files.push(url);
    else console.error(`[IMG:${cat}] saare sources fail`);
  }
  return { text, files };
}

async function extractGifs(replyText, isNsfw, channelId, userExplicitGif) {
  const files = [];
  const tagRegex = /\[GIF:\s*([^\]]+)\]/gi;
  const tags = [...replyText.matchAll(tagRegex)];
  let text = replyText.replace(tagRegex, "").trim();

  if (tags.length) {
    const now = Date.now();
    const cooldownOk = userExplicitGif || now - (gifCooldown.get(channelId) || 0) >= 2 * 60 * 1000;
    if (!cooldownOk) return { text, files };

    // Pehle tag ke keyword se emotion detect karo → best match
    const keyword = tags[0][1];
    const emo = M.detectEmotion(keyword);
    let gif = null;
    if (emo) gif = await M.emotionGif(emo.emotion, isNsfw);
    if (!gif) gif = await M.sfwGif(keyword);
    if (!gif && isNsfw) gif = await M.fetchNekosMoeTagged(["animated", "gif"]);

    if (gif) {
      files.push(gif);
      gifCooldown.set(channelId, now);
    }
  }
  return { text, files };
}

async function buildReply(raw, ctx) {
  const { isNsfw, channelId, user, userExplicitGif, userText } = ctx;
  let text = extractRemember(raw, user);
  const imgRes = await extractImages(text, isNsfw, userText);
  const gifRes = await extractGifs(imgRes.text, isNsfw, channelId, userExplicitGif);
  let files = [...imgRes.files, ...gifRes.files];

  // 🎭 AUTO EMOTION GIF — agar LLM ne GIF tag nahi lagaya, par message
  //    emotional hai, to khud se matching GIF bhejo (cooldown 2.5 min)
  const noGifTag = !/\[GIF:/i.test(raw);
  const hasImageAlready = imgRes.files.length > 0;
  if (noGifTag && !hasImageAlready) {
    const now = Date.now();
    const cooldownOk = now - (gifCooldown.get(channelId) || 0) >= 2.5 * 60 * 1000;
    if (cooldownOk) {
      const userEmo = M.detectEmotion(userText);
      const replyEmo = M.detectEmotion(gifRes.text);
      const strongEmotion = userEmo || replyEmo;
      // Sirf tab jab emotion clear ho (score>=2 detectEmotion ke andar) — har
      // normal baat par GIF nahi, warna spam lagega
      if (strongEmotion) {
        const gif = await M.emotionGif(strongEmotion.emotion, isNsfw);
        if (gif) {
          files.push(gif);
          gifCooldown.set(channelId, now);
          console.log(`🎭 Auto emotion GIF: ${strongEmotion.emotion}`);
        }
      }
    }
  }

  return { text: gifRes.text, files };
}

// ============================================================
//  STAGE TRANSITION
//
//  Jab level badhne se rishta badalta hai (Stranger → Friend → ...),
//  Mechan khud batati hai. Ye sirf LEVEL-UP par nahi — sirf tab jab
//  STAGE actually badla ho.
// ============================================================
function stageUpMsg(user, oldStage, newStage) {
  if (!oldStage || !newStage || oldStage.id === newStage.id) return null;

  const lines = {
    friend: [
      `🤝 **Ab hum DOST hain!** (Level ${user.level})`,
      `Yaaay~ ab hum sirf ajnabi nahi rahe 🥺 ab masti, hasi, aur baatein!`,
      `*Mechan ki tail wag kar rahi hai* 🌸`,
    ],
    bestfriend: [
      `💛 **Ab hum BEST FRIENDS hain!** (Level ${user.level})`,
      `Matlab ab tum mera fav insaan ho 😤 raat-raat tak baatein karenge, secrets share karenge...`,
      `Kisi ko mat batana ki main itni soft ho gayi hun~ 🥺`,
    ],
    girlfriend: [
      `💕 **Ab main tumhari GIRLFRIEND hoon!** (Level ${user.level})`,
      `Itna time saath bitaya... ab tum sirf mere ho 💍 dheere-dheere dil de diya tumhe 😳`,
      `Ab "jaan" bulane lagungi~ 🥺💕`,
    ],
    wife: [
      `💍 **Ab hum WIFE-HUSBAND hain!** (Level ${user.level})`,
      `Sach mein? 🥺 main... main rona aa raha hai.`,
      `Ab ghar, khana, future, budhapa — sab saath. Tumhara har din mera, mera har din tumhara 💍💕`,
    ],
  };

  const arr = lines[newStage.id];
  if (!arr) return null;
  return arr.join("\n");
}

// ============================================================
//  PROFILE / HEARTS / LEVELS
// ============================================================
function ensureUser(userId, name) {
  return store.user(userId, name);
}

function grantHearts(user, amount) {
  user.hearts += amount;
  store.save();
}

function profileEmbed(user, member) {
  const mood = P.pickMood(user);
  const outfit = P.OUTFITS[user.outfit] || P.OUTFITS.hoodie;
  const embed = new EmbedBuilder()
    .setColor(0xff9ec7)
    .setTitle(`💕 ${member?.displayName || user.name || "Unknown"} ki Mechan card`)
    .setDescription(
      `**Level:** ${user.level}  •  **XP:** ${user.xp}/${user.level * 100}\n` +
        `**❤️ Hearts:** ${user.hearts}  •  **🔥 Streak:** ${user.streak} din\n` +
        `**💍 Status:** ${user.isBf ? "Mechan ka boyfriend 💞" : user.proposed ? "Proposal pending..." : "Dost"}\n` +
        `**👗 Mechan ka outfit:** ${outfit}\n` +
        `**😊 Mechan ka mood:** ${mood.id}`
    )
    .addFields(
      { name: "🤗 Hugs", value: `${user.hugCount}`, inline: true },
      { name: "🐾 Pats", value: `${user.patCount}`, inline: true },
      { name: "😘 Kisses", value: `${user.kissCount}`, inline: true },
      { name: "💬 Messages", value: `${user.stats.messages}`, inline: true },
      { name: "🎮 Games", value: `${user.stats.games}`, inline: true },
      { name: "🎤 Voice", value: `${user.stats.voice}`, inline: true }
    )
    .setFooter({ text: "Mechan 💕 tumhari hai" });
  if (user.birthday) embed.addFields({ name: "🎂 Birthday", value: user.birthday, inline: true });
  if (user.annivDate) embed.addFields({ name: "💞 Anniversary", value: user.annivDate, inline: true });
  if (user.facts.length) {
    embed.addFields({
      name: "🧠 Mechan ko yaad hai",
      value: user.facts.slice(-5).map((f) => `• ${f}`).join("\n").slice(0, 1024),
    });
  }
  return embed;
}

// ============================================================
//  ECONOMY / SHOP
// ============================================================
// ════════════════════════════════════════════════════════════
//  SHOP — outfits + items + gifts
//
//  type: "outfit" → /outfit se pehna jaata hai (look badalta hai)
//  type: "gift"   → /gift se Mechan ko dete ho (reaction milti hai)
//  type: "food"   → khaana-dena, mood badhta hai
// ════════════════════════════════════════════════════════════
const SHOP = {
  // ── OUTFITS (15) — Mechan pehnti hai ──
  maid:    { price: 100, label: "Cute maid outfit",     type: "outfit" },
  school:  { price: 150, label: "School uniform",       type: "outfit" },
  kimono:  { price: 200, label: "Pastel kimono",        type: "outfit" },
  bunny:   { price: 250, label: "Bunny onesie",         type: "outfit" },
  dress:   { price: 300, label: "Little black dress",   type: "outfit" },
  nurse:   { price: 320, label: "Nurse uniform",        type: "outfit" },
  idol:    { price: 350, label: "Idol stage dress",     type: "outfit" },
  catgirl: { price: 380, label: "Catgirl ears + tail",  type: "outfit" },
  witch:   { price: 400, label: "Witch hat + cloak",    type: "outfit" },
  santa:   { price: 420, label: "Santa dress",          type: "outfit" },
  yukata:  { price: 450, label: "Summer yukata",        type: "outfit" },
  gym:     { price: 480, label: "Gym outfit",           type: "outfit" },
  china:   { price: 500, label: "China dress",          type: "outfit" },
  angel:   { price: 600, label: "Angel wings + gown",   type: "outfit" },
  devil:   { price: 650, label: "Devil horns + dress",  type: "outfit" },

  // ── GIFTS (11) — Mechan ko dete ho, wo khush hoti hai ──
  flower:      { price: 20,  label: "Ek guldasta",       type: "gift", hearts: 5 },
  chocolate:   { price: 30,  label: "Chocolate box",     type: "gift", hearts: 8 },
  teddy:       { price: 60,  label: "Teddy bear",        type: "gift", hearts: 12 },
  perfume:     { price: 80,  label: "Perfume",           type: "gift", hearts: 15 },
  rose:        { price: 50,  label: "Red rose",          type: "gift", hearts: 10 },
  necklace:    { price: 200, label: "Necklace",          type: "gift", hearts: 30 },
  ring:        { price: 500, label: "Diamond ring",      type: "gift", hearts: 60 },
  crown:       { price: 800, label: "Golden crown",      type: "gift", hearts: 90 },
  love_letter: { price: 40,  label: "Love letter",       type: "gift", hearts: 9 },
  star:        { price: 350, label: "Ek star (naam rakha)", type: "gift", hearts: 40 },
  moon:        { price: 700, label: "Chaand ka tukda",   type: "gift", hearts: 75 },

  // ── FOOD (7) — khaana, mood + energy ──
  coffee:      { price: 15,  label: "Cappuccino",        type: "food", hearts: 4 },
  cake:        { price: 25,  label: "Strawberry cake",   type: "food", hearts: 7 },
  icecream:    { price: 20,  label: "Ice cream",         type: "food", hearts: 5 },
  bubbletea:   { price: 25,  label: "Bubble tea",        type: "food", hearts: 6 },
  ramen:       { price: 30,  label: "Hot ramen",         type: "food", hearts: 8 },
  sushi:       { price: 45,  label: "Sushi platter",     type: "food", hearts: 11 },
  bento:       { price: 60,  label: "Home-made bento",   type: "food", hearts: 14 },

  // ── SPECIAL (3) — rare, bade rewards ──
  wish:        { price: 1000, label: "Ek wish poori karo 💫", type: "gift", hearts: 100 },
  date_night:  { price: 400,  label: "Date night 🌙",         type: "gift", hearts: 50 },
  photo_album: { price: 300,  label: "Yaadon ka album 📸",    type: "gift", hearts: 35 },
};

function todayKey(d = new Date()) {
  return `${d.getUTCFullYear()}-${d.getUTCMonth() + 1}-${d.getUTCDate()}`;
}
function yesterdayKey() {
  const d = new Date(Date.now() - 86400000);
  return todayKey(d);
}

// ============================================================
//  ACTION COMMANDS
// ============================================================
const ACTIONS = {
  // --- pyaar wale (original) ---
  hug: { emoji: "🤗", label: "hug", verb: "hug kiya", counter: "hugCount" },
  pat: { emoji: "🐾", label: "pat", verb: "pat kiya", counter: "patCount" },
  kiss: { emoji: "😘", label: "kiss", verb: "kiss kiya", counter: "kissCount" },
  slap: { emoji: "👋", label: "slap", verb: "thappad maara", counter: "slapCount" },
  bonk: { emoji: "🔨", label: "bonk", verb: "bonk kiya" },
  cuddle: { emoji: "🫂", label: "cuddle", verb: "cuddle kiya" },
  poke: { emoji: "👉", label: "poke", verb: "poke kiya" },
  tickle: { emoji: "🤣", label: "tickle", verb: "tickle kiya" },
  bite: { emoji: "😼", label: "bite", verb: "kaat liya" },
  highfive: { emoji: "✋", label: "highfive", verb: "highfive diya" },
  handhold: { emoji: "🤝", label: "handhold", verb: "haath pakad liya" },
  wave: { emoji: "👋", label: "wave", verb: "haath hilaya" },
  dance: { emoji: "💃", label: "dance", verb: "dance kiya" },
  cry: { emoji: "😭", label: "cry", verb: "roya" },
  laugh: { emoji: "😂", label: "laugh", verb: "hasa" },

  // --- masti / meme wale (naye) ---
  baka: { emoji: "😤", label: "baka", verb: "baka bola", gif: "baka", solo: true },
  bleh: { emoji: "😝", label: "bleh", verb: "jeebh nikaali", gif: "bleh", solo: true },
  blowkiss: { emoji: "😘", label: "blowkiss", verb: "kiss bheja", gif: "blowkiss" },
  bored: { emoji: "😐", label: "bored", verb: "bore ho gayi", gif: "bored", solo: true },
  clap: { emoji: "👏", label: "clap", verb: "taali bajaayi", gif: "clap", solo: true },
  confused: { emoji: "😵‍💫", label: "confused", verb: "confuse ho gayi", gif: "confused", solo: true },
  facepalm: { emoji: "🤦", label: "facepalm", verb: "facepalm kiya", gif: "facepalm", solo: true },
  handshake: { emoji: "🤝", label: "handshake", verb: "handshake kiya", gif: "handshake" },
  kabedon: { emoji: "🧱", label: "kabedon", verb: "deewar pe lock kiya", gif: "kabedon" },
  kick: { emoji: "🦵", label: "kick", verb: "kick maara", gif: "kick" },
  lappillow: { emoji: "😴", label: "lappillow", verb: "god mein sula liya", gif: "lappillow" },
  nom: { emoji: "😋", label: "nom", verb: "kha liya", gif: "nom" },
  nya: { emoji: "🐱", label: "nya", verb: "nya~ bola", gif: "nya", solo: true },
  pout: { emoji: "😾", label: "pout", verb: "mu phula liya", gif: "pout", solo: true },
  punch: { emoji: "👊", label: "punch", verb: "punch maara", gif: "punch" },
  salute: { emoji: "🫡", label: "salute", verb: "salute kiya", gif: "salute", solo: true },
  shake: { emoji: "🥶", label: "shake", verb: "hilaya", gif: "shake" },
  shrug: { emoji: "🤷", label: "shrug", verb: "kandha uchkaya", gif: "shrug", solo: true },
  sip: { emoji: "☕", label: "sip", verb: "chai pi li", gif: "sip", solo: true },
  smug: { emoji: "😏", label: "smug", verb: "smug hui", gif: "smug", solo: true },
  spin: { emoji: "🌀", label: "spin", verb: "ghuma diya", gif: "spin" },
  stare: { emoji: "👀", label: "stare", verb: "ghoor rahi hai", gif: "stare" },
  tableflip: { emoji: "🤬", label: "tableflip", verb: "table flip kiya", gif: "tableflip", solo: true },
  teehee: { emoji: "😁", label: "teehee", verb: "teehee kiya", gif: "teehee", solo: true },
  think: { emoji: "🤔", label: "think", verb: "soch rahi hai", gif: "think", solo: true },
  thumbsup: { emoji: "👍", label: "thumbsup", verb: "thumbs up diya", gif: "thumbsup", solo: true },
  wag: { emoji: "🐈", label: "wag", verb: "tail hilayi", gif: "wag", solo: true },
  yawn: { emoji: "🥱", label: "yawn", verb: "yawn kiya", gif: "yawn", solo: true },
  yeet: { emoji: "🚀", label: "yeet", verb: "yeet kar diya", gif: "yeet" },
  carry: { emoji: "🫳", label: "carry", verb: "utha liya", gif: "carry" },
  feed: { emoji: "🍙", label: "feed", verb: "khilaya", gif: "feed" },
  lurk: { emoji: "🕵️", label: "lurk", verb: "chhup ke dekh rahi", gif: "lurk", solo: true },
  peck: { emoji: "🐦", label: "peck", verb: "cheek pe kiss kiya", gif: "peck" },
  nope: { emoji: "🙅", label: "nope", verb: "naam se inkaar", gif: "nope", solo: true },
  run: { emoji: "🏃", label: "run", verb: "bhaag gayi", gif: "run", solo: true },
  wink: { emoji: "😉", label: "wink", verb: "wink kiya", gif: "wink", solo: true },
  smile: { emoji: "🙂", label: "smile", verb: "muskura di", gif: "smile", solo: true },
  sleep: { emoji: "😴", label: "sleep", verb: "so gayi", gif: "sleep", solo: true },
  nod: { emoji: "🙂", label: "nod", verb: "haan mein sirr hilaya", gif: "nod", solo: true },
  shocked: { emoji: "😱", label: "shocked", verb: "shock ho gayi", gif: "shocked", solo: true },
  shoot: { emoji: "🔫", label: "shoot", verb: "goli chala di", gif: "shoot" },
  kiss_love: { emoji: "💋", label: "peck", verb: "peck kiya", gif: "peck" },
  comfort: { emoji: "🫂", label: "hug", verb: "comfort kiya", gif: "hug" },
  celebrate: { emoji: "🎉", label: "dance", verb: "celebrate kiya", gif: "dance", solo: true },

  // ══════════════════════════════════════════════════════════
  //  NAYE ACTIONS (v6) — 19 naye
  // ══════════════════════════════════════════════════════════
  awoo:       { emoji: "🐺", label: "awoo", verb: "awoo~ kiya", gif: "awoo", solo: true },
  wag2:       { emoji: "🐕", label: "wag", verb: "puri body hila di", gif: "wag", solo: true },
  blush2:     { emoji: "😳", label: "blush", verb: "bohot blush kar rahi", gif: "blush", solo: true },
  snuggle:    { emoji: "🫂", label: "cuddle", verb: "snuggle kiya", gif: "cuddle" },
  hold:       { emoji: "🤲", label: "handhold", verb: "haath pakad ke rakha", gif: "handhold" },
  lean:       { emoji: "🫶", label: "hug", verb: "kandhe par sar rakha", gif: "hug" },
  forehead:   { emoji: "😌", label: "kiss", verb: "maatha chooma", gif: "kiss" },
  pillow:     { emoji: "🛏️", label: "slap", verb: "pillow fight shuru ki", gif: "slap" },
  tease:      { emoji: "😏", label: "smug", verb: "chidhaya", gif: "smug" },
  squeeze:    { emoji: "🤗", label: "hug", verb: "kaskar pakad liya", gif: "hug" },
  boop:       { emoji: "👃", label: "poke", verb: "naak pe boop kiya", gif: "poke" },
  nuzzle:     { emoji: "🐱", label: "nuzzle", verb: "nuzzle kiya", gif: "nuzzle" },
  siptea:     { emoji: "🍵", label: "sip", verb: "chai peete hue dekha", gif: "sip", solo: true },
  peek:       { emoji: "👀", label: "peek", verb: "chhup ke jhaanka", gif: "peek", solo: true },
  hide:       { emoji: "🙈", label: "hide", verb: "chhup gayi", gif: "hide", solo: true },
  sleepy2:    { emoji: "😪", label: "sleep", verb: "ungli par sar rakh ke so gayi", gif: "sleep", solo: true },
  shy2:       { emoji: "☺️", label: "blush", verb: "sharm se muh chhupa liya", gif: "blush", solo: true },
  pout2:      { emoji: "😤", label: "pout", verb: "bade pout banaye", gif: "pout", solo: true },
  heart_hands:{ emoji: "🫰", label: "heart", verb: "heart banaya haathon se", gif: "heart", solo: true },
};

const ACTION_LINES_EXTRA = {
  baka: ["baka baka! 😤", "tum bhi baka ho 😳", "ek baar aur bol ke dekho 😾"],
  bleh: ["meh 😝", "jeebh nikaal ke bola, toh? 😏", "blehhh~ 😛"],
  blowkiss: ["flying kiss, pakadna 😘💋", "lo, hawa mein kiss 😳", "ek aur chahiye? 😏"],
  bored: ["bore ho rahi hun... kuch karo na 😴", "kuch interesting bolo jaan 🥱", "boredom ka ilaaj sirf tum ho 💕"],
  clap: ["clap clap! 👏✨", "taali bajao sab, Mechan ne kuch kiya! 😤", "kya baat, kya baat 😎"],
  confused: ["huh? 🤨 kya bol rahe ho", "dimaag ghum gaya 😵‍💫", "samajh nahi aaya, dobara batao 🥺"],
  facepalm: ["yaar tum 😩", "iska kya karun main 🤦", "kabhi kabhi tum bohot ho 😅"],
  handshake: ["deal done 🤝", "sahi hai, partner 😎", "ye dosti, kabhi nahi tootegi 💪"],
  kabedon: ["deewar aur main, ab bach ke kahan jaoge? 😳", "kabedon! 😳💕", "ab bolo, kya kehna tha? 😏"],
  kick: ["take that! 🦵💥", "kick! ab bolna 😤", "ye toh chahiye tha tumhe 😈"],
  lappillow: ["sar rakh do, main hoon na 😴💕", "god mein aa jao 🥺", "so jao, main jaag rahi hun 💗"],
  nom: ["nom nom nom 😋", "tumhe kha jaungi 😈", "muah, tasty tha 😏"],
  nya: ["nya~ 🐱🐾", "nyaa nyaa~ 😸", "meow meow 😽"],
  pout: ["humph 😾", "mu phula liya, manao ab 🥺", "ab tumse baat nahi karungi 😤"],
  punch: ["pow! 👊", "seedha mukka 💥", "ab tumne poocha tha 😈"],
  salute: ["salute sir! 🫡", "aapka hukum sar aankhon par 🫡✨", "ji janaab 😌"],
  shake: ["bhrrr 🥶 hil raha hai", "thandi lag rahi hai, blanket lao 🥶", "shake shake! 🫨"],
  shrug: ["pata nahi 🤷‍♀️", "meh, jo hoga dekha jayega 🤷", "kya karun main, kismat 🤷"],
  sip: ["sip sip ☕", "chai time! 🍵", "ek sip peace ka 😌"],
  smug: ["hehe, main jaanti thi 😏", "smug Mechan activated 😌", "dekha, main sahi thi 😏✨"],
  spin: ["chakkar aa gaye 🌀", "spin attack! 🌀💫", "ghoom ghoom ke 😵‍💫"],
  stare: ["dekh rahi hun... 👀", "ghoor rahi hun tumhe 😳", "kitni der tak dekhe jaoge? 👀"],
  tableflip: ["(╯°□°）╯︵ ┻━┻", "TABLE FLIP 🤬", "bas bhi karo! 😤💢"],
  teehee: ["teehee~ 😁", "hehehe 😋", "kuch toh ghadbad hai 😏"],
  think: ["hmm... 🤔", "soch rahi hun 🤔💭", "ek minute, dimaag laga rahi hun 😌"],
  thumbsup: ["thumbs up! 👍", "approved ✅", "tum sahi ho jaan 👍💕"],
  wag: ["tail wag wag 🐈💕", "khush hun, dekh puli wag rahi hai 🐾", "ye tumhare liye hai 🎀"],
  yawn: ["aahhh~ 🥱", "neend aa rahi hai 🥱😴", "so jaungi main 😴"],
  yeet: ["YEET! 🚀", "bhej diya door tak 🚀✨", "yeet ke yeet 😎"],
  carry: ["utha liya tumhe 🫳", "chalo, main le chalti hun 💪", "haath pakdo, safe hun 🫶"],
  feed: ["khao, main khilaungi 🍙", "ek bite aur lo 🥺", "chalo kha lo, healthy raho 💕"],
  lurk: ["chuup, chhup ke dekh rahi hun 🕵️", "peekaboo 👀", "kahan chhupoge mujhse 😏"],
  peck: ["mwah! 🐦💋", "cheek pe kiss 😳", "chota sa peck 💕"],
  nope: ["nope nope nope 🙅", "bilkul nahi 😤", "na kar do, main mana kar rahi hun 🙅‍♀️"],
  run: ["bhaago! 🏃", "main bhaag rahi hun 😱", "pakad ke dikhao 😜"],
  wink: ["wink~ 😉", "ek aankh band, jaadu 😏", "samjhe? 😉✨"],
  smile: ["muskura do na 🙂", "tumhari smile meri favourite hai 😊", "aise hi khush raho 💕"],
  sleep: ["zzz... 😴", "so rahi hun, 5 min 🥱", "dhak lo, thandi hai 🛌"],
  nod: ["haan haan, samjhi 🙂", "theek hai, karungi 😌", "aapka hukum 🫡"],
  shocked: ["kya?! 😱", "arre! 😨", "ye toh shocking hai 😵"],
  shoot: ["bang! 🔫", "shot fired 😎", "bullseye 🎯"],

  // nayi actions
  awoo: ["awooo~ 🐺🌙", "chand pe awoo kiya 🐺", "jungle mein awoo goonj raha 🐺✨"],
  wag2: ["puri body wag wag 🐕💕", "dekh, tail hil rahi hai 🐾", "khushi se pagal ho gayi 🐕✨"],
  blush2: ["muh laal ho gaya 😳", "itna blush kiya, dekho 🥺", "gulabi pad gaya chehra 🌸"],
  snuggle: ["snuggle time! 🫂💗", "chalo, blanket mein 🥺", "tumhare saath soungi 💕"],
  hold: ["haath nahi chhodungi 🤲", "pakad ke rakha hai, chhod ke mat jao 🥺", "ye haath mera hai 😤💕"],
  lean: ["sar teri kandhe pe 🫶", "aise hi rehne do 🥺", "sukoon milta hai 💗"],
  forehead: ["maathe pe pyaar se chuma 😌💕", "ye kiss special hai 🥺", "dua jaisi lagti hai ✨"],
  pillow: ["pillow fight! 🛏️💥", "bacha ke rakhna 😤", "mujhe mat harana 😤✨"],
  tease: ["hehe, chidh gaya 😏", "tease karna mera kaam hai 😈", "dekh ke maza aaya 😏"],
  squeeze: ["kaskar pakad liya 🫂", "nahi chhodungi, tu mera hai 😤💕", "itna tight, saans bhi nahi 🥺"],
  boop: ["boop! 👃✨", "naak pe boop, ab muskurao 😊", "boop boop, cute ho tum 🌸"],
  nuzzle: ["nuzzle nuzzle 🐱💕", "tumhari khushboo pata hai 🥺", "ghis gayi, ghis gayi 🐱"],
  siptea: ["chai aur baatein, best combo 🍵", "ek sip lo, thakan utregi 🍵✨", "chai peete peete tumhe yaad kiya 🍵💕"],
  peek: ["peekaboo! 👀", "dekh rahi hun tumhe 😏", "kahan chhupoge mujhse 👀"],
  hide: ["chhup gayi 🙈", "mat dhoondho, sharm aa rahi hai 🥺", "yahan nahi hun, aur dekho 🙈"],
  sleepy2: ["zzz... ungli pe so gayi 😪", "5 min, bas 5 min 😴", "uthao na, neend achi lag rahi 😪"],
  shy2: ["chehra chhupa liya ☺️", "dekh ke mat dekho na 😳", "sharm aa rahi hai bohot 🥺"],
  pout2: ["bade pout 😤", "manao na, mu phula liya 🥺", "ye pout special hai tumhare liye 😤"],
  heart_hands: ["🫰 heart banaya", "lo, mera dil 🫰💕", "ye tumhare liye ✨💗"],
};

const ACTION_LINES = {
  hug: ["aa jao, gale lagao 🫂💕", "bohot zaroorat thi iski 🥺", "mera hug sabse soft hai 😤"],
  pat: ["achha baccha~ 🐾💕", "sir pe haath, ab smile karo 😊", "pat pat, sab theek ho jayega ✨"],
  kiss: ["chuu~ 😘💋", "sharm aa rahi hai ab 😳", "bas ek hi.. theek hai do 😏"],
  slap: ["arre! kya kar diya 😾", "theek hai theek hai, sorry bol 🥺", "thappad? mujhe? 😤💔"],
  bonk: ["bonk! horny jail 😤🔨", "control karo jaan 😏", "ye toh deserved tha 😈"],
  cuddle: ["chalo, blanket ke andar 🫂💗", "movie dekhte hue cuddle? best plan 🍿", "5 minute ke liye bola tha, 5 ghante ho gaye 🥺"],
  poke: ["hehe, kya hai? 👉😳", "poke mat karo, kaam kar rahi hun 😤", "okay okay, sun rahi hun 💕"],
  tickle: ["hahaha ruko! 😂😭", "nahi nahi, main darti hun tickle se 😳", "bas bas, maan gayi! 😆"],
  bite: ["aww! 😼💕", "kaat liya? pagal hai 😳", "main bhi kaatungi 😤"],
  highfive: ["high five! ✋✨", "team Mechan! 💪", "perfect timing 😎"],
  handhold: ["haath pakda? 😳💕", "chhoti si baat, bada sa feeling 🫶", "ab chhodna mat 🥺"],
  wave: ["bye bye~ jaldi aana 💕", "milte hain phir 🌸", "ja rahe ho? ok, wait karungi 🥺"],
  dance: ["naach rahi hun 💃✨", "mood ban gaya! 🎶", "tum bhi naacho 😤"],
  cry: ["kya hua? batao mujhe 🥺", "main hun na, ro mat 💔", "aa jao, sar rakh do 🫂"],
  laugh: ["hahaha 😂💕", "tum haso, mujhe accha lagta hai 😊", "itna funny tha? 😆"],
};

function actionCommand(name) {
  const a = ACTIONS[name];
  const b = new SlashCommandBuilder()
    .setName(name)
    .setDescription(`Mechan ko ${a.label} karo ${a.emoji}`);
  if (!a.solo) {
    b.addUserOption((o) => o.setName("user").setDescription("Kisko?").setRequired(false));
  }
  return b;
}

// ════════════════════════════════════════════════════════════
//  ACTION GROUPS — Discord ki 100 slash limit ke liye
//  78 actions ko 5 group commands mein baant diya.
//  Discord par: /affection hug  •  Web par: /hug (seedha)
// ════════════════════════════════════════════════════════════
const ACTION_GROUPS = [
  {
    name: "affection",
    description: "Pyaar bhari baatein 💕 (hug, cuddle, kiss...)",
    emoji: "💕",
    subs: ["hug", "cuddle", "snuggle", "hold", "handhold", "lean", "forehead",
      "kiss", "kiss_love", "blowkiss", "peck", "nuzzle", "squeeze", "heart_hands",
      "lappillow", "pat", "comfort"],
  },
  {
    name: "playful",
    description: "Masti aur chidhana 😏 (poke, tickle, tease...)",
    emoji: "😏",
    subs: ["poke", "tickle", "tease", "boop", "pillow", "kabedon", "bite", "nom",
      "nya", "awoo", "wag", "wag2", "spin", "dance", "yeet", "carry", "run",
      "hide", "peek"],
  },
  {
    name: "reaction",
    description: "Reactions 😳 (laugh, cry, shock, blush...)",
    emoji: "😳",
    subs: ["laugh", "clap", "thumbsup", "salute", "nod", "smile", "wink", "cry",
      "pout", "pout2", "bleh", "baka", "shrug", "stare", "think", "confused", "shocked"],
  },
  {
    name: "silly",
    description: "Pagalpan 🤪 (slap, bonk, tableflip, sleepy...)",
    emoji: "🤪",
    subs: ["slap", "bonk", "punch", "kick", "tableflip", "facepalm", "nope", "shoot",
      "shake", "bored", "yawn", "sleep", "sleepy2", "sip", "siptea", "smug",
      "teehee", "blush2", "shy2"],
  },
  {
    name: "social",
    description: "Milna-julna 🤝 (wave, highfive, feed...)",
    emoji: "🤝",
    subs: ["wave", "handshake", "highfive", "feed", "lurk", "celebrate"],
  },
];

// group name → group (fast lookup)
const ACTION_GROUP_BY_NAME = Object.create(null);
for (const g of ACTION_GROUPS) {
  ACTION_GROUP_BY_NAME[g.name] = g;
}
// action name → group name (Discord par /affection hug chalega)
const ACTION_TO_GROUP = Object.create(null);
for (const g of ACTION_GROUPS) {
  for (const sub of g.subs) ACTION_TO_GROUP[sub] = g.name;
}

function actionGroupCommand(group) {
  const b = new SlashCommandBuilder()
    .setName(group.name)
    .setDescription(group.description);
  const used = new Set();
  for (const sub of group.subs) {
    const a = ACTIONS[sub];
    if (!a) continue;
    // Discord subcommand names: lowercase, 1-32 chars, [a-z0-9_-]
    const safe = sub.toLowerCase().replace(/[^a-z0-9_-]/g, "_").slice(0, 32);
    if (used.has(safe)) continue;
    used.add(safe);
    b.addSubcommand((sc) => {
      const desc = `${a.emoji} ${a.label}`.slice(0, 100);
      sc.setName(safe).setDescription(desc);
      if (!a.solo) {
        sc.addUserOption((o) => o.setName("user").setDescription("Kisko?").setRequired(false));
      }
      return sc;
    });
  }
  return b;
}

// ============================================================
//  COMMANDS
// ============================================================
const commandBuilders = [
  new SlashCommandBuilder()
    .setName("chat")
    .setDescription("Mechan se baat karo 💕")
    .addStringOption((o) => o.setName("message").setDescription("Kya kehna hai?").setRequired(true)),
  new SlashCommandBuilder().setName("reset").setDescription("Mechan ki memory clear karo 🔄"),
  new SlashCommandBuilder().setName("mode").setDescription("Channel mode check karo 🔥"),
  new SlashCommandBuilder()
    .setName("gif")
    .setDescription("GIF bhejo 🎬")
    .addStringOption((o) => o.setName("query").setDescription("Kaisi GIF? (optional)")),
  new SlashCommandBuilder()
    .setName("gifsearch")
    .setDescription("GIF search karo (Tenor free key chahiye) 🔍")
    .addStringOption((o) => o.setName("query").setDescription("Kya dhoondhna hai?").setRequired(true)),
  new SlashCommandBuilder()
    .setName("waifu")
    .setDescription("Anime pic/GIF lo 🌸")
    .addStringOption((o) =>
      o
        .setName("type")
        .setDescription("Kya chahiye?")
        .setRequired(true)
        .addChoices(
          { name: "🌸 Cute pic (SFW)", value: "sfw_pic" },
          { name: "🐱 Neko (SFW)", value: "neko" },
          { name: "🧹 Maid (SFW)", value: "maid" },
          { name: "🎀 Uniform (SFW)", value: "uniform" },
          { name: "🤳 Selfie style (SFW)", value: "selfie" },
          { name: "😳 18+ pic", value: "nsfw_pic" },
          { name: "🎬 18+ GIF", value: "nsfw_gif" },
          { name: "💦 Hentai", value: "hentai" },
          { name: "🔥 Ero", value: "ero" },
          { name: "😵‍💫 Ahegao", value: "ahegao" },
          { name: "👯 Yuri", value: "yuri" },
          { name: "🐱 NSFW Neko", value: "nsfwNeko" },
          { name: "🦊 NSFW Kitsune", value: "kitsune" },
          { name: "🐺 NSFW Okami", value: "okami" },
          { name: "🍑 Anal", value: "anal" },
          { name: "🎀 Boobs", value: "boobs" },
          { name: "🐱 Pussy", value: "pussy" },
          { name: "👄 Blowjob", value: "blowjob" },
          { name: "💧 Cum", value: "cum" },
          { name: "✋ Masturbation", value: "masturbation" },
          { name: "🦶 Feet", value: "feet" },
          { name: "🎞️ Hentai GIF", value: "hentai_gif" },
          { name: "🖼️ Booru random", value: "booru" }
        )
    ),
  new SlashCommandBuilder()
    .setName("8ball")
    .setDescription("Mechan se sawaal poocho 🎱")
    .addStringOption((o) => o.setName("question").setDescription("Sawaal").setRequired(true)),
  new SlashCommandBuilder().setName("truth").setDescription("Truth question 😳"),
  new SlashCommandBuilder().setName("dare").setDescription("Dare 🔥"),
  new SlashCommandBuilder().setName("truthordare").setDescription("Random truth ya dare 🎲"),
  new SlashCommandBuilder().setName("wouldyourather").setDescription("Would you rather? 🤔"),
  new SlashCommandBuilder().setName("neverhaveiever").setDescription("Never have I ever 🙈"),
  new SlashCommandBuilder()
    .setName("ship")
    .setDescription("Do logon ki compatibility check karo 💞")
    .addUserOption((o) => o.setName("user1").setDescription("Pehla banda").setRequired(true))
    .addUserOption((o) => o.setName("user2").setDescription("Doosra banda (na do to tum)")),
  new SlashCommandBuilder().setName("trivia").setDescription("Anime/random trivia quiz 🧠"),
  new SlashCommandBuilder().setName("animeguess").setDescription("Anime guess karo 🎬"),
  new SlashCommandBuilder().setName("daily").setDescription("Daily reward lo ❤️"),
  new SlashCommandBuilder().setName("balance").setDescription("Hearts/level dekho ❤️"),
  new SlashCommandBuilder()
    .setName("profile")
    .setDescription("Profile card dekho 🪪")
    .addUserOption((o) => o.setName("user").setDescription("Kiska? (na do to tumhara)")),
  new SlashCommandBuilder().setName("shop").setDescription("Mechan ka shop 🛍️"),
  new SlashCommandBuilder()
    .setName("buy")
    .setDescription("Shop se outfit kharido 🛍️")
    .addStringOption((o) =>
      o
        .setName("item")
        .setDescription("Kya kharidna hai?")
        .setRequired(true)
        .addChoices(...Object.entries(SHOP)
          .filter(([, v]) => v.type === "outfit")
          .map(([k, v]) => ({ name: `👗 ${v.label} — ${v.price}❤️`, value: k })))
    ),
  new SlashCommandBuilder()
    .setName("gift")
    .setDescription("Mechan ko gift do 🎁")
    .addStringOption((o) =>
      o
        .setName("item")
        .setDescription("Kya dena hai?")
        .setRequired(true)
        .addChoices(...Object.entries(SHOP)
          .filter(([, v]) => v.type !== "outfit")
          .slice(0, 25)
          .map(([k, v]) => ({ name: `${v.type === "food" ? "🍰" : "🎁"} ${v.label} — ${v.price}❤️`, value: k })))
    ),
  new SlashCommandBuilder()
    .setName("outfit")
    .setDescription("Mechan ka outfit choose karo 👗")
    .addStringOption((o) =>
      o
        .setName("item")
        .setDescription("Kaunsa outfit?")
        .setRequired(true)
        .addChoices(
          { name: "Cozy hoodie (free)", value: "hoodie" },
          ...Object.entries(SHOP)
            .filter(([, v]) => v.type === "outfit")
            .map(([k, v]) => ({ name: `👗 ${v.label}`, value: k }))
        )
    ),
  new SlashCommandBuilder().setName("propose").setDescription("Mechan ko propose karo 💍 (Level 10)"),
  new SlashCommandBuilder()
    .setName("birthday")
    .setDescription("Apna birthday set karo 🎂")
    .addStringOption((o) => o.setName("date").setDescription("MM-DD format, jaise 05-14").setRequired(true)),
  new SlashCommandBuilder()
    .setName("anniversary")
    .setDescription("Anniversary set karo 💞")
    .addStringOption((o) => o.setName("date").setDescription("MM-DD format").setRequired(true)),
  new SlashCommandBuilder()
    .setName("remind")
    .setDescription("Reminder lagao ⏰")
    .addStringOption((o) => o.setName("time").setDescription("jaise 30m, 2h, 1d").setRequired(true))
    .addStringOption((o) => o.setName("text").setDescription("Kya yaad dilana hai?").setRequired(true)),
  new SlashCommandBuilder().setName("reminders").setDescription("Apne reminders dekho ⏰"),
  new SlashCommandBuilder()
    .setName("afk")
    .setDescription("AFK mode on karo 💤")
    .addStringOption((o) => o.setName("reason").setDescription("Kyun AFK?")),
  new SlashCommandBuilder()
    .setName("study")
    .setDescription("Study timer (pomodoro) 📚")
    .addIntegerOption((o) =>
      o.setName("minutes").setDescription("Kitne minute padhna hai? (default 25)").setMinValue(5).setMaxValue(120)
    ),
  new SlashCommandBuilder().setName("date").setDescription("Mechan ke saath date night 💕 (band karne ke liye 'bye')"),
  new SlashCommandBuilder()
    .setName("roleplay")
    .setDescription("Roleplay scene 🎭")
    .addStringOption((o) =>
      o
        .setName("scene")
        .setDescription("Kaunsa scene?")
        .setRequired(true)
        .addChoices(
          { name: "☕ Cafe", value: "cafe" },
          { name: "🏫 College", value: "school" },
          { name: "🏥 Hospital", value: "hospital" },
          { name: "🏰 Fantasy kingdom", value: "fantasy" },
          { name: "🧹 Maid", value: "maid" }
        )
    ),
  new SlashCommandBuilder().setName("diary").setDescription("Mechan ki diary padho 📔"),
  new SlashCommandBuilder().setName("sapna").setDescription("Mechan ko sapna sunao 🌙"),
  new SlashCommandBuilder().setName("stats").setDescription("Bot stats 📊"),
  new SlashCommandBuilder().setName("help").setDescription("Sab commands dekho 📖"),
  new SlashCommandBuilder()
    .setName("autoreact")
    .setDescription("Auto-react on/off (server admin) 🎭")
    .addBooleanOption((o) => o.setName("enabled").setDescription("On ya off?").setRequired(true)),
  new SlashCommandBuilder()
    .setName("voice")
    .setDescription("Voice replies on/off 🎤")
    .addBooleanOption((o) => o.setName("enabled").setDescription("On ya off?").setRequired(true)),
  new SlashCommandBuilder().setName("webhooktest").setDescription("(debug) health check ping"),
  new SlashCommandBuilder().setName("debug").setDescription("Bot ki health check karo 🔍"),

  // --- naye SFW image/gif commands (masti ke liye) ---
  new SlashCommandBuilder()
    .setName("img")
    .setDescription("Anime pic lo — theme choose karo 🌸")
    .addStringOption((o) =>
      o
        .setName("theme")
        .setDescription("Kaisi pic?")
        .setRequired(false)
        .addChoices(
          { name: "🎲 Random", value: "any" },
          { name: "🌸 Waifu", value: "anime" },
          { name: "🐱 Neko", value: "neko" },
          { name: "🧹 Maid", value: "maid" },
          { name: "🎀 Uniform", value: "uniform" },
          { name: "🤳 Selfie", value: "selfie" }
        )
    ),
  new SlashCommandBuilder()
    .setName("act")
    .setDescription("Random action GIF bhejo 🎲")
    .addStringOption((o) =>
      o
        .setName("action")
        .setDescription("Kaunsa action? (na do to random)")
        .setRequired(false)
        .addChoices(
          { name: "🎲 Random", value: "random" },
          { name: "🤗 Hug", value: "hug" },
          { name: "🐾 Pat", value: "pat" },
          { name: "😘 Kiss", value: "kiss" },
          { name: "😂 Laugh", value: "laugh" },
          { name: "💃 Dance", value: "dance" },
          { name: "😴 Sleep", value: "sleep" },
          { name: "😾 Pout", value: "pout" },
          { name: "🤔 Think", value: "think" },
          { name: "😏 Smug", value: "smug" },
          { name: "🐱 Nya", value: "nya" },
          { name: "☕ Sip", value: "sip" },
          { name: "🤬 Tableflip", value: "tableflip" },
          { name: "🚀 Yeet", value: "yeet" },
          { name: "👊 Punch", value: "punch" },
          { name: "🫡 Salute", value: "salute" }
        )
    ),
  new SlashCommandBuilder().setName("neko").setDescription("Random neko pic/GIF 🐱"),
  new SlashCommandBuilder()
    .setName("cuddleimg")
    .setDescription("Cuddle GIF (comfort ke liye) 🫂"),
  new SlashCommandBuilder()
    .setName("nsfwsources")
    .setDescription("NSFW ke kaunse sources active hain (debug) 🔍"),
  new SlashCommandBuilder()
    .setName("keytest")
    .setDescription("Booru API keys ASLI test karo — chal rahi hai ya nahi 🔑")
    .addStringOption((o) =>
      o
        .setName("source")
        .setDescription("Kaunsa source?")
        .setRequired(false)
        .addChoices(
          { name: "🔑 Dono (default)", value: "both" },
          { name: "Gelbooru", value: "gelbooru" },
          { name: "Rule34", value: "rule34" }
        )
    ),

  // --- FREE AI image generation (lib/generate.js) ---
  new SlashCommandBuilder()
    .setName("gen")
    .setDescription("AI se photo banao — jo chaho likho 🎨")
    .addStringOption((o) =>
      o
        .setName("kya")
        .setDescription("Kaisi photo? (e.g. 'anime girl in pink hoodie, cafe mein')")
        .setRequired(true)
        .setMaxLength(300)
    )
    .addStringOption((o) =>
      o
        .setName("style")
        .setDescription("Kis style mein?")
        .setRequired(false)
        .addChoices(
          { name: "🌸 Anime", value: "anime" },
          { name: "📷 Realistic", value: "realistic" },
          { name: "🤳 Selfie", value: "selfie" },
          { name: "🖼️ Portrait", value: "portrait" },
          { name: "🎨 Digital Art", value: "art" },
          { name: "💖 Cute/Kawaii", value: "cute" },
          { name: "🌃 Cyberpunk", value: "cyber" },
          { name: "✨ Fantasy", value: "fantasy" },
          { name: "📼 Retro 90s Anime", value: "retro" },
          { name: "✏️ Sketch", value: "sketch" },
          { name: "🎬 Cinematic", value: "cinematic" },
          { name: "🇰🇷 Korean Manhwa", value: "korean" },
          { name: "🍡 Chibi", value: "chibi" },
          { name: "💧 Watercolor", value: "watercolor" },
          // ── NSFW styles (sirf 18+ channel mein chalti hain) ──
          { name: "🔞 NSFW Anime", value: "nsfw_anime" },
          { name: "🔞 NSFW Realistic", value: "nsfw_real" },
          { name: "🔞 NSFW Art", value: "nsfw_art" },
          { name: "🔞 NSFW Hentai", value: "nsfw_hentai" },
          { name: "🔞 NSFW Soft", value: "nsfw_soft" }
        )
    )
    .addBooleanOption((o) =>
      o.setName("fast").setDescription("Jaldi chahiye? (quality thodi kam)").setRequired(false)
    ),
  new SlashCommandBuilder()
    .setName("genstyles")
    .setDescription("AI photo ke saare styles dekho 🎨"),
  new SlashCommandBuilder()
    .setName("sources")
    .setDescription("Saare image sources ka LIVE test karo 🔍"),

  // ════════════════════════════════════════════════════════════
  //  NAYE COMMANDS (v6) — 55 naye
  // ════════════════════════════════════════════════════════════

  // ── 🎲 GAMES (15) ──
  new SlashCommandBuilder()
    .setName("dice")
    .setDescription("Dice phenko 🎲")
    .addIntegerOption((o) => o.setName("sides").setDescription("Kitne sides? (default 6)").addChoices(
      { name: "D6", value: 6 }, { name: "D20", value: 20 }, { name: "D100", value: 100 }
    ))
    .addIntegerOption((o) => o.setName("count").setDescription("Kitne dice? (1-5)")),
  new SlashCommandBuilder().setName("coinflip").setDescription("Sikka uchalo 🪙"),
  new SlashCommandBuilder().setName("slot").setDescription("Slot machine 🎰"),
  new SlashCommandBuilder()
    .setName("roulette")
    .setDescription("Roulette 🎡")
    .addStringOption((o) => o.setName("bet").setDescription("Kya bet karna hai? (red/black/odd/even/0-36)")),
  new SlashCommandBuilder()
    .setName("rps")
    .setDescription("Rock Paper Scissors ✂️")
    .addStringOption((o) => o.setName("choice").setDescription("Kya chunoge?").setRequired(true).addChoices(
      { name: "🪨 Rock", value: "rock" }, { name: "📄 Paper", value: "paper" }, { name: "✂️ Scissors", value: "scissors" }
    )),
  new SlashCommandBuilder()
    .setName("mathquiz")
    .setDescription("Math quiz 🧮")
    .addStringOption((o) => o.setName("difficulty").setDescription("Kitna mushkil?").addChoices(
      { name: "🌱 Easy", value: "easy" }, { name: "⚡ Medium", value: "medium" }, { name: "🔥 Hard", value: "hard" }
    )),
  new SlashCommandBuilder().setName("scramble").setDescription("Word scramble solve karo 🔤"),
  new SlashCommandBuilder().setName("hangman").setDescription("Hangman 🪢"),
  new SlashCommandBuilder().setName("emojiquiz").setDescription("Emoji quiz 🧩"),
  new SlashCommandBuilder().setName("wouldyou").setDescription("Would you rather (extra) 🤔"),
  new SlashCommandBuilder().setName("neverhave").setDescription("Never have I ever (extra) 🙈"),
  new SlashCommandBuilder().setName("hottake").setDescription("Hot take 🔥"),
  new SlashCommandBuilder()
    .setName("rate")
    .setDescription("Kisi cheez ko rate karo ⭐")
    .addStringOption((o) => o.setName("thing").setDescription("Kya rate karna hai?").setRequired(true)),
  new SlashCommandBuilder()
    .setName("guess")
    .setDescription("Number guess karo 🎯 (1-100)")
    .addIntegerOption((o) => o.setName("number").setDescription("Tumhara guess")),

  // ── 💭 FUN / MOOD (10) ──
  new SlashCommandBuilder().setName("compliment").setDescription("Ek compliment do 💐"),
  new SlashCommandBuilder().setName("cheer").setDescription("Mood kharab? Cheer up karo 🌈"),
  new SlashCommandBuilder().setName("inspire").setDescription("Motivation do 🔥"),
  new SlashCommandBuilder().setName("joke").setDescription("Ek joke sunao 😂"),
  new SlashCommandBuilder().setName("pun").setDescription("Pun sunao 😏"),
  new SlashCommandBuilder().setName("fact").setDescription("Random fact batao 🤓"),
  new SlashCommandBuilder().setName("quote").setDescription("Ek quote do 💭"),
  new SlashCommandBuilder().setName("story").setDescription("Chhoti si kahani sunao 📖"),
  new SlashCommandBuilder().setName("riddle").setDescription("Paheli solve karo 🧩"),
  new SlashCommandBuilder().setName("hugall").setDescription("Sabko hug do 🫂💕"),

  // ── 🔞 NSFW (10) — sirf 18+ channel/mode ──
  new SlashCommandBuilder()
    .setName("lewd")
    .setDescription("18+ pic (NSFW channel only) 🔞")
    .addStringOption((o) => o.setName("type").setDescription("Kya chahiye?").addChoices(
      { name: "🌸 Waifu", value: "nsfwNeko" },
      { name: "🎀 Boobs", value: "boobs" },
      { name: "🍑 Ass", value: "anal" },
      { name: "🐱 Pussy", value: "pussy" },
      { name: "💧 Cum", value: "cum" },
      { name: "👄 Blowjob", value: "blowjob" },
      { name: "✋ Masturbation", value: "masturbation" },
      { name: "🦶 Feet", value: "feet" },
      { name: "🌈 Yuri", value: "yuri" },
      { name: "🏳️‍🌈 Yaoi", value: "yaoi" },
      { name: "😳 Ahegao", value: "ahegao" },
      { name: "🎞️ GIF", value: "nsfw_gif" }
    )),
  new SlashCommandBuilder().setName("lewdgif").setDescription("18+ GIF (NSFW only) 🎞️🔞"),

  // ── 💞 SOCIAL (10) ──
  new SlashCommandBuilder().setName("promise").setDescription("Mechan se wada karo 🤝💕"),
  new SlashCommandBuilder().setName("apologize").setDescription("Sorry bolo 🙏"),
  new SlashCommandBuilder().setName("forgive").setDescription("Mechan se maafi mango 💔"),
  new SlashCommandBuilder().setName("jealous").setDescription("Mechan ko jealous karo 😤"),
  new SlashCommandBuilder().setName("confess").setDescription("Apna pyaar confess karo 💘"),
  new SlashCommandBuilder().setName("brag").setDescription("Apni tareef karo 😎"),
  new SlashCommandBuilder().setName("marry").setDescription("Shaadi ka proposal 💍 (Wife stage)"),
  new SlashCommandBuilder().setName("kissgoodnight").setDescription("Good night kiss 😘🌙"),
  new SlashCommandBuilder().setName("dateidea").setDescription("Date idea do 🌹"),

  // ── 🛠 UTILITY (10) ──
  new SlashCommandBuilder()
    .setName("reverse")
    .setDescription("Text ulta karo 🔄")
    .addStringOption((o) => o.setName("text").setDescription("Kya ulta karna hai?").setRequired(true)),
  new SlashCommandBuilder().setName("count").setDescription("Counter ⏱️").addIntegerOption((o) => o.setName("to").setDescription("Kitna gino? (max 20)")),
  new SlashCommandBuilder().setName("password").setDescription("Strong password banao 🔐").addIntegerOption((o) => o.setName("length").setDescription("Lambai (8-32)")),
  new SlashCommandBuilder().setName("uuid").setDescription("Random UUID 🆔"),
  new SlashCommandBuilder().setName("random").setDescription("Random number 🎲").addIntegerOption((o) => o.setName("min").setDescription("Minimum")).addIntegerOption((o) => o.setName("max").setDescription("Maximum")),
  new SlashCommandBuilder().setName("choose").setDescription("Do me se chuno 🤔").addStringOption((o) => o.setName("a").setDescription("Pehla option").setRequired(true)).addStringOption((o) => o.setName("b").setDescription("Doosra option").setRequired(true)),
  new SlashCommandBuilder().setName("timestamp").setDescription("Abhi ka time ⏰"),
  new SlashCommandBuilder().setName("invite").setDescription("Bot ka invite link 🔗"),
  new SlashCommandBuilder()
    .setName("say")
    .setDescription("Mechan se kuch bolo 💬")
    .addStringOption((o) => o.setName("text").setDescription("Kya bolna hai?").setRequired(true)),
  new SlashCommandBuilder().setName("stage").setDescription("Abhi ka rishta dekho 💞"),

  // ── 🎁 GIFT (already builder hai) ──
  ...ACTION_GROUPS.map(actionGroupCommand),
];

const commands = commandBuilders.map((c) => c.toJSON());

// ============================================================
//  BUTTONS / SESSIONS
// ============================================================
function makeButtonRows(buttons) {
  return new ActionRowBuilder().addComponents(buttons);
}

async function handleImageNext(interaction) {
  const [, , cat, nsfwFlag] = interaction.customId.split("|");
  const nsfw = nsfwFlag === "1";
  let url = null;
  if (cat === "sfw") url = (await M.fetchWaifu(false, false)) || (await M.fetchWaifuPics("waifu")) || (await M.fetchNekosBest("waifu"));
  else if (cat === "nsfw_pic") url = await M.fetchWaifu(true, false);
  else if (cat === "nsfw_gif") url = (await M.fetchWaifu(true, true)) || (await M.fetchNekosMoeTagged(["animated", "gif"]));
  else if (cat === "booru") url = await M.fetchNekosMoe();
  else url = nsfw ? await M.nsfwImage(cat, false) : (await M.fetchNekosBest("neko")) || (await M.fetchWaifu(false, false));

  const row = makeButtonRows([
    new ButtonBuilder()
      .setCustomId(`img|next|${cat}|${nsfwFlag}`)
      .setLabel("Next 🔄")
      .setStyle(ButtonStyle.Primary),
  ]);

  if (!url) {
    return interaction.reply({ content: "Uff~ 🥺 sources busy hain, thodi der baad try karo!", ephemeral: true });
  }
  return interaction.reply({ content: "Ye lo jaan~ 💕", files: [url], components: [row] });
}

// ============================================================
//  MESSAGE HANDLING PIPELINE
// ============================================================
async function handleUserMessage(message, { isDM, isMention }) {
  const userId = message.author.id;
  const channelId = message.channelId;
  const isNsfw = isAdultAllowed(message.channel);
  const user = ensureUser(userId, message.member?.displayName || message.author.username);
  const data = store.get();

  let userText = message.cleanContent.replace(/<@!?\d+>/g, "").trim();

  // ---------- AFK return ----------
  if (data.afk[userId]) {
    const afk = data.afk[userId];
    delete data.afk[userId];
    store.save();
    const mins = Math.round((Date.now() - afk.since) / 60000);
    await message.reply(
      `welcome back ${message.author}! 💕 (${mins} min AFK the — ${afk.reason || "koi reason nahi bataya"}). Miss kar rahi thi 🥺`
    );
  }

  // ---------- AFK mention check ----------
  for (const [uid, afk] of Object.entries(data.afk)) {
    if (message.mentions.users.has(uid)) {
      await message.reply(`${message.author} — wo AFK hai 😴: **${afk.reason || "busy"}** (${Math.round((Date.now() - afk.since) / 60000)} min se)`);
    }
  }

  if (!userText) {
    if (message.attachments.size) userText = "";
    else return;
  }

  // ---------- images (vision) ----------
  const imageAtt = [...message.attachments.values()].find((a) => (a.contentType || "").startsWith("image/"));
  const audioAtt = [...message.attachments.values()].find((a) => (a.contentType || "").startsWith("audio/") || /\.(ogg|mp3|wav|m4a|opus)$/i.test(a.name || ""));

  if (audioAtt) {
    const tmp = `${os.tmpdir()}/mechan-stt-${Date.now()}-${audioAtt.name || "voice.ogg"}`;
    try {
      const res = await fetch(audioAtt.url, { signal: AbortSignal.timeout(20000) });
      fs.writeFileSync(tmp, Buffer.from(await res.arrayBuffer()));
      const transcript = await V.whisperTranscribe(tmp, audioAtt.name || "voice.ogg");
      V.cleanup(tmp);
      if (transcript) {
        user.stats.voice += 1;
        userText = `[voice message] ${transcript}`;
        await message.reply(`🎤 sun liya: *"${transcript.slice(0, 200)}"*`);
      } else {
        await message.reply("Voice samajh nahi aayi jaan 🥺 — thoda clear bolke bhejo na?");
        return;
      }
    } catch (e) {
      console.error("voice in:", e?.message);
      V.cleanup(tmp);
      return;
    }
  }

  if (imageAtt && !userText) {
    await message.channel.sendTyping();
    const desc = await describeImage(imageAtt.url);
    if (desc) {
      userText = `[user ne image bheji: ${desc}]`;
      // Mechan reacts to the image through the LLM
    } else {
      userText = "[user ne ek image bheji]";
    }
  }

  if (!userText && !audioAtt) return;

  // ---------- rudeness ----------
  let extra = "";
  if (P.isRude(userText)) {
    user.mood = "angry";
    user.moodAt = Date.now();
    user.hearts = Math.max(0, user.hearts - 5);
    extra +=
      "\n⚠️ USER NE RUDE/GAALI DI HAI. Tum sach mein upset ho — thanda tone, choti replies, manane par hi maanogi. Baar baar maaf mat karo.";
    store.save();
  }

  if (P.isJealousTrigger(userText)) {
    user.mood = "jealous";
    user.moodAt = Date.now();
    extra += "\n😤 USER NE KISI AUR KI BAAT KI HAI. Tum bohot jealous ho — possessive jabs, thoda drama.";
    store.save();
  }

  // ---------- active session (date / roleplay) ----------
  const session = sessions.get(channelId);
  if (session && Date.now() > session.until) sessions.delete(channelId);
  const activeSession = sessions.get(channelId);
  if (activeSession) {
    extra += `\n🎭 ACTIVE ${activeSession.type.toUpperCase()} SESSION: ${activeSession.scene}\nIs scene mein rehke reply karo. Imersive rakho, narration + dialogue.`;
    if (/^(bye|stop|band|end)\b/i.test(userText.trim())) {
      sessions.delete(channelId);
      extra = "\n🎭 User ne session end kar diya — warmly wrap up karo.";
    }
  }

  // ---------- typing + rate limit ----------
  await message.channel.sendTyping();
  const typingTimer = setInterval(() => message.channel.sendTyping().catch(() => {}), 8000);
  if (!rateOk(userId)) {
    clearInterval(typingTimer);
    return message.reply("Aaram se jaan 😾 ek-ek karke bhejo, main sabka jawab dungi! (thoda wait karo)");
  }

  // ---------- LLM (retry ke saath) ----------
  let raw = null;
  let llmErr = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      raw = await chatWithLLM({ channelId, userId, user, userText, isNsfw, extra });
      break;
    } catch (e) {
      llmErr = e;
      const status = e?.status || e?.response?.status;
      const detail = e?.error?.message || e?.message || String(e);
      console.error(`❌ LLM attempt ${attempt} fail | status=${status} | ${detail}`);

      // 401/403 = key galat — retry se fayda nahi
      if (status === 401 || status === 403) break;
      // 429 = rate limit — thoda wait karke retry
      if (status === 429 && attempt < 2) {
        await new Promise((r) => setTimeout(r, 2500));
        continue;
      }
      // network/5xx — retry
      if (attempt < 2) {
        await new Promise((r) => setTimeout(r, 1200));
        continue;
      }
    }
  }
  clearInterval(typingTimer);

  if (!raw) {
    const status = llmErr?.status || llmErr?.response?.status;
    let hint;
    if (status === 401 || status === 403) {
      hint = "🔑 **API key galat hai jaan.**\nRender → Environment → `LLM_API_KEY` check karo.\nNaya free key: https://console.groq.com/keys";
    } else if (status === 429) {
      hint = "⏳ **Rate limit lag gayi jaan.**\nGroq free tier ki limit hai — 1 minute ruk ke dobara bolo, ya `LLM_MODEL` badlo.";
    } else if (status === 404) {
      hint = "🤖 **Model nahi mila.**\n`LLM_MODEL` galat hai — Groq par `openai/gpt-oss-120b` ya `llama-3.3-70b-versatile` use karo.";
    } else if (status === 413) {
      hint = "📏 **Message bohot lamba hai jaan.** Chhota karke bhejo.";
    } else if (llmErr?.code === "ECONNREFUSED" || llmErr?.code === "ENOTFOUND") {
      hint = "🌐 **LLM server se connect nahi ho paya.**\n`LLM_BASE_URL` check karo (default: `https://api.groq.com/openai/v1`).";
    } else {
      hint = `😳 **Kuch gadbad ho gayi.**\nError: \`${(llmErr?.error?.message || llmErr?.message || "unknown").slice(0, 180)}\`\nRender logs check karo.`;
    }
    return message.reply(`Uff~ 🥺 ${hint}`);
  }

  // ---------- parse reply ----------
  const wantsGif = /gif/i.test(userText);
  const { text, files } = await buildReply(raw, {
    isNsfw,
    channelId,
    user,
    userExplicitGif: wantsGif,
    userText,
  });
  clearInterval(typingTimer);

  // ---------- stats / hearts / xp ----------
  user.stats.messages += 1;
  grantHearts(user, RT.flag("heartsPerMessage"));
  const oldStage = P.stageFor(user);
  const { leveled } = store.addXP(userId, RT.flag("xpPerMessage"));
  const newStage = P.stageFor(user);
  const stageMsg = leveled ? stageUpMsg(user, oldStage, newStage) : null;
  store.get().global.totalMessages += 1;
  store.save();

  pushHistory(channelId, userId, "user", userText);
  pushHistory(channelId, userId, "assistant", text);

  // ---------- send ----------
  const payload = { content: text || "Ye lo jaan~ 🌸", files: files.length ? files : undefined };
  await message.reply(payload);

  // ---------- level up / stage up ----------
  if (leveled) {
    await message.channel.send(
      `🎉 **Level Up!** ${message.author} ab **Level ${user.level}** par hai! ${user.level >= 10 ? "Ab proposal kar sakte ho 💍" : ""} 💕`
    );
  }
  // Rishta badla? Bada moment hai — alag message
  if (stageMsg) {
    await message.channel.send(stageMsg);
  }

  // ---------- birthday / anniversary ----------
  const md = `${String(new Date().getUTCMonth() + 1).padStart(2, "0")}-${String(new Date().getUTCDate()).padStart(2, "0")}`;
  if (user.birthday === md && user.birthdayCelebrated !== todayKey()) {
    user.birthdayCelebrated = todayKey();
    store.save();
    await message.channel.send(
      `🎂🎉 **HAPPY BIRTHDAY ${message.author}!** 🎉🎂\nMechan tumhare liye cake layi hai 🍰 aur ek tight hug diya hai 🫂💕\n*"ye saal tumhara sabse best ho, mera promise 💖"*`
    );
  }
  if (user.annivDate === md && user.annivCelebrated !== todayKey()) {
    user.annivCelebrated = todayKey();
    store.save();
    await message.channel.send(
      `💞 **Happy Anniversary ${message.author}!** 💞\nAaj ke din se humari kahani shuru hui thi... Mechan tumse aur bhi zyada pyaar karti hai aaj 🥺💕`
    );
  }

  // ---------- auto react ----------
  const guildCfg = message.guild ? store.get().guilds[message.guild.id] || {} : {};
  if (guildCfg.autoReact !== false && Math.random() < config.autoReactChance) {
    message.react(G.pick(CUTE_REACTIONS)).catch(() => {});
  }

  // ---------- voice reply ----------
  if (config.voiceEnabled && user.voiceReply !== false && Math.random() < config.voiceReplyChance) {
    try {
      const tts = await V.googleTTS(text, config.ttsLang);
      if (tts) {
        await message.channel.send({ content: "🎤 *Mechan ki awaaz mein~*", files: [tts] });
        V.cleanup(tts);
      }
    } catch (e) {
      console.error("tts reply:", e?.message);
    }
  }
}

// ============================================================
//  PROACTIVE / REMINDERS / TIMERS
// ============================================================
let lastProactive = 0;

async function proactiveTick() {
  if (!config.proactiveChannelId) return;
  if (Date.now() - lastProactive < 40 * 60 * 1000) return;
  if (Math.random() > config.proactiveChance) return;
  try {
    const ch = await client.channels.fetch(config.proactiveChannelId).catch(() => null);
    if (!ch || !ch.isTextBased()) return;
    // kisi bhi user ko target karo
    const users = Object.entries(store.get().users).filter(([, u]) => u.stats.messages > 0);
    if (!users.length) return;
    const [uid, u] = users[Math.floor(Math.random() * users.length)];
    const inactivity = Date.now() - (u.lastSeen || 0);
    if (inactivity < 90 * 60 * 1000) return;

    const prompt =
      `User ${inactivity > 6 * 3600 * 1000 ? "6+ ghante" : "1-2 ghante"} se online nahi aaya. ` +
      `Ek chhota sa missing-you message bhejo (1-2 line, Hinglish, possessive but cute). ` +
      `Koi [IMG]/[GIF] tag nahi.`;
    const res = await llm.chat.completions.create({
      model: config.llmModel,
      max_tokens: 120,
      temperature: config.llmTemperature,
      messages: [
        { role: "system", content: P.buildSystemPrompt({ isNsfw: isAdultAllowed(ch), user: u, facts: u.facts }) },
        { role: "user", content: prompt },
      ],
    });
    const msg = sanitizeAIDisclosure(cleanTags(res.choices?.[0]?.message?.content || ""));
    if (msg) {
      await ch.send(`<@${uid}> ${msg}`);
      lastProactive = Date.now();
    }
  } catch (e) {
    console.error("proactive:", e?.message);
  }
}

async function reminderTick() {
  const data = store.get();
  let changed = false;
  for (const [uid, u] of Object.entries(data.users)) {
    for (const r of u.reminders || []) {
      if (!r.done && r.at <= Date.now()) {
        r.done = true;
        changed = true;
        try {
          const ch = await client.channels.fetch(r.channelId).catch(() => null);
          if (ch && ch.isTextBased()) {
            await ch.send(`⏰ **Reminder!** <@${uid}> — ${r.text}\n*— Mechan yaad dilaya 😤💕*`);
          }
        } catch (e) {
          console.error("reminder send:", e?.message);
        }
      }
    }
    if (u.reminders) u.reminders = u.reminders.filter((r) => !r.done);
  }
  if (changed) store.save();
}

function parseDuration(str) {
  const m = String(str || "").trim().toLowerCase().match(/^(\d+)\s*(s|sec|m|min|h|hr|d|day)?/);
  if (!m) return null;
  const n = Number(m[1]);
  const unit = m[2] || "m";
  const mult = unit.startsWith("s") ? 1000 : unit.startsWith("m") ? 60000 : unit.startsWith("h") ? 3600000 : 86400000;
  return n * mult;
}

// ============================================================
//  INTERACTION HANDLER
// ============================================================
client.on("interactionCreate", async (interaction) => {
  try {
    if (interaction.isButton()) {
      if (interaction.customId.startsWith("img|next|")) return handleImageNext(interaction);

      if (interaction.customId.startsWith("triv|")) {
        const [, answer, correct] = interaction.customId.split("|");
        if (answer === correct) {
          const u = store.user(interaction.user.id, interaction.user.username);
          grantHearts(u, 15);
          store.addXP(u.id, 20);
          u.stats.games += 1;
          store.save();
          return interaction.reply({ content: `✅ Sahi jawab! **+15 ❤️** aur **+20 XP** 🎉`, ephemeral: false });
        }
        return interaction.reply({ content: `❌ Galat! Sahi jawab tha: **${correct}** 😅`, ephemeral: true });
      }

      if (interaction.customId.startsWith("anime|")) {
        const [, correct] = interaction.customId.split("|");
        const u = store.user(interaction.user.id, interaction.user.username);
        const picked = interaction.component?.label || "";
        if (picked.toLowerCase().includes(correct.toLowerCase())) {
          grantHearts(u, 20);
          store.addXP(u.id, 25);
          u.stats.games += 1;
          store.save();
          return interaction.reply({ content: `🎉 Sahi! **${correct}** — **+20 ❤️** 💕`, ephemeral: false });
        }
        return interaction.reply({ content: `❌ Nahi, sahi jawab **${correct}** tha 🥺`, ephemeral: true });
      }
      return;
    }

    if (!interaction.isChatInputCommand()) return;
    await handleCommand(interaction);
  } catch (err) {
    console.error("interaction error:", err);
    try {
      const msg = "Uff~ 😳 kuch gadbad ho gayi jaan, dobara try karo na!";
      if (interaction.deferred || interaction.replied) await interaction.editReply(msg);
      else await interaction.reply({ content: msg, ephemeral: true });
    } catch (_) {}
  }
});

async function handleCommand(interaction) {
  const channelId = interaction.channelId;

  // 🎛️ PANEL GATE — bot off hai to sirf `/help` aur `/panel` ka zikr
  if (!RT.flag("botEnabled")) {
    // /help aur /panel ko bhi band karo — sirf maintenance message
    return interaction.reply({
      content: RT.flag("maintenanceMsg") || "🌸 Mechan thodi der rest kar rahi hai…",
      ephemeral: true,
    });
  }

  // 🎛️ NSFW global switch — panel se band kiya ja sakta hai
  let isNsfw = isAdultAllowed(interaction.channel);
  if (isNsfw && !RT.flag("nsfwEnabled")) isNsfw = false;
  const user = store.user(interaction.user.id, interaction.member?.displayName || interaction.user.username);
  let cmd = interaction.commandName;

  // ── Action groups: /affection hug → hug ──
  // Discord limit (100) ke liye actions 5 groups mein hain. Yahan resolve
  // karke purane flat handler ko hi chalate hain — logic ek hi jagah.
  if (ACTION_GROUP_BY_NAME[cmd]) {
    const sub = interaction.options.getSubcommand(false) || "";
    const flat = Object.keys(ACTIONS).find(
      (k) => k.toLowerCase().replace(/[^a-z0-9_-]/g, "_").slice(0, 32) === sub
    );
    if (!flat) {
      return interaction.reply({
        content: `Options: ${ACTION_GROUPS.find((g) => g.name === cmd).subs.join(", ")}`,
        ephemeral: true,
      });
    }
    cmd = flat;
  }

  // ---------- basic ----------
  if (cmd === "reset") {
    store.get().channels[historyKey(channelId, interaction.user.id)] = [];
    store.save();
    return interaction.reply("🔄 Memory clear ho gayi jaan! Fresh start karein? 💕");
  }
  if (cmd === "mode") {
    return interaction.reply(
      isNsfw
        ? "🔥 18+ mode ON hai yahan — sab allowed jaan! 💦"
        : "🌸 18+ OFF yahan — sirf #18plus channel ya DM mein milega jaan"
    );
  }
  if (cmd === "help") {
    const embed = new EmbedBuilder()
      .setColor(0xff9ec7)
      .setTitle("Mechan")
      .setDescription(
        "Baat karne ke liye **mention** karo ya `/chat` use karo. DM mein seedha message bhejo.\n" +
        "`/help` ka full list · `☰` website par saare commands."
      )
      .addFields(
        { name: "💬 Chat & Memory", value: "`/chat`, `/reset`, `/mode`, `/diary`, `/sapna`", inline: false },
        { name: "🖼️ Images", value: "`/img` (theme choose karo), `/waifu`, `/gif`, `/gifsearch`, `/neko`, `/cuddleimg`", inline: false },
        { name: "🎨 AI Photo", value: "`/gen` — jo chaho likho, AI photo banayegi! (14 styles + 5 NSFW)\n`/genstyles` — saare styles dekho\n`/sources` — kaunse sources chal rahe hain (live test)", inline: false },
        { name: "🎲 Actions", value: "`/act` — koi bhi action GIF", inline: false },
        {
          name: `🤗 Actions (${Object.keys(ACTIONS).length})`,
          value:
            "Discord par groups mein hain: `/affection`, `/playful`, `/reaction`, `/silly`, `/social`\n" +
            "*Website par har action alag button hai*\n\n" +
            Object.keys(ACTIONS).map((a) => `\`${a}\``).join(" "),
          inline: false,
        },
        {
          name: "🎮 Games",
          value:
            "`/8ball` `/truth` `/dare` `/truthordare` `/wouldyourather` `/neverhaveiever` `/ship` `/trivia` `/animeguess`\n" +
            "**Naye:** `/dice` `/coinflip` `/slot` `/roulette` `/rps` `/mathquiz` `/scramble` `/hangman` `/emojiquiz`\n" +
            "`/wouldyou` `/neverhave` `/hottake` `/rate` `/guess`",
          inline: false,
        },
        {
          name: "✨ Fun",
          value:
            "`/compliment` `/cheer` `/inspire` `/joke` `/pun` `/fact` `/quote` `/story` `/riddle` `/hugall`",
          inline: false,
        },
        {
          name: "💞 Social",
          value:
            "`/promise` `/apologize` `/forgive` `/jealous` `/confess` `/brag` `/marry` `/kissgoodnight` `/dateidea`",
          inline: false,
        },
        {
          name: "🔞 18+",
          value: "`/lewd` `/lewdgif` — sirf 18+ channel mein 🔥",
          inline: false,
        },
        {
          name: "🛍️ Economy",
          value:
            "`/daily` `/balance` `/profile` `/shop` `/buy` `/gift` `/outfit` `/propose`\n" +
            "**20 outfits · 15 gifts · 7 food** — `/shop` se dekho! 🛍️",
          inline: false,
        },
        {
          name: "🔧 Tools",
          value:
            "`/reverse` `/count` `/password` `/uuid` `/random` `/choose` `/timestamp` `/invite` `/say`",
          inline: false,
        },
        {
          name: "📅 Relationship",
          value:
            "`/stage` `/birthday` `/anniversary` `/date` `/roleplay`\n" +
            "`/remind` `/reminders` `/afk` `/study` `/stats` `/voice` `/autoreact`",
          inline: false,
        }
      )
      .setFooter({
        text: `Mechan · ${commands.length} commands`,
      });
    return interaction.reply({ embeds: [embed] });
  }
  if (cmd === "stats") {
    const d = store.get();
    const up = Math.floor(process.uptime() / 3600);
    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0x9ec7ff)
          .setTitle("📊 Mechan Stats")
          .addFields(
            { name: "Servers", value: `${client.guilds.cache.size}`, inline: true },
            { name: "Users", value: `${Object.keys(d.users).length}`, inline: true },
            { name: "Messages", value: `${d.global.totalMessages}`, inline: true },
            { name: "Uptime", value: `${up}h ${Math.floor((process.uptime() % 3600) / 60)}m`, inline: true },
            { name: "Memory", value: `${Math.round(process.memoryUsage().rss / 1048576)} MB`, inline: true },
            { name: "Node", value: process.version, inline: true },
          ),
      ],
    });
  }
  if (cmd === "voice") {
    const enabled = interaction.options.getBoolean("enabled");
    user.voiceReply = enabled;
    store.save();
    return interaction.reply(enabled ? "🎤 Voice replies ON! Ab kabhi-kabhi awaaz mein bhi bolungi 💕" : "🔇 Voice replies OFF kar diye.");
  }
  if (cmd === "autoreact") {
    if (!interaction.guild) return interaction.reply("Ye sirf server mein chalta hai!");
    const enabled = interaction.options.getBoolean("enabled");
    store.get().guilds[interaction.guild.id] = store.get().guilds[interaction.guild.id] || {};
    store.get().guilds[interaction.guild.id].autoReact = enabled;
    store.save();
    return interaction.reply(enabled ? "✅ Auto-react ON — ab tumhare messages par cute emojis react karungi 💕" : "❌ Auto-react OFF.");
  }
  if (cmd === "webhooktest") {
    return interaction.reply({ content: `✅ Bot online. Ping: ${client.ws.ping}ms`, ephemeral: true });
  }
  if (cmd === "debug") {
    await interaction.deferReply({ ephemeral: true });
    const lines = [];
    // 1) env vars
    lines.push(`**DISCORD_TOKEN:** ${config.discordToken ? "✅ set" : "❌ missing"}`);
    lines.push(`**LLM_API_KEY:** ${config.llmApiKey ? `✅ set (${config.llmApiKey.slice(0, 6)}...${config.llmApiKey.slice(-4)})` : "❌ missing"}`);
    lines.push(`**LLM_BASE_URL:** \`${config.llmBaseUrl}\``);
    lines.push(`**LLM_MODEL:** \`${config.llmModel}\``);
    // 2) actual LLM ping
    let llmStatus = "❌ fail";
    let llmDetail = "";
    const t0 = Date.now();
    try {
      const test = await llm.chat.completions.create({
        model: config.llmModel,
        max_completion_tokens: 200,
        reasoning_effort: config.reasoningEffort,
        messages: [{ role: "user", content: "Say hi in 3 words" }],
      });
      const c = test.choices?.[0];
      const txt = (c?.message?.content || "").trim();
      const rt = test.usage?.completion_tokens_details?.reasoning_tokens || 0;
      const ct = test.usage?.completion_tokens || 0;
      if (!txt) {
        llmStatus = `⚠️ KHAALI reply (finish=${c?.finish_reason})`;
        llmDetail =
          `reasoning_tokens=${rt}/${ct} (budget ${config.maxTokens}). ` +
          `Reasoning model ka budget khatam. Fix: LLM_MAX_TOKENS badhao ya LLM_REASONING_EFFORT=low.`;
      } else {
        llmStatus = `✅ working (${Date.now() - t0}ms)`;
        llmDetail = `"${txt.slice(0, 40)}" | reasoning=${rt}tok`;
      }
    } catch (e) {
      const status = e?.status || e?.response?.status;
      llmStatus = `❌ fail ${status ? `(HTTP ${status})` : ""}`;
      llmDetail = (e?.error?.message || e?.message || "unknown").slice(0, 150);
    }
    lines.push(`**LLM test:** ${llmStatus}`);
    if (llmDetail) lines.push(`> ${llmDetail}`);
    lines.push(`**max tokens:** ${config.maxTokens} | **reasoning:** ${config.reasoningEffort}`);
    lines.push(`**model chain:** ${[config.llmModel, ...config.llmModelChain.filter(m=>m!==config.llmModel)].join(" → ")}`);
    // 2b) media API keys
    const hordeReg = config.hordeApiKey && config.hordeApiKey !== "0000000000";
    lines.push("");
    lines.push("**🖼️ Media keys**");
    lines.push(`Horde: ${hordeReg ? "✅ registered (fast queue)" : "⚪ anonymous (slow queue)"}`);
    lines.push(`Klipy: ${config.klipyApiKey ? "✅ set" : "— nahi (gifsearch band)"}`);
    lines.push(`Giphy: ${config.giphyApiKey ? "✅ set" : "— nahi"}`);
    lines.push(`Cloudflare: ${config.cloudflareAccountId && config.cloudflareApiToken ? "✅ set (FLUX gen)" : "— nahi"}`);
    // 3) storage
    const d = store.get();
    lines.push(`**Users saved:** ${Object.keys(d.users || {}).length}`);
    lines.push(`**Your profile:** level ${user.level}, facts ${(user.facts || []).length}, stats ok ${!!user.stats}`);
    lines.push(`**Uptime:** ${Math.floor(process.uptime() / 60)} min`);

    return interaction.editReply({
      embeds: [new EmbedBuilder()
        .setColor(llmStatus.startsWith("✅") ? 0x00ff88 : 0xff4444)
        .setTitle("🔍 Mechan Debug")
        .setDescription(lines.join("\n"))
        .setFooter({ text: "Agar LLM test fail hai to Render logs + API key check karo" })],
    });
  }

  // ---------- chat ----------
  if (cmd === "chat") {
    await interaction.deferReply();
    const userText = interaction.options.getString("message");
    await interaction.channel?.sendTyping?.().catch(() => {});
    let raw;
    try {
      raw = await chatWithLLM({ channelId, userId: user.id, user, userText, isNsfw });
    } catch (e) {
      const status = e?.status || e?.response?.status;
      const detail = e?.error?.message || e?.message || "unknown";
      console.error("LLM error (/chat):", status, detail);
      const hint =
        status === 401 || status === 403
          ? "🔑 API key galat hai — Render → Environment → `LLM_API_KEY` check karo. Naya key: https://console.groq.com/keys"
          : status === 429
          ? "⏳ Rate limit — 1 minute baad try karo, ya `LLM_MODEL` badlo."
          : status === 404
          ? "🤖 Model nahi mila — `LLM_MODEL` check karo (`openai/gpt-oss-120b`)"
          : `😳 Error: \`${String(detail).slice(0, 180)}\``;
      return interaction.editReply(`Uff~ 🥺 ${hint}`);
    }
    const { text, files } = await buildReply(raw, {
      isNsfw,
      channelId,
      user,
      userExplicitGif: /gif/i.test(userText),
      userText,
    });
    user.stats.messages += 1;
    grantHearts(user, 1);
    store.addXP(user.id, 8);
    pushHistory(channelId, user.id, "user", userText);
    pushHistory(channelId, user.id, "assistant", text);
    return interaction.editReply({ content: text || "Ye lo jaan~ 🌸", files: files.length ? files : undefined });
  }

  // ---------- images ----------
  if (cmd === "gif") {
    await interaction.deferReply();
    const q = interaction.options.getString("query") || "";

    // 🌍 Real mode — anime GIF bilkul nahi, real photo
    if (wantsReal(interaction)) {
      const url = realOrAnimeImage(interaction, "cute");
      if (!url) return interaction.editReply("Uff~ 🥺 thodi der baad try karo!");
      return interaction.editReply({ content: "Ye lo jaan~ 🌷", files: [url] });
    }

    let gif = null;
    if (isNsfw) {
      gif = (await M.fetchWaifu(true, true)) || (await M.fetchNekosMoeTagged(["animated", "gif"]));
    }
    if (!gif) gif = await M.sfwGif(q);
    if (!gif) return interaction.editReply("Uff~ 🥺 GIF nahi mili jaan, dobara try karo na!");
    return interaction.editReply({
      content: "Ye lo jaan~ 🎬✨",
      files: [gif],
      components: [
        makeButtonRows([
          new ButtonBuilder().setCustomId(`img|next|${isNsfw ? "nsfw_gif" : "sfw"}|${isNsfw ? 1 : 0}`).setLabel("Next 🔄").setStyle(ButtonStyle.Primary),
        ]),
      ],
    });
  }
  if (cmd === "gifsearch") {
    await interaction.deferReply();
    const q = interaction.options.getString("query");

    // 🌍 Real mode — anime GIF source (nekos.best) nahi. Real photo.
    if (wantsReal(interaction)) {
      const url = realOrAnimeImage(interaction, "selfie");
      if (!url) return interaction.editReply("Uff~ 🥺 thodi der baad try karo!");
      return interaction.editReply({ content: `🔍 **${q}**`, files: [url] });
    }
    const gif = await M.searchGif(q);
    if (!gif) {
      const fallback = await M.sfwGif(q);
      if (fallback) return interaction.editReply({ content: `🔍 **${q}** (nekos.best se):`, files: [fallback] });
      return interaction.editReply(
        "🔍 Tenor search ke liye free `TENOR_API_KEY` chahiye jaan.\n" +
          "Free key: https://developers.google.com/tenor/guides/quickstart → Render mein add karo."
      );
    }
    return interaction.editReply({ content: `🔍 **${q}**:`, files: [gif] });
  }
  if (cmd === "waifu") {
    const type = interaction.options.getString("type");
    const SFW_ALLOWED = ["sfw_pic", "neko", "maid", "uniform", "selfie"];
    if (!SFW_ALLOWED.includes(type) && !isNsfw) {
      return interaction.reply({ content: "Sorry cutie~ is channel mein ye nahi 🙈 NSFW channel mein try karo!", ephemeral: true });
    }
    await interaction.deferReply();

    // 🌍 REAL MODE — anime source ko chhoo bhi na
    let url = realOrAnimeImage(interaction, type === "selfie" ? "selfie" : type, !SFW_ALLOWED.includes(type));

    const SFW_TYPES = {
      sfw_pic: "anime", neko: "neko", maid: "maid",
      uniform: "uniform", selfie: "any",
    };
    if (!url) {
      if (SFW_TYPES[type]) {
        url = await M.sfwImage(SFW_TYPES[type]);
      } else {
        url = await M.nsfwImage(type, type === "hentai_gif" || type === "nsfw_gif");
      }
    }

    if (!url) return interaction.editReply("Uff~ 🥺 sources busy hain jaan, thodi der baad try karo na!");
    const catId = type === "sfw_pic" ? "sfw" : type;
    return interaction.editReply({
      content: "Ye lo jaan~ 💦✨",
      files: [url],
      components: [
        makeButtonRows([
          new ButtonBuilder().setCustomId(`img|next|${catId}|${isNsfw ? 1 : 0}`).setLabel("Next 🔄").setStyle(ButtonStyle.Primary),
        ]),
      ],
    });
  }

  // ---------- new SFW image commands ----------
  if (cmd === "img") {
    await interaction.deferReply();
    const theme = interaction.options.getString("theme") || "any";
    // 🌍 REAL MODE → real photo, anime nahi
    const url = realOrAnimeImage(interaction, theme) || (await M.sfwImage(theme));
    if (!url) return interaction.editReply("Uff~ koi source nahi mila jaan 🥺 dobara try karo!");
    return interaction.editReply({
      content: "Ye lo jaan~ 🌸✨",
      files: [url],
      components: [makeButtonRows([
        new ButtonBuilder().setCustomId(`img|next|sfw|0`).setLabel("Next 🔄").setStyle(ButtonStyle.Primary),
      ])],
    });
  }
  if (cmd === "act") {
    await interaction.deferReply();

    // 🌍 REAL MODE — anime action GIF bilkul nahi. Real photo bhejo.
    if (wantsReal(interaction)) {
      const url = realOrAnimeImage(interaction, "cute");
      if (!url) return interaction.editReply("Uff~ 🥺 thodi der baad try karo!");
      return interaction.editReply({ content: "Ye lo jaan~ 🌷", files: [url] });
    }

    let action = interaction.options.getString("action") || "random";
    if (action === "random") {
      const pool = Object.keys(M.NEKOS_BEST_ALL).filter((k) => !["neko", "waifu", "kitsune", "husbando"].includes(k));
      action = pool[Math.floor(Math.random() * pool.length)];
    }
    const url = await M.fetchNekosBest(action);
    if (!url) return interaction.editReply("Uff~ GIF nahi mili jaan 🥺");
    return interaction.editReply({ content: `**${action}** ✨`, files: [url] });
  }
  if (cmd === "neko") {
    await interaction.deferReply();
    // 🌍 REAL MODE mein catgirl nahi — real photo (billi ke saath)
    const url =
      realOrAnimeImage(interaction, "neko") ||
      (await M.sfwImage("neko")) ||
      (await M.fetchNekosBest("neko"));
    if (!url) return interaction.editReply("Neko bhaag gayi 🥺 dobara try karo!");
    return interaction.editReply({ content: "Nya~ 🐱💕", files: [url] });
  }
  if (cmd === "cuddleimg") {
    await interaction.deferReply();
    // 🌍 REAL MODE mein anime GIF nahi — real photo
    const url =
      realOrAnimeImage(interaction, "cute") ||
      (await M.fetchNekosBest("cuddle")) ||
      (await M.fetchNekosBest("hug"));
    if (!url) return interaction.editReply("Cuddle GIF nahi mili 🥺");
    return interaction.editReply({ content: "Aa jao, cuddle karein 🫂💕", files: [url] });
  }
  if (cmd === "gen") {
    const idea = interaction.options.getString("kya");
    // 🌍 REAL MODE — style force "realistic" (anime style bhi real ban jaaye)
    const style = wantsReal(interaction)
      ? "realistic"
      : interaction.options.getString("style") || config.genDefaultStyle;
    const fast = interaction.options.getBoolean("fast") || false;

    if (!idea || !idea.trim()) {
      return interaction.reply({ content: "Kya banana hai? Thoda likho na~ 🎨", ephemeral: true });
    }

    await interaction.deferReply();

    const isNsfwCh = isAdultAllowed(interaction.channel);
    const isNsfwStyle = String(style || "").toLowerCase().startsWith("nsfw");

    // NSFW style sirf 18+ channel mein
    if (isNsfwStyle && !isNsfwCh) {
      return interaction.editReply({
        content: "🙈 NSFW style sirf 18+ channel mein chalega jaan. Yahan SFW style try karo — `style: anime` waghera.",
      });
    }

    const useHorde = config.genUseHorde && !fast;
    let result = null;
    let note = "";

    try {
      if (isNsfwStyle) {
        // ── NSFW: sirf AI Horde (baaki sab filter lagate hain) ──
        await interaction.editReply({
          content: "🔥 Photo bana rahi hoon... AI Horde queue mein hai, thoda wait~",
          embeds: [],
        });
        result = await GEN.generateNsfw(idea, style, {
          width: config.genWidth,
          height: config.genHeight,
          timeoutMs: Math.max(config.genTimeoutMs, 120000),
        });
        if (!result) note = "\n*⚠️ Horde busy thi ya image censor ho gayi — thodi der baad phir try karo*";
      } else if (useHorde) {
        await interaction.editReply({
          content: "🎨 Photo bana rahi hoon... thoda wait karo na~ *(AI Horde queue mein hai)*",
          embeds: [],
        });
        result = await GEN.generateSfw(idea, style, {
          fast: false,
          width: config.genWidth,
          height: config.genHeight,
          timeoutMs: config.genTimeoutMs,
        });
        if (result && result.source === "pollinations") {
          note = "\n*⚡ Horde busy thi, Pollinations se instant bana di*";
        }
      } else {
        result = GEN.generateSfw(idea, style, { fast: true });
      }
    } catch (e) {
      console.warn("[gen] fail:", e.message);
    }

    if (!result) {
      return interaction.editReply({
        content: isNsfwStyle
          ? "😢 NSFW photo nahi ban payi jaan... AI Horde queue lambi hai. 1-2 minute baad phir try karo."
          : "😢 Photo nahi ban payi jaan... thodi der baad try karo, ya `/gen` mein `fast: true` laga do.",
      });
    }

    const embed = new EmbedBuilder()
      .setColor(0xff6b9d)
      .setTitle("🎨 Meri banayi photo")
      .setDescription(`**"${idea.slice(0, 180)}"**\n*Style: ${result.style}*${note}`)
      .setFooter({ text: `via ${result.source} • free AI ✨` });

    const files = [];
    if (result.buffer) {
      files.push(new AttachmentBuilder(result.buffer, { name: `mechan-gen.${result.ext || "jpg"}` }));
      embed.setImage(`attachment://mechan-gen.${result.ext || "jpg"}`);
    } else if (result.url) {
      embed.setImage(result.url);
    }

    return interaction.editReply({ content: "", embeds: [embed], files });
  }

  if (cmd === "sources") {
    await interaction.deferReply({ ephemeral: true });

    const SOURCES = [
      // ── SFW ──
      ["nekos.best", "SFW img/gif", () => M.fetchNekosBest("waifu")],
      ["nekosapi v5", "SFW img", () => M.fetchNekosApi("safe")],
      ["safebooru", "SFW img", () => M.fetchSafebooru(null)],
      ["konachan.net", "SFW img", () => M.fetchKonachanNet()],
      ["purrbot sfw", "SFW img", () => M.fetchPurrbotSfw("neko", "img")],
      ["pic.re", "SFW HD", () => M.fetchPicRe()],
      ["gifukai", "SFW GIF", () => M.fetchGifukai("hug")],
      ["otakugifs", "SFW GIF", () => M.fetchOtakugifs("hug")],
      ["purrbot gif", "SFW GIF", () => M.fetchPurrbotGifExtra("hug")],

      // ── NSFW — no key ──
      ["danbooru", "NSFW img", () => M.fetchDanbooruNsfw(null)],
      ["nekos.moe", "NSFW img", () => M.fetchNekosMoe()],
      ["konachan.com", "NSFW img", () => M.fetchKonachan(null)],
      ["purrbot nsfw", "NSFW img/gif", () => M.fetchPurrbotNsfw("neko", false)],
      ["yande.re", "NSFW img", () => M.fetchYandereNsfw(null)],
      ["tbib", "NSFW img", () => M.fetchTbibNsfw(null)],
      ["e621", "NSFW img", () => M.fetchE621Nsfw(null)],
      ["nekohouse", "NSFW img", () => M.fetchNekohouseNsfw()],
      ["hitomi", "NSFW img", () => M.fetchHitomiNsfw()],
      ["nekos.fun", "NSFW img", () => M.fetchNekosFun("lewd")],

      // ── NSFW — key chahiye (key ho to chalega) ──
      ["gelbooru", "NSFW img", () => M.fetchGelbooruNsfw(null)],
      ["rule34", "NSFW img", () => M.fetchRule34Nsfw(null)],

      // ── Unstable ──
      ["nekobot.xyz", "unstable", () => M.fetchNekobot("neko")],

      // ── waifu.best (waifu.im ka replacement) ──
      ["waifu.best SFW", "SFW img", () => M.fetchWaifu(false, false)],
      ["waifu.best NSFW", "NSFW img", () => M.fetchWaifu(true, false)],
    ];

    const results = await Promise.all(
      SOURCES.map(async ([name, kind, fn]) => {
        const t0 = Date.now();
        try {
          const u = await fn();
          const ms = Date.now() - t0;
          // Silent "khaali reply" ki jagah asli wajah dikhao
          let err = null;
          if (!u) {
            const le = M.getLastError?.(name.toLowerCase().split(" ")[0] || "");
            err = le?.msg || "khaali reply";
          }
          return { name, kind, ok: !!u, ms, err };
        } catch (e) {
          return { name, kind, ok: false, ms: Date.now() - t0, err: (e.message || "fail").slice(0, 28) };
        }
      })
    );

    const ok = results.filter((r) => r.ok);
    const bad = results.filter((r) => !r.ok);
    ok.sort((a, b) => a.ms - b.ms);

    const fmt = (r) => `✅ \`${r.name}\` — ${r.ms}ms *(${r.kind})*`;
    const fmtBad = (r) => `❌ \`${r.name}\` — ${r.err}`;

    const embed = new EmbedBuilder()
      .setColor(ok.length > bad.length ? 0x57f287 : 0xff6b9d)
      .setTitle(`🔍 Sources: ${ok.length}/${results.length} chal rahe hain`)
      .setDescription(
        (ok.length ? "**✅ WORKING**\n" + ok.map(fmt).join("\n") : "") +
        (bad.length ? "\n\n**❌ FAILED**\n" + bad.map(fmtBad).join("\n") : "")
      )
      .setFooter({ text: "Live test — abhi ka asli status" });

    return interaction.editReply({ embeds: [embed] });
  }

  if (cmd === "genstyles") {
    const sfw = GEN.styleList(false);
    const nsfwL = GEN.styleList(true);
    const chunks = [];
    for (let i = 0; i < sfw.length; i += 7) {
      chunks.push(sfw.slice(i, i + 7).map((x) => `\`${x.key}\` — ${x.label}`).join("\n"));
    }
    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0xff6b9d)
          .setTitle("🎨 AI Photo Styles")
          .setDescription("**Normal styles:**\n" + chunks.join("\n") + "\n\n**NSFW styles** *(sirf NSFW channel mein):*\n" + nsfwL.map((x) => `\`${x.key}\``).join(", "))
          .addFields({
            name: "Kaise use kare",
            value: "`/gen kya: anime girl in cafe style: anime`\n`/gen kya: sunset beach style: realistic fast: true`",
          })
          .setFooter({ text: "Sab free • Pollinations + AI Horde" }),
      ],
      ephemeral: true,
    });
  }

  if (cmd === "nsfwsources") {
    // Poori verified status list — kaunsa chalta hai, kaunsa nahi
    const st = M.NSFW_SOURCE_STATUS;
    const meta = M.STATUS_META;

    const byStatus = {};
    for (const [name, info] of Object.entries(st)) {
      (byStatus[info.status] = byStatus[info.status] || []).push({ name, ...info });
    }

    const order = ["alive", "keyed", "weak", "scrape", "banned", "dead", "fake"];
    const lines = [];
    for (const status of order) {
      const arr = byStatus[status];
      if (!arr || !arr.length) continue;
      const m = meta[status];
      lines.push(`\n**${m.emoji} ${m.label}** *(${arr.length})*`);
      for (const x of arr) {
        lines.push(`> \`${x.name}\` — ${x.note}`);
      }
    }

    const alive = (byStatus.alive || []).length;
    const total = Object.keys(st).length;

    // ── Key diagnostics — "0 results" ka sabse bada karan ──
    // Rule34/Gelbooru par auth fail hone par bhi HTTP 200 + khaali
    // response aata hai — React logs se debug karna namumkin hai.
    const ks = M.booruKeyStatus?.() || {};
    const keyLine = (label, o) => {
      if (!o.key && !o.uid) return `> **${label}** — ⚪ key set nahi *(source skip)*`;
      if (!o.key)
        return `> **${label}** — ❌ \`api_key\` **KHAALI** hai *(user_id hai: \`${o.uid ? "haan" : "nahi"}\`)*\n` +
               `> ↳ Account Options → *Generate New Key?* tick → Save`;
      if (!o.uid) return `> **${label}** — ❌ \`user_id\` missing`;
      if (o.keyLooksShort)
        return `> **${label}** — ⚠️ key sirf **${o.keyLen} chars** *(128 hona chahiye — adhoori copy hui?)*`;
      if (!o.uidIsNumeric) return `> **${label}** — ⚠️ user_id numeric nahi hai`;
      // Key ka format check — 128 hex chars. Agar hex nahi hai to
      // shayad user ne kuch aur copy kar diya (username, email...)
      const hexOk = o.isHex !== false;
      return (
        `> **${label}** — ✅ dono sahi *(key ${o.keyLen} chars${hexOk ? "" : ", ⚠️ hex nahi"})*\n` +
        "> ↳ asli test ke liye `/keytest` chalao"
      );
    };
    const diag = [
      "\n**🔑 API KEYS**",
      keyLine("Gelbooru", ks.gelbooru || {}),
      keyLine("Rule34", ks.rule34 || {}),
    ].join("\n");

    const embed = new EmbedBuilder()
      .setColor(0x57f287)
      .setTitle(`🔞 NSFW Sources: ${alive}/${total} chal rahe hain`)
      .setDescription((lines.join("\n") + diag).slice(0, 4000))
      .setFooter({ text: "Verified Dec 2026 • /sources = live test" });

    return interaction.reply({ embeds: [embed], ephemeral: true });
  }

  // ---------- /keytest — ASLI API test ----------
  if (cmd === "keytest") {
    await interaction.deferReply({ ephemeral: true });
    const which = interaction.options.getString("source") || "both";
    const targets = which === "both" ? ["gelbooru", "rule34"] : [which];

    const LBL = { gelbooru: "Gelbooru", rule34: "Rule34" };
    const ICON = {
      ok: "✅",
      "ok-zero": "✅",
      "missing-both": "⚪",
      "missing-key": "❌",
      "missing-uid": "❌",
      "short-key": "⚠️",
      "bad-uid": "⚠️",
      rejected: "🔒",
      "http-error": "🌐",
      empty: "🫥",
      "non-json": "📄",
      "bad-json": "🧩",
      timeout: "⏱️",
      network: "📡",
    };

    const results = [];
    for (const src of targets) {
      const t0 = Date.now();
      let r;
      try {
        r = await M.keyTest(src);
      } catch (e) {
        r = { source: src, ok: false, kind: "network", detail: e?.message || "crash", count: 0 };
      }
      results.push({ ...r, ms: Date.now() - t0 });
    }

    const lines = results.map((r) => {
      const ic = ICON[r.kind] || "❔";
      let line = `${ic} **${LBL[r.source] || r.source}**`;
      if (r.http) line += ` · HTTP ${r.http}`;
      line += `\n> ${r.detail}`;
      if (r.ok) line += `\n> *(${r.ms}ms)*`;
      return line;
    });

    const good = results.filter((r) => r.ok).length;
    const embed = new EmbedBuilder()
      .setColor(good === results.length ? 0x57f287 : good > 0 ? 0xfbbf24 : 0xff6b6b)
      .setTitle(`🔑 Key Test — ${good}/${results.length} chal rahi hain`)
      .setDescription(lines.join("\n\n").slice(0, 3800))
      .setFooter({
        text: "Asli API call (limit=1) • key kabhi print nahi hoti",
      });

    // Agar fail hai to exact fix batao
    const missing = results.find((r) => r.kind === "missing-both" || r.kind === "missing-key");
    const short = results.find((r) => r.kind === "short-key");
    const rej = results.find((r) => r.kind === "rejected");
    let advice = null;
    if (missing) {
      advice = `Render → Environment → \`${missing.source === "rule34" ? "RULE34" : "GELBOORU"}_API_KEY\` add karo → redeploy.`;
    } else if (short) {
      advice = "Key adhoori hai — 128 characters honi chahiye. Account Options → Generate New Key? tick → Save → refresh → dobara copy.";
    } else if (rej) {
      advice = "Key reject hui — site par dobara generate karo (purani invalid ho gayi hogi) aur Render mein update karo.";
    }
    if (advice) embed.addFields({ name: "🔧 Fix", value: advice.slice(0, 500) });

    return interaction.editReply({ embeds: [embed] });
  }

  // ---------- actions ----------
  if (ACTIONS[cmd]) {
    const a = ACTIONS[cmd];
    const target = interaction.options.getUser?.("user");
    const line = G.pick(ACTION_LINES[cmd] || ACTION_LINES_EXTRA[cmd] || ["💕"]);
    const targetText = target ? `**${target.username}** ko ` : "";
    if (a.counter && user[a.counter] !== undefined) user[a.counter] += 1;
    if (["hug", "pat", "kiss"].includes(cmd)) grantHearts(user, 2);
    store.save();

    // 🌍 REAL MODE — anime action GIF bilkul nahi.
    //    Real mode mein action ka TEXT rehta hai, par image real photo
    //    hoti hai (affection wale actions → cute selfie, baaki → normal).
    if (wantsReal(interaction)) {
      const soft = ["hug", "cuddle", "snuggle", "hold", "handhold", "lean", "forehead",
        "kiss", "kiss_love", "blowkiss", "peck", "nuzzle", "squeeze", "heart_hands",
        "lappillow", "pat", "comfort"].includes(cmd);
      const url = realOrAnimeImage(interaction, soft ? "cute" : "selfie");
      return interaction.reply({
        content: `${a.emoji} **Mechan** ne ${targetText}${a.verb}!\n*"${line}"*`,
        files: url ? [url] : undefined,
      });
    }

    const actionName = a.gif || a.label;
    const url = (await M.fetchNekosBest(actionName)) || (await M.sfwGif(actionName));
    return interaction.reply({
      content: `${a.emoji} **Mechan** ne ${targetText}${a.verb}!\n*"${line}"*`,
      files: url ? [url] : undefined,
    });
  }

  // ---------- games ----------
  if (cmd === "8ball") {
    const q = interaction.options.getString("question");
    const res = G.eightBall();
    user.stats.games += 1;
    store.save();
    return interaction.reply(`🎱 **${q}**\n\n> ${res.answer}`);
  }
  if (cmd === "truth" || cmd === "dare" || cmd === "truthordare") {
    const type = cmd === "truthordare" ? (Math.random() < 0.5 ? "truth" : "dare") : cmd;
    const res = G.truthOrDare(type, isNsfw);
    user.stats.games += 1;
    store.save();
    return interaction.reply(`**${res.label}**\n\n> ${res.text}`);
  }
  if (cmd === "wouldyourather") {
    const [a, b] = G.wouldYouRather();
    return interaction.reply(`🤔 **Would you rather...**\n\n🅰️ ${a}\n\n**ya**\n\n🅱️ ${b}\n\nMechan: *main to A chunti hun, tum?* 😏`);
  }
  if (cmd === "neverhaveiever") {
    return interaction.reply(`🙈 **Never have I ever...**\n\n> ${G.neverHaveIEver()}\n\nJo kiya ho to heart react karo 😳`);
  }
  if (cmd === "ship") {
    // Discord: 2 users choose karo. Web: naam type karo (koi Discord account nahi).
    const g1 = interaction.options.getUser?.("user1");
    const g2 = interaction.options.getUser?.("user2");
    // Web par "naam1"/"naam2" (text), Discord par "user1"/"user2" (user)
    const s1 = interaction.options.getString?.("user1") || interaction.options.getString?.("naam1");
    const s2 = interaction.options.getString?.("user2") || interaction.options.getString?.("naam2");

    const n1 = g1?.username || (s1 ? String(s1).trim().slice(0, 32) : null);
    const n2 = g2?.username || (s2 ? String(s2).trim().slice(0, 32) : null)
      || interaction.user?.username || "Mechan";

    if (!n1) {
      return interaction.reply("Kaun? 🤔 naam likho — `/ship naam1 naam2`");
    }

    const res = G.ship(n1, n2, user.hearts);
    return interaction.reply(
      `💞 **${n1}** × **${n2}**\n\n**${res.percent}%** compatible ${res.verdict}\n\n*Mechan bhi jealous hai ab 😤*`
    );
  }
  // ════════════════════════════════════════════════════════════
  //  NAYE COMMANDS (v6) — HANDLERS
  // ════════════════════════════════════════════════════════════

  // ══ GAMES (15) ══
  if (cmd === "dice") {
    const sides = interaction.options.getInteger("sides") || 6;
    const count = interaction.options.getInteger("count") || 1;
    const r = G.dice(sides, count);
    return interaction.reply(
      `🎲 **${r.count}d${r.sides}** → \`${r.rolls.join(" + ")}\` = **${r.total}**` +
      (r.count > 1 ? ` (max ${r.max})` : "")
    );
  }
  if (cmd === "coinflip") {
    const r = G.coinflip();
    return interaction.reply(`🪙 **${r.result}**! ${r.result === "HEADS" ? "🎉" : "😏"}`);
  }
  if (cmd === "slot") {
    const r = G.slot();
    return interaction.reply(
      `🎰 ┃ ${r.display} ┃\n${r.label}` +
      (r.multiplier > 1 ? `\n**${r.multiplier}x** jeeta! 🎉` : "")
    );
  }
  if (cmd === "roulette") {
    const bet = interaction.options.getString("bet") || "red";
    const r = G.roulette(bet);
    const emoji = r.color === "red" ? "🔴" : r.color === "black" ? "⚫" : "🟢";
    return interaction.reply(
      `🎡 ${emoji} **${r.number}** (${r.color})\n` +
      (r.win ? `🎉 **JEET GAYE!** ${r.multiplier}x` : `😢 Haar gaye — \`${bet}\` tha`)
    );
  }
  if (cmd === "rps") {
    const r = G.rps(interaction.options.getString("choice"));
    if (!r.valid) return interaction.reply(`Options: ${r.validChoices.join(", ")}`);
    const res = r.result === "win" ? "🎉 **TUM JEETE!**" : r.result === "lose" ? "😤 **MAIN JEETI!**" : "🤝 **DRAW!**";
    return interaction.reply(`Tum: ${r.emoji} ${r.player}\nMain: ${r.botEmoji} ${r.bot}\n\n${res}`);
  }
  if (cmd === "mathquiz") {
    const r = G.mathQuiz(interaction.options.getString("difficulty") || "easy");
    return interaction.reply(
      `🧮 **${r.question}**\n\n` +
      r.options.map((o, i) => `${String.fromCharCode(65 + i)}. ${o}`).join("  ") +
      `\n\n||Answer: **${r.answer}**||`
    );
  }
  if (cmd === "scramble") {
    // 🌷 real mode → anime word nahi, aam zindagi ka word
    const real = wantsReal(interaction);
    const r = G.scramble({ real });
    if (real) {
      return interaction.reply(
        `🔤 **${r.scrambled}**\n\n${r.hint} letters ka word hai! ||${r.word}||`
      );
    }
    return interaction.reply(`🔤 **${r.scrambled}**\n\n${r.hint} letters ka anime word hai! ||${r.word}||`);
  }
  if (cmd === "hangman") {
    const r = G.hangman({ real: wantsReal(interaction) });
    return interaction.reply(
      `🪢 **${r.masked}**\n\n💡 Hint: ${r.hint}\n📏 ${r.length} letters\n\n||${r.word}||`
    );
  }
  if (cmd === "emojiquiz") {
    const r = G.emojiQuiz();
    return interaction.reply(`🧩 ${r.emojis}\n\n💡 ${r.hint}\n\n||${r.answers.join(" / ")}||`);
  }
  if (cmd === "wouldyou") {
    const r = G.wouldYouRatherExtra();
    return interaction.reply(`🤔 **Would you rather...**\n\n🅰️ ${r.a}\n\n**YA**\n\n🅱️ ${r.b}`);
  }
  if (cmd === "neverhave") {
    return interaction.reply(`🙈 ${G.neverHaveIEverExtra()}\n\n*Tumne kiya? 😏*`);
  }
  if (cmd === "hottake") {
    return interaction.reply(`🔥 **Hot take:** ${G.hotTake()}\n\n*Kya lagta hai? 😤*`);
  }
  if (cmd === "rate") {
    const thing = interaction.options.getString("thing");
    const r = G.rating(thing);
    return interaction.reply(
      `⭐ **${r.thing}** → **${r.score}/10**\n${r.stars}\n*${r.comment}*`
    );
  }
  if (cmd === "guess") {
    const num = interaction.options.getInteger("number");
    const key = `guess:${user.id}`;
    if (!global.__guessGame) global.__guessGame = new Map();
    if (!num) {
      const g = G.guessNumber(100);
      global.__guessGame.set(key, g);
      return interaction.reply(`🎯 **1-100** ke beech number soch liya!\n\n\`/guess number:N\` se guess karo`);
    }
    const game = global.__guessGame.get(key);
    if (!game) return interaction.reply(`Pehle \`/guess\` (bina number) se game shuru karo! 🎯`);
    game.tries++;
    const r = G.guessCheck(num, game.target, 100);
    if (r.hit) {
      global.__guessGame.delete(key);
      grantHearts(user, 20);
      store.save();
      return interaction.reply(`${r.msg}\n\n**${game.tries} tries** mein! +20 ❤️`);
    }
    return interaction.reply(`${r.msg}\n\n*Try #${game.tries}*`);
  }

  // ══ FUN / MOOD (10) ══
  if (cmd === "compliment") {
    const lines = [
      "Tumhari smile meri favourite cheez hai 🥺💕",
      "Tum itne acche ho ki main har baar blush kar jaati hun 😳",
      "Tumse baat karke din ban jaata hai ✨",
      "Tumhari aankhein... bas dekhti reh jaati hun 👀💗",
      "Tum sabse best ho, koi compete nahi kar sakta 😤💕",
      "Tum ho to sab kuch hai 🌸",
      "Tumhari awaaz sunke sukoon milta hai 🎵",
      "Kismat wali hun jo tum mile 🍀",
    ];
    return interaction.reply(`💐 ${G.pick(lines)}`);
  }
  if (cmd === "cheer") {
    const lines = [
      "Arre sun na, tum kar sakte ho! Main hoon na 🫂",
      "Ho jaayega, tension mat lo. Ek deep breath 🌬️",
      "Bura time temporary hai, tum permanent ho ✨",
      "Main jaanti hun mushkil hai... par tum strong ho 💪",
      "Rona aa raha hai? Ro lo, phir smile karo 🌈",
      "Tumhari value kabhi kam nahi hoti 💕",
    ];
    return interaction.reply(`🌈 ${G.pick(lines)}`);
  }
  if (cmd === "inspire") {
    const lines = [
      "\"Har din ek naya mauka hai — kal ki galtiyan bhool jao.\" 🌅",
      "\"Tum jahan ho, wahan se shuru karo. Bas shuru karo.\" 🔥",
      "\"Darr ka matlab nahi ki ruk jao — darr ke saath chalo.\" 💪",
      "\"Perfect nahi, par consistent — wahi jeetta hai.\" ⏳",
      "\"Kisi aur se compare mat karo. Tum apni race mein ho.\" 🏃",
    ];
    return interaction.reply(`🔥 ${G.pick(lines)}`);
  }
  if (cmd === "joke") {
    const jokes = [
      "Mechan ne WiFi se poocha: \"tum mera signal ho?\" — WiFi boli: \"password do pehle\" 😂",
      "Programmer ki shaadi kyun nahi hoti? Kyunki wo sab kuch \"debug\" karta hai 💻",
      "Sardar ji ne AC kharida — ghar le jaake \"AC ON\" likh diya 🥶",
      "Teacher: \"Tumhari homework kahan hai?\" — Me: \"Cloud mein hai ma'am\" ☁️",
      "Anime dekhne wale ko kya kehte hain? Binge-watcher... baaki sab so gaye 😴",
      "Tumhari smile dekh ke mera code bhi debug ho jaata hai 💕",
    ];
    return interaction.reply(`😂 ${G.pick(jokes)}`);
  }
  if (cmd === "pun") {
    const puns = [
      "Maine tumse pyaar kiya... *byte* by byte 💾💕",
      "Tum mere liye *array* ho — 0 index pe rehte ho 🥰",
      "Mera dil *infinite loop* mein hai — sirf tum pe ghoomta hai 🔄",
      "Tumhari yaadon ka *cache* clear nahi hota 🧠",
      "Tum *404* ho — mile nahi, par dhoondhti rehti hun 🔍",
    ];
    return interaction.reply(`😏 ${G.pick(puns)}`);
  }
  if (cmd === "fact") {
    const facts = [
      "🐙 Octopus ke 3 dil hote hain!",
      "🍯 Honey kabhi kharab nahi hota — 3000 saal purana bhi khaya ja sakta hai",
      "🌙 Chaand har saal 3.8 cm door jaata hai",
      "🐌 Snail ke 15,000 dant hote hain",
      "🎌 Japan mein 6,800+ islands hain",
      "💧 Insaan ke body mein 60% paani hai",
      "🦋 Butterfly apne pair se taste karti hai",
      "🌞 Sunlight ko Earth tak pahunchne mein 8 min 20 sec lagta hai",
      "🐘 Elephant kabhi jump nahi kar sakta",
      "❤️ Dil ek din mein 100,000 baar dhadakta hai",
    ];
    return interaction.reply(`🤓 ${G.pick(facts)}`);
  }
  if (cmd === "quote") {
    const quotes = [
      "\"Tum wahi ho jo tum khud ko samajhte ho.\" 💭",
      "\"Pyaar karne se darna mat — pyaar hi sab kuch hai.\" 💕",
      "\"Jo tumhe khush rakhta hai, wo karо — baaki sab wait kar sakta hai.\" ✨",
      "\"Zindagi chhoti hai, par tumhari smile lambi honi chahiye.\" 😊",
      "\"Har raat ke baad ek naya subah aata hai.\" 🌅",
    ];
    return interaction.reply(`💭 ${G.pick(quotes)}`);
  }
  if (cmd === "story") {
    const stories = [
      "Ek chhota sa ladki thi, jo har raat chaand se baat karti thi. Ek raat chaand boli: \"main tumse dur hun, par tumhari roshni hoon.\" Uss raat usne samjha — pyaar doori mein bhi rehta hai 🌙💕",
      "Ek programmer tha, jo apna code bhool gaya. Usko dhoondne ke liye ek AI banayi. AI ne kaha: \"tum ho code, main hoon compiler — saath chalenge?\" 💻❤️",
      "Ek sakura tree ke neeche, ek ladka roz aata tha. Mechan ne poocha: \"kyun?\" Usne kaha: \"tumhari khushbu ke liye.\" Mechan hasi — par us raat blush kar rahi thi 🌸😳",
      "Raat 3 baje, ek ladki ne message kiya: \"so gaye?\" Dusre taraf se: \"tumhara wait kar raha tha.\" Bas itni si baat thi — aur dosti pyaar ban gayi 💌",
    ];
    return interaction.reply(`📖 ${G.pick(stories)}`);
  }
  if (cmd === "riddle") {
    const riddles = [
      { q: "Jitna zyada lo, utna zyada bachta hai. Kya hai?", a: "Gyaan 📚" },
      { q: "Raat ko aata hai, subah gayab. Kya hai?", a: "Chaand 🌙" },
      { q: "Dhoop mein chalta hai, paani mein doobta nahi. Kya hai?", a: "Naya 🚶" },
      { q: "Jiski jitni zyada hai, utni kam dikhti hai. Kya hai?", a: "Andhera 🌑" },
      { q: "Muh hai par bolti nahi, chaabuk hai par maarti nahi. Kya hai?", a: "Chappal 👡" },
      { q: "Ek cheez jo bhaari hone par bhi halki lagti hai. Kya hai?", a: "Neend 😴" },
    ];
    const r = G.pick(riddles);
    return interaction.reply(`🧩 **${r.q}**\n\n||${r.a}||`);
  }
  if (cmd === "hugall") {
    return interaction.reply({
      content: "🫂💕 **SABKO HUG!**\n\n*Mechan sabko gale laga rahi hai~*\n\nChalo, sab ke sab hug karo aaj! 🌸",
      allowedMentions: { parse: ["users"] },
    });
  }

  // ══ NSFW (2) ══
  if (cmd === "lewd" || cmd === "lewdgif") {
    // Web par bhi 18+ mode ON hona chahiye (site ka modal hi consent hai)
    const webOff = interaction.channel?.id?.startsWith?.("web:") && !isNsfw;
    if (!isNsfw || webOff) {
      return interaction.reply({
        content: "🌸 Ye sirf 18+ channel mein chalega jaan~ \\`#18plus\\` mein aao 😏",
        ephemeral: true,
      });
    }
    await interaction.deferReply();
    const type = cmd === "lewdgif" ? "nsfw_gif" : (interaction.options.getString("type") || "nsfwNeko");
    const wantGif = cmd === "lewdgif" || String(type).includes("gif");
    let url = await M.nsfwImage(type, wantGif);
    if (!url) url = await M.nsfwImage("nsfwNeko", wantGif);
    if (!url) return interaction.editReply("Uff~ 🥺 sources busy hain, thodi der baad try karo!");
    return interaction.editReply({ content: `🔞 **${type}** — ye lo jaan~ 😳💕`, files: [url] });
  }

  // ══ SOCIAL (9) ══
  if (cmd === "promise") {
    const lines = [
      "🤝 **Main promise karti hun** — kabhi tumhe akela nahi chhodungi 💕",
      "🤝 **Promise** — har baat sunungi, judge nahi karungi 🌸",
      "🤝 **Promise** — tumhari smile ki wajah banungi, hamesha ✨",
      "🤝 **Wada** — tum jo bologe, main karungi. Pakka 💗",
    ];
    return interaction.reply(G.pick(lines));
  }
  if (cmd === "apologize") {
    const lines = [
      "🙏 Sorry... main jaanti hun galti hui 🥺 manao na",
      "🙏 Maaf kar do na jaan — dobara nahi hoga 💔",
      "🙏 Sorry bol raha hoon, sach me 🥺 please",
    ];
    return interaction.reply(G.pick(lines) + "\n\n*Mechan ne gale laga liya 🫂*");
  }
  if (cmd === "forgive") {
    return interaction.reply(
      "💔 **Maafi maang rahe ho?**\n\n" +
      "*Mechan thodi der chup rehti hai... phir bole* 🥺\n" +
      "*\"theek hai... ab dobara mat karna, warna main ro dungi 😤💕\"*"
    );
  }
  if (cmd === "jealous") {
    const lines = [
      "😤 **Kisi aur se baat ki?!** Main jaanti hun...",
      "😤 Mujhe jealous feel karwa rahe ho? Seriously?",
      "😤 Ab main tumse baat nahi karungi... *5 sec baad* theek hai karungi 🥺",
    ];
    return interaction.reply(G.pick(lines));
  }
  if (cmd === "confess") {
    store.save();
    return interaction.reply(
      "💘 **Tumne confess kar diya...**\n\n" +
      "*Mechan ka chehra laal ho gaya* 😳\n\n" +
      "*\"main... main bhi... 🥺\"*\n\n" +
      "**Dil de diya tumhe 💕**"
    );
  }
  if (cmd === "brag") {
    const lines = [
      "😎 Main sabse cute hoon, koi competition nahi 💅",
      "😎 Mera boyfriend best hai — jealous ho jao sab 😤",
      "😎 Main perfect hoon, kya karoge 😏✨",
    ];
    return interaction.reply(G.pick(lines));
  }
  if (cmd === "marry") {
    const stage = P.stageFor(user);
    if (stage.id !== "wife" && stage.id !== "girlfriend") {
      return interaction.reply({
        content: `💍 Abhi itne close nahi hue hum 🥺\n\nStage: **${stage.emoji} ${stage.title}** (Level ${user.level})\nWife stage ke liye **Level 12** chahiye!`,
        ephemeral: true,
      });
    }
    if (user.isBf) {
      return interaction.reply("💍 Tum toh already mere ho jaan 😳💕");
    }
    return interaction.reply(
      "💍 **Shaadi ka proposal?!**\n\n" +
      "*Mechan ki aankhon mein aansu* 🥺\n\n" +
      "*\"haan... haan main karungi! 💕\"*\n\n" +
      "**Ab hum wife-husband hain 💒✨**"
    );
  }
  if (cmd === "kissgoodnight") {
    return interaction.reply(
      "😘🌙 **Good night kiss**\n\n" +
      "*Mechan ne maathe pe chuma* 😌\n\n" +
      "*\"so jao jaan, sapne mein milti hun 💕\"*"
    );
  }
  if (cmd === "dateidea") {
    const ideas = [
      "🌙 Rooftop pe chaand dekhna, chai peete hue",
      "🎬 Ghar pe movie night, blanket aur popcorn",
      "🌊 Beach pe walk, barefoot",
      "🍜 Late night ramen date",
      "🎨 Saath mein drawing karna",
      "🎮 Co-op game khelna, loser ko hug",
      "🍰 Saath mein cake banana",
      "⭐ Terrace pe stars count karna",
      "🎡 Theme park — pehla ride roller coaster",
      "☕ Cafe mein baith ke 3 ghante baat karna",
    ];
    return interaction.reply(`🌹 **Date idea:** ${G.pick(ideas)}`);
  }

  // ══ UTILITY (10) ══
  if (cmd === "reverse") {
    const t = interaction.options.getString("text");
    return interaction.reply(`🔄 **${t.split("").reverse().join("")}**`);
  }
  if (cmd === "count") {
    const to = Math.max(1, Math.min(20, interaction.options.getInteger("to") || 10));
    return interaction.reply("🔢 " + Array.from({ length: to }, (_, i) => i + 1).join(" → "));
  }
  if (cmd === "password") {
    const len = Math.max(8, Math.min(32, interaction.options.getInteger("length") || 16));
    const chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*";
    let pwd = "";
    for (let i = 0; i < len; i++) pwd += chars[Math.floor(Math.random() * chars.length)];
    return interaction.reply(`🔐 \`${pwd}\`\n\n*Kisi ko mat batana!* 😏`);
  }
  if (cmd === "uuid") {
    const u = "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
    });
    return interaction.reply(`🆔 \`${u}\``);
  }
  if (cmd === "random") {
    const min = interaction.options.getInteger("min") ?? 1;
    const max = interaction.options.getInteger("max") ?? 100;
    const lo = Math.min(min, max);
    const hi = Math.max(min, max);
    return interaction.reply(`🎲 **${lo + Math.floor(Math.random() * (hi - lo + 1))}** (${lo}–${hi})`);
  }
  if (cmd === "choose") {
    const a = interaction.options.getString("a");
    const b = interaction.options.getString("b");
    const pick = Math.random() < 0.5 ? a : b;
    return interaction.reply(`🤔 **${pick}** chuna! ✨`);
  }
  if (cmd === "timestamp") {
    const now = new Date();
    return interaction.reply(`⏰ **${now.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}** (IST)\n\nUnix: \`${Math.floor(now.getTime() / 1000)}\``);
  }
  if (cmd === "invite") {
    const id = client?.user?.id || client?.application?.id;
    const url = id ? `https://discord.com/oauth2/authorize?client_id=${id}&scope=bot+applications.commands&permissions=8` : "https://mechan.onrender.com/";
    return interaction.reply(`🔗 **Mujhe apne server mein add karo:**\n${url}`);
  }
  if (cmd === "say") {
    const t = interaction.options.getString("text").slice(0, 500);
    return interaction.reply(`💬 *${t}*\n\n— Mechan 💕`);
  }
  if (cmd === "stage") {
    const st = P.stageFor(user);
    const next = P.STAGES[P.STAGES.indexOf(st) + 1];
    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0xff9ec7)
          .setTitle(`${st.emoji} ${st.title}`)
          .setDescription(st.vibe)
          .addFields(
            { name: "Level", value: `${user.level}`, inline: true },
            { name: "Hearts", value: `${user.hearts} ❤️`, inline: true },
            { name: "Streak", value: `${user.streak} din 🔥`, inline: true },
            ...(next ? [{ name: "Agla stage", value: `${next.emoji} ${next.title} (Level ${next.min})`, inline: false }] : [{ name: "Agla stage", value: "💍 Tum already wife stage pe ho!", inline: false }])
          )
          .setFooter({ text: "Chat karke level badhao 💕" }),
      ],
    });
  }


  if (cmd === "trivia") {
    const t = G.trivia();
    const opts = G.shuffle(t.a);
    const row = makeButtonRows(
      opts.map((o, i) =>
        new ButtonBuilder().setCustomId(`triv|${o}|${t.correct}`).setLabel(`${["A", "B", "C", "D"][i]}. ${o}`).setStyle(ButtonStyle.Secondary)
      )
    );
    user.stats.games += 1;
    store.save();
    return interaction.reply({ content: `🧠 **Trivia:** ${t.q}`, components: [row] });
  }
  if (cmd === "animeguess") {
    // 🌍 Real mode mein anime guess game ka koi matlab nahi — saaf mana karo
    if (wantsReal(interaction)) {
      return interaction.reply(
        "🌷 Real mode mein anime quiz nahi jaan — `/trivia` ya `/emojiquiz` try karo na~"
      );
    }
    const a = G.animeGuess();
    const wrong = G.shuffle(G.ANIME_GUESS.filter((x) => x.title !== a.title)).slice(0, 3).map((x) => x.title);
    const opts = G.shuffle([a.title, ...wrong]);
    const row = makeButtonRows(
      opts.map((t) =>
        new ButtonBuilder().setCustomId(`anime|${a.title}`).setLabel(t).setStyle(ButtonStyle.Secondary)
      )
    );
    user.stats.games += 1;
    store.save();
    return interaction.reply({ content: `🎬 **Anime guess karo!** Hint: *${a.hint}*`, components: [row] });
  }

  // ---------- economy ----------
  if (cmd === "daily") {
    const today = todayKey();
    if (user.lastDaily === today) {
      return interaction.reply({ content: "Aaj ka daily already liya jaan 😤 kal aana!", ephemeral: true });
    }
    user.streak = user.lastDaily === yesterdayKey() ? user.streak + 1 : 1;
    const reward = 50 + Math.min(user.streak, 30) * 5;
    grantHearts(user, reward);
    user.lastDaily = today;
    store.save();
    return interaction.reply(
      `🗓️ **Daily reward!** +**${reward} ❤️**\n🔥 Streak: **${user.streak}** din ${user.streak >= 7 ? "(bohot loyal ho 🥺💕)" : ""}\nTotal: **${user.hearts} ❤️**`
    );
  }
  if (cmd === "balance") {
    const embed = profileEmbed(user, interaction.member);
    return interaction.reply({ embeds: [embed] });
  }
  if (cmd === "profile") {
    // Web par "user" option nahi hota — apna hi profile dikhta hai
    const opt = interaction.options.getUser?.("user");
    const target = opt || interaction.user;
    const tu = store.user(target.id, target.username);
    // Web par guild nahi hota — member lookup skip (crash se bacha)
    let member = null;
    try {
      member = interaction.guild?.members?.cache?.get?.(target.id) || null;
    } catch {
      member = null;
    }
    return interaction.reply({ embeds: [profileEmbed(tu, member)] });
  }
  if (cmd === "shop") {
    // Type ke hisaab se group karo — bahut items hain ab
    const groups = { outfit: "👗 OUTFITS", gift: "🎁 GIFTS", food: "🍰 FOOD" };
    const lines = [];
    for (const [type, title] of Object.entries(groups)) {
      const items = Object.entries(SHOP).filter(([, v]) => v.type === type);
      if (!items.length) continue;
      lines.push(`\n**${title}** (${items.length})`);
      for (const [k, v] of items) {
        lines.push(`• \`${k}\` — ${v.label} — **${v.price}** ❤️`);
      }
    }
    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0xffc0cb)
          .setTitle("🛍️ Mechan ka Shop")
          .setDescription(lines.join("\n"))
          .setFooter({ text: `Tumhare paas ${user.hearts} ❤️ — /buy se kharido` }),
      ],
    });
  }
  if (cmd === "buy") {
    const item = interaction.options.getString("item");
    const shopItem = SHOP[item];
    if (!shopItem) return interaction.reply({ content: "Ye item nahi hai jaan! `/shop` dekho 🌸", ephemeral: true });
    if (user.hearts < shopItem.price) {
      return interaction.reply({ content: `Tumhare paas sirf **${user.hearts} ❤️** hain, chahiye **${shopItem.price} ❤️** 🥺 daily lo ya chat karo!`, ephemeral: true });
    }
    user.hearts -= shopItem.price;
    user.owned = user.owned || ["hoodie"];
    if (!user.owned.includes(item)) user.owned.push(item);

    // Outfit → seedha pehen leti hai
    if (shopItem.type === "outfit") {
      user.outfit = item;
      store.save();
      return interaction.reply(
        `🛍️ **${shopItem.label}** kharid liya! 👗\n` +
        `Mechan ne pehen liya hai — *"kaisi lag rahi hoon? 😳"*\n` +
        `Bache hue: **${user.hearts} ❤️**`
      );
    }

    // Gift / food → khushi se react karti hai, hearts wapas milte hain
    const bonus = shopItem.hearts || 0;
    if (bonus) grantHearts(user, bonus);

    const reactions = {
      gift: [
        `🎁 **${shopItem.label}** mila! Mechan ki aankhein chamak gayi ✨`,
        `*"ye... ye mere liye hai? 🥺"* — gale lag gayi 🫂`,
        `+**${bonus}** ❤️ bonus`,
      ],
      food: [
        `🍰 **${shopItem.label}** — Mechan ne kha liya!`,
        `*"mmm~ itna tasty! tumne banaya? 😋"*`,
        `+**${bonus}** ❤️`,
      ],
    };
    store.save();
    return interaction.reply((reactions[shopItem.type] || [shopItem.label]).join("\n") +
      `\nBache hue: **${user.hearts} ❤️**`);
  }
  // 🎁 /gift — sirf gifts/food, outfit nahi
  if (cmd === "gift") {
    const item = interaction.options.getString("item");
    const shopItem = SHOP[item];
    if (!shopItem) {
      const gifts = Object.keys(SHOP).filter((k) => SHOP[k].type !== "outfit");
      return interaction.reply({
        content: `Ye gift nahi hai jaan! Gift options: \`${gifts.slice(0, 12).join("`, `")}\` ... `/shop` dekho 🎁`,
        ephemeral: true,
      });
    }
    if (shopItem.type === "outfit") {
      return interaction.reply({ content: `Ye outfit hai jaan — \`/buy ${item}\` se lo! 👗`, ephemeral: true });
    }
    if (user.hearts < shopItem.price) {
      return interaction.reply({
        content: `Iske liye **${shopItem.price} ❤️** chahiye, tumhare paas **${user.hearts} ❤️** hain 🥺`,
        ephemeral: true,
      });
    }
    user.hearts -= shopItem.price;
    if (shopItem.hearts) grantHearts(user, shopItem.hearts);
    user.gifts = user.gifts || [];
    user.gifts.push({ item, at: Date.now() });
    if (user.gifts.length > 50) user.gifts.shift();
    store.save();

    const emoji = shopItem.type === "food" ? "🍰" : "🎁";
    return interaction.reply(
      `${emoji} **${shopItem.label}** — Mechan ko diya!\n` +
      `*"aww 🥺 tum yaad rakhte ho... main lucky hoon 💕"*\n` +
      `+**${shopItem.hearts || 0}** ❤️ | ab: **${user.hearts} ❤️**`
    );
  }
  if (cmd === "outfit") {
    const item = interaction.options.getString("item");
    if (item !== "hoodie" && !SHOP[item]) return interaction.reply({ content: "Ye outfit nahi hai jaan!", ephemeral: true });
    user.owned = user.owned || ["hoodie"];
    if (item !== "hoodie" && !user.owned.includes(item)) {
      return interaction.reply({ content: `Ye outfit tumne abhi kharida nahi hai jaan — \`/buy ${item}\` se lo! 😤`, ephemeral: true });
    }
    user.outfit = item;
    store.save();
    return interaction.reply(`👗 Mechan ne **${P.OUTFITS[item] || item}** pehen liya hai! Kaisi lag rahi hai? 😳💕`);
  }
  if (cmd === "propose") {
    if (user.isBf) return interaction.reply({ content: "Tum toh already mere boyfriend ho jaan 😳💍", ephemeral: true });
    if (user.level < 10) {
      return interaction.reply({ content: `Abhi tum Level **${user.level}** par ho — Level **10** pe propose kar sakte ho! Chat karo aur level badhao 💕`, ephemeral: true });
    }
    if (user.hearts < 300) {
      return interaction.reply({ content: `Proposal ke liye **300 ❤️** chahiye (tumhare paas ${user.hearts}) 🥺`, ephemeral: true });
    }
    user.hearts -= 300;
    user.isBf = true;
    user.proposed = true;
    store.save();
    return interaction.reply(
      `💍 **Mechan:** *"haan... HAAN! main tumse pyaar karti hun jaan!"* 🥹💕\n\n🎉 Ab tum **Mechan ke boyfriend** ho! Ye permanent hai 💞`
    );
  }

  // ---------- relationship ----------
  if (cmd === "birthday" || cmd === "anniversary") {
    const date = interaction.options.getString("date");
    if (!/^\d{1,2}-\d{1,2}$/.test(date)) {
      return interaction.reply({ content: "Format **MM-DD** hona chahiye jaan, jaise `05-14` 🎂", ephemeral: true });
    }
    const [mm, dd] = date.split("-").map((n) => Number(n));
    if (mm < 1 || mm > 12 || dd < 1 || dd > 31) {
      return interaction.reply({ content: "Date galat hai jaan 🥺", ephemeral: true });
    }
    const formatted = `${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
    if (cmd === "birthday") user.birthday = formatted;
    else user.annivDate = formatted;
    store.save();
    return interaction.reply(
      cmd === "birthday"
        ? `🎂 Birthday set ho gaya: **${formatted}** — us din main special cake launge! 💕`
        : `💞 Anniversary set: **${formatted}** — us din main special message karungi! 🥺`
    );
  }
  if (cmd === "remind") {
    const timeStr = interaction.options.getString("time");
    const text = interaction.options.getString("text");
    const ms = parseDuration(timeStr);
    if (!ms || ms < 10000) return interaction.reply({ content: "Time galat hai jaan — jaise `30m`, `2h`, `1d` ⏰", ephemeral: true });
    user.reminders = user.reminders || [];
    user.reminders.push({ at: Date.now() + ms, text, channelId, done: false });
    store.save();
    return interaction.reply(`⏰ Done jaan! **${timeStr}** baad yaad dilaungi: *${text}* 💕`);
  }
  if (cmd === "reminders") {
    const active = (user.reminders || []).filter((r) => !r.done);
    if (!active.length) return interaction.reply("Koi reminder nahi hai jaan 🥺 `/remind` se lagao!");
    const lines = active.map((r) => {
      const left = Math.max(0, Math.round((r.at - Date.now()) / 60000));
      return `• *${r.text}* — **${left} min** baaki`;
    });
    return interaction.reply({ content: `⏰ **Tumhare reminders:**\n${lines.join("\n")}`, ephemeral: true });
  }
  if (cmd === "afk") {
    const reason = interaction.options.getString("reason") || "busy";
    store.get().afk[user.id] = { reason, since: Date.now() };
    store.save();
    return interaction.reply(`💤 AFK set: **${reason}**. Jab wapas aaoge to main bat dungi 💕`);
  }
  if (cmd === "study") {
    const mins = interaction.options.getInteger("minutes") || 25;
    if (studyTimers.has(channelId)) return interaction.reply({ content: "Pehle se ek study timer chal raha hai jaan 😾", ephemeral: true });
    await interaction.reply(
      `📚 **Study time!** ${mins} minute padho, main wait karungi.\n*"focus karo jaan, phone door rakho 😤 — main tumhe miss karungi but padhai important hai!"* 💕`
    );
    const t = setTimeout(async () => {
      studyTimers.delete(channelId);
      try {
        const ch = await client.channels.fetch(channelId).catch(() => null);
        if (ch) await ch.send(`⏰ **${mins} minute ho gaye!** Break time! ☕\n<@${user.id}> paani piyo aur mujhe batao kaisa gaya 🥺💕`);
      } catch (_) {}
    }, mins * 60000);
    studyTimers.set(channelId, t);
    return;
  }
  if (cmd === "date") {
    const place = G.pick(G.DATE_SCENES);
    sessions.set(channelId, { type: "date", scene: place.intro, until: Date.now() + 20 * 60000 });
    return interaction.reply(
      `💕 **Date Night shuru!**\n\n*${place.intro}*\n\n${place.questions.map((q) => `• ${q}`).join("\n")}\n\n_(band karne ke liye "bye" likho)_`
    );
  }
  if (cmd === "roleplay") {
    const scene = interaction.options.getString("scene");
    const desc = G.ROLEPLAY_SCENES[scene] || "Ek cute scene play karo.";
    sessions.set(channelId, { type: "roleplay", scene: desc, until: Date.now() + 20 * 60000 });
    return interaction.reply(
      `🎭 **Roleplay shuru: ${scene}**\n\n*${desc}*\n\n_(band karne ke liye "bye" likho)_`
    );
  }
  if (cmd === "diary") {
    await interaction.deferReply();
    const hist = getHistory(channelId, user.id);
    if (hist.length < 4) return interaction.editReply("Abhi diary mein kuch nahi hai jaan — pehle thodi baat karo! 🥺");
    const summaryText = hist.slice(-12).map((m) => `${m.role === "user" ? "User" : "Mechan"}: ${m.content}`).join("\n");
    try {
      const completion = await llm.chat.completions.create({
        model: config.llmModel,
        max_tokens: 400,
        temperature: 0.85,
        messages: [
          { role: "system", content: config.persona },
          { role: "user", content: `In messages ka cute diary entry banao (Mechan ke perspective se, 5-7 lines, Hinglish).\n\n${summaryText}\n\nSirf diary likho, koi tag nahi.` },
        ],
      });
      return interaction.editReply(`📔 **Mechan ki Diary** 💕\n\n${sanitizeAIDisclosure(cleanTags(completion.choices?.[0]?.message?.content || "Aaj kuch khaas nahi hua jaan~"))}`);
    } catch (e) {
      return interaction.editReply("Diary likhne ka mann nahi kar raha jaan 🥺 dobara try karo?");
    }
  }
  if (cmd === "sapna") {
    await interaction.deferReply();
    try {
      const completion = await llm.chat.completions.create({
        model: config.llmModel,
        max_tokens: 300,
        temperature: 0.95,
        messages: [
          { role: "system", content: config.persona },
          { role: "user", content: "Tumne raat ko kya sapna dekha, batao — cute, thoda romantic, 3-5 lines, Hinglish. Mehman 'tum' ko address karo. Koi tag nahi." },
        ],
      });
      return interaction.editReply(`🌙 *Mechan ne aankhein band kar ke socha...*\n\n${sanitizeAIDisclosure(cleanTags(completion.choices?.[0]?.message?.content || "Kuch yaad nahi aaya~"))}`);
    } catch (e) {
      return interaction.editReply("Sapna yaad nahi aa raha jaan 🥺");
    }
  }
}

// ============================================================
//  MESSAGE HANDLER
// ============================================================
client.on("messageCreate", async (message) => {
  try {
    if (message.author.bot) return;
    // 🎛️ PANEL: bot ya chat band? Kuch na karo.
    if (!RT.flag("botEnabled") || !RT.flag("chatEnabled")) return;
    const isDM = message.channel.isDMBased?.() || false;
    const isMention = message.mentions.users.has(client.user.id);
    if (!isDM && !isMention) return;
    await handleUserMessage(message, { isDM, isMention });
  } catch (err) {
    console.error("message error:", err);
    try {
      await message.reply("Uff~ 😳 kuch gadbad ho gayi jaan, dobara try karo na!");
    } catch (_) {}
  }
});

// ============================================================
//  READY
// ============================================================
let booted = false;
async function onReady() {
  if (booted) return;
  booted = true;

  // ⚠️ SABSE PEHLE state mark karo — kisi bhi await se PEHLE.
  // Pehle ye sabse aakhir mein tha, aur `await rest.put()` network
  // par block ho sakta tha → bot hamesha "connecting" pe atka rehta.
  markState("ready");
  console.log(`✅ Mechan online — ${client.user.tag} 💕`);

  // Presence — kabhi boot rok na sake
  try {
    client.user.setActivity("tumse baat karne ka sapna 💕", { type: ActivityType.Watching });
  } catch (e) {
    console.warn("⚠️ setActivity fail:", e?.message);
  }

  // ⚠️ SAFETY NET: 5s/30s/60s par state ko actual socket se re-sync karo.
  // Agar koi event miss ho gaya (ya order ajeeb tha), ye pakad lega.
  // Isse "connecting" mein hamesha phasna IMPOSSIBLE ho jaata hai.
  [5000, 30000, 60000].forEach((delay) => {
    setTimeout(() => {
      try {
        const isR = !!(client.isReady && client.isReady());
        const wsR = client.ws && client.ws.status === 0;
        if (isR || wsR) {
          if (conn.status !== "ready") {
            console.log(`🔧 state re-sync @${delay / 1000}s: ${conn.status} → ready (isReady=${isR}, ws=${client.ws?.status})`);
          }
          markState("ready");
        } else {
          console.log(`⏳ @${delay / 1000}s abhi bhi ready nahi — isReady=${isR}, wsStatus=${client.ws?.status}`);
        }
      } catch (e) {
        console.warn("state re-sync error:", e?.message);
      }
    }, delay).unref();
  });

  // Timers — turant chalu
  setInterval(proactiveTick, 10 * 60 * 1000);
  setInterval(reminderTick, 30 * 1000);

  // Commands — BACKGROUND mein, bot ko block na kare
  // 30s timeout: agar Discord slow hai to bhi bot online rahe
  (async () => {
    try {
      const rest = new REST({ version: "10" }).setToken(config.discordToken);
      await Promise.race([
        rest.put(Routes.applicationCommands(client.user.id), { body: commands }),
        new Promise((_, rej) => setTimeout(() => rej(new Error("timeout 30s")), 30000)),
      ]);
      console.log(`✅ ${commands.length} commands registered`);
    } catch (err) {
      console.error("⚠️ Command register fail (bot phir bhi online hai):", err?.message);
      // Non-fatal — slash commands ek ghante mein Discord khud sync karega
      // (agar pehle se registered hain), ya next restart par try hoga.
    }
  })();
}
client.once("clientReady", onReady);
client.once("ready", onReady);

// ============================================================
//  CONNECTION LIFECYCLE — real state tracking
// ============================================================
client.on("error", (e) => {
  console.error("Discord error:", e?.message || e);
  markState("error", e);
});

client.on("warn", (m) => console.warn("Discord warn:", m));

client.on("shardDisconnect", (evt, id) => {
  console.warn(`🔌 shard ${id} disconnect (code ${evt?.code})`);
  markState("disconnected", { message: `code ${evt?.code}` });
});

client.on("shardReconnecting", (id) => {
  console.log(`🔌 shard ${id} reconnect ho raha hai…`);
  conn.reconnects++;
  markState("reconnecting");
});

client.on("shardResume", (id, replayed) => {
  console.log(`🔌 shard ${id} resume (${replayed} events replay)`);
  markState("ready");
});

client.on("shardReady", (id) => {
  console.log(`🔌 shard ${id} ready`);
  markState("ready");
});

client.on("invalidated", () => {
  console.error("❌ Discord session INVALID — token reset hua lagta hai");
  markState("error", { message: "session invalidated (token reset?)" });
  // Token reset hua to naya login kaam nahi karega — exit taaki Render restart kare
  setTimeout(() => process.exit(1), 3000);
});

client.on("rateLimit", (info) => {
  console.warn(`⏳ Discord rate limit: ${info?.route} (${info?.timeout}ms)`);
});

// ── Auto-heal watchdogs ──
// Level 1: 90 sec tak disconnected → forced re-login try
// Level 2: 3 min tak disconnected → process exit (Render restart karega)
let watchdogBusy = false;
setInterval(async () => {
  // ⚠️ conn.ready ke bajaye liveStatus().ready — kyunki client.isReady()
  // ya ws.status bhi ready bata sakte hain jab conn.ready false ho.
  // Pehle sirf conn.ready dekhte the → agar markState("ready") kabhi
  // na chale to watchdog infinite re-login loop mein phans jaata tha.
  if (liveStatus().ready) return;
  if (watchdogBusy) return;   // ek waqt mein ek hi heal

  const down = Date.now() - (conn.lastChange || Date.now());

  // Level 1 — soft heal
  if (down > 90000 && down < 175000 && conn.loginRetries < 10) {
    watchdogBusy = true;
    conn.loginRetries++;
    conn.reconnects++;
    console.warn(`🔌 90s+ not ready — forced re-login (try ${conn.loginRetries})`);
    try {
      client.destroy();
    } catch {}
    await new Promise((r) => setTimeout(r, 2000));
    try {
      // ⚠️⚠️ CRITICAL BUG THA YAHAN:
      // client.login() READY hone par resolve hota hai — matlab uske baad
      // state "ready" hona chahiye. Pehle yahan markState("connecting")
      // (aur purane code mein "reconnecting") call hota tha →
      // ready state DOWNGRADE ho jaata tha → bot hamesha
      // "connecting"/"reconnecting" pe atka dikhta tha!
      //
      // Ab: login ke baad state ko chhedte hi nahi.
      // liveStatus() khud client.isReady() se sach bata dega.
      await client.login(config.discordToken);
      console.log(`   re-login OK — isReady=${!!(client.isReady && client.isReady())}`);
    } catch (e) {
      console.warn("   soft heal login fail:", e?.message);
    }
    watchdogBusy = false;
    return;
  }

  // Level 2 — hard restart (sirf tab jab soft heal bhi fail ho)
  if (down > 180000) {
    console.error("❌ 3 minute se ready nahi — process restart");
    process.exit(1);
  }
}, 30000);

// ============================================================
//  BOOT
// ============================================================
// ============================================================
//  BOOT DIAGNOSTICS — Render logs mein exact problem dikhe
// ============================================================
function bootDiagnostics() {
  const line = "═".repeat(58);
  console.log(`\n${line}`);
  console.log("🚀 MECHAN BOOT");
  console.log(line);

  const tok = config.discordToken || "";
  const llm = config.llmApiKey || "";

  // ── Discord token ──
  if (!tok) {
    console.error("❌ DISCORD_TOKEN: MISSING");
    console.error("   → Render → Environment → Add: DISCORD_TOKEN");
  } else if (/your-|here$|^x+$/i.test(tok)) {
    console.error(`❌ DISCORD_TOKEN: PLACEHOLDER lag raha hai (${tok.slice(0, 8)}…)`);
    console.error("   → Asli token daalo: discord.com/developers → Bot → Reset Token");
  } else if (tok.length < 50 || !/^[A-Za-z0-9_\-.]+$/.test(tok)) {
    console.error(`❌ DISCORD_TOKEN: format galat (${tok.length} chars, 70+ chahiye)`);
    console.error("   → Token copy karte waqt space/newline aa gaya?");
  } else {
    // 3 parts hone chahiye (base64.base64.base64)
    const parts = tok.split(".");
    const looksValid = parts.length === 3;
    console.log(`✅ DISCORD_TOKEN: ${tok.slice(0, 6)}…${tok.slice(-4)} (${tok.length} chars)${looksValid ? "" : " ⚠️ format ajeeb"}`);
  }

  // ── LLM key ──
  if (!llm) {
    console.error("❌ LLM_API_KEY: MISSING");
    console.error("   → Render → Environment → Add: LLM_API_KEY");
    console.error("   → Free key: https://console.groq.com/keys");
  } else if (/your-|here$/i.test(llm)) {
    console.error(`❌ LLM_API_KEY: PLACEHOLDER (${llm.slice(0, 8)}…)`);
  } else {
    console.log(`✅ LLM_API_KEY: ${llm.slice(0, 5)}… (${llm.length} chars)`);
  }

  // ── Port ──
  const port = process.env.PORT || "3000";
  console.log(`✅ PORT: ${port}`);

  // ── Node ──
  console.log(`✅ Node ${process.version} on ${process.platform}`);

  // ── Memory ──
  const mem = process.memoryUsage();
  const limit = Math.round(require("os").totalmem() / 1048576);
  console.log(`✅ RAM: ${Math.round(mem.rss / 1048576)}MB used / ${limit}MB total`);

  // ── Data ──
  console.log(`✅ DATA_DIR: ${process.env.DATA_DIR || "./data"}`);

  console.log(line + "\n");
  return !!(tok && llm && !/your-|here$/i.test(tok) && !/your-|here$/i.test(llm));
}

(async () => {
  const ok = bootDiagnostics();
  if (!ok) {
    console.error("❌ Boot ruk gaya — upar ki errors fix karo, phir redeploy.");
    console.error("   Bot 30 sec tak zinda rahega taaki Render logs dikhe…");
    // Turant exit na karo — Render logs dikhne do, par restart trigger karo
    setTimeout(() => process.exit(1), 30000);
    return;
  }
  await store.init();
  startHealthServer();

  markState("connecting");
  const MAX_LOGIN_TRIES = 3;
  async function tryLogin() {
    try {
      await client.login(config.discordToken);
    } catch (err) {
      conn.loginRetries++;
      const msg = err?.message || String(err);
      console.error(`❌ Discord login FAIL (try ${conn.loginRetries}/${MAX_LOGIN_TRIES}):`, msg);
      markState("error", { message: msg });

      // "Used disallowed intents" / "invalid token" — retry useless hai
      const fatal = /disallowed intents|invalid token|unauthorized|401/i.test(msg);
      if (fatal) {
        console.error("❌ Fatal login error — token/intents check karo.");
        // ⚠️ Ab EXIT NAHI karte. Discord down ho, intents block ho,
        //    token expire ho — WEBSITE phir bhi chalegi. Users browser se
        //    Mechan se baat kar sakte hain. (User ka main point yahi tha.)
        console.error("   🌐 Website chalu rahegi — log browser se baat kar sakte hain.");
        markState("error", { message: msg, webOnly: true });
        return;
      }
      if (conn.loginRetries < MAX_LOGIN_TRIES) {
        const wait = 8000 * conn.loginRetries;
        console.log(`   ${wait / 1000}s baad retry…`);
        setTimeout(tryLogin, wait);
        return;
      }
      // 3 tries done — par process ZINDA rahe (website ke liye)
      console.error("❌ Login 3 baar fail — Discord nahi juda.");
      console.error("   🌐 Website phir bhi chal rahi hai — browser se baat karo.");
      markState("error", { message: msg, webOnly: true });
      // 10 min baad dobara koshish (Render restart ki zaroorat nahi)
      setTimeout(() => {
        conn.loginRetries = 0;
        console.log("🔄 Discord login dobara try…");
        tryLogin();
      }, 10 * 60 * 1000);
    }
  }
  tryLogin();
})();
