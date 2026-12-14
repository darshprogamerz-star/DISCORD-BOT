// ============================================================
//  lib/transcript.js — Website chat ka POORA record (panel ke liye)
//
//  Problem: `webHistMap` sirf 30 messages rakhta hai (LLM context ke
//  liye) aur session ke expire hone par woh bhi chala jaata hai. Admin
//  ko "user ne kya kya chat ki" dekhna ho to kuch nahi milta.
//
//  Design:
//    • Har message (user + Mechan) ek append-only log mein
//    • JSON file: DATA_DIR/transcripts.json (store se alag — data file
//      bada na ho, aur corrupt store transcripts ko na todhe)
//    • Debounced save (5s) — har message par disk write nahi
//    • Cap: 5000 messages / session-group ka 500, total 20000
//    • Search: text, sid, date range, mode
//
//  ⚠️ Privacy: sirf website chat record hoti hai. Discord DMs nahi.
//     Panel bina login khulta hai — isliye panel mein warning hai.
// ============================================================

const fs = require("fs");
const path = require("path");

const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), "data");
const FILE = path.join(DATA_DIR, "transcripts.json");

const MAX_TOTAL = 20000;
const MAX_PER_SESSION = 500;
const SAVE_DEBOUNCE_MS = 5000;

let log = [];            // [{seq, ts, sid, role, text, media?, photo?, real?, nsfw?}]
// Monotonic sequence — timestamp same millisecond ho sakta hai, seq kabhi
// repeat nahi hota. Isse (a) sorting deterministic, (b) cap reliable.
let seqCounter = 0;
let dirty = false;
let saveTimer = null;
let loaded = false;

// ───────────────────────── load / save ─────────────────────────

function load() {
  if (loaded) return;
  loaded = true;
  try {
    if (fs.existsSync(FILE)) {
      const raw = JSON.parse(fs.readFileSync(FILE, "utf8"));
      if (Array.isArray(raw)) {
        // purani format — sirf entries
        log = raw.filter(validEntry).slice(-MAX_TOTAL);
      } else if (raw && Array.isArray(raw.entries)) {
        log = raw.entries.filter(validEntry).slice(-MAX_TOTAL);
      }
      seqCounter = log.reduce((m, e) => Math.max(m, e.seq || 0), 0);
      console.log(`📜 transcripts: ${log.length} messages load hue`);
    }
  } catch (e) {
    console.warn("transcripts load fail:", e.message);
    log = [];
  }
}

function validEntry(e) {
  return e && typeof e === "object" && typeof e.ts === "number" && typeof e.text === "string";
}

function saveNow() {
  if (!dirty) return Promise.resolve();
  dirty = false;
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = FILE + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify({ version: 1, entries: log }), "utf8");
    fs.renameSync(tmp, FILE);   // atomic — halfway crash par file na toote
    return Promise.resolve();
  } catch (e) {
    console.error("transcripts save fail:", e?.message || e);
    return Promise.resolve();
  }
}

function scheduleSave() {
  dirty = true;
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    saveNow();
  }, SAVE_DEBOUNCE_MS);
  // Node ko exit se na roke
  if (saveTimer.unref) saveTimer.unref();
}

// ───────────────────────── write ─────────────────────────

/**
 * Ek message record karo.
 *
 * @param {object} e
 *   sid      — session id (kaun sa chat)
 *   role     — "user" | "assistant"
 *   text     — message (max 2000 chars)
 *   media    — image URLs array (optional)
 *   photo    — user ne photo bheji? (vision desc) (optional)
 *   real     — real mode tha?
 *   nsfw     — 18+ mode tha?
 *   cmd      — command name (agar /command chala)
 */
function record(e) {
  load();
  if (!e || !e.sid || !e.role) return null;

  const entry = {
    seq: ++seqCounter,
    ts: Date.now(),
    sid: String(e.sid).slice(0, 64),
    role: e.role === "user" ? "user" : "assistant",
    text: String(e.text || "").slice(0, 2000),
  };

  if (Array.isArray(e.media) && e.media.length) {
    entry.media = e.media.filter((m) => typeof m === "string").slice(0, 4).map((m) => m.slice(0, 500));
  }
  if (e.photo) entry.photo = String(e.photo).slice(0, 240);
  if (e.real) entry.real = true;
  if (e.nsfw) entry.nsfw = true;
  if (e.cmd) entry.cmd = String(e.cmd).slice(0, 40);

  log.push(entry);

  // per-session cap — index based
  //
  //  ⚠️ BUG THA: `x.ts < cutoff` se filter karte the. Fast loop mein saare
  //     entries ka ts SAME hota hai → kuch bhi delete nahi hota →
  //     500 ka cap kabhi lagta hi nahi tha (550 entries pade rehte).
  //     Ab seq se exact count nikalo aur purane index se kaato.
  const sameSid = log.filter((x) => x.sid === entry.sid);
  if (sameSid.length > MAX_PER_SESSION) {
    const dropCount = sameSid.length - MAX_PER_SESSION;
    const dropSeqs = new Set(sameSid.slice(0, dropCount).map((x) => x.seq));
    log = log.filter((x) => !dropSeqs.has(x.seq));
  }
  // total cap
  if (log.length > MAX_TOTAL) log = log.slice(-MAX_TOTAL);

  scheduleSave();
  return entry;
}

// ───────────────────────── read ─────────────────────────

