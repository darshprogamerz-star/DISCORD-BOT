// ============================================================
//  Mechan 💕 — Media sources (sab FREE)
//  SFW: waifu.im, nekos.best, nekos.life
//  NSFW: waifu.im, nekos.moe (hmtai optional/dead)
//  Action GIFs (hug/pat/kiss/...): nekos.best
//  Image search (Tenor/Giphy optional free key)
// ============================================================

const recentUrls = new Set();
const MAX_RECENT = 150;

function remember(url) {
  if (!url) return;
  recentUrls.add(url);
  if (recentUrls.size > MAX_RECENT) {
    recentUrls.delete(recentUrls.values().next().value);
  }
}
function isRecent(url) {
  return recentUrls.has(url);
}

async function json(url, opts = {}) {
  const res = await fetch(url, { signal: AbortSignal.timeout(12000), ...opts });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function dedupe(fn, tries = 5) {
  for (let i = 0; i < tries; i++) {
    const url = await fn();
    if (!url) return null;
    if (!recentUrls.has(url)) {
      remember(url);
      return url;
    }
  }
  const url = await fn();
  if (url) remember(url);
  return url;
}

// ---------------- waifu.im (SFW + NSFW + animated) ----------------
async function fetchWaifu(nsfw = false, wantGif = false, tags = null) {
  return dedupe(async () => {
    try {
      const params = new URLSearchParams({
        IsNsfw: nsfw ? "True" : "False",
        IsAnimated: wantGif ? "True" : "False",
        PageSize: "30",
      });
      if (tags) tags.forEach((t) => params.append("IncludedTags", t));
      const data = await json(`https://api.waifu.im/images?${params}`, {
        headers: { "Accept-Version": "v5" },
      });
      const all = (data.items || []).map((i) => i.url).filter(Boolean);
      if (!all.length) return null;
      const fresh = all.filter((u) => !recentUrls.has(u));
      const pool = fresh.length ? fresh : all;
      return pool[Math.floor(Math.random() * pool.length)];
    } catch (e) {
      console.error("waifu.im:", e?.message);
      return null;
    }
  }, 3);
}

// ---------------- nekos.best (SFW action GIFs + neko) ----------------
const NEKOS_BEST_ACTIONS = {
  hug: "hug", pat: "pat", kiss: "kiss", slap: "slap", cuddle: "cuddle",
  waifu: "waifu", neko: "neko", kiss: "kiss", poke: "poke", tickle: "tickle",
  bite: "bite", wave: "wave", smile: "smile", wink: "wink", blush: "blush",
  highfive: "highfive", handhold: "handhold", feed: "feed", bonk: "bonk",
  yeet: "yeet", dance: "dance", cry: "cry", laugh: "laugh", angry: "angry",
  thumbsup: "thumbsup",
};

async function fetchNekosBest(action = "waifu") {
  return dedupe(async () => {
    try {
      const data = await json(`https://nekos.best/api/v2/${action}`);
      return data?.results?.[0]?.url || null;
    } catch (e) {
      console.error("nekos.best:", e?.message);
      return null;
    }
  }, 3);
}

// ---------------- nekos.life (SFW GIF fallback) ----------------
async function fetchNekosLifeGif() {
  return dedupe(async () => {
    try {
      const data = await json("https://nekos.life/api/v2/img/ngif");
      return data.url || null;
    } catch (e) {
      console.error("nekos.life:", e?.message);
      return null;
    }
  }, 3);
}

// ---------------- nekos.moe (NSFW) ----------------
async function fetchNekosMoe() {
  return dedupe(async () => {
    try {
      const data = await json("https://nekos.moe/api/v1/random/image?nsfw=true&count=1");
      const img = data.images?.[0];
      return img ? `https://nekos.moe/image/${img.id}.jpg` : null;
    } catch (e) {
      console.error("nekos.moe random:", e?.message);
      return null;
    }
  }, 3);
}

async function fetchNekosMoeTagged(tagList) {
  const tags = Array.isArray(tagList) ? tagList : [tagList];
  for (const tag of tags) {
    const url = await dedupe(async () => {
      try {
        const data = await json("https://nekos.moe/api/v1/random/image", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ nsfw: true, tags: [tag] }),
        });
        const img = data.images?.[0];
        return img ? `https://nekos.moe/image/${img.id}.jpg` : null;
      } catch (e) {
        console.error(`nekos.moe tagged "${tag}":`, e?.message);
        return null;
      }
    }, 2);
    if (url) return url;
  }
  return null;
}

