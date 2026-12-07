// ============================================================
//  Mechan 💕 — Media engine (v3, sab FREE)
//
//  SFW sources : waifu.im, nekos.best (58 endpoints), waifu.pics,
//                purrbot, nekos.life
//  NSFW sources: purrbot (no key), nekos.moe (tagged), konachan
//                (explicit rated), waifu.im (agar token ho), hmtai
//
//  Sab kuch no-key ke saath chalta hai. waifu.im ka NSFW optional
//  token se better ho jaata hai (WAIFU_IM_TOKEN).
// ============================================================

const config = require("../config");

// ---------------- dedupe ----------------
//
// ⚠️ PEHLE MAX_RECENT = 250 tha. nekos.best ek call mein 20 URLs deta hai
//    → sirf ~12 calls ke baad poora pool "recent" ho jaata tha aur source
//    DEAD ho jaata tha. Uske baad chain ke niche wale sources pe girta tha
//    jo chhote pool dete hain → SAME IMAGE REPEAT.
//    Ab 1200 — ~60 calls ka buffer, chain aaram se chalegi.
const recentUrls = new Set();
const MAX_RECENT = 1200;

function remember(url) {
  if (!url) return;
  recentUrls.add(url);
  if (recentUrls.size > MAX_RECENT) {
    recentUrls.delete(recentUrls.values().next().value);
  }
}
const isRecent = (u) => recentUrls.has(u);

