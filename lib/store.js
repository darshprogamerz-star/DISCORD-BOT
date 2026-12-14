// ============================================================
//  Mechan 💕 — Storage (free, zero-setup, crash-safe)
//  - JSON file persistence (DATA_DIR env se path, default ./data)
//  - Render ke ephemeral disk par restart pe jaata hai, isliye
//    optional: agar user DATABASE_URL ya DATA_JSON_URL de de to
//    remote se backup/restore karte hain (Supabase/Neon free).
//  - Sab kuch in-memory, debounced save — bot slow nahi hoga.
// ============================================================

const fs = require("fs");
const path = require("path");

const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), "data");
const DATA_FILE = path.join(DATA_DIR, "mechan.json");
const SAVE_DEBOUNCE_MS = 2000;

// ---------- default shape ----------
const DEFAULT = {
  version: 1,
  users: {
    // userId: {
    //   name, hearts, xp, level, lastDaily, streak, lastSeen, mood,
    //   facts: [], isBf: false, proposed: false, birthday, annivDate,
    //   hugCount, patCount, kissCount, slapCount, outfit,
    //   reminders: [], stats: { messages, hugs, games, voice }
    // }
  },
  channels: { /* channelId: [{role, content}] */ },
  guilds: { /* guildId: { autoReact, welcome } */ },
  afk: { /* userId: { reason, since } */ },
  global: { totalMessages: 0, startedAt: Date.now() },
};

let state = null;

// ---------- deep merge (naye fields purani file mein add ho jaayein) ----------
function mergeDefaults(base, data) {
  if (Array.isArray(base)) return Array.isArray(data) ? data : base;
  if (base && typeof base === "object") {
    const out = {};
    for (const k of new Set([...Object.keys(base), ...Object.keys(data || {})])) {
      out[k] = k in base ? mergeDefaults(base[k], data?.[k]) : data[k];
    }
    return out;
  }
  return data === undefined ? base : data;
}

// ---------- user helpers ----------
// Purane data files mein naye fields nahi hote — inhe har baar repair karo.
// Ye crash ka sabse bada source tha: "Cannot read properties of undefined
// (reading 'includes')" jab u.facts undefined hota tha.
function normalizeUser(u) {
  if (!u || typeof u !== "object") u = {};
  if (typeof u.name !== "string") u.name = u.name ? String(u.name) : null;
  if (typeof u.hearts !== "number" || !Number.isFinite(u.hearts)) u.hearts = 0;
  if (typeof u.xp !== "number" || !Number.isFinite(u.xp)) u.xp = 0;
  if (typeof u.level !== "number" || u.level < 1) u.level = 1;
  if (typeof u.lastDaily !== "string") u.lastDaily = "";
  if (typeof u.streak !== "number") u.streak = 0;
  if (typeof u.lastSeen !== "number") u.lastSeen = Date.now();
  if (typeof u.mood !== "string") u.mood = null;
  if (!Array.isArray(u.facts)) u.facts = [];
  if (typeof u.isBf !== "boolean") u.isBf = false;
  if (typeof u.proposed !== "boolean") u.proposed = false;
  if (typeof u.birthday !== "string") u.birthday = null;
  if (typeof u.annivDate !== "string") u.annivDate = null;
  if (typeof u.hugCount !== "number") u.hugCount = 0;
  if (typeof u.patCount !== "number") u.patCount = 0;
  if (typeof u.kissCount !== "number") u.kissCount = 0;
  if (typeof u.slapCount !== "number") u.slapCount = 0;
  if (typeof u.outfit !== "string") u.outfit = "hoodie";
  if (!Array.isArray(u.owned)) u.owned = ["hoodie"];
  if (!Array.isArray(u.reminders)) u.reminders = [];
  if (!u.stats || typeof u.stats !== "object") u.stats = {};
  for (const k of ["messages", "hugs", "games", "voice"]) {
    if (typeof u.stats[k] !== "number") u.stats[k] = 0;
  }
  if (typeof u.voiceReply === "undefined") u.voiceReply = true;
  return u;
}

function user(id, name = null) {
  if (!state.users[id]) {
    state.users[id] = {
      name: name || null,
      hearts: 0,
      xp: 0,
      level: 1,
      lastDaily: 0,
      streak: 0,
      lastSeen: Date.now(),
      mood: null,
      facts: [],
      isBf: false,
      proposed: false,
      birthday: null,
      annivDate: null,
      hugCount: 0,
      patCount: 0,
      kissCount: 0,
      slapCount: 0,
      outfit: "hoodie",
      reminders: [],
      stats: { messages: 0, hugs: 0, games: 0, voice: 0 },
    };
  }
  const u = normalizeUser(state.users[id]);
  state.users[id] = u;
  if (name) u.name = name;
  u.lastSeen = Date.now();
  return u;
}

// XP curve
//
// ⚠️ PEHLE: level n tak n*100 xp. 8 xp/message → level 12 tak
//    825 messages, level 14 tak 1138. Bahut lamba — user bore ho jaata,
//    "wife" stage kabhi nahi dekhta.
//
//    Ab softer curve: level * 60 + 40. Isse:
//      Lv3 (Friend)      → ~25 messages
//      Lv5 (Best Friend) → ~63 messages
//      Lv8 (Girlfriend)  → ~140 messages
//      Lv12 (Wife)       → ~275 messages
//    Pehla din 1-2 ghante mein dost, 1 hafte mein wife. Reasonable.
function xpNeeded(level) {
  return level * 45 + 30;
}

