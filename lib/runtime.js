/**
 * lib/runtime.js — Live settings jo panel se badalte hain
 *
 * Problem: bot ke saare toggles config.js / env se aate hain — restart
 * ke bina badalna possible nahi tha. Panel se jab kuch change karo to
 * wo yahan save ho, aur bot ke gates isi ko poochhein.
 *
 * Design:
 *   • Ek simple object jo store ke `global.runtime` mein persist hota hai
 *   • DEFAULT_RUNTIME se merge — purane store mein naye keys nahi hote,
 *     unka default value use hota hai (migration-free)
 *   • `get()` / `set()` / `patch()` — sab synchronous, koi await nahi
 *   • Har change ka log + `updatedAt` (panel mein dikhta hai)
 *
 * Kya-kya control hota hai:
 *   botEnabled     → poora bot on/off (slash commands + chat)
 *   chatEnabled    → sirf chat replies on/off
 *   voiceEnabled   → voice replies allowed?
 *   proactiveEnabled → Mechan khud message kare ya na kare
 *   nsfwEnabled    → 18+ mode globally allowed?
 *   webChatEnabled → website chat on/off
 *   webRealEnabled → 🌍 real mode button on/off
 *   xpPerMessage   → har message par XP
 *   heartsPerMessage → har message par hearts
 *   gifCooldownMin → GIF cooldown (minutes)
 *   replyChance    → kitne % messages ka reply (autoReact ke liye)
 *   temperature    → LLM temperature override
 *   maxTokens      → LLM max tokens
 *   maintenanceMsg → maintenance mode par dikhne wala message
 */

const DEFAULT_RUNTIME = {
  // master switches
  botEnabled: true,
  chatEnabled: true,
  voiceEnabled: true,
  proactiveEnabled: true,
  nsfwEnabled: true,
  webChatEnabled: true,
  webRealEnabled: true,
  webVoiceEnabled: true,

  // economy
  xpPerMessage: 12,
  heartsPerMessage: 1,
  dailyHearts: 50,

  // behaviour
  gifCooldownMin: 3,
  replyChance: 100, // %
  proactiveChance: 12, // %

  // LLM
  temperature: null, // null = config ki default
  maxTokens: null,

  // messaging
  maintenanceMsg: "🌸 Mechan thodi der ke liye rest kar rahi hai — jaldi wapas aayegi!",

  // meta
  updatedAt: 0,
  updatedBy: "default",
};

// Har key ka type — panel validation ke liye
const RUNTIME_SCHEMA = {
  botEnabled: "bool",
  chatEnabled: "bool",
  voiceEnabled: "bool",
  proactiveEnabled: "bool",
  nsfwEnabled: "bool",
  webChatEnabled: "bool",
  webRealEnabled: "bool",
  webVoiceEnabled: "bool",
  xpPerMessage: "int",
  heartsPerMessage: "int",
  dailyHearts: "int",
  gifCooldownMin: "int",
  replyChance: "int",
  proactiveChance: "int",
  temperature: "floatOrNull",
  maxTokens: "intOrNull",
  maintenanceMsg: "str",
};

let _store = null;

/** store inject karo (bot.js startup par) */
function attach(store) {
  _store = store;
  return module.exports;
}

function _data() {
  if (!_store) return { ...DEFAULT_RUNTIME };
  const d = _store.get();
  if (!d.global) d.global = {};
  if (!d.global.runtime) d.global.runtime = {};
  return d.global.runtime;
}

/** meta keys jo schema se alag hain (par return mein chahiye) */
const META_KEYS = new Set(["updatedAt", "updatedBy"]);

/** poora merged runtime — defaults + saved */
function get() {
  const saved = _data();
  const out = { ...DEFAULT_RUNTIME, ...saved };
  // keys jo schema mein nahi hain unhe hatao (safety) — meta keys chhod ke
  for (const k of Object.keys(out)) {
    if (!(k in RUNTIME_SCHEMA) && !META_KEYS.has(k)) delete out[k];
  }
  return out;
}

/** ek key padho */
function flag(key) {
  const v = get()[key];
  return v === undefined ? DEFAULT_RUNTIME[key] : v;
}

/** ek key set karo — validation ke saath */
function set(key, value) {
  if (!(key in RUNTIME_SCHEMA)) return { ok: false, error: `unknown key: ${key}` };
  const type = RUNTIME_SCHEMA[key];
  let v;

  if (type === "bool") {
    if (typeof value === "boolean") v = value;
    else if (value === "true" || value === 1 || value === "1") v = true;
    else if (value === "false" || value === 0 || value === "0") v = false;
    else return { ok: false, error: `${key} must be boolean` };
  } else if (type === "int") {
    v = Math.round(Number(value));
    if (!Number.isFinite(v)) return { ok: false, error: `${key} must be a number` };
    // sane bounds
    const bounds = {
      xpPerMessage: [0, 200], heartsPerMessage: [0, 100], dailyHearts: [0, 10000],
      gifCooldownMin: [0, 1440], replyChance: [0, 100], proactiveChance: [0, 100],
      maxTokens: [64, 8000],
    };
    const [lo, hi] = bounds[key] || [-1e9, 1e9];
    v = Math.max(lo, Math.min(hi, v));
  } else if (type === "intOrNull") {
    if (value === null || value === "" || value === undefined) v = null;
    else {
      v = Math.round(Number(value));
      if (!Number.isFinite(v)) return { ok: false, error: `${key} must be a number or null` };
      v = Math.max(64, Math.min(8000, v));
    }
  } else if (type === "floatOrNull") {
    if (value === null || value === "" || value === undefined) v = null;
    else {
      v = Number(value);
      if (!Number.isFinite(v)) return { ok: false, error: `${key} must be a number or null` };
      v = Math.max(0, Math.min(2, v));
    }
  } else if (type === "str") {
    v = String(value == null ? "" : value).slice(0, 400);
  } else {
    return { ok: false, error: `bad schema type for ${key}` };
  }

  const data = _data();
  data[key] = v;
  data.updatedAt = Date.now();
  // updatedBy panel se set hota hai
  if (_store && _store.save) _store.save();
  return { ok: true, key, value: v };
}

/** ek saath kai keys */
function patch(obj, by = "panel") {
  const changed = [];
  const errors = [];
  for (const [k, v] of Object.entries(obj || {})) {
    if (k === "updatedAt" || k === "updatedBy") continue;
    const r = set(k, v);
    if (r.ok) changed.push(k);
    else errors.push(r.error);
  }
  if (changed.length) {
    // ⚠️ BUG THA: set() har call par updatedAt/updatedBy likhta hai, aur
    //    `_data()` LAZY naya object deta hai. Isliye patch ke baad
    //    get() merge mein saved updatedBy override nahi hota tha.
    //    Ab dono ek hi baar, ek hi save mein.
    const data = _data();
    data.updatedAt = Date.now();
    data.updatedBy = String(by).slice(0, 60);
    if (_store && _store.save) _store.save();
  }
  return { ok: errors.length === 0, changed, errors };
}

/** sab default par wapas */
function reset(by = "panel") {
  if (!_store || !_store.get) return { ok: false };
  const d = _store.get();
  d.global = d.global || {};
  d.global.runtime = {
    ...DEFAULT_RUNTIME,
    updatedAt: Date.now(),
    updatedBy: by,
  };
  if (_store.save) _store.save();
  return { ok: true, runtime: get() };
}

module.exports = {
  DEFAULT_RUNTIME,
  RUNTIME_SCHEMA,
  attach,
  get,
  flag,
  set,
  patch,
  reset,
};