async function json(url, opts = {}) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(12000),
    headers: {
      "User-Agent": "MechanBot/3.0 (Discord companion bot)",
      ...(opts.headers || {}),
    },
    ...opts,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function dedupe(fn, tries = 4) {
  let lastUrl = null;
  for (let i = 0; i < tries; i++) {
    const url = await fn();
    if (!url) return null;
    lastUrl = url;
    if (!recentUrls.has(url)) {
      remember(url);
      return url;
    }
  }
  // ⚠️ tries ke baad bhi sab recent the. PEHLE null return karta tha →
  //    chain ka next source try hota, aur agar wo bhi fail → koi image
  //    nahi. Ab last url de dete hain (repeat > khaali, par caller ko
  //    pata rahe). Chhote pool wale sources ke liye zaroori.
  if (lastUrl) {
    console.warn("dedupe: pool exhausted — repeat allowed");
    remember(lastUrl);
  }
  return lastUrl;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

// ============================================================
//  🌟 NAYE SOURCES (v5) — sab live-verified 2026-12-04
//  Fetch_page se actually hit karke check kiya gaya.
// ============================================================

// ---------- 1. Nekosia (api.nekosia.cat) — 100% uptime ----------
// Verified: 998 catgirl images, artist credit + dominant colour
const NEKOSIA_CATEGORIES = {
  catgirl: "catgirl", neko: "catgirl", maid: "maid", foxgirl: "foxgirl",
  wolf: "wolf-girl", bunny: "bunny-girl", "fox girl": "foxgirl",
  "thigh-highs": "thigh-high-socks", thighhighs: "thigh-high-socks",
  "tail-ribbon": "tail-with-ribbon", ribbon: "tail-with-ribbon",
  kimono: "kimono", school: "school-uniform", swimsuit: "swimsuit",
  glasses: "glasses", hat: "hat", headphones: "headphones",
  uniform: "school-uniform", cute: "cute", kawaii: "cute",
};

async function fetchNekosia(category = "catgirl") {
  const cat = NEKOSIA_CATEGORIES[String(category || "").toLowerCase()] || "catgirl";
  return dedupe(async () => {
    try {
      const data = await json(`https://api.nekosia.cat/api/v1/images/${encodeURIComponent(cat)}`);
      const img = data && data.image;
      if (!img) return null;
      // compressed version link bhejo — Discord ke liye chhota
      const url = (img.compressed && img.compressed.url) || (img.original && img.original.url);
      if (url && data.attribution && data.attribution.artist && data.attribution.artist.username) {
        artistCache.set(url, data.attribution.artist.username);
      }
      return url || null;
    } catch { return null; }
  }, 2);
}

// ---------- 2. NekosAPI v5 (api.nekosapi.com) ----------
// Verified: rich metadata, rating field, tags
async function fetchNekosApi(rating = "safe", tag = null) {
  return dedupe(async () => {
    try {
      let url = `https://api.nekosapi.com/v5/images/random?limit=1`;
      if (tag) url = `https://api.nekosapi.com/v5/images/random?limit=1&tags=${encodeURIComponent(tag)}`;
      const data = await json(url);
      const arr = Array.isArray(data) ? data : [data];
      const img = arr[0];
      if (!img || !img.url) return null;
      // rating check — sfw maanga hai to nsfw image discard karo
      if (rating === "safe" && img.rating !== "safe") return null;
      return img.url;
    } catch { return null; }
  }, 3);
}

// ---------- 3. Danbooru (danbooru.donmai.us) — millions of images ----------
// Verified: rating:g works, tag search works. 2 req/s anonymous.
const DANBOORU_TAGS = {
  neko: "cat_ears", catgirl: "cat_ears", maid: "maid", uniform: "school_uniform",
  kimono: "kimono", swimsuit: "swimsuit", glasses: "glasses", hat: "hat",
  ribbon: "hair_ribbon", bunny: "bunny_girl", fox: "fox_ears", wolf: "wolf_ears",
  idoll: "idol", witch: "witch_hat", nurse: "nurse", police: "police_uniform",
  military: "military_uniform", apron: "apron", headband: "headband",
  "twintails": "twintails", long_hair: "long_hair", short_hair: "short_hair",
  blush: "blush", smile: "smile", sleeping: "sleeping", umbrella: "umbrella",
  beach: "beach", cafe: "cafe", city: "city", night: "night", rain: "rain",
  flower: "flower", flowerfield: "flower_field", winter: "winter", summer: "summer",
};

let danbooruLastCall = 0;
async function fetchDanbooru(category = null, rating = "g") {
  // 2 req/s anonymous limit — throttle
  const now = Date.now();
  const wait = Math.max(0, 520 - (now - danbooruLastCall));
  if (wait > 0) await sleep(wait);
  danbooruLastCall = Date.now();

  return dedupe(async () => {
    try {
      const tags = [`rating:${rating}`, "score:>40"];
      const mapped = DANBOORU_TAGS[String(category || "").toLowerCase()];
      if (mapped) tags.push(mapped);
      const url = `https://danbooru.donmai.us/posts.json?limit=20&tags=${encodeURIComponent(tags.join(" "))}`;
      const data = await json(url);
      if (!Array.isArray(data) || !data.length) return null;
      const urls = data
        .map((p) => p.large_file_url || p.file_url || (p.media_asset && p.media_asset.variants && p.media_asset.variants.find(v => v.type === "720x720")?.url))
        .filter(Boolean);
      if (!urls.length) return null;
      const fresh = urls.filter((u) => !recentUrls.has(u));
      return pickRandom(fresh.length ? fresh : urls);
    } catch { return null; }
  }, 2);
}

// ---------- 4. Safebooru (safebooru.donmai.us) — SFW-only danbooru ----------
// Verified alive
async function fetchSafebooru(category = null) {
  return fetchDanbooru(category, "g"); // same API shape
}

// ---------- 5. Konachan.NET — SFW mirror (bot mein sirf .com tha) ----------
// Verified: rating:safe works on konachan.net
async function fetchKonachanNet(tags = "rating:safe") {
  return dedupe(async () => {
    try {
      const url = `https://konachan.net/post.json?limit=20&tags=${encodeURIComponent(tags)}`;
      const data = await json(url);
      if (!Array.isArray(data) || !data.length) return null;
      const urls = data
        .filter((p) => p.rating === "s")
        .map((p) => p.jpeg_url || p.file_url)
        .filter(Boolean);
      if (!urls.length) return null;
      const fresh = urls.filter((u) => !recentUrls.has(u));
      return pickRandom(fresh.length ? fresh : urls);
    } catch { return null; }
  }, 2);
}

// ---------- 6. pic.re — HD illustrations with tags ----------
// Verified: file_url + tags + author
async function fetchPicRe() {
  return dedupe(async () => {
    try {
      const data = await json("https://pic.re/image.json");
      if (!data || !data.file_url) return null;
      const raw = data.file_url;
      const url = raw.startsWith("http") ? raw : `https://${raw}`;
      if (data.author) artistCache.set(url, data.author);
      return url;
    } catch { return null; }
  }, 2);
}

// ---------- 7. Nekobot.xyz — ~30 categories ----------
// Verified: /api/image?type=neko → message field
const NEKOBOT_TYPES = {
  neko: "neko", kemonomimi: "kemonomimi", holo: "holo", kanna: "kanna",
  coffee: "coffee", food: "food", awoo: "awooify", hass: "hass",
  hmidriff: "hmidriff", hthigh: "hthigh", thigh: "thigh", boobs: "boobs",
  hboobs: "hboobs", ass: "ass", pussy: "pussy", pgif: "pgif",
  hentai: "hentai", hneko: "hneko", hkitsune: "hkitsune", gonewild: "gonewild",
  anal: "anal", hanal: "hanal", paizuri: "paizuri", tentacle: "tentacle",
  yaoi: "yaoi", "4k": "4k", gah: "gah",
};

async function fetchNekobot(type = "neko") {
  const t = NEKOBOT_TYPES[String(type || "").toLowerCase()] || "neko";
  return dedupe(async () => {
    try {
      const data = await json(`https://nekobot.xyz/api/image?type=${encodeURIComponent(t)}`);
      return (data && data.message) || null;
    } catch { return null; }
  }, 2);
}

// ---------- 8. Nekosia NSFW (explicit categories) ----------
async function fetchNekosiaNsfw(category = "catgirl") {
  return dedupe(async () => {
    try {
      const cat = NEKOSIA_CATEGORIES[String(category || "").toLowerCase()] || "catgirl";
      const data = await json(`https://api.nekosia.cat/api/v1/images/${encodeURIComponent(cat)}?rating=suggestive`);
      const img = data && data.image;
      if (!img) return null;
      return (img.original && img.original.url) || null;
    } catch { return null; }
  }, 2);
}

// ---------- artist naam cache (embed footer ke liye) ----------
const artistCache = new Map();
function imageArtist(url) {
  return artistCache.get(url) || null;
}

// ---------- NSFW danbooru (explicit) ----------
async function fetchDanbooruNsfw(category = null) {
  return fetchDanbooru(category, "e");
}

// ============================================================
//  SFW — waifu.im (versatile tags)
// ============================================================
// verified tags: maid, waifu, marin-kitagawa, mori-calliope,
// raiden-shogun, oppai, selfies, uniform, kamisato-ayaka
// (waifu.im NSFW needs a token now — handled in nsfw section)
const WAIFU_IM_SFW_TAGS = [
  "waifu", "maid", "uniform", "selfies", "oppai",
  "marin-kitagawa", "mori-calliope", "raiden-shogun", "kamisato-ayaka",
];

// ── WAIFU.BEST — waifu.im ka OFFICIAL replacement ──
// waifu.im 24 Oct 2026 ko permanently band ho gaya. Uska API
// repo (Waifu-im/waifu-api) khud kehta hai:
//   "migrate to one of the community-maintained alternatives...
//    Max's Instance: API https://waifu.best/"
//
// Contract (openapi/WaifuApi.Web.json se verified):
//   GET https://api.waifu.best/images
//     ?page        (default 1)
//     &pageSize    (default 1 — hum 30 bhejte hain)
//     &isNsfw      False | True | All   (default False)
//     &isAnimated  true | false
//     &orderBy     Random | UploadedAt | Favorites | Trending | AddedToAlbum
//     &includedTags=<tag>&includedTags=<tag>   (array, AND)
//     &excludedTags / includedArtists / excludedArtists
//     &orientation (Landscape | Portrait)
//     &width / height / byteSize               (range strings)
//   → { items: [{ id, url, isNsfw, isAnimated, width, height,
//                 tags:[{name}], artists:[{name}] }],
//       pageNumber, totalPages, totalCount, ... }
//
// Auth: OPTIONAL (sirf favorites/albums ke liye). Galeri ke liye koi key nahi.
const WAIFU_BEST_BASE = "https://api.waifu.best";
let waifuBestLastCall = 0;

async function fetchWaifu(nsfw = false, wantGif = false, tags = null, opts = {}) {
  return dedupe(async () => {
    try {
      // 400ms throttle — community-run instance, respect karo
      const wait = Math.max(0, 400 - (Date.now() - waifuBestLastCall));
      if (wait > 0) await sleep(wait);
      waifuBestLastCall = Date.now();

      const params = new URLSearchParams({
        pageSize: "30",
        orderBy: opts.orderBy || "Random",
      });
      // ⚠️ exact enum: "False" | "True" | "All" (capital F/T)
      if (nsfw) params.set("isNsfw", "True");
      // isAnimated sirf tab bhejo jab gif maanga ho — warna
      // false bhejne se sirf static milta hai (galat filter)
      if (wantGif) params.set("isAnimated", "true");

      const tagList = Array.isArray(tags) ? tags : tags ? [tags] : [];
      for (const t of tagList) params.append("includedTags", t);

      if (opts.orientation) params.set("orientation", opts.orientation);

      const headers = { Accept: "application/json" };
      // optional token — sirf favorites ke liye, gallery ke liye nahi
      if (config.waifuBestToken) headers["X-Api-Key"] = config.waifuBestToken;

      const data = await json(`${WAIFU_BEST_BASE}/images?${params}`, { headers });
      const all = (data.items || []).map((i) => i.url).filter(Boolean);
      if (!all.length) return null;

      // 🛡️ Safety: SFW maanga hai to NSFW item discard karo
      // (community instance — rating kabhi galat aa sakti hai)
      const filtered = nsfw
        ? all
        : (data.items || []).filter((i) => i.isNsfw === false).map((i) => i.url);

      const pool = filtered.length ? filtered : (nsfw ? all : []);
      if (!pool.length) return null;

      const fresh = pool.filter((u) => !recentUrls.has(u));
      return pickRandom(fresh.length ? fresh : pool);
    } catch (e) {
      console.error("waifu.best:", e?.message);
      return null;
    }
  }, 2);
}

// ── waifu.best FACETS — tag counts (debug/search ke liye) ──
async function fetchWaifuBestFacets(query = null) {
  try {
    const q = query ? `?includedTags=${encodeURIComponent(query)}` : "";
    const data = await json(`${WAIFU_BEST_BASE}/images/facets${q}`);
    return data || null;
  } catch (e) {
    return null;
  }
}

// Specific SFW theme (maid, uniform, selfies...)
async function fetchWaifuTheme(theme) {
  const map = {
    maid: ["maid"],
    uniform: ["uniform"],
    selfie: ["selfies"],
    oppai: ["oppai"],
    waifu: ["waifu"],
    marin: ["marin-kitagawa"],
    calliope: ["mori-calliope"],
    raiden: ["raiden-shogun"],
    ayaka: ["kamisato-ayaka"],
  };
  const tags = map[theme] || [theme];
  return fetchWaifu(false, false, tags);
}

// ============================================================
//  SFW — nekos.best (58 endpoints, best quality action GIFs)
// ============================================================
const NEKOS_BEST_ALL = {
  // quick GIF actions
  hug: 1, pat: 1, kiss: 1, slap: 1, cuddle: 1, poke: 1, tickle: 1, bite: 1,
  wave: 1, smile: 1, wink: 1, blush: 1, highfive: 1, handhold: 1, feed: 1,
  bonk: 1, yeet: 1, dance: 1, cry: 1, laugh: 1, angry: 1, thumbsup: 1,
  // 40+ naye actions (pehle nahi the)
  baka: 1, bleh: 1, blowkiss: 1, bored: 1, carry: 1, clap: 1, confused: 1,
  facepalm: 1, handshake: 1, kabedon: 1, kick: 1, lappillow: 1, lurk: 1,
  nod: 1, nom: 1, nope: 1, nya: 1, peck: 1, pout: 1, punch: 1, run: 1,
  salute: 1, shake: 1, shoot: 1, shocked: 1, shrug: 1, sip: 1, sleep: 1,
  smug: 1, spin: 1, stare: 1, tableflip: 1, teehee: 1, think: 1, wag: 1,
  yawn: 1,
  // images
  neko: 1, waifu: 1, kitsune: 1, husbando: 1,
};

async function fetchNekosBest(action = "waifu") {
  return dedupe(async () => {
    try {
      const data = await json(`https://nekos.best/api/v2/${action}?amount=20`);
      const urls = (data.results || []).map((r) => r.url).filter(Boolean);
      if (!urls.length) return null;
      const fresh = urls.filter((u) => !recentUrls.has(u));
      return pickRandom(fresh.length ? fresh : urls);
    } catch (e) {
      // unknown endpoint → fail silently, fallback chain sambhalega
      return null;
    }
  }, 2);
}

// ============================================================
//  SFW — gifukai (no key, no signup, no rate limit)
//  https://api.gifukai.com/v1/{action}  → pairing + type filters
//  Har GIF ke saath anime ka naam bhi aata hai — badhiya trivia!
// ============================================================
const GIFUKAI_ACTIONS = {
  hug: 1, pat: 1, kiss: 1, cry: 1, sleep: 1, slap: 1, poke: 1, tickle: 1,
  cuddle: 1, bite: 1, wave: 1, smile: 1, wink: 1, blush: 1, highfive: 1,
  handhold: 1, feed: 1, bonk: 1, dance: 1, laugh: 1, angry: 1, thumbsup: 1,
  baka: 1, bleh: 1, blowkiss: 1, bored: 1, carry: 1, clap: 1, confused: 1,
  facepalm: 1, handshake: 1, kabedon: 1, kick: 1, lappillow: 1, lurk: 1,
  nod: 1, nom: 1, nope: 1, nya: 1, peck: 1, pout: 1, punch: 1, run: 1,
  salute: 1, shake: 1, shoot: 1, shocked: 1, shrug: 1, sip: 1, smug: 1,
  spin: 1, stare: 1, tableflip: 1, teehee: 1, think: 1, wag: 1, yawn: 1,
  lick: 1, nuzzle: 1, pinch: 1, brofist: 1, cheers: 1, airkiss: 1,
  meow: 1, wallslam: 1, snuggle: 1, hold: 1, comfort: 1, patpat: 1,
};

// gifukai action alias → nekos.best naam (jahan alag hai)
const GIFUKAI_ALIAS = {
  meow: "nya", wallslam: "kabedon", patpat: "pat", snuggle: "cuddle",
  hold: "handhold", airkiss: "blowkiss", brofist: "highfive",
};

async function fetchGifukai(action = "hug", pairing = null) {
  const act = String(action || "hug").toLowerCase().replace(/\s+/g, "_");
  if (!GIFUKAI_ACTIONS[act]) return null;
  return dedupe(async () => {
    try {
      let url = `https://api.gifukai.com/v1/${encodeURIComponent(act)}`;
      if (pairing) url += `?pairing=${encodeURIComponent(pairing)}`;
      const data = await json(url);
      if (data && data.url) {
        // anime ka naam yaad rakho (embed footer ke liye)
        if (data.anime) gifukaiAnime.set(data.url, data.anime);
        return data.url;
      }
      return null;
    } catch {
      return null;
    }
  }, 2);
}

// url → anime name cache (footer ke liye)
const gifukaiAnime = new Map();
function gifukaiAnimeName(url) {
  return gifukaiAnime.get(url) || null;
}

// ============================================================
//  SFW — otakugifs.xyz (no key, 40+ categories)
// ============================================================
const OTAKUGIFS_ACTIONS = {
  hug: 1, kiss: 1, pat: 1, slap: 1, cuddle: 1, poke: 1, tickle: 1, bite: 1,
  wave: 1, smile: 1, wink: 1, blush: 1, highfive: 1, handhold: 1, feed: 1,
  bonk: 1, yeet: 1, dance: 1, cry: 1, laugh: 1, angry: 1, thumbsup: 1,
  baka: 1, bleh: 1, blowkiss: 1, bored: 1, carry: 1, clap: 1, confused: 1,
  facepalm: 1, handshake: 1, kick: 1, lurk: 1, nod: 1, nom: 1, nope: 1,
  nya: 1, peck: 1, pout: 1, punch: 1, run: 1, salute: 1, shake: 1,
  shocked: 1, shrug: 1, sip: 1, sleep: 1, smug: 1, spin: 1, stare: 1,
  think: 1, wag: 1, yawn: 1, lick: 1, nuzzle: 1, pinch: 1, brofist: 1,
  cheers: 1, airkiss: 1, snuggle: 1, comfort: 1, happy: 1, sad: 1,
  kick: 1, tableflip: 1, shoot: 1, kabedon: 1, lappillow: 1, teehee: 1,
};

async function fetchOtakugifs(action = "hug") {
  const act = String(action || "hug").toLowerCase().replace(/\s+/g, "_");
  if (!OTAKUGIFS_ACTIONS[act]) return null;
  return dedupe(async () => {
    try {
      const data = await json(`https://api.otakugifs.xyz/gif?reaction=${encodeURIComponent(act)}`);
      return (data && data.url) || null;
    } catch {
      return null;
    }
  }, 2);
}

// ============================================================
//  SFW — purrbot extra categories (keyless, alag endpoints)
// ============================================================
const PURRBOT_GIF_EXTRA = [
  "hug", "pat", "kiss", "cuddle", "slap", "poke", "tickle", "bite", "wave",
  "smile", "wink", "blush", "highfive", "handhold", "feed", "bonk", "yeet",
  "dance", "cry", "laugh", "angry", "thumbsup", "baka", "bleh", "blowkiss",
  "bored", "carry", "clap", "confused", "facepalm", "handshake", "kick",
  "lurk", "nod", "nom", "nope", "nya", "peck", "pout", "punch", "run",
  "salute", "shake", "shocked", "shrug", "sip", "sleep", "smug", "spin",
  "stare", "think", "wag", "yawn", "lick", "nuzzle", "pinch", "brofist",
  "cheers", "airkiss", "snuggle", "comfort", "happy", "sad", "patpat",
];

async function fetchPurrbotGifExtra(action = "hug") {
  const act = String(action || "hug").toLowerCase().replace(/\s+/g, "_");
  if (!PURRBOT_GIF_EXTRA.includes(act)) return null;
  return dedupe(async () => {
    try {
      const data = await json(`https://api.purrbot.site/v2/img/sfw/${encodeURIComponent(act)}/gif`);
      return (data && data.link) || null;
    } catch {
      return null;
    }
  }, 2);
}

// ============================================================
//  SFW — waifu.pics
// ============================================================
const WAIFU_PICS_SFW = [
  "waifu", "neko", "shinobu", "megumin", "bully", "cuddle", "cry", "hug",
  "awoo", "kiss", "lick", "pat", "smug", "bonk", "yeet", "blush", "smile",
  "wave", "highfive", "handhold", "nom", "bite", "glomp", "slap", "kill",
  "kick", "happy", "wink", "poke", "dance", "cringe",
];

async function fetchWaifuPics(category = "waifu") {
  return dedupe(async () => {
    try {
      const data = await json(`https://api.waifu.pics/sfw/${category}`);
      return data.url || null;
    } catch (e) {
      return null;
    }
  }, 2);
}

// ============================================================
//  SFW — purrbot (no key, lots of categories)
// ============================================================
const PURRBOT_SFW_IMG = [
  "neko", "kitsune", "holo", "shiro", "okami", "senko",
];
const PURRBOT_SFW_GIF = [
  "angry", "blush", "comfy", "cry", "dance", "feed", "fluff", "holo",
  "hug", "kiss", "lay", "lick", "neko", "pat", "poke", "smile", "tail",
  "tickle", "waifu", "wag",
];

async function fetchPurrbotSfw(kind = "neko", type = "img") {
  return dedupe(async () => {
    try {
      const data = await json(`https://api.purrbot.site/v2/img/sfw/${kind}/${type}`);
      return data?.link || null;
    } catch (e) {
      return null;
    }
  }, 2);
}

// ============================================================
//  SFW — nekos.life (last resort)
// ============================================================
async function fetchNekosLifeGif() {
  return dedupe(async () => {
    try {
      const data = await json("https://nekos.life/api/v2/img/ngif");
      return data.url || null;
    } catch (e) {
      return null;
    }
  }, 2);
}

// ============================================================
//  SFW — MASTER CHAIN (7 sources, kabhi khaali nahi)
// ============================================================
async function sfwImage(prefer = "any") {
  const chains = {
    anime: [
      () => fetchNekosBest("waifu"),
      () => fetchNekosia("catgirl"),
      () => fetchDanbooru(null, "g"),
      () => fetchWaifu(false, false, ["waifu"]),
      () => fetchPurrbotSfw("neko", "img"),
      () => fetchNekosBest("neko"),
      () => fetchNekosApi("safe"),
      () => fetchSafebooru(null),
      () => fetchKonachanNet(),
      () => fetchPicRe(),
      () => fetchPurrbotSfw("kitsune", "img"),
    ],
    neko: [
      () => fetchNekosBest("neko"),
      () => fetchNekosia("catgirl"),
      () => fetchWaifuPics("neko"),
      () => fetchDanbooru("neko", "g"),
      () => fetchPurrbotSfw("neko", "img"),
      () => fetchNekosApi("safe", "catgirl"),
      () => fetchSafebooru("neko"),
      () => fetchNekobot("neko"),
      () => fetchNekosBest("kitsune"),
      () => fetchPurrbotSfw("kitsune", "img"),
      () => fetchWaifu(false, false, ["waifu"]),
    ],
    maid: [
      () => fetchNekosia("maid"),
      () => fetchWaifuTheme("maid"),
      () => fetchDanbooru("maid", "g"),
      () => fetchNekosBest("waifu"),
      () => fetchWaifuPics("waifu"),
      () => fetchSafebooru("maid"),
      () => fetchPurrbotSfw("neko", "img"),
    ],
    any: [
      () => fetchNekosBest("waifu"),
      () => fetchNekosia("catgirl"),
      () => fetchNekosApi("safe"),
      () => fetchDanbooru(null, "g"),
      () => fetchWaifu(false, false, ["waifu"]),
      () => fetchWaifuTheme("maid"),
      () => fetchWaifuPics("waifu"),
      () => fetchPurrbotSfw("neko", "img"),
      () => fetchNekosBest("neko"),
      () => fetchSafebooru(null),
      () => fetchNekosia("maid"),
      () => fetchKonachanNet(),
      () => fetchPicRe(),
      () => fetchNekobot("neko"),
      () => fetchNekosApi("safe", "catgirl"),
      () => fetchNekosia("cute"),
      () => fetchWaifuPics("neko"),
      () => fetchPurrbotSfw("kitsune", "img"),
      () => fetchNekosLifeGif(),
    ],
  };
  const list = chains[prefer] || chains.any;
  for (const fn of list) {
    try {
      const u = await fn();
      if (u) return u;
    } catch (_) {}
  }

  // ⚠️ SAARE sources fail ho gaye (ya sab recent the).
  //    PEHLE null return hota tha → "photo bhejo" par koi image nahi
  //    aati thi, user ko lagta tha "atak gayi". Ab ek last-ditch
  //    attempt: dedupe BYPASS karke seedha source hit karo.
  //    Repeat image > koi image nahi.
  try {
    const data = await json("https://nekos.best/api/v2/waifu?amount=20");
    const urls = (data.results || []).map((r) => r.url).filter(Boolean);
    if (urls.length) {
      const u = pickRandom(urls);
      console.warn("sfwImage: chain exhausted — last-resort image");
      return u;
    }
  } catch (_) {}

  return null;
}

// ============================================================
//  NSFW — purrbot (NO KEY, primary)
// ============================================================
// endpoint: https://api.purrbot.site/v2/img/nsfw/{category}/{gif|img}
// ⚠️ PurrBot ke ASLI NSFW endpoints — OpenAPI spec se verified
// (purrbot-site/Docs/docs/assets/imageapi.json)
//
// SPEC se pata chala ki bot 4 non-existent paths call kar raha tha:
//   ❌ hentai  → exist nahi karta
//   ❌ kitsune → SFW only hai
//   ❌ okami   → SFW only hai
//   ❌ feet    → exist nahi karta
//
// Sirf 12 action GIFs + neko (gif/img) hain:
const PURRBOT_NSFW_VALID = new Set([
  "neko", "blowjob", "cum", "anal", "fuck", "pussylick",
  "solo", "solo_male", "threesome_fff", "threesome_ffm",
  "threesome_mmf", "yaoi", "yuri",
]);

const PURRBOT_NSFW = {
  // ── Real endpoints (sab valid) ──
  neko: ["neko"],
  blowjob: ["blowjob"],
  cum: ["cum"],
  anal: ["anal"],
  fuck: ["fuck"],
  pussylick: ["pussylick"],
  solo: ["solo"],
  solo_male: ["solo_male"],
  threesome: ["threesome_ffm", "threesome_fff", "threesome_mmf"],
  yaoi: ["yaoi"],
  yuri: ["yuri"],

  // ── Hamare system ke categories → valid PurrBot paths ──
  kitsune: ["neko"],          // ❌ kitsune NSFW nahi hai → neko
  okami: ["neko"],            // ❌ okami NSFW nahi hai → neko
  hentai: ["neko", "fuck"],   // ❌ /hentai nahi hai → real paths
  feet: ["neko"],             // ❌ /feet nahi hai → neko
  boobs: ["neko", "pussylick"],
  pussy: ["pussylick", "neko"],
  masturbation: ["solo", "solo_male"],
  ero: ["neko", "fuck"],
  ahegao: ["neko", "fuck"],
  nsfwNeko: ["neko"],
  nsfw_pic: ["neko"],
  booru: ["neko"],
  gif: ["neko"],
  hentai_gif: ["fuck", "neko"],
  nsfw_gif: ["neko"],
  // English aliases bhi
  lesbian: ["yuri"],
  gay: ["yaoi"],
  oral: ["blowjob"],
  handjob: ["blowjob"],
  group: ["threesome_ffm"],
  moans: ["solo"],
};

async function fetchPurrbotNsfw(category, wantGif = true) {
  const key = String(category || "neko").toLowerCase();
  const paths = PURRBOT_NSFW[key] || PURRBOT_NSFW[category] || ["neko"];
  const type = wantGif ? "gif" : "img";

  for (const p of paths) {
    // 🛡️ Guard: sirf VALID endpoints call karo
    // (PurrBot par sirf 13 NSFW paths hain — galat path 404 deta hai)
    if (!PURRBOT_NSFW_VALID.has(p)) {
      console.warn(`purrbot nsfw: "${p}" valid endpoint nahi hai — skip`);
      continue;
    }
    const url = await dedupe(async () => {
      try {
        const data = await json(`https://api.purrbot.site/v2/img/nsfw/${p}/${type}`);
        // PurrBot error response: { error: true, message: "..." }
        if (data?.error) return null;
        return data?.link || null;
      } catch (e) {
        return null;
      }
    }, 1);
    if (url) return url;
  }
  return null;
}

// ============================================================
//  NSFW — NAYE SOURCES (Dec 2026 verified)
//  Sab free, koi paid nahi. docs/NSFW-SOURCES.md dekho.
// ============================================================

// ── Credential sanitizer ──
// ⚠️ Env var mein space/newline/quotes aa jaana bahut common hai.
//    Render par copy-paste karte waqt trailing newline bhi chala aata hai.
//    Bina trim ke URL invalid ho jaata hai aur source SILENTLY fail karta
//    hai — user ko lagta hai "key galat hai" jabki key sahi thi.
function cleanCred(v) {
  if (v == null) return "";
  let out = String(v)
    .replace(/[\r\n\t]/g, "")     // newlines/tabs — poora hata do
    .trim()
    .replace(/^["'`]+|["'`]+$/g, "") // accidental quotes
    .trim();

  // ⚠️ Bahut common galti: user poora snippet copy kar deta hai —
  //    "&api_key=abc123&user_id=456" ki jagah puri string.
  //    Sirf relevant value nikaal lo, warna URL mein do baar
  //    api_key chala jaayega aur API reject karegi.
  const kv = out.match(/api[_-]?key=([^&\s]+)/i);
  const uv = out.match(/user[_-]?id=([^&\s]+)/i);
  if (kv && kv[1]) return kv[1].trim();   // key snippet → key value
  if (uv && uv[1]) return uv[1].trim();   // uid snippet → uid value
  return out.trim();
}

// User_ID ke liye alag — warna cleanCred() key ko overwrite kar deta hai
function cleanUid(v) {
  const s = String(v == null ? "" : v);
  const uv = s.match(/user[_-]?id=([^&\s]+)/i);
  if (uv && uv[1]) return cleanCred(uv[1]);
  return cleanCred(s);
}

// ── LIVE KEY TEST ──
// /nsfwsources sirf batata hai key SET hai ya nahi. Ye asli API hit
// karke batata hai key KAAM karti hai ya nahi. Sabse important: auth
// error ko "0 results" se alag pehchaanta hai.
async function keyTest(source) {
  const src = String(source || "").toLowerCase();
  const out = { source: src, ok: false, kind: null, detail: "", count: 0, http: null };

  let key, uid, urlBase, paramName;
  if (src === "gelbooru") {
    key = cleanCred(config.gelbooruApiKey || process.env.GELBOORU_API_KEY);
    uid = cleanUid(config.gelbooruUserId || process.env.GELBOORU_USER_ID);
    urlBase = "https://gelbooru.com/index.php?page=dapi&s=post&q=index&json=1";
  } else if (src === "rule34") {
    key = cleanCred(config.rule34ApiKey || process.env.RULE34_API_KEY);
    uid = cleanUid(config.rule34UserId || process.env.RULE34_USER_ID);
    urlBase = "https://api.rule34.xxx/index.php?page=dapi&s=post&q=index&json=1";
  } else {
    out.detail = "unknown source";
    return out;
  }

  if (!key && !uid) { out.kind = "missing-both"; out.detail = "key aur user_id dono set nahi"; return out; }
  if (!key) { out.kind = "missing-key"; out.detail = "api_key KHAALI hai (user_id set hai)"; return out; }
  if (!uid) { out.kind = "missing-uid"; out.detail = "user_id missing"; return out; }

  // Chhoti key = adhoori copy (Rule34/Gelbooru ki key 128 hex chars hoti hai)
  if (key.length < 64) {
    out.kind = "short-key";
    out.detail = `key sirf ${key.length} chars hai (128 chahiye) — adhoori copy hui?`;
    return out;
  }
  if (!/^\d+$/.test(uid)) {
    out.kind = "bad-uid";
    out.detail = `user_id numeric nahi hai: "${uid.slice(0, 12)}"`;
    return out;
  }

  // Asli API hit — sabse chhota possible query (limit=1)
  const url =
    `${urlBase}&tags=${encodeURIComponent("rating:explicit 1girl")}&limit=1` +
    `&api_key=${encodeURIComponent(key)}&user_id=${encodeURIComponent(uid)}`;

  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(15000),
      headers: {
        "User-Agent": "MechanBot/3.0 (Discord companion bot)",
        Accept: "application/json",
      },
    });
    out.http = res.status;
    const text = await res.text();
    const body = (text || "").trim();

    if (!res.ok) {
      out.kind = res.status === 401 || res.status === 403 ? "rejected" : "http-error";
      out.detail = `HTTP ${res.status}${body ? " · " + body.slice(0, 130) : ""}`;
      return out;
    }
    if (!body) { out.kind = "empty"; out.detail = "server ne khaali body bheji"; return out; }

    // Auth fail JSON mein bhi aa sakta hai
    if (!body.startsWith("[") && !body.startsWith("{")) {
      out.kind = "non-json";
      out.detail = body.slice(0, 150);
      return out;
    }

    let data;
    try { data = JSON.parse(body); }
    catch (e) { out.kind = "bad-json"; out.detail = "JSON parse fail: " + e.message; return out; }

    if (data && !Array.isArray(data) && (data.success === false || data.success === "false")) {
      out.kind = "rejected";
      out.detail = String(data.message || data.error || "api_key/user_id rejected").slice(0, 150);
      return out;
    }

    const posts = Array.isArray(data) ? data : data?.post;
    if (!posts) {
      // Gelbooru 0 results par "post" key hi nahi deta
      out.ok = true;
      out.kind = "ok-zero";
      out.detail = "key VALID hai (0 results — tag combo kam tha)";
      return out;
    }
    const arr = Array.isArray(posts) ? posts : [posts];
    out.count = arr.length;
    out.ok = true;
    out.kind = "ok";
    out.detail = `key VALID hai — ${arr.length} post mila`;
    // Sample URL bhi dikhao
    const sample = arr.map((x) => x.file_url || x.sample_url).filter(Boolean)[0];
    if (sample) out.sample = sample;
    return out;
  } catch (e) {
    if (e?.name === "TimeoutError" || /timeout|abort/i.test(e?.message || "")) {
      out.kind = "timeout";
      out.detail = "15s mein reply nahi aaya (site slow/down)";
    } else {
      out.kind = "network";
      out.detail = (e?.message || String(e)).slice(0, 150);
    }
    return out;
  }
}

