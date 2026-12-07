/**
 * lib/generate.js — FREE AI image generation (dono type: SFW + NSFW)
 *
 * Sources (sab free, koi paid API nahi):
 *   1. Pollinations  — https://image.pollinations.ai/prompt/{prompt}
 *                      ✅ no key, ✅ no signup, ❌ NSFW nahi (safe filter)
 *                      Limit: ~1 image/45s per IP, 100/day
 *   2. AI Horde      — https://aihorde.net/api/v2
 *                      ✅ no key (anonymous "0000000000"), ✅ NSFW allowed
 *                      Limit: queue-based, 512x512 anonymous max
 *   3. Cloudflare    — optional, agar CLOUDFLARE_* env set ho to use hoga
 *
 * Design:
 *   - Pollinations URL-based hai → instant, koi download nahi
 *   - AI Horde async hai → submit → poll → WebP link (30 min valid)
 *   - Dono fail ho to null return (caller GIF fallback kare)
 */

const config = require('../config');

const POLL_BASE = "https://image.pollinations.ai/prompt";
const HORDE_BASE = "https://aihorde.net/api/v2";
const HORDE_ANON = "0000000000";
const HORDE_AGENT = "MechanDiscordBot:2.1:https://github.com/darshprogamerz-star/DISCORD-BOT";

// ───────────────────────── style presets ─────────────────────────
// Har preset ek alag "trik" hai — anime, realistic, selfie, art...
const STYLES = {
  anime:      { label: "Anime",        suffix: "anime style, detailed illustration, vibrant colors, high quality" },
  realistic:  { label: "Realistic",    suffix: "photorealistic, 8k, detailed skin texture, natural lighting, sharp focus" },
  selfie:     { label: "Selfie",       suffix: "casual smartphone selfie, natural light, slightly soft focus, realistic face" },
  portrait:   { label: "Portrait",     suffix: "portrait photography, bokeh background, professional lighting, 85mm lens" },
  art:        { label: "Digital Art",  suffix: "digital painting, concept art, dramatic lighting, trending on artstation" },
  cute:       { label: "Cute/Kawaii",  suffix: "kawaii style, pastel colors, soft shading, adorable, chibi influence" },
  cyber:      { label: "Cyberpunk",    suffix: "cyberpunk aesthetic, neon lights, futuristic, rain, cinematic" },
  fantasy:    { label: "Fantasy",      suffix: "fantasy art, magical atmosphere, ethereal glow, epic composition" },
  retro:      { label: "Retro Anime",  suffix: "90s anime style, retro cel shading, film grain, nostalgic" },
  sketch:     { label: "Sketch",       suffix: "pencil sketch, monochrome, detailed linework, artistic" },
  cinematic:  { label: "Cinematic",    suffix: "cinematic shot, anamorphic lens, film still, dramatic contrast" },
  korean:     { label: "Korean Style", suffix: "korean manhwa art style, soft colors, beautiful detailed face" },
  chibi:      { label: "Chibi",        suffix: "chibi style, big eyes, tiny body, cute, simple background" },
  watercolor: { label: "Watercolor",   suffix: "watercolor painting, soft washes, artistic, paper texture" },
};

// NSFW-specific style add-ons (AI Horde ke liye — ye filter nahi lagata)
const NSFW_STYLES = {
  nsfw_anime:   "nsfw, anime style, detailed illustration, explicit, high quality",
  nsfw_real:    "nsfw, photorealistic, explicit, detailed skin, natural lighting",
  nsfw_art:     "nsfw, digital art, artistic nude, dramatic lighting, detailed",
  nsfw_hentai:  "nsfw, hentai style, explicit, detailed, anime",
  nsfw_soft:    "nsfw, sensual, soft lighting, suggestive, artistic, boudoir",
};

// ───────────────────────── prompt tamper ─────────────────────────

const NEGATIVE_SFW = "nsfw, nude, naked, explicit, gore, violence, text, watermark, logo, signature, deformed, blurry, bad anatomy, extra limbs, low quality";
const NEGATIVE_NSFW = "gore, violence, text, watermark, logo, signature, deformed, blurry, bad anatomy, extra limbs, low quality, child, kid, minor, loli, shota, underage";

function pickStyle(styleKey) {
  const k = String(styleKey || "anime").toLowerCase();
  return STYLES[k] || STYLES.anime;
}

/**
 * User ka raw idea → clean prompt
 * Kuch safety: agar SFW maanga hai par prompt mein nsfw words hain → scrub
 */