// ---------------- GIF search (Tenor free key, optional) ----------------
// TENOR_API_KEY free hai: https://developers.google.com/tenor/guides/quickstart
async function searchGif(query) {
  const key = process.env.TENOR_API_KEY;
  if (!key) return null;
  return dedupe(async () => {
    try {
      const params = new URLSearchParams({
        key,
        q: query || "anime happy",
        limit: "20",
        media_filter: "minimal",
        contentfilter: "high",
      });
      const data = await json(`https://tenor.googleapis.com/v2/search?${params}`);
      const urls = (data.results || [])
        .map((r) => r?.media_formats?.gif?.url)
        .filter(Boolean);
      return urls.length ? urls[Math.floor(Math.random() * urls.length)] : null;
    } catch (e) {
      console.error("tenor:", e?.message);
      return null;
    }
  }, 2);
}

// ---------------- waifu.pics (extra SFW fallback) ----------------
async function fetchWaifuPics(category = "waifu") {
  return dedupe(async () => {
    try {
      const data = await json(`https://api.waifu.pics/sfw/${category}`);
      return data.url || null;
    } catch (e) {
      console.error("waifu.pics:", e?.message);
      return null;
    }
  }, 3);
}

// ---------------- category → nekos.moe tags ----------------
const BOORU_TAGS = {
  boobs: ["boobs", "breasts", "large_breasts", "nipples", "nude"],
  anal: ["anal", "anus", "ass", "nude"],
  pussy: ["pussy", "vagina", "nude"],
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
};

// hmtai optional fallback (dead API, gracefully skip)
let hmtai = null;
let hmtaiNsfw = {};
try {
  const HMtai = require("hmtai");
  hmtai = typeof HMtai === "function" ? new HMtai() : HMtai;
  hmtaiNsfw = hmtai?.nsfw || {};
} catch (e) {
  hmtai = null;
}

async function fetchHmtai(category, wantGif) {
  if (!hmtaiNsfw) return null;
  try {
    if (wantGif && typeof hmtaiNsfw.gif === "function") return await hmtaiNsfw.gif();
    if (category && typeof hmtaiNsfw[category] === "function") return await hmtaiNsfw[category]();
    if (typeof hmtaiNsfw.hentai === "function") return await hmtaiNsfw.hentai();
  } catch (e) {
    console.error("hmtai:", e?.message);
  }
  return null;
}

// ---------------- harness public API ----------------
async function nsfwImage(category, wantGif) {
  if (wantGif) {
    return (
      (await fetchWaifu(true, true)) ||
      (await fetchNekosMoeTagged(["animated", "gif"])) ||
      (await fetchHmtai(null, true))
    );
  }
  if (category) {
    const tags = BOORU_TAGS[category] || BOORU_TAGS[category.toLowerCase()] || [category];
    const tagged = await fetchNekosMoeTagged(tags);
    if (tagged) return tagged;
    const h = await fetchHmtai(category, false);
    if (h) return h;
  }
  return (await fetchNekosMoe()) || (await fetchHmtai("hentai", false));
}

// SFW GIF for emotional moments (multi-source)
async function sfwGif(keyword = "") {
  const kw = (keyword || "").toLowerCase();
  const actionMap = [
    [["sad", "cry", "hurt", "rona"], "cry"],
    [["happy", "excited", "khush", "dance"], "dance"],
    [["angry", "jealous", "pout", "gussa"], "angry"],
    [["wink", "flirt", "seductive"], "wink"],
    [["bye", "goodbye", "alvida"], "wave"],
    [["kiss", "pyaar"], "kiss"],
    [["hug", "cuddle"], "hug"],
    [["blush", "shy"], "blush"],
    [["laugh", "haha"], "laugh"],
  ];
  for (const [keys, action] of actionMap) {
    if (keys.some((k) => kw.includes(k))) {
      const u = await fetchNekosBest(action);
      if (u) return u;
    }
  }
  // custom search (Tenor) → fallback nekos.best random
  return (
    (await searchGif(keyword)) ||
    (await fetchNekosBest("happy")) ||
    (await fetchNekosLifeGif()) ||
    (await fetchWaifu(false, true))
  );
}