// ── Booru tag formatting (gelbooru / rule34 / tbib / yande.re style) ──
// ⚠️ join("+") karke encodeURIComponent karne se %2B banta hai = LITERAL plus,
//    space nahi. Isliye 0 results aate hain. Tags SPACE se join karo, phir
//    encodeURIComponent se poora string encode karo (space => %20).
function booruTags(category, fallback = ["1girl"]) {
  const t = BOORU_TAGS[category] || BOORU_TAGS[category?.toLowerCase?.()] || null;
  // ⚠️ Booru tags AND hote hain. BOORU_TAGS["boobs"] mein 5 tags hain —
  //    saare bhejne se "breasts AND large_breasts AND nipples AND cleavage
  //    AND nude" ban jaata hai = bahut kam results. Isliye max 2 tag.
  const list = (t || fallback).slice(0, 2);
  return ["rating:explicit", ...list].join(" ");
}

// Gelbooru API 2.0 (rule34 bhi isi ka clone hai):
// auth fail / galat key par bhi HTTP 200 + XML/plain-text aata hai.
// res.json() throw karega -> silent null. Isliye text padho, phir parse karo.
async function jsonLoose(url, opts = {}) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(12000),
    headers: {
      "User-Agent": "MechanBot/3.0 (Discord companion bot)",
      ...(opts.headers || {}),
    },
    ...opts,
  });
  const text = await res.text();
  const body = (text || "").trim();
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}${body ? " · " + body.slice(0, 90) : ""}`);
  }
  if (!body) throw new Error("empty body");
  if (!body.startsWith("{") && !body.startsWith("[")) {
    // Auth fail ka classic XML/plain-text reply
    if (/auth|api[-_ ]?key|user[-_ ]?id|missing/i.test(body)) {
      throw new Error("AUTH: " + body.slice(0, 90));
    }
    throw new Error("non-JSON: " + body.slice(0, 90));
  }
  const parsed = JSON.parse(body);
  // ⚠️ Rule34 kabhi kabhi auth fail par bhi JSON deta hai:
  //    { "success": false, "message": "..." } — ise parse karne par
  //    "kaam kiya par results 0" jaisa lagta hai. Alag se pakdo.
  if (parsed && !Array.isArray(parsed) &&
      (parsed.success === false || parsed.success === "false")) {
    throw new Error("AUTH: " + String(parsed.message || parsed.error || "api_key/user_id rejected").slice(0, 90));
  }
  return parsed;
}

// Last error per source — /sources aur /nsfwsources ke liye.
// Silent null se debug karna namumkin tha; ab asli reason milta hai.
const LAST_ERROR = {};
function noteError(source, e) {
  LAST_ERROR[source] = { msg: (e?.message || String(e)).slice(0, 120), at: Date.now() };
}
function getLastError(source) {
  return LAST_ERROR[source] || null;
}

// Diagnosis ke liye: kaunsi key set hai (KEY KABHI RETURN MAT KARO).
// Rule34/Gelbooru ka api_key 128 hex chars hota hai, user_id 7 digit.
// Chhoti key = adhoori copy hui hai.
function booruKeyStatus() {
  const probe = (k, u) => {
    const key = cleanCred(k);
    const uid = cleanUid(u);
    return {
      key: !!key,
      uid: !!uid,
      keyLen: key.length,
      keyLooksShort: key.length > 0 && key.length < 100,
      uidIsNumeric: /^\d+$/.test(uid),
      // Rule34/Gelbooru ki key pure hex hoti hai. Kuch aur copy ho gaya
      // (username, email, "&api_key=" prefix) to ye false aayega.
      isHex: key.length > 0 && /^[a-f0-9]+$/i.test(key),
    };
  };
  return {
    gelbooru: probe(config.gelbooruApiKey || process.env.GELBOORU_API_KEY,
                    config.gelbooruUserId || process.env.GELBOORU_USER_ID),
    rule34:   probe(config.rule34ApiKey || process.env.RULE34_API_KEY,
                    config.rule34UserId || process.env.RULE34_USER_ID),
  };
}

// ── 1. Gelbooru — 5M+ images (FREE API KEY chahiye, 2025 se mandatory) ──
// Key: gelbooru.com → My Account → Options → API Access Credentials
let gelbooruLastCall = 0;
async function fetchGelbooruNsfw(category = null) {
  const key = cleanCred(config.gelbooruApiKey || process.env.GELBOORU_API_KEY);
  const uid = cleanUid(config.gelbooruUserId || process.env.GELBOORU_USER_ID);
  if (!key || !uid) {              // key nahi to skip
    noteError("gelbooru", new Error(!key ? "api_key missing" : "user_id missing"));
    return null;
  }

  // 10 req / 1 sec limit — throttle
  const wait = Math.max(0, 300 - (Date.now() - gelbooruLastCall));
  if (wait > 0) await sleep(wait);
  gelbooruLastCall = Date.now();

  const tags = booruTags(category, ["1girl"]);

  return dedupe(async () => {
    try {
      const data = await jsonLoose(
        `https://gelbooru.com/index.php?page=dapi&s=post&q=index&json=1` +
        `&tags=${encodeURIComponent(tags)}&limit=20` +
        `&api_key=${encodeURIComponent(key)}&user_id=${encodeURIComponent(uid)}`
      );
      // ⚠️ post array ya single object ho sakta hai
      let posts = data?.post;
      if (!posts) return null;
      if (!Array.isArray(posts)) posts = [posts];
      const urls = posts
        .map((p) => p.file_url || p.sample_url)
        .filter((u) => u && /\.(jpe?g|png|gif|webp)$/i.test(u));
      if (!urls.length) return null;
      const fresh = urls.filter((u) => !recentUrls.has(u));
      return pickRandom(fresh.length ? fresh : urls);
    } catch (e) {
      noteError("gelbooru", e);
      console.error("gelbooru nsfw:", e?.message);
      return null;
    }
  }, 2);
}