function addXP(id, amount) {
  const u = user(id);
  u.xp += amount;
  let leveled = false;
  while (u.xp >= xpNeeded(u.level)) {
    u.xp -= xpNeeded(u.level);
    u.level += 1;
    leveled = true;
  }
  return { u, leveled };
}

// ---------- persistence ----------
// ============================================================
//  HISTORY PRUNE — channel:{user} keys hamesha badhti rehti thi
//  ⚠️ Har naya channel/user combo ek permanent key banata tha.
//  Render 512MB par ye dhire dhire OOM laata tha.
//  Ab: 8 ghante se purani khaali history delete ho jaati hai.
// ============================================================
const HISTORY_TTL_MS = 8 * 60 * 60 * 1000;  // 8 ghante

function pruneHistory() {
  if (!state || !state.channels) return 0;
  let removed = 0;
  for (const key of Object.keys(state.channels)) {
    const hist = state.channels[key];
    // khaali array ya purana data → delete
    if (!Array.isArray(hist) || hist.length === 0) {
      delete state.channels[key];
      removed++;
      continue;
    }
    // bahut lambi history (safety) → trim
    if (hist.length > 40) {
      state.channels[key] = hist.slice(-20);
      removed++;
    }
  }
  if (removed) {
    save();
    console.log(`🧹 history prune: ${removed} channel keys hataye`);
  }
  return removed;
}

let saveTimer = null;
let saveQueue = Promise.resolve();

async function saveNow() {
  if (!state) return;
  const snapshot = JSON.stringify(state);
  const write = async () => {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = DATA_FILE + ".tmp";
      const backup = DATA_FILE + ".bak";
      fs.writeFileSync(tmp, snapshot);
      // Keep the previous file only when it is valid JSON; never overwrite
      // a good recovery copy with a damaged primary file.
      if (fs.existsSync(DATA_FILE)) {
        try {
          JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
          fs.copyFileSync(DATA_FILE, backup);
        } catch {}
      }
      fs.renameSync(tmp, DATA_FILE);
    } catch (e) {
      console.error("storage save error:", e?.message || e);
      try { fs.rmSync(DATA_FILE + ".tmp", { force: true }); } catch {}
    }
  };
  saveQueue = saveQueue.then(write, write);
  await saveQueue;
}

function save() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    saveNow();
  }, SAVE_DEBOUNCE_MS);
  if (typeof saveTimer.unref === "function") saveTimer.unref();
}

async function flush() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  await saveNow();
}

async function init() {
  let loaded = null;
  // 1) primary local file; if damaged, try the last known-good copy.
  try {
    if (fs.existsSync(DATA_FILE)) {
      loaded = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
      console.log("🗃️ storage: local file se load hua");
    }
  } catch (e) {
    console.error("storage load error:", e?.message || e);
    try {
      const backup = DATA_FILE + ".bak";
      if (fs.existsSync(backup)) {
        loaded = JSON.parse(fs.readFileSync(backup, "utf8"));
        console.warn("🛟 storage: damaged file se .bak recovery hui");
      }
    } catch (backupError) {
      console.error("storage backup recovery failed:", backupError?.message || backupError);
    }
  }
  // 2) remote backup (optional, free Supabase/Neon/Gist raw JSON)
  const remote = process.env.DATA_JSON_URL;
  if (!loaded && remote) {
    try {
      const res = await fetch(remote, { signal: AbortSignal.timeout(8000) });
      if (res.ok) {
        loaded = await res.json();
        console.log("🗃️ storage: remote backup se restore hua");
      }
    } catch (e) {
      console.error("storage remote restore fail:", e?.message || e);
    }
  }
  state = mergeDefaults(DEFAULT, loaded || {});
  state.global.startedAt = state.global.startedAt || Date.now();
  // har loaded user ko repair karo (purane data files ke liye)
  let repaired = 0;
  for (const id of Object.keys(state.users || {})) {
    const before = JSON.stringify(state.users[id]);
    state.users[id] = normalizeUser(state.users[id]);
    if (JSON.stringify(state.users[id]) !== before) repaired++;
  }
  if (repaired) console.log(`🔧 ${repaired} user records repair kiye (purane data)`);
  // channels/afk/guilds bhi safe karo
  if (!state.channels || typeof state.channels !== "object") state.channels = {};
  if (!state.afk || typeof state.afk !== "object") state.afk = {};
  if (!state.guilds || typeof state.guilds !== "object") state.guilds = {};
  saveNow();
  return state;
}

function get() {
  if (!state) {
    throw new Error("store not initialised — store.init() call karo (bot boot mein hota hai)");
  }
  return state;
}

function isReady() {
  return state !== null;
}

// graceful save on exit. Guard against two signals racing each other.
let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  flush().finally(() => process.exit(signal === "SIGINT" ? 130 : 0));
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

module.exports = {
  xpNeeded,
  pruneHistory,
  init,
  get,
  isReady,
  save,
  saveNow,
  flush,
  user,
  normalizeUser,
  addXP,
  DEFAULT,
  get DATA_FILE() {
    return DATA_FILE;
  },
};