module.exports = {
  remember,
  isRecent,
  fetchWaifu,
  fetchNekosBest,
  fetchNekosLifeGif,
  fetchWaifuPics,
  fetchNekosMoe,
  fetchNekosMoeTagged,
  nsfwImage,
  sfwGif,
  searchGif,
  BOORU_TAGS,
  NEKOS_BEST_ACTIONS,
};

// ============================================================
//  🎭 EMOTION → GIF ENGINE
//  Message text + Mechan ke reply text dono se emotion detect
//  karke matching GIF laata hai. Emotion mapping Hinglish sab.
// ============================================================

const EMOTION_MAP = [
  { emotion: "sad", keywords: ["sad","dukh","rona","ro raha","ro rahi","cry","hurt","takleef","bura lag","udaas","depress","tut gaya","toot gaya","heartbreak","rona aa","ansu","aansu","broke down","dard","pareshan","tanha","akela","alone"], actions: ["cry","sad"], gifs: ["cry"] },
  { emotion: "comfort", keywords: ["hug","gale","cuddle","sambhal","main hun na","tension mat","don't worry","relax","shant","calm","pyar se","comfort","sukoon"], actions: ["hug","cuddle"], gifs: ["hug","cuddle"] },
  { emotion: "happy", keywords: ["khush","happy","maza","accha laga","great","awesome","yay","wah","badhiya","excited","zabardast","amazing","party","celebrate","jeet","win","pass ho","mubarak"], actions: ["dance","happy","celebrate"], gifs: ["dance","happy"] },
  { emotion: "excited", keywords: ["excited","can't wait","intezaar","josh","wow","omg","arre wah","bohot accha","superb","love it"], actions: ["yeet","dance","excited"], gifs: ["jump","dance"] },
  { emotion: "love", keywords: ["i love you","pyar","pyaar","love you","jaan","meri jaan","dil","ishq","mohabbat","mera","meri","sweetheart","cutie","babu","shona","kiss","choom","pyaar hai"], actions: ["kiss","hug","blush"], gifs: ["kiss","love"] },
  { emotion: "romantic", keywords: ["romantic","date","candle","shaam","stars","chand","moon","tanhai","romance","flirt","seduce"], actions: ["kiss","blush","wink"], gifs: ["romantic","kiss"] },
  { emotion: "jealous", keywords: ["jealous","jalna","jal rahi","kaun hai wo","kisi aur","ex","gf","girlfriend","doosri","dusri","possessive","mera hi","sirf mera"], actions: ["angry","pout"], gifs: ["jealous","angry"] },
  { emotion: "angry", keywords: ["gussa","angry","naraz","krodh","bura","badtameez","pagal","chup","kya kar rahe","frustrat","irritat","annoy"], actions: ["angry","bonk","slap"], gifs: ["angry"] },
  { emotion: "shy", keywords: ["sharm","shy","blush","laal","chehra lal","embarrass","sharminda","haya","nervous"], actions: ["blush","shy"], gifs: ["blush"] },
  { emotion: "missing", keywords: ["miss","yaad","yaad aa","kahan the","kahan ho","wait kiya","intezaar kiya","bahut din","long time","door"], actions: ["hug","pat"], gifs: ["hug","miss"] },
  { emotion: "sleepy", keywords: ["neend","sleep","sona","so ja","good night","gn","raat","thak gaya","tired","yawn","drowsy","bed","so rahi","so raha"], actions: ["pat","cuddle"], gifs: ["sleepy","yawn"] },
  { emotion: "morning", keywords: ["good morning","gm","subah","uth gaya","uthi","jag gaya","morning"], actions: ["smile","wave"], gifs: ["morning","smile"] },
  { emotion: "greeting", keywords: ["hello","hi","hey","namaste","namaskar","kaise ho","kya haal","kya chal raha","sup","yo"], actions: ["wave","smile","happy"], gifs: ["wave","hello"] },
  { emotion: "bye", keywords: ["bye","goodbye","alvida","chalta hun","ja raha","ja rahi","milte hain","phir milenge","see you","tata","ok bye"], actions: ["wave","kiss"], gifs: ["wave","bye"] },
  { emotion: "sorry", keywords: ["sorry","maafi","maaf","galti","bhool","maine galti","please maaf"], actions: ["sad","pat"], gifs: ["sorry","sad"] },
  { emotion: "thanks", keywords: ["thank","thanks","shukriya","dhanyavad","thx","grateful","meherbani"], actions: ["smile","blush","highfive"], gifs: ["thanks","smile"] },
  { emotion: "bored", keywords: ["bore","boring","kuch nahi kar","time pass","boring","bore ho","kya karun"], actions: ["playful","poke"], gifs: ["bored","playful"] },
  { emotion: "proud", keywords: ["proud","congrat","congrats","shabash","well done","kamaal","talent","achha kiya","first","topper"], actions: ["highfive","dance"], gifs: ["proud","celebrate"] },
  { emotion: "scared", keywords: ["dar","scared","darr","bhoot","afraid","nervous","ghabra","tension"], actions: ["hug","comfort"], gifs: ["scared","hug"] },
  { emotion: "hungry", keywords: ["bhookh","hungry","khana","food","khaana","biryani","pizza","bhukh lagi"], actions: ["feed","happy"], gifs: ["hungry","food"] },
  { emotion: "sick", keywords: ["bimar","sick","tabiyat","bukhar","fever","dard","hospital","throat","cold","khansi"], actions: ["pat","comfort"], gifs: ["sick","comfort"] },
  { emotion: "cute", keywords: ["cute","pyara","adorable","kawaii","sundar","beautiful","pretty","gorgeous"], actions: ["blush","smile"], gifs: ["cute","blush"] },
  { emotion: "playful", keywords: ["tease","masti","mazak","joke","haha","lol","funny","hasna","mazaak"], actions: ["laugh","poke","tease"], gifs: ["laugh","playful"] },
  { emotion: "proud", keywords: ["love you","i love","dil se","saccha","true love"], actions: ["kiss","hug"], gifs: ["love"] },
];