// ── 2. Rule34.xxx — 4M+ images (FREE API KEY, 2025 se mandatory) ──
let rule34LastCall = 0;
async function fetchRule34Nsfw(category = null) {
  const key = cleanCred(config.rule34ApiKey || process.env.RULE34_API_KEY);
  const uid = cleanUid(config.rule34UserId || process.env.RULE34_USER_ID);
  if (!key || !uid) {
    noteError("rule34", new Error(!key ? "api_key missing" : "user_id missing"));
    return null;
  }

  const wait = Math.max(0, 300 - (Date.now() - rule34LastCall));
  if (wait > 0) await sleep(wait);
  rule34LastCall = Date.now();

  const tags = booruTags(category, ["1girl"]);

  return dedupe(async () => {
    try {
      const data = await jsonLoose(
        `https://api.rule34.xxx/index.php?page=dapi&s=post&q=index&json=1` +
        `&tags=${encodeURIComponent(tags)}&limit=20` +
        `&api_key=${encodeURIComponent(key)}&user_id=${encodeURIComponent(uid)}`
      );
      const posts = Array.isArray(data) ? data : data?.post;
      if (!posts) return null;
      const arr = Array.isArray(posts) ? posts : [posts];
      const urls = arr
        .map((p) => p.file_url || p.sample_url)
        .filter((u) => u && /\.(jpe?g|png|gif|webp)$/i.test(u));
      if (!urls.length) return null;
      const fresh = urls.filter((u) => !recentUrls.has(u));
      return pickRandom(fresh.length ? fresh : urls);
    } catch (e) {
      noteError("rule34", e);
      console.error("rule34 nsfw:", e?.message);
      return null;
    }
  }, 2);
}