function buildPrompt(idea, styleKey = "anime", nsfw = false) {
  let p = String(idea || "").trim().slice(0, 300);
  if (!p) p = nsfw ? "beautiful woman, artistic pose" : "beautiful anime girl, smiling, gentle expression";

  if (!nsfw) {
    // SFW mode: nsfw hint words hata do warna source block kar dega
    p = p.replace(/\b(nsfw|nude|naked|explicit|hentai|porn|sex|erotic|ahegao|lingerie)\b/gi, "").replace(/\s{2,}/g, " ").trim();
  }
  const st = pickStyle(styleKey);
  const suffix = nsfw ? (NSFW_STYLES[String(styleKey).toLowerCase()] || NSFW_STYLES.nsfw_anime) : st.suffix;
  return `${p}, ${suffix}`;
}

// ───────────────────────── 1. Pollinations (SFW) ─────────────────────────

function pollinationsUrl(prompt, opts = {}) {
  const {
    width = 768,
    height = 768,
    model = "flux",
    seed = null,
    nologo = true,
  } = opts;
  const q = new URLSearchParams({
    width: String(width),
    height: String(height),
    model,
    nologo: nologo ? "true" : "false",
  });
  if (seed != null) q.set("seed", String(seed));
  // prompt path mein encoded
  return `${POLL_BASE}/${encodeURIComponent(prompt)}?${q.toString()}`;
}

/**
 * Pollinations se image URL banao. Ye INSTANT hai — koi await nahi,
 * Discord khud URL fetch karega. Bas URL valid hona chahiye.
 */
function pollinationsImage(idea, styleKey = "anime") {
  const prompt = buildPrompt(idea, styleKey, false);
  return {
    url: pollinationsUrl(prompt, { seed: Math.floor(Math.random() * 1e9) }),
    prompt,
    source: "pollinations",
    style: pickStyle(styleKey).label,
  };
}

/**
 * 🌍 REAL photo — Mechan ki "asli" tasveer (website ke Real mode ke liye).
 *
 * Alag function isliye ki buildPrompt() anime suffix nahi lagaye.
 * Prompt seedha pass hota hai (photorealistic already included hota hai
 * P.realSelfPrompt() se).
 *
 * @param {string} prompt  poora prompt (P.realSelfPrompt se)
 * @param {object} opts    { width, height, model }
 */
function pollinationsRealImage(prompt, opts = {}) {
  const { width = 768, height = 960, model = "flux" } = opts;
  const clean = String(prompt || "").slice(0, 900);
  return {
    url: pollinationsUrl(clean, {
      width,
      height,
      model,
      seed: Math.floor(Math.random() * 1e9),
    }),
    prompt: clean,
    source: "pollinations-real",
    style: "Real",
  };
}

// ───────────────────────── 2. AI Horde (SFW + NSFW) ─────────────────────────

function hordeHeaders() {
  return {
    "Content-Type": "application/json",
    apikey: config.hordeApiKey || HORDE_ANON,
    "Client-Agent": HORDE_AGENT,
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function postJson(url, body, headers, timeoutMs = 20000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: ctl.signal,
    });
    const text = await res.text();
    let data;
    try { data = JSON.parse(text); } catch { data = { raw: text }; }
    if (!res.ok) {
      const err = new Error(`horde ${res.status}: ${data.message || text.slice(0, 180)}`);
      err.status = res.status;
      throw err;
    }
    return data;
  } finally {
    clearTimeout(t);
  }
}

async function getJson(url, headers, timeoutMs = 15000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers, signal: ctl.signal });
    const text = await res.text();
    let data;
    try { data = JSON.parse(text); } catch { data = { raw: text }; }
    return { ok: res.ok, status: res.status, data };
  } finally {
    clearTimeout(t);
  }
}

/**
 * AI Horde par image generate karo.
 * @param {string} idea      user ka prompt
 * @param {string} styleKey  STYLES / NSFW_STYLES key
 * @param {boolean} nsfw     true = adult allowed
 * @param {object} opts      { width, height, steps, timeoutMs }
 * @returns {Promise<{url,prompt,source,style}|null>}
 */