// Emotion detection — returns best matching emotion or null
function detectEmotion(text) {
  if (!text) return null;
  const t = text.toLowerCase();
  let best = null;
  let bestScore = 0;
  for (const entry of EMOTION_MAP) {
    let score = 0;
    for (const kw of entry.keywords) {
      if (t.includes(kw)) score += kw.length > 5 ? 3 : 2;
    }
    if (score > bestScore) {
      bestScore = score;
      best = entry;
    }
  }
  return bestScore >= 2 ? best : null;
}

// Emotion se matching GIF fetch karo (multi-source, free)
async function emotionGif(emotionKey, isNsfw = false) {
  const entry = EMOTION_MAP.find((e) => e.emotion === emotionKey);
  if (!entry) return null;

  // 1) nekos.best action endpoints (best quality, free)
  for (const action of entry.actions) {
    const u = await fetchNekosBest(action);
    if (u) return u;
  }

  // 2) waifu.im animated (SFW only me reliable, NSFW partial)
  const w = await fetchWaifu(isNsfw, true);
  if (w) return w;

  // 3) nekos.life ngif
  return await fetchNekosLifeGif();
}

// Auto GIF — message + reply check karke, chance ke saath
// Returns { gif, emotion } or null
async function autoEmotionGif(userText, replyText, isNsfw, chance = 1.0) {
  if (Math.random() > chance) return null;

  // reply text first priority (Mechan ke apne emotion se match kare)
  const replyEmo = detectEmotion(replyText);
  const userEmo = detectEmotion(userText);
  const emo = replyEmo || userEmo;
  if (!emo) return null;

  const gif = await emotionGif(emo.emotion, isNsfw);
  return gif ? { gif, emotion: emo.emotion } : null;
}

module.exports.detectEmotion = detectEmotion;
module.exports.emotionGif = emotionGif;
module.exports.autoEmotionGif = autoEmotionGif;
module.exports.EMOTION_MAP = EMOTION_MAP;