// ── 3. yande.re — high-res explicit, NO KEY ──
let yandereLastCall = 0;
async function fetchYandereNsfw(category = null) {
  const wait = Math.max(0, 800 - (Date.now() - yandereLastCall));
  if (wait > 0) await sleep(wait);
  yandereLastCall = Date.now();

  const tag = BOORU_TAGS[category] || BOORU_TAGS[category?.toLowerCase?.()] || null;
  const tags = ["rating:explicit", ...(tag || [])].join(" ");

  return dedupe(async () => {
    try {
      const data = await json(
        `https://yande.re/post.json?tags=${encodeURIComponent(tags)}&limit=20`
      );
      if (!Array.isArray(data) || !data.length) return null;
      const urls = data
        .map((p) => p.file_url || p.sample_url)
        .filter((u) => u && /\.(jpe?g|png|gif|webp)$/i.test(u));
      if (!urls.length) return null;
      const fresh = urls.filter((u) => !recentUrls.has(u));
      return pickRandom(fresh.length ? fresh : urls);
    } catch (e) {
      console.error("yande.re nsfw:", e?.message);
      return null;
    }
  }, 2);
}

// ── 4. e621 — furry/anthro, NO KEY (User-Agent zaroori, json() deta hai) ──
// ⚠️ Nov 2026 breaking change: ab bare array + files.original.url return karta hai.
//    Purana format: { posts: [...] } + file.url — dono handle karo.
let e621LastCall = 0;
async function fetchE621Nsfw(category = null) {
  const wait = Math.max(0, 1000 - (Date.now() - e621LastCall));
  if (wait > 0) await sleep(wait);
  e621LastCall = Date.now();

  const tag = BOORU_TAGS[category] || BOORU_TAGS[category?.toLowerCase?.()] || null;
  const tags = ["rating:explicit", ...(tag || [])].join(" ");

  return dedupe(async () => {
    try {
      const data = await json(
        `https://e621.net/posts.json?tags=${encodeURIComponent(tags)}&limit=20`
      );
      // naya = array, purana = { posts: [] }
      const posts = Array.isArray(data) ? data : data?.posts;
      if (!Array.isArray(posts) || !posts.length) return null;

      const urls = posts
        .map((p) => {
          // naya format
          if (p.files?.original?.url) return p.files.original.url;
          // purana format
          return p.file?.url || p.sample?.url || null;
        })
        .filter((u) => u && /\.(jpe?g|png|gif|webp)$/i.test(u));

      if (!urls.length) return null;
      const fresh = urls.filter((u) => !recentUrls.has(u));
      return pickRandom(fresh.length ? fresh : urls);
    } catch (e) {
      console.error("e621 nsfw:", e?.message);
      return null;
    }
  }, 2);
}

// ── 5. TBIB (The Big Imageboard) — 8M+, NO KEY ──
let tbibLastCall = 0;
async function fetchTbibNsfw(category = null) {
  const wait = Math.max(0, 400 - (Date.now() - tbibLastCall));
  if (wait > 0) await sleep(wait);
  tbibLastCall = Date.now();

  const tags = booruTags(category, ["1girl"]);

  return dedupe(async () => {
    try {
      const data = await json(
        `https://tbib.org/index.php?page=dapi&s=post&q=index&json=1` +
        `&tags=${encodeURIComponent(tags)}&limit=20`
      );
      let posts = data?.post;
      if (!posts) return null;
      if (!Array.isArray(posts)) posts = [posts];
      const urls = posts
        .map((p) => p.file_url || p.sample_url)
        .filter((u) => u && /\.(jpe?g|png|gif|webp)$/i.test(u));
      if (!urls.length) return null;
      const fresh = urls.filter((u) => !recentUrls.has(u));
      return pickRandom(fresh.length ? fresh : urls);
    } catch (e) {
      console.error("tbib nsfw:", e?.message);
      return null;
    }
  }, 2);
}

// ============================================================
//  NSFW SOURCE STATUS — user ki poori list ka VERIFIED status
//  (Dec 2026, official docs/ToS se check kiya)
//
//  status: "alive"    → kaam karta hai
//          "keyed"    → free key chahiye
//          "weak"     → unstable / closing
//          "dead"     → band ho gaya
//          "banned"   → ToS NSFW ban karti hai
//          "fake"     → exist nahi karta
//          "scrape"   → API nahi, scraping only (fragile)
// ============================================================
const NSFW_SOURCE_STATUS = {
  // ── USER KI LIST ──
  jizzapi:      { status: "fake",   note: "jizzapi.com exist nahi karta (GitHub search: 0 results, DNS fail)", type: "api" },
  tenor:        { status: "dead",   note: "Google ne 30 Jun 2026 ko band kiya", type: "gif" },
  giphy:        { status: "banned", note: "ToS (Feb 2026): 'pornography and explicit nudity' not permitted", type: "gif" },
  nekohouse:    { status: "alive",  note: "nekohouse.su — Kemono clone, /api/v1/posts", type: "api" },
  napi:         { status: "dead",   note: "N API unofficial — koi official endpoint nahi", type: "api" },
  hitomi:       { status: "alive",  note: "hitomi.la — gallery .js JSON, key nahi chahiye", type: "api" },
  exhentai:     { status: "dead",   note: "E-Hentai backup only, public API nahi. Cookie/Cloudflare", type: "api" },
  danbooru:     { status: "alive",  note: "posts.json?tags=rating:explicit — 2-tag anonymous limit", type: "api" },
  gelbooru:     { status: "keyed",  note: "api_key + user_id MANDATORY (June 2025 se). Free account", type: "api" },
  konachan:     { status: "alive",  note: "konachan.net — rating:explicit supported", type: "api" },
  safebooru:    { status: "alive",  note: "safebooru.org = Gelbooru mirror. ⚠️ Naam safe, content NSFW", type: "api" },
  rule34:       { status: "keyed",  note: "api_key + user_id MANDATORY. Free account", type: "api" },
  pixiv:        { status: "scrape", note: "Official API public nahi. OAuth + login. Fragile", type: "api" },
  twitter:      { status: "banned", note: "Paid $100+/mo. ⚠️ ToS: adult content API ke liye allowed nahi", type: "api" },
  reddit:       { status: "dead",   note: "Anon .json → 403 (May 2026). OAuth approval lagbhag denied. Jan 2027 band", type: "api" },
  imgur:        { status: "banned", note: "ToS (15 May 2023): explicit content permanently banned + purged", type: "api" },
  unsplash:     { status: "banned", note: "Stock photos — NSFW nahi hota. SFW only", type: "api" },
  pexels:       { status: "banned", note: "Stock photos — NSFW nahi hota. SFW only", type: "api" },
  pixabay:      { status: "banned", note: "Stock photos — NSFW nahi hota. SFW only", type: "api" },

  // ── EXTRA (bot ke paas pehle se) ──
  purrbot:      { status: "alive",  note: "13 real NSFW endpoints (OpenAPI verified)", type: "api" },
  "nekos.moe":  { status: "alive",  note: "random/image?nsfw=true — key nahi", type: "api" },
  yandere:      { status: "alive",  note: "yande.re post.json rating:explicit", type: "api" },
  e621:         { status: "alive",  note: "⚠️ User-Agent mandatory. Nov 2026 format change", type: "api" },
  tbib:         { status: "alive",  note: "tbib.org — Gelbooru mirror, 8M+, no key", type: "api" },
  "nekos.fun":  { status: "alive",  note: "SFW + NSFW, key nahi", type: "api" },
  nekobot:      { status: "weak",   note: "Owner inactive, koi SLA nahi", type: "api" },
  "waifu.best": { status: "alive",  note: "waifu.im ka OFFICIAL replacement (MIT, Go+PG). api.waifu.best/images", type: "api" },
  "waifu.im":   { status: "dead",   note: "24 Oct 2026 ko PERMANENTLY band. Migrate → waifu.best", type: "api" },
  "waifu.pics": { status: "dead",   note: "API band, TLS cert fail", type: "api" },
  "nekos.life": { status: "dead",   note: "NSFW endpoints officially removed", type: "api" },
  nekosia:      { status: "banned", note: "SFW only — NSFW nahi deta", type: "api" },
  hmtai:        { status: "dead",   note: "ENOTFOUND — domain gone", type: "api" },
  klipy:        { status: "keyed",  note: "⚠️ ToS: server-side bot use ke liye approval chahiye", type: "gif" },
};

