// ============================================================
//  lib/realmode.js — Real mode ka "anime se chhutkara" layer
//
//  Problem: sirf image commands hi real-aware the. Baaki 165 commands
//  (`/joke` → anime joke, `/scramble` → anime word, `/hangman` → neko
//  hint, `/blush2` → 🌸 emoji, `/gifsearch` → nekos.best URL) real
//  mode mein bhi anime de rahe the — user isi ko "mix" kehta tha.
//
//  Solution: har command ke OUTPUT par ek sanitiser chalao. Command
//  ko dobara likhna nahi padta — sirf jo bahar ja raha hai usse saaf
//  karo. Discord par ye kabhi nahi chalta (_webReal sirf web par).
//
//  Design:
//    • Text: anime words → real equivalents, 🌸/🎌 emoji hatao
//    • Files: anime CDN URL → Pollinations real photo
//    • Game words (hangman/scramble/shuffle) → real vocabulary se
//      dobara banao, taaki answer aur display dono match karein
// ============================================================

// Anime-specific words jo real mode mein nahi chahiye.
// ⚠️ Kashmkash: "cat" allowed hai (real billi hoti hai), "neko" nahi.
const ANIME_WORDS = [
  // identity
  [/\bwaifu\b/gi, "girlfriend"],
  [/\bhusbando\b/gi, "boyfriend"],
  [/\bneko\b/gi, "cat"],
  [/\bcatgirl\b/gi, "girl"],
  [/\bkitsune\b/gi, "fox girl"],
  [/\bkemonomimi\b/gi, ""],
  [/\bhentai\b/gi, "adult"],
  [/\becchi\b/gi, "flirty"],
  [/\bisekai\b/gi, "fantasy world"],
  [/\bsenpai\b/gi, "senior"],
  [/\bkawaii\b/gi, "cute"],
  [/\bchibi\b/gi, "tiny"],
  [/\botaku\b/gi, "fan"],
  [/\bnya+\b/gi, "meow"],
  [/\bdere\b/gi, ""],
  [/\btsundere\b/gi, "shy"],
  [/\byandere\b/gi, "possessive"],
  [/\bmanga\b/gi, "comic"],
  [/\banime\b/gi, "show"],
  [/\b2d\b/gi, "virtual"],
  [/\bcel.?shad\w*\b/gi, "flat"],
  // NSFW category names (command labels mein aate hain)
  [/\bnsfw\s*neko\b/gi, "adult"],
  [/\bnsfw_?pic\b/gi, "adult photo"],
  [/\bnsfw_?gif\b/gi, "adult"],
  [/\bnsfw_?\w+\b/gi, "adult"],
  // phrases
  [/\banime girl\b/gi, "girl"],
  [/\banime style\b/gi, "photo style"],
  [/\banime waifu\b/gi, "girlfriend"],
];

// Emoji jo sirf anime vibe dete hain
const ANIME_EMOJI = /[\u{1F338}\u{1F38C}\u{1F1EF}\u{1F1F5}\u{1F457}\u{1F380}\u{1F98A}]/gu; // 🌸🎌🇯🇵👗🎀🦊

// Anime media CDN — real mode mein inhe kabhi nahi dikhana
const ANIME_CDN_RE =
  /(nekos\.best|nekos\.moe|nekosapi|nekos\.fun|purrbot|danbooru|gelbooru|konachan|yande\.re|waifu\.pics|waifu\.im|waifu\.best|hmtai|gifukai|tbib\.org|e621|nekohouse|hitomi\.la|rule34)/i;

function isAnimeUrl(u) {
  return typeof u === "string" && ANIME_CDN_RE.test(u);
}

/**
 * Text se anime words/emoji hatao.
 * `clean` empty ho jaye to `fallback` return karo.
 */
function cleanText(input, fallback = "") {
  let t = String(input || "");
  if (!t) return t;

  for (const [re, rep] of ANIME_WORDS) t = t.replace(re, rep);

  // Emoji
  t = t.replace(ANIME_EMOJI, "");

  // Double spaces / orphan punctuation
  t = t
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\s+([,.!?])/g, "$1")
    .replace(/\(\s*\)/g, "")
    .replace(/^\s*[-–—:]\s*/gm, "")
    .trim();

  // Poora text hi saaf ho gaya (sirf anime tha) → fallback
  if (!t.replace(/[^\p{L}\p{N}]/gu, "")) return fallback;
  return t;
}