async function hordeImage(idea, styleKey = "anime", nsfw = false, opts = {}) {
  const width = Math.min(opts.width || 512, nsfw ? 768 : 576);
  const height = Math.min(opts.height || 512, nsfw ? 768 : 576);
  const steps = Math.min(opts.steps || 24, 35);
  const waitMs = Math.min(opts.timeoutMs || 75000, 240000);

  const prompt = buildPrompt(idea, nsfw ? (styleKey && String(styleKey).startsWith("nsfw") ? styleKey : "nsfw_anime") : styleKey, nsfw);

  const body = {
    prompt,
    params: {
      width,
      height,
      steps,
      sampler_name: "k_euler_a",
      n: 1,
      cfg_scale: nsfw ? 7 : 6.5,
      karras: true,
    },
    nsfw: !!nsfw,
    censor_nsfw: !nsfw,
    trusted_workers: false,
    models: [],
    r2: true,
  };

  let id;
  try {
    const sub = await postJson(`${HORDE_BASE}/generate/async`, body, hordeHeaders(), 20000);
    id = sub.id;
    if (!id) {
      const m = (sub.message || JSON.stringify(sub)).slice(0, 200);
      console.warn(`[gen] horde submit fail: ${m}`);
      return null;
    }
  } catch (e) {
    console.warn(`[gen] horde submit error: ${e.message}`);
    return null;
  }

  const started = Date.now();
  let wait = 1500;
  while (Date.now() - started < waitMs) {
    await sleep(wait);
    wait = Math.min(Math.round(wait * 1.4), 6000);

    const chk = await getJson(`${HORDE_BASE}/generate/check/${id}`, hordeHeaders());
    if (chk.data && Number(chk.data.faulted) > 0) {
      console.warn(`[gen] horde job faulted (${chk.data.faulted})`);
      return null;
    }
    if (!(chk.data && chk.data.done)) continue;

    const st = await getJson(`${HORDE_BASE}/generate/status/${id}`, hordeHeaders());
    const gens = (st.data && st.data.generations) || [];
    if (!gens.length) {
      console.warn(`[gen] horde status khaali (censored?)`);
      return null;
    }
    const g = gens[0];
    if (g.censored) {
      console.warn(`[gen] horde ne image censor kar di (SFW mode)`);
      return null;
    }
    if (!g.img) return null;
    return {
      url: g.img,
      prompt,
      source: "ai-horde",
      style: nsfw ? "NSFW" : pickStyle(styleKey).label,
      seed: g.seed,
      model: g.model,
    };
  }
  console.warn(`[gen] horde timeout (${Math.round(waitMs / 1000)}s) — queue lambi thi`);
  return null;
}

// ───────────────────────── 3. Cloudflare (optional) ─────────────────────────

async function cloudflareImage(idea, styleKey = "anime") {
  const acct = config.cloudflareAccountId || process.env.CLOUDFLARE_ACCOUNT_ID;
  const tok = config.cloudflareApiToken || process.env.CLOUDFLARE_API_TOKEN;
  if (!acct || !tok) return null;

  const prompt = buildPrompt(idea, styleKey, false);
  try {
    const res = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${acct}/ai/run/@cf/black-forest-labs/flux-1-schnell`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${tok}`, "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, steps: 6 }),
      }
    );
    const data = await res.json();
    if (!res.ok || !data.success) {
      console.warn(`[gen] cloudflare fail: ${JSON.stringify(data.errors || data).slice(0, 160)}`);
      return null;
    }
    const b64 = data.result && data.result.image;
    if (!b64) return null;
    const buf = Buffer.from(b64, "base64");
    return {
      buffer: buf,
      ext: "jpg",
      prompt,
      source: "cloudflare",
      style: pickStyle(styleKey).label,
    };
  } catch (e) {
    console.warn(`[gen] cloudflare error: ${e.message}`);
    return null;
  }
}

// ───────────────────────── public: dono-type generate ─────────────────────────

/**
 * Main entry — SFW image banao.
 * Priority: Cloudflare (agar configured) → AI Horde → Pollinations (instant URL)
 * @returns {Promise<{url?,buffer?,ext?,prompt,source,style}|null>}
 */
async function generateSfw(idea, styleKey = "anime", opts = {}) {
  if (!opts.fast) {
    // 1) Cloudflare FLUX — BEST quality + fast (10k neurons/day free)
    const cf = await cloudflareImage(idea, styleKey);
    if (cf) return cf;
    // 2) AI Horde — good quality, par queue
    const horde = await hordeImage(idea, styleKey, false, opts);
    if (horde) return horde;
  }
  // Pollinations = instant URL fallback (always works, no key)
  const poll = pollinationsImage(idea, styleKey);
  return poll;
}

/**
 * NSFW image banao. Sirf AI Horde (baaki sab filter lagate hain).
 * @returns {Promise<{url,prompt,source,style}|null>}
 */
async function generateNsfw(idea, styleKey = "nsfw_anime", opts = {}) {
  return await hordeImage(idea, styleKey, true, opts);
}

/**
 * Quick URL-only (no await) — jab turant reply chahiye.
 */
function quickSfwUrl(idea, styleKey = "anime") {
  return pollinationsImage(idea, styleKey).url;
}

/**
 * Style list — /genstyles command ke liye
 */
function styleList(nsfw = false) {
  const src = nsfw ? NSFW_STYLES : STYLES;
  return Object.entries(src).map(([key, val]) => ({
    key,
    label: typeof val === "string" ? key.replace(/^nsfw_/, "").replace(/_/g, " ") : val.label,
  }));
}

module.exports = {
  STYLES,
  NSFW_STYLES,
  buildPrompt,
  pollinationsUrl,
  pollinationsImage,
  pollinationsRealImage,
  hordeImage,
  cloudflareImage,
  generateSfw,
  generateNsfw,
  quickSfwUrl,
  styleList,
  HORDE_ANON,
};