// Status → emoji + label
const STATUS_META = {
  alive:  { emoji: "✅", label: "CHALTA HAI",  color: 0x57f287, order: 1 },
  keyed:  { emoji: "🔑", label: "KEY CHAHIYE", color: 0xfee75c, order: 2 },
  weak:   { emoji: "⚠️", label: "UNSTABLE",    color: 0xffa500, order: 3 },
  scrape: { emoji: "🕸️", label: "SCRAPING",    color: 0xffa500, order: 4 },
  banned: { emoji: "🚫", label: "NSFW BANNED", color: 0xed4245, order: 5 },
  dead:   { emoji: "☠️", label: "DEAD",        color: 0x99aab5, order: 6 },
  fake:   { emoji: "❌", label: "EXIST NAHI",  color: 0x99aab5, order: 7 },
};

// ============================================================
//  NSFW — naye sources (user-list se, Dec 2026)
// ============================================================

// ── HITOMI.LA — doujinshi/manga pages, NO KEY ──
// API: ltn.hitomi.la/galleries/{id}.js  → galleryinfo JSON
// Image: {sub}.hitomi.la/galleries/{id}/{file}.{ext}
// ⚠️ Complex: index + nozomi search + hash-based image URLs
//    Simple approach: random gallery ID → gallery info → first image
async function fetchHitomiNsfw() {
  return dedupe(async () => {
    try {
      // Random gallery ID (popular range)
      const gid = 1000000 + Math.floor(Math.random() * 2000000);
      const js = await fetch(`https://ltn.hitomi.la/galleries/${gid}.js`, {
        signal: AbortSignal.timeout(12000),
        headers: { "User-Agent": "MechanBot/3.0 (Discord companion bot)", Referer: "https://hitomi.la/" },
      }).then((r) => (r.ok ? r.text() : null));
      if (!js) return null;

      const m = js.match(/galleryinfo\s*=\s*(\{[\s\S]*\})/);
      if (!m) return null;
      const info = JSON.parse(m[1]);
      const files = info.files || [];
      if (!files.length) return null;

      const f = pickRandom(files);
      if (!f?.hash || !f?.name) return null;

      // subdomain: a{1 or 2}.hitomi.la based on last digit
      const lastDigit = gid % 10;
      const sub = lastDigit === 1 ? "a2" : "a1";
      // image path uses hash
      const h = f.hash;
      const ext = (f.name.split(".").pop() || "webp").toLowerCase();
      const dir = h.slice(-1) + "/" + h.slice(-3, -1);
      const url = `https://${sub}.hitomi.la/galleries/${gid}/${dir}/${h}.${ext}`;

      // ⚠️ hitomi image URL galat ho sakta hai — verify karo
      const head = await fetch(url, {
        method: "HEAD",
        signal: AbortSignal.timeout(8000),
        headers: { "User-Agent": "MechanBot/3.0", Referer: "https://hitomi.la/" },
      }).then((r) => r.ok).catch(() => false);

      return head ? url : null;
    } catch (e) {
      console.error("hitomi nsfw:", e?.message);
      return null;
    }
  }, 3);
}

// ── NEKOHOUSE.SU — Kemono-clone, NO KEY ──
// API: /api/v1/posts?limit=N  (Kemono-compatible)
async function fetchNekohouseNsfw() {
  return dedupe(async () => {
    try {
      const data = await json("https://nekohouse.su/api/v1/posts?limit=20");
      const posts = Array.isArray(data) ? data : data?.posts;
      if (!Array.isArray(posts) || !posts.length) return null;

      // Post ke attachments/images se URL nikalo
      const urls = [];
      for (const post of posts) {
        // attachments
        for (const a of post.attachments || []) {
          if (a?.path) urls.push(`https://nekohouse.su${a.path.startsWith("/") ? "" : "/"}${a.path}`);
        }
        // preview / thumb
        if (post.file?.path) {
          urls.push(`https://nekohouse.su${post.file.path.startsWith("/") ? "" : "/"}${post.file.path}`);
        }
      }
      const img = urls.filter((u) => /\.(jpe?g|png|gif|webp)$/i.test(u));
      if (!img.length) return null;
      const fresh = img.filter((u) => !recentUrls.has(u));
      return pickRandom(fresh.length ? fresh : img);
    } catch (e) {
      console.error("nekohouse nsfw:", e?.message);
      return null;
    }
  }, 2);
}

// ── NEKOS.FUN — anime SFW+NSFW, NO KEY ──
// API: nekos.fun/api/{endpoint}  → { image: "url" }
const NEKOS_FUN_NSFW = ["lewd", "gasm", "ass", "hentai", "milf", "oral", "paizuri", "ecchi", "ero", "orgy", "blowjob", "boobs", "bdsm", "yuri", "feet", "cum", "solo", "rough"];
const NEKOS_FUN_SFW = ["waifu", "neko", "kitsune", "hug", "pat", "kiss", "cuddle", "slap", "tickle", "poke", "smug", "baka", "wave", "poke", "happy", "blush", "dance", "cringe", "kick", "peck", "pout", "shrug", "sleep", "spank", "stare", "think", "thumbsup", "wag"];

async function fetchNekosFun(endpoint = "lewd") {
  return dedupe(async () => {
    try {
      const data = await json(`https://nekos.fun/api/${encodeURIComponent(endpoint)}`);
      return data?.image || null;
    } catch (e) {
      return null;
    }
  }, 2);
}

// ── IMGUR — ⚠️ DEAD for NSFW (ToS 2023: explicit content banned) ──
// Sirf gallery/search ke liye — NSFW ke liye KABHI nahi hoga.
// Isliye NSFW chain mein nahi daala.

// ── UNSPLASH / PEXELS / PIXABAY — ⚠️ DEAD for NSFW ──
// Teen stock photo APIs — inki ToS explicit content ban karti hai.
// Sirf SFW wallpapers ke liye. NSFW chain mein nahi.

// ============================================================
//  NSFW — nekos.moe (tagged search, no key)
// ============================================================
async function fetchNekosMoe() {
  return dedupe(async () => {
    try {
      const data = await json("https://nekos.moe/api/v1/random/image?nsfw=true&count=5");
      const imgs = (data.images || []).map((i) => `https://nekos.moe/image/${i.id}.jpg`);
      if (!imgs.length) return null;
      const fresh = imgs.filter((u) => !recentUrls.has(u));
      return pickRandom(fresh.length ? fresh : imgs);
    } catch (e) {
      console.error("nekos.moe random:", e?.message);
      return null;
    }
  }, 2);
}

async function fetchNekosMoeTagged(tagList) {
  const tags = Array.isArray(tagList) ? tagList : [tagList];
  for (const tag of tags) {
    const url = await dedupe(async () => {
      try {
        const data = await json("https://nekos.moe/api/v1/random/image", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ nsfw: true, tags: [tag], count: 1 }),
        });
        const img = data.images?.[0];
        return img ? `https://nekos.moe/image/${img.id}.jpg` : null;
      } catch (e) {
        return null;
      }
    }, 2);
    if (url) return url;
  }
  return null;
}

// ============================================================
//  NSFW — konachan.net (explicit rated, no key)
// ============================================================
// Moebooru API: /post.json?tags=rating:explicit+tag&limit=100
// Ye tags booru-style hote hain (underscores)
const KONACHAN_TAGS = {
  boobs: "rating%3Aexplicit+breasts",
  anal: "rating%3Aexplicit+anal",
  pussy: "rating%3Aexplicit+pussy",
  blowjob: "rating%3Aexplicit+fellatio",
  cum: "rating%3Aexplicit+cum",
  masturbation: "rating%3Aexplicit+masturbation",
  hentai: "rating%3Aexplicit+sex",
  ero: "rating%3Aquestionable+cleavage",
  ahegao: "rating%3Aexplicit+ahegao",
  yuri: "rating%3Aexplicit+yuri",
  nsfwNeko: "rating%3Aexplicit+animal_ears",
  nsfw_pic: "rating%3Aexplicit",
  booru: "rating%3Aexplicit",
  gif: "rating%3Aexplicit",
  hentai_gif: "rating%3Aexplicit",
  nsfw_gif: "rating%3Aexplicit",
  neko: "rating%3Aexplicit+animal_ears",
};

async function fetchKonachan(category) {
  const tags = KONACHAN_TAGS[category] || KONACHAN_TAGS[category?.toLowerCase?.()] || "rating%3Aexplicit";
  return dedupe(async () => {
    try {
      const page = Math.floor(Math.random() * 20) + 1;
      const url = `https://konachan.net/post.json?tags=${tags}&limit=50&page=${page}`;
      const posts = await json(url);
      if (!Array.isArray(posts) || !posts.length) return null;
      // bade images prefer karo, aur sirf rating e/q dekho
      const usable = posts
        .filter((p) => p.file_url && p.rating !== "s")
        .sort((a, b) => (b.width * b.height) - (a.width * a.height))
        .slice(0, 25);
      if (!usable.length) return null;
      return pickRandom(usable).file_url;
    } catch (e) {
      return null;
    }
  }, 2);
}

// ============================================================
//  NSFW — hmtai (optional, mostly dead)
// ============================================================
let hmtaiNsfw = {};
try {
  const HMtai = require("hmtai");
  const inst = typeof HMtai === "function" ? new HMtai() : HMtai;
  hmtaiNsfw = inst?.nsfw || {};
} catch (_) {}

const HMTAI_ALIASES = {
  boobs: ["boobs", "boob", "oppai", "big_boobs"],
  anal: ["anal", "ass"],
  pussy: ["pussy"],
  blowjob: ["blowjob", "bj"],
  cum: ["cum", "creampie"],
  masturbation: ["masturbation", "solo"],
  hentai: ["hentai", "classic"],
  ero: ["ero"],
  ahegao: ["ahegao"],
  yuri: ["yuri"],
  nsfwNeko: ["nsfwNeko"],
  gif: ["gif"],
};