/**
 * Ek snapshot (content + embeds + files + followUps) sanitize karo.
 *
 * `realPhotoFor(scene)` callback se real photo URL aata hai — isse
 * realmode.js ko bot.js/generate.js ke baare mein kuch jaanne ki
 * zaroorat nahi (circular dependency nahi).
 */
function sanitizeSnapshot(snap, realPhotoFor, opts = {}) {
  if (!snap || typeof snap !== "object") return snap;

  const fallbackText = opts.fallbackText || "Ye lo jaan~ 🌷";
  const out = { ...snap };

  // ── content ──
  if (typeof out.content === "string" && out.content) {
    out.content = cleanText(out.content, fallbackText);
  }

  // ── embeds ──
  if (Array.isArray(out.embeds) && out.embeds.length) {
    out.embeds = out.embeds.map((e) => {
      const c = { ...e };
      if (c.title) c.title = cleanText(c.title, "");
      if (c.description) c.description = cleanText(c.description, "");
      if (c.footer?.text) c.footer = { ...c.footer, text: cleanText(c.footer.text, "") };
      if (c.author?.name) c.author = { ...c.author, name: cleanText(c.author.name, "") };

      // embed image/thumbnail anime CDN se → real photo
      const swapImg = (obj) => {
        if (obj && isAnimeUrl(obj.url)) {
          const rp = realPhotoFor ? realPhotoFor("selfie") : null;
          return rp ? { ...obj, url: rp } : undefined;
        }
        return obj;
      };
      if (c.image) {
        const ni = swapImg(c.image);
        if (ni) c.image = ni;
        else delete c.image;
      }
      if (c.thumbnail) {
        const nt = swapImg(c.thumbnail);
        if (nt) c.thumbnail = nt;
        else delete c.thumbnail;
      }
      return c;
    }).filter((e) => e.title || e.description || e.image || e.thumbnail || (e.fields && e.fields.length));
  }

  // ── files ──
  if (Array.isArray(out.files) && out.files.length) {
    out.files = out.files.map((f) => {
      if (isAnimeUrl(f)) {
        const rp = realPhotoFor ? realPhotoFor("selfie") : null;
        return rp || null;
      }
      return f;
    }).filter(Boolean);
  }

  // ── followUps ──
  if (Array.isArray(out.followUps) && out.followUps.length) {
    out.followUps = out.followUps.map((fu) => sanitizeSnapshot(fu, realPhotoFor, opts));
  }

  return out;
}

/**
 * Real-mode game word bank — hangman/scramble/shuffle ke liye.
 * Anime ki jagah roz ki cheezein.
 */
const REAL_WORDS = {
  4: ["chai", "raat", "baarish", "khana", "dost", "ghar", "phone", "kajal"],
  5: ["chaii", "saari", "kitab", "mummy", "papad", "gully", "raste", "sabzi"],
  6: ["chappal", "kursi", "bazaar", "samosa", "college", "station", "shopping"],
  7: ["chaiwala", "khidki", "chhatri", "sardi", "garmi", "monsoon", "cycle", "chocolate"],
  8: ["barish", "namak", "gharwale", "chaipe", "shayari", "kitchen", "balcony"],
};

// Flat list (easy random pick)
const REAL_WORD_POOL = Object.values(REAL_WORDS).flat();

function randomRealWord(minLen = 4, maxLen = 8) {
  const pool = REAL_WORD_POOL.filter((w) => w.length >= minLen && w.length <= maxLen);
  const src = pool.length ? pool : REAL_WORD_POOL;
  return src[Math.floor(Math.random() * src.length)];
}

module.exports = {
  ANIME_WORDS,
  ANIME_CDN_RE,
  ANIME_EMOJI,
  REAL_WORDS,
  REAL_WORD_POOL,
  isAnimeUrl,
  cleanText,
  sanitizeSnapshot,
  randomRealWord,
};