/**
 * Chat list — har session ek "conversation" ki tarah.
 * Panel ke list view ke liye.
 */
function conversations() {
  load();
  const bySid = new Map();

  for (const e of log) {
    let c = bySid.get(e.sid);
    if (!c) {
      c = {
        sid: e.sid,
        started: e.ts,
        last: e.ts,
        lastSeq: e.seq || 0,
        messages: 0,
        userMsgs: 0,
        real: false,
        nsfw: false,
        photos: 0,
        preview: "",
      };
      bySid.set(e.sid, c);
    }
    c.last = Math.max(c.last, e.ts);
    if ((e.seq || 0) > c.lastSeq) c.lastSeq = e.seq || 0;
    c.started = Math.min(c.started, e.ts);
    c.messages++;
    if (e.role === "user") {
      c.userMsgs++;
      // preview: pehla NORMAL message chuno, command nahi
      if (!c.preview && !e.cmd) c.preview = e.text.slice(0, 90);
    }
    if (e.photo) c.photos++;
    if (e.real) c.real = true;
    if (e.nsfw) c.nsfw = true;
  }

  // sort: latest activity pehle, tie par seq se (deterministic)
  const out = [...bySid.values()].sort((a, b) => b.lastSeq - a.lastSeq);
  for (const c of out) {
    if (!c.preview) c.preview = c.userMsgs ? "(commands)" : "(photo bheji)";
  }
  return out;
}

/**
 * Search + filter. Sab optional.
 *
 * @param {object} q
 *   text   — substring (case-insensitive) user text + assistant reply dono mein
 *   sid    — ek specific conversation
 *   since  — timestamp (>=)
 *   until  — timestamp (<=)
 *   role   — "user" | "assistant"
 *   real   — true/false/undefined
 *   nsfw   — true/false/undefined
 *   limit  — default 200, max 2000
 *   offset — pagination
 */
function search(q = {}) {
  load();
  const needle = String(q.text || "").trim().toLowerCase();
  const sid = q.sid ? String(q.sid) : null;
  const since = Number(q.since) || 0;
  const until = Number(q.until) || Infinity;
  const role = q.role === "user" || q.role === "assistant" ? q.role : null;
  const wantReal = typeof q.real === "boolean" ? q.real : null;
  const wantNsfw = typeof q.nsfw === "boolean" ? q.nsfw : null;
  const limit = Math.min(Math.max(parseInt(q.limit, 10) || 200, 1), 2000);
  const offset = Math.max(parseInt(q.offset, 10) || 0, 0);

  const hits = [];
  // log already seq order mein hai (append-only) — ulta chalo, naye pehle
  for (let i = log.length - 1; i >= 0; i--) {
    const e = log[i];
    if (sid && e.sid !== sid) continue;
    if (e.ts < since || e.ts > until) continue;
    if (role && e.role !== role) continue;
    if (wantReal !== null && !!e.real !== wantReal) continue;
    if (wantNsfw !== null && !!e.nsfw !== wantNsfw) continue;
    if (needle && e.text.toLowerCase().indexOf(needle) === -1) continue;
    hits.push(e);
    if (hits.length >= limit + offset) break;
  }

  const page = hits.slice(offset, offset + limit);
  return {
    total: hits.length >= limit + offset ? ">=" + (limit + offset) : hits.length,
    count: page.length,
    offset,
    limit,
    entries: page,
  };
}

/** Ek session ka poora chat (padhne ke liye, chronological) */
function session(sid, limit = 500) {
  load();
  const s = String(sid || "");
  const out = log.filter((e) => e.sid === s);
  // seq se chronological — ts se nahi (same ms ho sakta hai)
  out.sort((a, b) => (a.seq || 0) - (b.seq || 0));
  return out.slice(-limit);
}

/** Stats — panel dashboard ke liye */
function stats() {
  load();
  const now = Date.now();
  const dayAgo = now - 86400000;
  let today = 0;
  let photos = 0;
  let userMsgs = 0;
  for (const e of log) {
    if (e.ts > dayAgo) today++;
    if (e.photo) photos++;
    if (e.role === "user") userMsgs++;
  }
  return {
    total: log.length,
    today,
    photos,
    userMsgs,
    botMsgs: log.length - userMsgs,
    conversations: new Set(log.map((e) => e.sid)).size,
    // storage: file ka size, ya abhi tak likha nahi to memory estimate
    storage: (() => {
      try { return fs.statSync(FILE).size; } catch { return 0; }
    })(),
    pending: dirty,   // abhi save hone baaki hai?
    approxBytes: (() => {
      try { return fs.statSync(FILE).size; } catch {
        // rough estimate: ~180 bytes per entry (text + metadata)
        return log.length * 180;
      }
    })(),
  };
}

/** Delete — ek session ka poora chat */
function deleteSession(sid) {
  load();
  const s = String(sid || "");
  const before = log.length;
  log = log.filter((e) => e.sid !== s);
  const removed = before - log.length;
  if (removed) scheduleSave();
  return removed;
}

/** Delete — sab kuch (nuke button) */
function clearAll() {
  load();
  const n = log.length;
  log = [];
  dirty = true;
  return saveNow().then(() => n);
}

module.exports = {
  record,
  conversations,
  search,
  session,
  stats,
  deleteSession,
  clearAll,
  saveNow,
  MAX_TOTAL,
  MAX_PER_SESSION,
};