async function fetchHmtai(category, wantGif) {
  try {
    if (wantGif && typeof hmtaiNsfw.gif === "function") return await hmtaiNsfw.gif();
    const keys = HMTAI_ALIASES[category] || [category];
    for (const k of keys) {
      const fn = hmtaiNsfw[k];
      if (typeof fn === "function") return await fn();
    }
    if (typeof hmtaiNsfw.hentai === "function") return await hmtaiNsfw.hentai();
  } catch (_) {}
  return null;
}

// ============================================================
//  NSFW — MASTER (5 sources, priority: purrbot → nekos.moe → konachan)
// ============================================================
async function nsfwImage(category, wantGif = false) {
  const tried = [];

  // ⚠️ Dec 2026 — chain mein sirf ALIVE sources.
  // Dead hataye: hmtai (ENOTFOUND), nekosia (SFW only), nekos.life (NSFW removed).
  // Naye add kiye: gelbooru, rule34, yande.re, e621, tbib.
  // Details: docs/NSFW-SOURCES.md
  const attempts = [
    // ── Tier 1: GIF sources (best for "gif" maangne par) ──
    ["purrbot", () => fetchPurrbotNsfw(category, wantGif)],

    // ── Tier 2: no-key, reliable, big ──
    ["danbooru", () => fetchDanbooruNsfw(category)],
    ["nekos.moe", () => (wantGif
      ? fetchNekosMoeTagged(["animated", "gif"])
      : fetchNekosMoeTagged(BOORU_TAGS[category] || BOORU_TAGS[category?.toLowerCase?.()] || ["nude"]))],
    ["konachan", () => fetchKonachan(category)],

    // ── Tier 3: naye verified no-key sources ──
    ["yande.re", () => fetchYandereNsfw(category)],
    ["tbib", () => fetchTbibNsfw(category)],
    ["e621", () => fetchE621Nsfw(category)],
    ["nekos.fun", () => fetchNekosFun(NEKOS_FUN_NSFW[Math.floor(Math.random() * NEKOS_FUN_NSFW.length)])],
    ["nekohouse", () => fetchNekohouseNsfw()],
    ["hitomi", () => fetchHitomiNsfw()],

    // ── Tier 4: key chahiye (agar env mein hai to chalega, warna skip) ──
    ["gelbooru", () => fetchGelbooruNsfw(category)],
    ["rule34", () => fetchRule34Nsfw(category)],

    // ── Tier 5: unstable / closing (fallback) ──
    ["waifu.best", () => fetchWaifu(true, wantGif)],
    ["nekobot", () => fetchNekobot(category)],
  ];

  for (const [name, fn] of attempts) {
    if (config.nsfwSource !== "auto" && config.nsfwSource !== name && name !== "purrbot") continue;
    try {
      const u = await fn();
      if (u) return u;
      tried.push(name);
    } catch (e) {
      tried.push(name);
    }
  }

  // Last resort — random tagged
  const random = await fetchNekosMoe();
  if (random) return random;

  console.warn(`NSFW fail. Tried: ${tried.join(", ")}`);
  return null;
}

// ============================================================
//  nekos.moe tag map (NSFW categories → booru tags)
// ============================================================
const BOORU_TAGS = {
  boobs: ["breasts", "large_breasts", "nipples", "cleavage", "nude"],
  anal: ["anal", "ass", "nude"],
  pussy: ["pussy", "nude"],
  blowjob: ["blowjob", "oral", "fellatio", "nude"],
  cum: ["cum", "cumshot", "nude"],
  masturbation: ["masturbation", "solo", "nude"],
  hentai: ["hentai", "sex", "nude"],
  ero: ["sexy", "swimsuit", "cleavage", "ero"],
  ahegao: ["ahegao", "nude"],
  yuri: ["yuri", "nude"],
  nsfwNeko: ["animal_ears", "neko", "nude"],
  gif: ["animated", "gif"],
  nsfw_pic: ["nude", "hentai"],
  booru: ["nude", "hentai"],
  hentai_gif: ["animated", "gif", "nude"],
  nsfw_gif: ["animated", "gif"],
  neko: ["animal_ears", "nude"],
};

// ============================================================
//  GIFs — emotion/action ke hisaab se (SFW, multi-source)
// ============================================================
const ACTION_TO_NEKOS_BEST = {
  hug: "hug", pat: "pat", kiss: "kiss", slap: "slap", cuddle: "cuddle",
  poke: "poke", tickle: "tickle", bite: "bite", wave: "wave", smile: "smile",
  wink: "wink", blush: "blush", highfive: "highfive", handhold: "handhold",
  feed: "feed", bonk: "bonk", yeet: "yeet", dance: "dance", cry: "cry",
  laugh: "laugh", angry: "angry", thumbsup: "thumbsup",
  // naye
  pat_sleepy: "pat", comfort: "hug", celebrate: "dance", tease: "smirk",
};

/**
 * Ek action ke liye 4 keyless sources try karo.
 * Order: nekos.best (best quality) → gifukai → otakugifs → purrbot
 * Sab fail ho to null (caller next action try karega).
 */
async function gifFromAnySource(action) {
  const act = String(action || "").toLowerCase();
  return (
    (await fetchNekosBest(act)) ||
    (await fetchGifukai(act)) ||
    (await fetchOtakugifs(act)) ||
    (await fetchPurrbotGifExtra(act))
  );
}

async function sfwGif(keyword = "") {
  const kw = (keyword || "").toLowerCase();

  // 1) direct action match — 4 sources ka cascade (koi ek to degi hi)
  for (const [k, action] of Object.entries(ACTION_TO_NEKOS_BEST)) {
    if (kw.includes(k) || kw.includes(k.replace("_", " "))) {
      const u = await gifFromAnySource(action);
      if (u) return u;
    }
  }

  // 2) emotion-based routing
  const routes = [
    [["sad", "cry", "hurt", "rona", "dukh"], ["cry", "sad"]],
    [["happy", "khush", "excited", "party", "celebrat"], ["dance", "happy", "yeet"]],
    [["angry", "gussa", "jealous", "pout", "naraz"], ["angry", "pout"]],
    [["wink", "flirt", "seduct"], ["wink", "teehee"]],
    [["bye", "goodbye", "alvida", "farewell"], ["wave", "blowkiss"]],
    [["kiss", "pyaar", "love", "romantic"], ["kiss", "blowkiss", "peck"]],
    [["hug", "cuddle", "comfort", "miss"], ["hug", "cuddle"]],
    [["blush", "shy", "sharm"], ["blush"]],
    [["laugh", "haha", "funny", "mazak"], ["laugh", "teehee"]],
    [["sleep", "neend", "tired", "thak"], ["sleep", "yawn"]],
    [["morning", "subah"], ["smile", "wave"]],
    [["sorry", "maafi"], ["cry", "pat"]],
    [["thanks", "shukriya"], ["smile", "thumbsup"]],
    [["bored", "bore"], ["bored", "think"]],
    [["proud", "congrat", "shabash"], ["dance", "highfive"]],
    [["scared", "dar", "afraid"], ["shocked", "cry"]],
  ];
  for (const [keys, actions] of routes) {
    if (keys.some((k) => kw.includes(k))) {
      for (const a of actions) {
        const u = await gifFromAnySource(a);
        if (u) return u;
      }
    }
  }

  // 3) fallback — cute default (ab 9 sources)
  return (
    (await fetchNekosBest("happy")) ||
    (await fetchGifukai("happy")) ||
    (await fetchOtakugifs("happy")) ||
    (await fetchNekosBest("smile")) ||
    (await fetchGifukai("smile")) ||
    (await fetchPurrbotSfw("neko", "gif")) ||
    (await fetchPurrbotGifExtra("happy")) ||
    (await fetchNekosLifeGif()) ||
    (await fetchWaifu(false, true))
  );
}

// ============================================================
//  Tenor search (optional free key)
// ============================================================
/**
 * GIF search — Tenor DEAD hai (Google ne 30 June 2026 ko band kar diya).
 *
 * Ab 3 providers support hain, priority order:
 *   1. Klipy  (Tenor-compatible, Discord khud ise use karta hai)
 *      GET https://api.klipy.com/v2/search?q=...&key=...&limit=20
 *      → .results[].media_formats.gif.url  (Tenor jaisa hi shape!)
 *   2. Giphy  (Tenor-compatible v2 endpoint bhi hai)
 *      GET https://api.giphy.com/v1/gifs/search?q=...&api_key=...&limit=20
 *      → .data[].images.original.url
 *   3. Tenor  (legacy — agar kisi ke paas purani key bachi ho)
 *
 * Env:
 *   KLIPY_API_KEY   (recommended — Discord bhi yahi use karta hai)
 *   GIPHY_API_KEY
 *   TENOR_API_KEY   (dead, sirf legacy)
 */
async function searchGif(query) {
  const q = query || "anime happy";

  const klipyKey = process.env.KLIPY_API_KEY;
  const giphyKey = process.env.GIPHY_API_KEY;
  const tenorKey = process.env.TENOR_API_KEY;

  // ── 1. Klipy (Tenor-compatible response shape) ──
  if (klipyKey) {
    const hit = await dedupe(async () => {
      try {
        const params = new URLSearchParams({
          key: klipyKey, q, limit: "20", contentfilter: "high",
        });
        const data = await json(`https://api.klipy.com/v2/search?${params}`);
        const urls = (data.results || [])
          .map((r) => r?.media_formats?.gif?.url || r?.media_formats?.mediumgif?.url || r?.url)
          .filter(Boolean);
        return urls.length ? pickRandom(urls) : null;
      } catch { return null; }
    }, 2);
    if (hit) return hit;
  }

  // ── 2. Giphy ──
  if (giphyKey) {
    const hit = await dedupe(async () => {
      try {
        const params = new URLSearchParams({
          api_key: giphyKey, q, limit: "20", rating: "pg-13",
        });
        const data = await json(`https://api.giphy.com/v1/gifs/search?${params}`);
        const urls = (data.data || [])
          .map((r) => r?.images?.original?.url || r?.images?.downsized?.url)
          .filter(Boolean);
        return urls.length ? pickRandom(urls) : null;
      } catch { return null; }
    }, 2);
    if (hit) return hit;
  }

  // ── 3. Tenor legacy ──
  if (tenorKey) {
    const hit = await dedupe(async () => {
      try {
        const params = new URLSearchParams({
          key: tenorKey, q, limit: "20",
          media_filter: "minimal", contentfilter: "high",
        });
        const data = await json(`https://tenor.googleapis.com/v2/search?${params}`);
        const urls = (data.results || [])
          .map((r) => r?.media_formats?.gif?.url)
          .filter(Boolean);
        return urls.length ? pickRandom(urls) : null;
      } catch { return null; }
    }, 2);
    if (hit) return hit;
  }

  return null;
}

// ============================================================
//  🎭 EMOTION → GIF ENGINE
// ============================================================
const EMOTION_MAP = [
  { emotion: "sad", keywords: ["sad", "dukh", "rona", "ro raha", "ro rahi", "cry", "hurt", "takleef", "bura lag", "udaas", "depress", "tut gaya", "toot gaya", "heartbreak", "ansu", "aansu", "broke down", "dard", "pareshan", "tanha", "akela", "alone"], actions: ["cry"], gifs: ["cry"] },
  { emotion: "comfort", keywords: ["hug", "gale", "cuddle", "sambhal", "main hun na", "tension mat", "don't worry", "relax", "shant", "calm", "comfort", "sukoon"], actions: ["hug", "cuddle"], gifs: ["hug"] },
  { emotion: "happy", keywords: ["khush", "happy", "maza", "accha laga", "great", "awesome", "yay", "wah", "badhiya", "excited", "zabardast", "amazing", "party", "celebrate", "jeet", "win", "pass ho", "mubarak"], actions: ["dance", "happy"], gifs: ["dance"] },
  { emotion: "excited", keywords: ["excited", "can't wait", "intezaar", "josh", "wow", "omg", "arre wah", "bohot accha", "superb", "love it"], actions: ["yeet", "dance"], gifs: ["jump"] },
  { emotion: "love", keywords: ["i love you", "pyar", "pyaar", "love you", "jaan", "meri jaan", "dil", "ishq", "mohabbat", "sweetheart", "cutie", "babu", "shona", "kiss", "choom", "pyaar hai"], actions: ["kiss", "hug", "blush"], gifs: ["kiss"] },
  { emotion: "romantic", keywords: ["romantic", "date", "candle", "shaam", "stars", "chand", "moon", "tanhai", "romance", "flirt", "seduce"], actions: ["kiss", "blush", "wink"], gifs: ["romantic"] },
  { emotion: "jealous", keywords: ["jealous", "jalna", "jal rahi", "kaun hai wo", "kisi aur", "ex", "gf", "girlfriend", "doosri", "dusri", "possessive", "mera hi", "sirf mera"], actions: ["angry", "pout"], gifs: ["jealous"] },
  { emotion: "angry", keywords: ["gussa", "angry", "naraz", "krodh", "badtameez", "pagal", "chup", "frustrat", "irritat", "annoy"], actions: ["angry", "bonk", "slap"], gifs: ["angry"] },
  { emotion: "shy", keywords: ["sharm", "shy", "blush", "laal", "chehra lal", "embarrass", "sharminda", "haya", "nervous"], actions: ["blush"], gifs: ["blush"] },
  { emotion: "missing", keywords: ["miss", "yaad", "yaad aa", "kahan the", "kahan ho", "wait kiya", "intezaar kiya", "bahut din", "long time", "door"], actions: ["hug", "pat"], gifs: ["hug"] },
  { emotion: "sleepy", keywords: ["neend", "sleep", "sona", "so ja", "good night", "gn", "raat", "thak gaya", "tired", "yawn", "drowsy", "bed", "so rahi", "so raha"], actions: ["sleep", "yawn", "pat"], gifs: ["sleepy"] },
  { emotion: "morning", keywords: ["good morning", "gm", "subah", "uth gaya", "uthi", "jag gaya", "morning"], actions: ["smile", "wave"], gifs: ["morning"] },
  { emotion: "greeting", keywords: ["hello", "hi", "hey", "namaste", "namaskar", "kaise ho", "kya haal", "kya chal raha", "sup", "yo"], actions: ["wave", "smile", "nya"], gifs: ["wave"] },
  { emotion: "bye", keywords: ["bye", "goodbye", "alvida", "chalta hun", "ja raha", "ja rahi", "milte hain", "phir milenge", "see you", "tata", "ok bye"], actions: ["wave", "blowkiss"], gifs: ["wave"] },
  { emotion: "sorry", keywords: ["sorry", "maafi", "maaf", "galti", "bhool", "maine galti", "please maaf"], actions: ["cry", "pat"], gifs: ["sorry"] },
  { emotion: "thanks", keywords: ["thank", "thanks", "shukriya", "dhanyavad", "thx", "grateful", "meherbani"], actions: ["smile", "blush", "highfive"], gifs: ["thanks"] },
  { emotion: "bored", keywords: ["bore", "boring", "kuch nahi kar", "time pass", "bore ho", "kya karun"], actions: ["bored", "think"], gifs: ["bored"] },
  { emotion: "proud", keywords: ["proud", "congrat", "congrats", "shabash", "well done", "kamaal", "talent", "achha kiya", "topper"], actions: ["highfive", "dance", "thumbsup"], gifs: ["proud"] },
  { emotion: "scared", keywords: ["dar", "scared", "darr", "bhoot", "afraid", "ghabra", "tension"], actions: ["shocked", "cry"], gifs: ["scared"] },
  { emotion: "hungry", keywords: ["bhookh", "hungry", "khana", "food", "khaana", "biryani", "pizza", "bhukh lagi"], actions: ["feed", "nom"], gifs: ["hungry"] },
  { emotion: "sick", keywords: ["bimar", "sick", "tabiyat", "bukhar", "fever", "hospital", "throat", "cold", "khansi"], actions: ["pat", "cry"], gifs: ["sick"] },
  { emotion: "cute", keywords: ["cute", "pyara", "adorable", "kawaii", "sundar", "beautiful", "pretty", "gorgeous"], actions: ["blush", "smile"], gifs: ["cute"] },
  { emotion: "playful", keywords: ["tease", "masti", "mazak", "joke", "haha", "lol", "funny", "hasna", "mazaak"], actions: ["laugh", "teehee", "poke"], gifs: ["laugh"] },
  { emotion: "proud_love", keywords: ["love you", "i love", "dil se", "saccha", "true love"], actions: ["kiss", "hug"], gifs: ["love"] },
];

function detectEmotion(text) {
  if (!text) return null;
  const t = String(text).toLowerCase();
  let best = null;
  let bestScore = 0;
  let hits = 0;
  for (const entry of EMOTION_MAP) {
    let score = 0;
    let h = 0;
    for (const kw of entry.keywords) {
      // ⚠️ Word boundary zaroori hai — warna "khaya" mein "haya" (shy)
      //    match ho jaata hai, "khana khaya" par shy GIF aata tha.
      //    Regex escape karo kyunki keywords mein special char ho sakte hain.
      const safe = kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp("(^|[^a-z0-9])" + safe + "($|[^a-z0-9])", "i");
      if (re.test(t)) { score += kw.length > 5 ? 3 : 2; h++; }
    }
    if (score > bestScore) {
      bestScore = score;
      best = entry;
      hits = h;
    }
  }
  // Score 2 = ek saaf emotional keyword mila ("miss", "sorry", "khush").
  // Score 0 = normal baat ("kya kar rahe ho", "haan theek hai") — koi GIF nahi.
  //
  // ⚠️ Ye threshold sahi tha. Asli problem PROMT mein thi ("har 2-3
  //    messages par GIF ZAROORI") + web par cooldown nahi tha.
  //    Wo dono ab fix ho gaye hain.
  return bestScore >= 2 ? best : null;
}

async function emotionGif(emotionKey, isNsfw = false) {
  const entry = EMOTION_MAP.find((e) => e.emotion === emotionKey);
  if (!entry) return sfwGif("");
  for (const action of entry.actions) {
    const u = await fetchNekosBest(action);
    if (u) return u;
  }
  // purrbot fallback
  for (const action of entry.actions.slice(0, 2)) {
    const u = await fetchPurrbotSfw(action, "gif");
    if (u) return u;
  }
  return (await fetchNekosLifeGif()) || (await fetchWaifu(false, true));
}

async function autoEmotionGif(userText, replyText, isNsfw, chance = 1.0) {
  if (Math.random() > chance) return null;
  const emo = detectEmotion(replyText) || detectEmotion(userText);
  if (!emo) return null;
  const gif = await emotionGif(emo.emotion, isNsfw);
  return gif ? { gif, emotion: emo.emotion } : null;
}

module.exports = {
  remember, isRecent,
  // SFW
  fetchWaifu, fetchWaifuBestFacets, fetchWaifuTheme, fetchNekosBest, fetchWaifuPics,
  fetchPurrbotSfw, fetchNekosLifeGif, sfwImage,
  fetchGifukai, fetchOtakugifs, fetchPurrbotGifExtra, gifFromAnySource,
  gifukaiAnimeName,
  // v5 — naye verified sources
  fetchNekosia, fetchNekosiaNsfw, fetchNekosApi, fetchDanbooru, fetchDanbooruNsfw,
  fetchSafebooru, fetchKonachanNet, fetchPicRe, fetchNekobot, imageArtist,
  NEKOSIA_CATEGORIES, DANBOORU_TAGS, NEKOBOT_TYPES,
  // NSFW
  fetchNekosMoe, fetchNekosMoeTagged, fetchPurrbotNsfw, fetchKonachan,
  PURRBOT_NSFW, PURRBOT_NSFW_VALID,
  fetchGelbooruNsfw, fetchRule34Nsfw, fetchYandereNsfw, fetchE621Nsfw, fetchTbibNsfw,
  booruTags, booruKeyStatus, keyTest, getLastError, noteError, cleanCred, cleanUid,
  fetchHitomiNsfw, fetchNekohouseNsfw, fetchNekosFun,
  NEKOS_FUN_NSFW, NEKOS_FUN_SFW,
  NSFW_SOURCE_STATUS, STATUS_META,
  nsfwImage,
  // GIFs
  sfwGif, searchGif,
  // Emotion
  detectEmotion, emotionGif, autoEmotionGif, EMOTION_MAP,
  // constants
  BOORU_TAGS, NEKOS_BEST_ALL, WAIFU_IM_SFW_TAGS,
  PURRBOT_SFW_IMG, PURRBOT_SFW_GIF, WAIFU_PICS_SFW,
  GIFUKAI_ACTIONS, OTAKUGIFS_ACTIONS, PURRBOT_GIF_EXTRA,
};
