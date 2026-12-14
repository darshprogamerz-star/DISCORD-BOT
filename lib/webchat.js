// ============================================================
//  lib/webchat.js — Mechan ka WEB CHAT
//
//  Discord ne bot ko block kar diya? Koi dikkat nahi —
//  SAME RENDER LINK par website chalu hai. Koi login nahi,
//  koi password nahi. Link kholo, baat karo, done.
//
//  Ye Discord ka replacement NAHI hai — dono saath chalte hain.
//  Same brain, same memory, same personality.
//
//  ⚠️ IMPORTANT: Discord ke intents/policies hamare control mein
//     nahi hain. Agar Discord future mein bot block kare, to ye
//     website pehle se ready hai. Isliye ye banaya gaya.
// ============================================================

const crypto = require("crypto");

// ── Config (sab optional, sane defaults) ──
const WEBCHAT_ENABLED = process.env.WEBCHAT_ENABLED !== "false";
// Kitne messages per minute per session (spam protection, free tier bachao)
//
// ⚠️ 12/min bahut kam tha — command drawer se 3-4 commands browse karo
//    (hug, pat, kiss) aur 429 "Thoda dheere jaan~ 60s baad try karo".
//    User ko lagta tha commands chal hi nahi rahe.
//    Ab 30/min — dost ke liye kaafi, spam ke liye nahi.
const RATE_LIMIT = Number(process.env.WEBCHAT_RATE_LIMIT) || 30;
// Ek session kitna lamba chal sakta hai
const SESSION_TTL_MS = 1000 * 60 * 60 * 24; // 24 ghante
// In-memory sessions (Render restart par reset — theek hai)
const MAX_SESSIONS = 2000;

// channelId jaisa virtual ID — history store ke liye
const WEB_CHANNEL = "web";

// ============================================================
//  SESSION STORE
// ============================================================
const sessions = new Map(); // sid -> { created, lastSeen, name, msgs }


function newSid() {
  return crypto.randomBytes(18).toString("base64url");
}

function getSession(sid) {
  if (!sid) return null;
  const s = sessions.get(sid);
  if (!s) return null;
  if (Date.now() - s.created > SESSION_TTL_MS) {
    sessions.delete(sid);
    return null;
  }
  s.lastSeen = Date.now();
  return s;
}

// ────────────────────────────────────────────────────────────
//  PANEL SUPPORT — sessions list + aggregate stats
//  (createPanelHandler in dono ko use karta hai)
// ────────────────────────────────────────────────────────────

/** Ek session ko memory se hatao (panel se chat delete karne par). */
function dropSession(sid) {
  if (!sid) return false;
  return sessions.delete(String(sid));
}

/** Saare active sessions — panel ke "Live sessions" tab ke liye */
function listSessions(limit = 100) {
  const now = Date.now();
  const out = [];
  for (const [sid, s] of sessions) {
    if (now - s.created > SESSION_TTL_MS) continue;
    out.push({
      sid,
      name: s.name || null,
      messages: s.msgs || 0,
      real: s.real === true,
      nsfw: s.nsfw === true,
      created: s.created || 0,
      lastSeen: s.lastSeen || 0,
      lastSeenAgo: (() => {
        const d = Math.floor((now - (s.lastSeen || now)) / 1000);
        if (d < 60) return d + "s pehle";
        if (d < 3600) return Math.floor(d / 60) + "m pehle";
        return Math.floor(d / 3600) + "h pehle";
      })(),
    });
  }
  out.sort((a, b) => (b.lastSeen || 0) - (a.lastSeen || 0));
  return out.slice(0, limit);
}

/** Aggregate — kitne live, kitne real, kitne nsfw */
function stats() {
  const now = Date.now();
  let count = 0;
  let real = 0;
  let nsfw = 0;
  for (const [, s] of sessions) {
    if (now - s.created > SESSION_TTL_MS) continue;
    count++;
    if (s.real === true) real++;
    if (s.nsfw === true) nsfw++;
  }
  return { count, real, nsfw, total: sessions.size };
}

function createSession(name) {
  // Purane sessions clean karo (memory bachao)
  if (sessions.size >= MAX_SESSIONS) {
    const now = Date.now();
    for (const [sid, s] of sessions) {
      if (now - s.lastSeen > 1000 * 60 * 60) sessions.delete(sid);
    }
    // Phir bhi bhara hua — sabse purane hatao
    if (sessions.size >= MAX_SESSIONS) {
      const oldest = [...sessions.entries()].sort((a, b) => a[1].lastSeen - b[1].lastSeen)[0];
      if (oldest) sessions.delete(oldest[0]);
    }
  }
  const sid = newSid();
  sessions.set(sid, {
    created: Date.now(),
    lastSeen: Date.now(),
    name: (name || "").slice(0, 40) || null,
    msgs: 0,
  });
  return sid;
}

// ============================================================
//  RATE LIMIT — per session + per IP (60s window)
//
//  ⚠️ Sirf session-based limit BYPASS ho sakti thi: bina sid bhejo →
//     naya session → naya bucket. Isliye IP bhi track karte hain.
//     IP spoof nahi ho sakta (socket se aata hai, header se nahi).
// ============================================================
const buckets = new Map(); // key -> [timestamps]

function bump(key, limit) {
  const now = Date.now();
  const arr = (buckets.get(key) || []).filter((t) => now - t < 60000);
  if (arr.length >= limit) {
    buckets.set(key, arr);
    return { ok: false, waitSec: Math.max(1, Math.ceil((60000 - (now - arr[0])) / 1000)) };
  }
  arr.push(now);
  buckets.set(key, arr);
  return { ok: true };
}

// IP limit session se dheeli — ek ghar/college se kai log aa sakte hain
const IP_RATE_LIMIT = Number(process.env.WEBCHAT_IP_RATE_LIMIT) || RATE_LIMIT * 4;

// scope = "chat" (default) ya "cmd"
//
// ⚠️ PEHLE dono ek hi bucket use karte the. Command drawer se 30 commands
//    browse karo → chat ke liye bhi 429. IP limit (120) par dost log
//    same WiFi se turant block ho jaate the.
//    Ab alag buckets: chat ka limit commands ko affect nahi karta.
const CMD_RATE_LIMIT = Number(process.env.WEBCHAT_CMD_RATE_LIMIT) || 150;
const CMD_IP_RATE_LIMIT = Number(process.env.WEBCHAT_CMD_IP_RATE_LIMIT) || 500;

function rateOk(sid, ip, scope = "chat") {
  const isCmd = scope === "cmd";
  const sLimit = isCmd ? CMD_RATE_LIMIT : RATE_LIMIT;
  const iLimit = isCmd ? CMD_IP_RATE_LIMIT : IP_RATE_LIMIT;
  const sKey = (isCmd ? "cs:" : "s:") + sid;
  const iKey = (isCmd ? "cip:" : "ip:") + ip;

  // 1) session limit
  const s = bump(sKey, sLimit);
  if (!s.ok) return s;
  // 2) IP limit (agar IP pata hai)
  if (ip) {
    const i = bump(iKey, iLimit);
    if (!i.ok) return i;
  }
  return { ok: true };
}

// Memory guard — purane buckets clean
function sweep() {
  const now = Date.now();
  for (const [sid, arr] of buckets) {
    const fresh = arr.filter((t) => now - t < 120000);
    if (fresh.length) buckets.set(sid, fresh);
    else buckets.delete(sid);
  }
  for (const [sid, s] of sessions) {
    if (now - s.lastSeen > SESSION_TTL_MS) sessions.delete(sid);
  }
}

// ============================================================
//  HTML — ek hi self-contained page (no CDN, no deps)
// ============================================================
function page() {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0f0a14">
<meta name="description" content="Mechan — ek dost jisse baat karo. Bina login, seedha chat.">
<title>Mechan 💕</title>
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>💕</text></svg>">
<style>
*{margin:0;padding:0;box-sizing:border-box;-webkit-tap-highlight-color:transparent}
:root{
  --bg:#0f0a14; --bg2:#161020; --card:#1d1528; --line:#2a1f38;
  --pink:#ff6b9d; --purple:#c084fc; --text:#f5e8f0; --dim:#9a8aa8; --dim2:#6d5c7a;
}
html,body{height:100%}
body{
  background:var(--bg); color:var(--text);
  font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;
  display:flex; flex-direction:column; overflow:hidden; height:100dvh;
}
/* ── HEADER ── */
header{
  flex:0 0 auto; display:flex; flex-direction:column;
  background:var(--bg2); border-bottom:1px solid var(--line);
  padding:9px 12px 0; padding-top:calc(9px + env(safe-area-inset-top));
}
.hrow1{display:flex;align-items:center;gap:10px;min-width:0}
.hrow2{
  display:flex;align-items:center;gap:6px;min-width:0;
  margin-top:8px;padding:7px 0 8px;border-top:1px solid rgba(255,255,255,.05);
  overflow-x:auto;scrollbar-width:none;
}
.hrow2::-webkit-scrollbar{display:none}

/* mode indicator — kaunsa mode ON hai, saaf saaf */
.modeNow{
  display:flex;align-items:center;gap:5px;flex:0 0 auto;
  font-size:10.5px;font-weight:700;letter-spacing:.2px;
  padding:4px 9px;border-radius:9px;
  background:rgba(255,107,157,.12);border:1px solid rgba(255,107,157,.3);
  color:#ffb3cb;white-space:nowrap;
}
.modeNow.real{
  background:rgba(74,222,128,.12);border-color:rgba(74,222,128,.3);color:#86efac;
}

/* segmented control (Anime | Real, SFW | NSFW) */
.seg{
  flex:0 0 auto;display:flex;align-items:center;gap:5px;
  padding:6px 11px;border-radius:9px;cursor:pointer;
  background:none;border:1px solid var(--line);color:var(--dim);
  font-family:inherit;font-size:12px;font-weight:600;transition:.15s;
  white-space:nowrap;
}
.seg:hover{color:var(--text);border-color:var(--pink)}
.seg.on{color:#fff;border-color:transparent}
#realBtn.on{background:linear-gradient(135deg,#4ade80,#22d3ee);color:#08210f}
#nsfwBtn.on{background:linear-gradient(135deg,#f87171,#ec4899);color:#fff}
.seg .segTxt{font-size:11.5px}
@media(max-width:380px){.seg .segTxt{display:none}.seg{padding:6px 9px}}
.av{
  width:36px;height:36px;border-radius:50%;flex:0 0 auto;
  background:linear-gradient(135deg,#ff6b9d,#c084fc);
  display:grid;place-items:center;font-size:20px;
  box-shadow:0 0 18px rgba(255,107,157,.3);
}
.hd{flex:1;min-width:0;overflow:hidden}
.hd b{font-size:15px;display:block}
.hd span{font-size:11px;color:var(--dim);display:flex;align-items:center;gap:5px;margin-top:1px}
.dot{width:6px;height:6px;border-radius:50%;background:#4ade80;box-shadow:0 0 6px #4ade80}
.dot.off{background:#f87171;box-shadow:0 0 6px #f87171}
.hbtn{
  background:none;border:1px solid var(--line);color:var(--dim);
  width:32px;height:32px;border-radius:9px;cursor:pointer;font-size:14px;
  display:grid;place-items:center;transition:.15s;flex:0 0 auto;
}
.hbtn:hover{color:var(--text);border-color:var(--pink)}
.hbtn.on{color:var(--pink);border-color:var(--pink);background:rgba(255,107,157,.12)}
a.hbtn{text-decoration:none}
/* Real mode → body class: avatar warm ho jaata hai */
body.real .av{
  background:linear-gradient(135deg,#f0a58c,#e8b4a0);
  box-shadow:0 0 18px rgba(240,165,140,.35);
  position:relative;
}
body.real .av::after{
  content:"";position:absolute;inset:0;border-radius:50%;
  box-shadow:inset 0 0 0 2px rgba(255,255,255,.25);
}
/* ── CHAT ── */
#chat{
  flex:1 1 auto; overflow-y:auto; overflow-x:hidden;
  padding:14px 12px 8px; display:flex; flex-direction:column; gap:9px;
  overscroll-behavior:contain;
}
#chat::-webkit-scrollbar{width:5px}
#chat::-webkit-scrollbar-thumb{background:var(--line);border-radius:9px}
.row{display:flex;gap:7px;align-items:flex-end;max-width:100%}
.row.me{flex-direction:row-reverse}
.bub{
  max-width:min(80%,620px); padding:9px 13px; border-radius:15px 15px 15px 5px;
  background:var(--card); border:1px solid var(--line);
  font-size:14.6px; line-height:1.5; word-wrap:break-word; overflow-wrap:anywhere;
  animation:pop .18s ease-out;
}
.row.me .bub{
  border-radius:15px 15px 5px 15px;
  background:linear-gradient(135deg,#ff6b9d,#e8578a);
  border-color:#ff85b0; color:#fff;
}
@keyframes pop{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:none}}
.bub img,.bub video{
  max-width:100%; border-radius:10px; display:block; margin-top:7px;
  max-height:min(54vh,400px); object-fit:contain; background:#000; cursor:pointer;
}
.bub .time{font-size:9px;color:var(--dim2);margin-top:5px;text-align:right}
.row.me .bub .time{color:rgba(255,255,255,.6)}
/* ── EMBED ── */
.embed{
  border-left:3px solid var(--pink); background:rgba(255,107,157,.05);
  border-radius:7px; padding:9px 11px; margin-top:7px; font-size:13px;
}
.embed .etitle{font-weight:650;margin-bottom:5px;font-size:13.5px}
.embed .edesc{color:#d9cce3;line-height:1.5;word-wrap:break-word}
.embed .efield{margin-top:7px}
.embed .efield .en{font-weight:600;font-size:12.5px;color:#ffb3cd;margin-bottom:2px}
.embed .efield .ev{color:#c8b8d4;font-size:12.5px;line-height:1.45;word-wrap:break-word}
.embed .efoot{margin-top:7px;font-size:10.5px;color:var(--dim2);border-top:1px solid var(--line);padding-top:5px}
.embed img{max-width:100%;border-radius:8px;margin-top:7px;display:block}
/* ── BUTTONS ── */
.btns{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.btns button{
  padding:6px 12px;border-radius:8px;font-size:12.5px;font-family:inherit;
  cursor:pointer;border:1px solid var(--line);background:var(--card);color:var(--text);
  transition:.15s;
}
.btns button:hover{border-color:var(--pink)}
.btns button[data-s="1"]{background:#5865f2;border-color:#5865f2}
.btns button[data-s="3"]{background:#248046;border-color:#248046}
.btns button[data-s="4"]{background:#da373c;border-color:#da373c}
.btns button:disabled{opacity:.4;cursor:default}
/* typing */
.typing{display:flex;gap:4px;padding:12px 15px;align-items:center}
.typing i{width:7px;height:7px;border-radius:50%;background:var(--dim);animation:bo 1.2s infinite;font-style:normal}
.typing i:nth-child(2){animation-delay:.16s}
.typing i:nth-child(3){animation-delay:.32s}
@keyframes bo{0%,60%,100%{transform:translateY(0);opacity:.45}30%{transform:translateY(-5px);opacity:1}}
/* suggestions */
#sug{flex:0 0 auto;display:flex;gap:6px;padding:0 12px 8px;overflow-x:auto;scrollbar-width:none}
#sug::-webkit-scrollbar{display:none}
#sug button{
  flex:0 0 auto;padding:6px 12px;border-radius:999px;cursor:pointer;
  background:var(--card);border:1px solid var(--line);color:var(--dim);
  font-size:12px;font-family:inherit;transition:.15s;white-space:nowrap;
}
#sug button:hover{color:var(--pink);border-color:var(--pink)}
#sug button:disabled{opacity:.4;cursor:default}
/* composer */
footer{
  flex:0 0 auto;display:flex;gap:7px;align-items:flex-end;
  padding:8px 12px;padding-bottom:calc(8px + env(safe-area-inset-bottom));
  background:var(--bg2);border-top:1px solid var(--line);
}
#cmdBtn{
  flex:0 0 auto;width:38px;height:38px;border-radius:50%;
  background:var(--card);border:1px solid var(--line);color:var(--dim);
  cursor:pointer;font-size:16px;display:grid;place-items:center;transition:.15s;
}
#cmdBtn:hover{color:var(--pink);border-color:var(--pink)}
#box{
  flex:1;background:var(--card);border:1px solid var(--line);
  border-radius:20px;color:var(--text);font-family:inherit;
  font-size:15px;padding:9px 14px;resize:none;max-height:110px;
  line-height:1.4;outline:none;transition:.15s;
}
#box:focus{border-color:var(--pink)}
#box::placeholder{color:var(--dim2)}
#send{
  flex:0 0 auto;width:38px;height:38px;border-radius:50%;border:none;
  background:linear-gradient(135deg,var(--pink),var(--purple));
  color:#fff;font-size:16px;cursor:pointer;transition:.15s;display:grid;place-items:center;
}
#send:hover:not(:disabled){transform:scale(1.06)}
#send:disabled{opacity:.4;cursor:default;transform:none}
#mic{
  flex:0 0 auto;width:38px;height:38px;border-radius:50%;
  background:var(--card);border:1px solid var(--line);color:var(--dim);
  font-size:16px;cursor:pointer;transition:.15s;display:grid;place-items:center;
}
/* 📷 photo button */
#picBtn{
  flex:0 0 auto;width:38px;height:38px;border-radius:50%;
  background:var(--card);border:1px solid var(--line);color:var(--dim);
  font-size:15px;cursor:pointer;transition:.15s;display:grid;place-items:center;
}
#picBtn:hover{color:var(--pink);border-color:var(--pink)}
#picBtn.has{border-color:var(--pink);color:var(--pink);background:rgba(255,107,157,.14)}
/* preview strip — footer ke upar */
#picPrev{
  display:none;flex:0 0 auto;align-items:center;gap:10px;
  margin:0 12px 8px;padding:8px;border-radius:14px;
  background:var(--card);border:1px solid var(--line);
}
#picPrev.on{display:flex}
#picPrevImg{
  width:52px;height:52px;border-radius:10px;object-fit:cover;
  background:var(--bg);flex:0 0 auto;
}
#picPrev .picPrevBar{flex:1;min-width:0;display:flex;align-items:center;gap:8px}
#picPrevName{
  flex:1;min-width:0;font-size:12px;color:var(--dim);
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
}
#picPrevX{
  flex:0 0 auto;width:26px;height:26px;border-radius:50%;
  background:none;border:1px solid var(--line);color:var(--dim);
  cursor:pointer;font-size:12px;display:grid;place-items:center;
}
#picPrevX:hover{color:#f87171;border-color:#f87171}
/* bheji hui apni photo — chat mein chhoti thumbnail */
.mineImg{
  display:block;max-width:190px;max-height:190px;border-radius:12px;
  margin-top:6px;border:1px solid var(--line);object-fit:cover;
}
#mic:hover{color:var(--pink);border-color:var(--pink)}
#mic.on{
  background:linear-gradient(135deg,#ff4d6d,#ff6b9d);color:#fff;
  border-color:transparent;animation:mpulse 1.1s ease-in-out infinite;
}
#mic.think{background:var(--card);color:var(--pink);border-color:var(--pink)}
@keyframes mpulse{
  0%,100%{transform:scale(1);box-shadow:0 0 0 0 rgba(255,77,109,.55)}
  50%{transform:scale(1.09);box-shadow:0 0 0 11px rgba(255,77,109,0)}
}
/* voice-mode toggle — har reply bolegi */
#vBtn.on{color:var(--pink);border-color:var(--pink)}
/* bolne ka bubble */
.spk{
  display:inline-flex;align-items:center;gap:5px;margin-top:6px;
  font-size:11px;color:var(--pink);cursor:pointer;user-select:none;
  border:1px solid rgba(255,107,157,.42);border-radius:11px;
  padding:2.5px 9px;background:rgba(255,107,157,.08);transition:.15s;
}
.spk:hover{background:rgba(255,107,157,.17)}
.spk.off{color:var(--dim2);border-color:var(--line);background:transparent}
#hear{
  position:fixed;bottom:calc(74px + env(safe-area-inset-bottom));left:50%;
  transform:translateX(-50%) translateY(9px);z-index:60;
  background:var(--card);border:1px solid var(--pink);border-radius:22px;
  padding:7px 15px;font-size:13px;color:var(--pink);
  opacity:0;pointer-events:none;transition:.2s;white-space:nowrap;
  max-width:80vw;overflow:hidden;text-overflow:ellipsis;
  box-shadow:0 6px 22px rgba(0,0,0,.45);
}
#hear.on{opacity:1;transform:translateX(-50%) translateY(0)}

/* ── rishta badge (header) ── */
#stage{
  flex:0 0 auto;font-size:11px;color:var(--pink);
  background:rgba(255,107,157,.1);border:1px solid rgba(255,107,157,.34);
  border-radius:9px;padding:5px 9px;white-space:nowrap;
  display:flex;align-items:center;gap:4px;max-width:40vw;
  overflow:hidden;text-overflow:ellipsis;
}
#stage b{font-weight:600}
#stage .lvl{
  font-size:9.5px;color:var(--dim2);background:var(--card);
  padding:0 5px;border-radius:6px;border:1px solid var(--line);
}

/* ── rishta badla card ── */
.row.stageup{justify-content:center}
.stagecard{
  background:linear-gradient(135deg,
    rgba(255,107,157,.16) 0%,
    rgba(155,107,255,.14) 100%);
  border:1px solid rgba(255,107,157,.52);
  border-radius:16px;padding:12px 15px;max-width:88%;
  box-shadow:0 0 20px rgba(255,107,157,.24);
}
.stagecard.pop{animation:stagePop .7s ease-out}
@keyframes stagePop{
  0%{transform:scale(.86);opacity:.3}
  55%{transform:scale(1.04)}
  100%{transform:scale(1);opacity:1}
}
.stagecard-h{
  display:flex;align-items:center;gap:7px;
  font-size:14px;font-weight:700;color:var(--pink);
  margin-bottom:8px;letter-spacing:.2px;
}
.stagecard-e{font-size:21px;animation:sparkle 1.4s ease-in-out infinite}
@keyframes sparkle{
  0%,100%{transform:scale(1) rotate(0deg)}
  50%{transform:scale(1.13) rotate(-7deg)}
}
.stagecard-b{font-size:13.5px;line-height:1.6;color:var(--text)}
.stagecard-f{
  font-size:10.5px;color:var(--dim2);margin-top:9px;
  letter-spacing:.3px;text-transform:uppercase;
}
/* welcome */
#wel{text-align:center;padding:22px 16px 14px;color:var(--dim);animation:pop .3s ease-out}
#wel .big{font-size:40px;margin-bottom:10px;filter:drop-shadow(0 0 16px rgba(255,107,157,.4))}
#wel h2{
  font-size:20px;margin-bottom:6px;font-weight:650;
  background:linear-gradient(90deg,var(--pink),var(--purple));
  -webkit-background-clip:text;background-clip:text;color:transparent;
}
#wel p{font-size:12.5px;line-height:1.65;max-width:320px;margin:0 auto}
/* ── COMMAND DRAWER ── */
#drawer{
  position:fixed;inset:0;background:var(--bg);z-index:90;
  display:flex;flex-direction:column;
  transform:translateY(100%);transition:transform .24s cubic-bezier(.4,0,.2,1);
}
#drawer.on{transform:none}
.dhead{
  flex:0 0 auto;display:flex;align-items:center;gap:10px;
  padding:12px 14px;border-bottom:1px solid var(--line);background:var(--bg2);
  padding-top:calc(12px + env(safe-area-inset-top));
}
.dhead b{flex:1;font-size:15px}
#dSearch{
  flex:0 0 auto;margin:10px 13px 6px;background:var(--card);
  border:1px solid var(--line);border-radius:11px;color:var(--text);
  font-family:inherit;font-size:14px;padding:9px 13px;outline:none;
}
#dSearch:focus{border-color:var(--pink)}
#dCats{
  flex:0 0 auto;display:flex;gap:6px;padding:4px 13px 8px;
  overflow-x:auto;scrollbar-width:none;
}
#dCats::-webkit-scrollbar{display:none}
#dCats button{
  flex:0 0 auto;padding:5px 11px;border-radius:999px;cursor:pointer;
  background:var(--card);border:1px solid var(--line);color:var(--dim);
  font-size:11.5px;font-family:inherit;white-space:nowrap;transition:.15s;
}
#dCats button.on{color:#fff;background:var(--pink);border-color:var(--pink)}
#dList{flex:1 1 auto;overflow-y:auto;padding:0 13px 16px}
#dList::-webkit-scrollbar{width:5px}
#dList::-webkit-scrollbar-thumb{background:var(--line);border-radius:9px}
.cmd{
  display:flex;gap:10px;align-items:flex-start;padding:11px 13px;margin-bottom:6px;
  background:var(--card);border:1px solid var(--line);border-radius:11px;
  cursor:pointer;transition:.15s;
}
.cmd:hover{border-color:var(--pink);background:rgba(255,107,157,.06)}
.cmd .cn{
  font-weight:650;font-size:13.5px;color:var(--pink);flex:0 0 auto;
  font-family:ui-monospace,Menlo,monospace;
}
.cmd .cd{font-size:12px;color:var(--dim);line-height:1.45;flex:1}
.cmd .cs{font-size:9.5px;color:var(--dim2);margin-top:2px}
/* ── FORM MODAL ── */
#modal,#nsfwModal{
  position:fixed;inset:0;background:rgba(8,4,12,.92);z-index:95;
  display:none;align-items:flex-end;justify-content:center;
}
#modal.on,#nsfwModal.on{display:flex}
.mbox{
  background:var(--bg2);border:1px solid var(--line);border-radius:18px 18px 0 0;
  width:100%;max-width:520px;max-height:86dvh;overflow-y:auto;
  padding:18px 17px;padding-bottom:calc(18px + env(safe-area-inset-bottom));
  animation:slideup .22s ease-out;
}
@keyframes slideup{from{transform:translateY(28px);opacity:0}to{transform:none;opacity:1}}
.mbox h3{font-size:16px;margin-bottom:4px;color:var(--pink);font-family:ui-monospace,monospace}
.mbox .mdesc{font-size:12px;color:var(--dim);margin-bottom:14px;line-height:1.45}
.fld{margin-bottom:12px}
.fld label{display:block;font-size:12px;color:var(--dim);margin-bottom:5px;font-weight:600}
.fld label .req{color:#f87171}
.fld input,.fld textarea,.fld select{
  width:100%;background:var(--card);border:1px solid var(--line);
  border-radius:9px;color:var(--text);font-family:inherit;font-size:14px;
  padding:9px 12px;outline:none;
}
.fld input:focus,.fld textarea:focus,.fld select:focus{border-color:var(--pink)}
.fld textarea{resize:vertical;min-height:60px}
.mbtns{display:flex;gap:8px;margin-top:16px}
.mbtns button{
  flex:1;padding:11px;border-radius:11px;font-family:inherit;font-size:14px;
  cursor:pointer;border:1px solid var(--line);background:var(--card);color:var(--text);
  font-weight:600;transition:.15s;
}
.mbtns button.go{
  background:linear-gradient(135deg,var(--pink),var(--purple));
  border:none;color:#fff;
}
.mbtns button:hover{opacity:.9}
/* ── NSFW MODAL ── */
.nwarn{
  background:rgba(248,113,113,.09);border:1px solid rgba(248,113,113,.3);
  border-radius:11px;padding:12px 14px;font-size:12.5px;line-height:1.6;
  color:#fca5a5;margin-bottom:14px;
}
.nwarn b{display:block;margin-bottom:5px;font-size:13.5px}
/* ── LIGHTBOX / TOAST ── */
#lb{position:fixed;inset:0;background:rgba(8,4,12,.96);z-index:99;display:none;place-items:center;padding:12px;cursor:zoom-out}
#lb.on{display:grid}
#lb img,#lb video{max-width:100%;max-height:100%;border-radius:9px;object-fit:contain}
#toast{
  position:fixed;left:50%;bottom:86px;transform:translate(-50%,26px);
  background:#3b1d27;border:1px solid #7f3348;color:#ffc9d6;
  padding:10px 16px;border-radius:11px;font-size:12.5px;
  opacity:0;transition:.25s;pointer-events:none;z-index:98;
  max-width:calc(100vw - 28px);text-align:center;
}
#toast.on{opacity:1;transform:translate(-50%,0)}
@media(max-width:420px){
  .bub{max-width:86%;font-size:14.2px}
  #wel .big{font-size:34px}
}


/* MECHAN WAIFU ART — exact repository image, used for avatar + background */
:root{--waifu-art:url("https://raw.githubusercontent.com/darshprogamerz-star/DISCORD-BOT/mechan/ultimate-upgrade/mechan-waifu.png")}
body{background:#090711}
body::after{
 content:"";position:fixed;inset:0;z-index:0;pointer-events:none;
 background-image:linear-gradient(90deg,rgba(7,6,15,.86),rgba(7,6,15,.72) 48%,rgba(7,6,15,.84)),var(--waifu-art);
 background-position:center,center 28%;
 background-size:cover,cover;background-repeat:no-repeat;
 opacity:1;
}
body::before{z-index:0;opacity:.10}
header,#chat,#sug,footer,#picPrev{z-index:1}
header,footer{background:rgba(12,9,21,.82)}
.av{
 font-size:0!important;color:transparent!important;
 background-image:linear-gradient(rgba(12,8,18,.08),rgba(12,8,18,.08)),var(--waifu-art)!important;
 background-size:cover!important;background-position:center 24%!important;
 border:1px solid rgba(255,210,235,.62)!important;
 box-shadow:0 0 0 3px rgba(255,121,181,.13),0 0 24px rgba(255,121,181,.34)!important;
}
body.real .av{background-image:linear-gradient(rgba(12,8,18,.08),rgba(12,8,18,.08)),var(--waifu-art)!important}
#chat{background:transparent}
#wel{background:rgba(19,14,30,.76);backdrop-filter:blur(9px);-webkit-backdrop-filter:blur(9px)}
.bub{backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}
@media(max-width:520px){
 body::after{background-position:center,58% center;background-size:cover,auto 100%;opacity:1}
}

/* ============================================================
   MECHAN UI REWORK — compact mobile-first companion layout
   CSS-only presentation pass; existing interactions untouched.
   ============================================================ */
:root{
 --bg:#090812;--bg2:#100e1b;--card:#191528;--line:rgba(194,170,255,.15);
 --pink:#ff79b5;--purple:#a78bfa;--text:#f7f2ff;--dim:#aaa1bd;--dim2:#77708e;
}
html,body{background:#090812}
body{
 background:radial-gradient(ellipse at 15% 0%,rgba(128,87,210,.16),transparent 34%),
 radial-gradient(ellipse at 92% 22%,rgba(234,91,166,.09),transparent 30%),#090812;
}
body::before{
 content:"";position:fixed;inset:0;z-index:0;pointer-events:none;opacity:.12;
 background-image:radial-gradient(rgba(255,255,255,.7) .6px,transparent .7px);
 background-size:31px 31px;
}
header,#chat,#sug,footer,#picPrev{position:relative;z-index:1}
header{
 padding:9px 14px 0;padding-top:calc(9px + env(safe-area-inset-top));
 background:rgba(14,12,24,.94);border-bottom:1px solid var(--line);
 box-shadow:0 8px 28px rgba(0,0,0,.16);
 backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);
}
.hrow1{min-height:43px;gap:10px}
.av{width:38px;height:38px;font-size:19px;box-shadow:0 0 18px rgba(255,107,157,.22)}
.hd b{font-size:15px;letter-spacing:.01em}
.hd span{font-size:10.5px}
.modeNow{font-size:10px;padding:5px 9px;border-radius:999px}
.hrow2{margin-top:8px;padding:7px 0 9px;gap:7px}
.seg{padding:7px 11px;border-radius:11px;font-size:11.5px}
.hbtn{width:34px;height:34px;border-radius:11px}
#chat{
 width:min(100%,900px);margin:0 auto;padding:18px 14px 10px;gap:12px;
}
.bub{
 max-width:min(82%,620px);padding:11px 14px;border-radius:17px 17px 17px 6px;
 background:linear-gradient(145deg,rgba(35,29,53,.96),rgba(23,20,37,.96));
 border:1px solid rgba(194,170,255,.14);box-shadow:0 6px 20px rgba(0,0,0,.14);
 font-size:14.5px;line-height:1.55;
}
.row.me .bub{
 background:linear-gradient(135deg,#d95f9c,#9270d9);
 border:1px solid rgba(255,255,255,.18);border-radius:17px 17px 6px 17px;
 box-shadow:0 6px 18px rgba(181,105,207,.16);
}
#wel{
 width:min(100%,560px);margin:auto;padding:22px 18px 20px;
 border:1px solid rgba(194,170,255,.17);border-radius:23px;
 background:linear-gradient(145deg,rgba(30,24,48,.92),rgba(17,15,30,.94));
 box-shadow:0 16px 45px rgba(0,0,0,.23),inset 0 1px rgba(255,255,255,.045);
}
#wel::before{content:"";position:absolute;pointer-events:none}
#wel .big{
 width:62px;height:62px;margin:0 auto 12px;border-radius:20px;
 display:grid;place-items:center;font-size:30px;
 background:linear-gradient(145deg,rgba(255,121,181,.16),rgba(167,139,250,.16));
 border:1px solid rgba(255,255,255,.14);box-shadow:0 8px 24px rgba(191,105,198,.13);
}
#wel h2{font-size:25px;font-weight:800;margin-bottom:7px;letter-spacing:.01em}
#wel p{font-size:13px;line-height:1.65;max-width:360px;color:#b9b0ca}
#sug{
 width:min(100%,900px);margin:0 auto;padding:3px 14px 10px;gap:7px;
}
#sug button{
 padding:7px 12px;border-radius:999px;background:rgba(27,23,42,.92);
 border:1px solid rgba(194,170,255,.16);color:#c9c0d9;font-size:11.5px;
}
#sug button:hover{border-color:rgba(255,121,181,.48);color:#ffe0ee}
footer{
 padding:10px max(12px,calc((100vw - 900px)/2));
 padding-bottom:calc(10px + env(safe-area-inset-bottom));
 gap:7px;background:rgba(13,11,23,.97);border-top:1px solid var(--line);
 box-shadow:0 -8px 26px rgba(0,0,0,.18);
 backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);
}
#cmdBtn,#picBtn,#mic{
 width:39px;height:39px;border-radius:12px;
 background:rgba(255,255,255,.035);border:1px solid rgba(194,170,255,.17);color:#cfc5e2;
}
#box{
 min-height:40px;padding:10px 14px;border-radius:14px;
 background:#1b172a;border:1px solid rgba(194,170,255,.18);
}
#box:focus{border-color:rgba(255,121,181,.65);box-shadow:0 0 0 3px rgba(255,121,181,.08)}
#send{width:40px;height:40px;border-radius:13px;box-shadow:0 5px 16px rgba(180,105,210,.2)}
#drawer{background:rgba(10,8,18,.985)}
.dhead{background:#121020;border-bottom-color:var(--line)}
#dSearch,.fld input,.fld textarea,.fld select{
 background:#201a31;border-color:rgba(194,170,255,.16);border-radius:12px;
}
.cmd{background:#1b172a;border-color:rgba(194,170,255,.13);border-radius:13px;padding:12px 14px}
.cmd:hover{background:rgba(255,121,181,.08);border-color:rgba(255,121,181,.4)}
#toast{background:#25182f;border-color:rgba(255,121,181,.32);color:#ffdeec}
@media(min-width:760px){
 header{padding-left:max(22px,calc((100vw - 1040px)/2));padding-right:max(22px,calc((100vw - 1040px)/2))}
 #chat{padding-top:26px;padding-bottom:18px}
 #wel{padding:28px 24px 25px}
}
@media(max-width:520px){
 header{padding-left:12px;padding-right:12px}
 #chat{padding:13px 11px 7px;gap:10px}
 #wel{padding:18px 14px 16px;border-radius:19px}
 #wel .big{width:54px;height:54px;border-radius:17px;font-size:27px;margin-bottom:9px}
 #wel h2{font-size:22px;margin-bottom:5px}
 #wel p{font-size:12px;line-height:1.55}
 .bub{max-width:88%;padding:10px 12px;font-size:14px}
 #sug{padding:2px 11px 8px}
 footer{padding-left:9px;padding-right:9px;gap:5px}
 #cmdBtn,#picBtn,#mic,#send{width:36px;height:36px;border-radius:11px}
 #box{min-width:0;font-size:13px;padding:9px 11px}
}
@media(prefers-reduced-motion:reduce){
 *,*::before,*::after{scroll-behavior:auto!important;animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}
}

/* ── COMPANION STUDIO: avatar, mood, personality and personal tools ── */
#studioBtn{border-color:rgba(255,121,181,.38);color:#ffd5e8;background:rgba(255,121,181,.08)}
#studio{position:fixed;inset:0;z-index:110;display:none;align-items:center;justify-content:center;padding:14px;background:rgba(5,4,12,.82);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px)}
#studio.on{display:flex}
.studioCard{width:min(100%,560px);max-height:92dvh;overflow:auto;border:1px solid rgba(255,170,215,.25);border-radius:23px;background:linear-gradient(145deg,rgba(31,23,48,.98),rgba(13,12,25,.99));box-shadow:0 24px 80px rgba(0,0,0,.55),0 0 45px rgba(222,105,185,.12);padding:17px}
.studioTop{display:flex;align-items:center;gap:10px;margin-bottom:14px}
.studioTop b{font-size:16px;flex:1}
.studioClose{width:34px;height:34px;border-radius:11px;background:rgba(255,255,255,.05);border:1px solid var(--line);color:var(--text);font-size:17px}
.studioHero{display:flex;align-items:center;gap:15px;padding:14px;border-radius:18px;background:linear-gradient(120deg,rgba(255,121,181,.12),rgba(167,139,250,.12));border:1px solid rgba(255,255,255,.09)}
.studioOrb{width:104px;height:104px;flex:0 0 104px;border-radius:27px;overflow:hidden;border:2px solid rgba(255,214,235,.6);box-shadow:0 0 28px rgba(255,121,181,.24);animation:studioFloat 4s ease-in-out infinite}
.studioOrb img{width:100%;height:100%;object-fit:cover;object-position:center 24%}
@keyframes studioFloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-5px)}}
.studioHeroText{min-width:0}
.studioHeroText strong{display:block;font-size:18px}
.studioHeroText span{display:block;color:#c9bfd9;font-size:12px;margin-top:4px;line-height:1.5}
.studioStatus{display:inline-flex!important;width:max-content;align-items:center;gap:6px;margin-top:8px!important;padding:4px 9px;border-radius:999px;background:rgba(74,222,128,.1);color:#9af0b7!important;border:1px solid rgba(74,222,128,.2)}
.studioSection{margin-top:15px}
.studioSection h4{font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#aaa1bd;margin:0 0 8px}
.studioChoices{display:flex;flex-wrap:wrap;gap:7px}
.studioChoice,.studioAction{border:1px solid rgba(194,170,255,.17);background:rgba(255,255,255,.035);color:#e9e1f4;border-radius:11px;padding:8px 11px;font:600 12px inherit;cursor:pointer}
.studioChoice.on{border-color:rgba(255,121,181,.65);background:rgba(255,121,181,.15);color:#ffd8e9;box-shadow:0 0 0 2px rgba(255,121,181,.06)}
.studioActions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.studioAction{text-align:left;min-height:43px}
.studioAction:hover,.studioChoice:hover{border-color:rgba(255,121,181,.5)}
#studioNote{width:100%;min-height:72px;resize:vertical;background:#171326;border:1px solid rgba(194,170,255,.18);border-radius:12px;color:var(--text);padding:10px;font:13px/1.5 inherit;outline:none}
.studioFoot{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
.studioFoot button{flex:1;min-width:120px;padding:9px 11px;border-radius:10px;border:1px solid rgba(194,170,255,.18);background:rgba(255,255,255,.04);color:#e9e1f4;font:600 12px inherit}
.studioFoot button.primary{background:linear-gradient(120deg,#d95f9c,#9270d9);border:0;color:white}
#studioMoodLine{font-size:11px;color:#c5b9d5;margin-top:7px}
@media(max-width:420px){.studioCard{padding:13px;border-radius:19px}.studioHero{gap:11px;padding:11px}.studioOrb{width:82px;height:82px;flex-basis:82px;border-radius:22px}.studioHeroText strong{font-size:16px}.studioActions{gap:6px}}
@media(prefers-reduced-motion:reduce){.studioOrb{animation:none}}

</style>
</head>
<body>

<header>
  <div class="hrow1">
    <div class="av">💕</div>
    <div class="hd">
      <b>Mechan</b>
      <span><i class="dot" id="dot"></i><span id="st">online</span></span>
    </div>
    <div id="modeNow" class="modeNow"><span id="modeIcon">🌸</span><span id="modeTxt">Anime</span></div>
<button class="hbtn" id="studioBtn" title="Mechan Companion Studio">✨</button>

  </div>
  <div class="hrow2">
    <div id="stage" style="display:none"></div>
    <button id="realBtn" class="seg">🌸 <span class="segTxt">Anime</span></button>
    <button id="nsfwBtn" class="seg">🔞 <span class="segTxt">SFW</span></button>
    <button class="hbtn" id="vBtn" title="Awaaz mode — har reply bolegi">🔊</button>
    <button class="hbtn" id="reset" title="Nayi baat shuru karo">↻</button>
  </div>
</header>

<div id="chat"></div>

<div id="sug">
  <button data-t="hi" data-anime="1" data-real="1">👋 Hi</button>
  <button data-t="kya kar rahi ho?" data-anime="1" data-real="1">💭 Kya kar rahi ho?</button>
  <button data-t="ek photo bhejo" data-anime="1" data-real="1">📸 Photo bhejo</button>
  <button data-t="ek selfie bhejo" data-anime="0" data-real="1">🤳 Selfie</button>
  <button data-t="mera naam yaad hai?" data-anime="1" data-real="1">🧠 Mera naam yaad?</button>
  <button data-t="i love you" data-anime="1" data-real="1">💖 I love you</button>
</div>

<footer>
  <button id="cmdBtn" title="Commands">☰</button>
  <button id="picBtn" title="Photo bhejo">📷</button>
  <input type="file" id="picFile" accept="image/jpeg,image/png,image/webp,image/gif" hidden>
  <textarea id="box" rows="1" placeholder="Mechan se baat karo ya / se command..." maxlength="900" autocomplete="off"></textarea>
  <button id="mic" title="Bolke bhejo (voice)">🎤</button>
  <button id="send" title="Bhejo">➤</button>
</footer>

<!-- PHOTO PREVIEW — bhejne se pehle dikhta hai -->
<div id="picPrev">
  <img id="picPrevImg" alt="preview">
  <div class="picPrevBar">
    <span id="picPrevName">photo</span>
    <button id="picPrevX" title="Hatao">✕</button>
  </div>
</div>

<div id="hear">🎤 sun rahi hoon...</div>

<!-- COMMAND DRAWER -->
<div id="drawer">
  <div class="dhead">
    <b>⌘ Commands</b>
    <button class="hbtn" id="dClose">✕</button>
  </div>
  <input id="dSearch" placeholder="Command dhoondho..." autocomplete="off">
  <div id="dCats"></div>
  <div id="dList"></div>
</div>

<!-- COMMAND FORM MODAL -->
<div id="modal">
  <div class="mbox">
    <h3 id="mTitle">/cmd</h3>
    <div class="mdesc" id="mDesc"></div>
    <div id="mFields"></div>
    <div class="mbtns">
      <button id="mCancel">Cancel</button>
      <button id="mGo" class="go">Chalao ▶</button>
    </div>
  </div>
</div>

<!-- NSFW MODAL -->
<div id="nsfwModal">
  <div class="mbox">
    <h3>🔞 18+ Mode</h3>
    <div class="mdesc">Website par NSFW content enable karo.</div>
    <div class="nwarn">
      <b>⚠️ Sirf 18+ ke liye</b>
      Ye mode adult content dikhayega. Confirm karo ki tumhari age
      18 ya zyada hai aur tum apni marzi se ye dekhna chahte ho.
    </div>
    <div class="mbtns">
      <button id="nCancel">Rehne do</button>
      <button id="nGo" class="go">Haan, 18+ hoon ✅</button>
    </div>
  </div>
</div>

<div id="lb"><img id="lbi" alt=""></div>
<div id="toast"></div>

<div id="studio" aria-hidden="true">
  <div class="studioCard" role="dialog" aria-modal="true" aria-label="Mechan Companion Studio">
    <div class="studioTop"><b>✨ Mechan Companion Studio</b><button class="studioClose" id="studioClose" aria-label="Close">✕</button></div>
    <div class="studioHero">
      <div class="studioOrb"><img src="https://raw.githubusercontent.com/darshprogamerz-star/DISCORD-BOT/mechan/ultimate-upgrade/mechan-waifu.png" alt="Mechan avatar"></div>
      <div class="studioHeroText"><strong>Mechan 💗</strong><span id="studioSubtitle">Your companion space — customize her chat vibe and quick activities.</span><span class="studioStatus">● Ready to chat</span><div id="studioMoodLine">Mood: Happy · Style: Caring</div></div>
    </div>
    <div class="studioSection"><h4>Choose conversation style</h4><div class="studioChoices" id="studioStyles">
      <button class="studioChoice" data-style="caring">🫶 Caring</button><button class="studioChoice" data-style="playful">😜 Playful</button><button class="studioChoice" data-style="romantic">💗 Sweet romantic</button><button class="studioChoice" data-style="calm">🌙 Calm</button><button class="studioChoice" data-style="confident">✨ Confident</button>
    </div></div>
    <div class="studioSection"><h4>Avatar mood</h4><div class="studioChoices" id="studioMoods">
      <button class="studioChoice" data-mood="happy">😊 Happy</button><button class="studioChoice" data-mood="shy">😳 Shy</button><button class="studioChoice" data-mood="sleepy">😴 Sleepy</button><button class="studioChoice" data-mood="playful">😼 Playful</button><button class="studioChoice" data-mood="thoughtful">💭 Thoughtful</button>
    </div></div>
    <div class="studioSection"><h4>Quick activities</h4><div class="studioActions">
      <button class="studioAction" data-command="date">🌆 Start a virtual date</button><button class="studioAction" data-command="diary">📖 Open our diary</button><button class="studioAction" data-command="daily">🎁 Daily reward</button><button class="studioAction" data-command="trivia">🎲 Play trivia</button><button class="studioAction" data-command="profile">💞 Relationship profile</button><button class="studioAction" data-command="sapna">🌙 Hear a dream</button>
    </div></div>
    <div class="studioSection"><h4>Private note on this device</h4><textarea id="studioNote" maxlength="1200" placeholder="Save a small note or date idea on this device…"></textarea><div class="studioFoot"><button id="studioSaveNote" class="primary">💾 Save note</button><button id="studioCheckin">☀️ Daily check-in</button><button id="studioExport">⬇ Export chat</button></div></div>
    <div class="studioFoot"><button id="studioClose2">Done</button></div>
  </div>
</div>

<script>
(function(){
  "use strict";

  var chat    = document.getElementById("chat");
  var box     = document.getElementById("box");
  var send    = document.getElementById("send");
  var picBtn  = document.getElementById("picBtn");
  var picFile = document.getElementById("picFile");
  var picPrev = document.getElementById("picPrev");
  var picPrevImg = document.getElementById("picPrevImg");
  var picPrevName = document.getElementById("picPrevName");
  var picPrevX = document.getElementById("picPrevX");
  var dot     = document.getElementById("dot");
  var stEl    = document.getElementById("st");
  var lb      = document.getElementById("lb");
  var lbi     = document.getElementById("lbi");
  var toastEl = document.getElementById("toast");
  var sug     = document.getElementById("sug");
  var drawer  = document.getElementById("drawer");
  var dList   = document.getElementById("dList");
  var dCats   = document.getElementById("dCats");
  var dSearch = document.getElementById("dSearch");
  var modal   = document.getElementById("modal");
  var mTitle  = document.getElementById("mTitle");
  var mDesc   = document.getElementById("mDesc");
  var mFields = document.getElementById("mFields");
  var stageEl = document.getElementById("stage");
  var nsfwModal = document.getElementById("nsfwModal");
  var nsfwBtn = document.getElementById("nsfwBtn");
  var realBtn = document.getElementById("realBtn");
  var avEl = document.querySelector(".av");

  var busy = false;
  var pendingPhoto = null;   // 📷 bhejne wali photo (data URL)
  var sid = null;
  var nsfw = false;
  var real = false;   // 🌍 false = anime Mechan, true = real Mechan
  var CMDS = [];
  var CATS = [];
  var activeCat = "all";
  var currentCmd = null;

  try {
    sid = localStorage.getItem("mechan_sid");
    nsfw = localStorage.getItem("mechan_nsfw") === "1";
    real = localStorage.getItem("mechan_real") === "1";
  } catch(e) {}

  // ── helpers ──
  function esc(s){
    return String(s == null ? "" : s)
      .replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
  }
  function scrollDown(){ chat.scrollTop = chat.scrollHeight; }
  function nowTime(){
    var d = new Date();
    return ("0"+d.getHours()).slice(-2)+":"+("0"+d.getMinutes()).slice(-2);
  }
  function toast(msg, ms){
    toastEl.textContent = msg;
    toastEl.classList.add("on");
    clearTimeout(toastEl._t);
    toastEl._t = setTimeout(function(){ toastEl.classList.remove("on"); }, ms||3200);
  }
  function setOnline(ok){
    dot.className = ok ? "dot" : "dot off";
    stEl.textContent = ok ? "online" : "offline";
  }
  function fmt(s){
    return esc(s)
      .replace(/\\*\\*([^*]+)\\*\\*/g,"<b>$1</b>")
      .replace(/\`([^\`]+)\`/g,"<code>$1</code>");
  }

  // ── NSFW toggle ──
  function applyNsfw(){
    nsfwBtn.classList.toggle("on", nsfw);
    var t = nsfwBtn.querySelector(".segTxt");
    if (t) t.textContent = nsfw ? "18+" : "SFW";
    nsfwBtn.title = nsfw ? "18+ mode ON — tap to switch to SFW" : "SFW mode — tap for 18+";
    document.body.classList.toggle("nsfw", nsfw);
    try { localStorage.setItem("mechan_nsfw", nsfw ? "1" : "0"); } catch(e) {}
  }
  applyNsfw();

  // ── 🌍 REAL MODE toggle ──
  //
  //  ON  → Mechan anime nahi, ek ASLI ladki. Photos AI se real
  //        generate hoti hain (Pollinations flux). Koi anime GIF
  //        nahi. Persona ka anime layer band.
  //  OFF → wapas anime Mechan, jaisa pehle tha.
  //
  //  Sirf website ka feature hai — Discord par ye kabhi nahi.
  function applyReal(){
    realBtn.classList.toggle("on", real);
    var segTxt = realBtn.querySelector(".segTxt");
    if (segTxt) segTxt.textContent = real ? "Real" : "Anime";
    var icon = realBtn.childNodes[0];
    if (icon && icon.nodeType === 3) icon.nodeValue = real ? "🌷 " : "🌸 ";
    realBtn.title = real
      ? "Real mode ON — tap to switch back to Anime"
      : "Anime mode — tap for Real (asli ladki)";

    document.body.classList.toggle("real", real);
    if (avEl) avEl.textContent = real ? "🌷" : "💕";

    var stTxt = document.getElementById("st");
    if (stTxt) stTxt.textContent = real ? "real mode" : "online";

    // mode badge
    var modeNow = document.getElementById("modeNow");
    var modeIcon = document.getElementById("modeIcon");
    var modeTxt = document.getElementById("modeTxt");
    if (modeNow) modeNow.classList.toggle("real", real);
    if (modeIcon) modeIcon.textContent = real ? "🌷" : "🌸";
    if (modeTxt) modeTxt.textContent = real ? "Real" : "Anime";

    // suggestions ko mode ke hisaab se filter karo
    document.querySelectorAll("#sug button").forEach(function(b){
      var ok = real ? b.dataset.real === "1" : b.dataset.anime === "1";
      b.style.display = ok ? "" : "none";
    });

    try { localStorage.setItem("mechan_real", real ? "1" : "0"); } catch(e) {}
  }
  applyReal();

  function setReal(on){
    real = !!on;
    applyReal();
    // server ko batao — session mein persist ho jaaye
    fetch("/api/real", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sid: sid, real: real }),
    }).catch(function(){});
  }

  realBtn.addEventListener("click", function(){
    var wasReal = real;
    setReal(!real);
    toast(real
      ? "🌷 Real mode ON — Mechan ab asli ladki hai. Photos real, koi anime nahi."
      : "🌸 Anime mode ON — Mechan wapas anime hai. Sab anime.");
    // chat ke andar ek chhota confirmation — mix-up na ho
    var note = addMsg("her",
      real
        ? "🌷 **Real mode ON** — ab main asli hoon jaan. Koi anime nahi. Photo maango to real selfie milegi 💕"
        : "🌸 **Anime mode ON** — wapas anime Mechan. Kaafi tha real banne ka 😌",
      null, null, null);
    setTimeout(function(){ scrollDown(); }, 60);
  });

  // ════════════════════════════════════════════════════════════
  //  🎤 VOICE CHAT — browser STT + server TTS
  //
  //  "Sunne" ka kaam: browser Web Speech API (free, no key)
  //  "Bolne" ka kaam: /api/tts → Google TTS (free, no key) → mp3
  //
  //  Bina ffmpeg, bina paisa. Sab browser mein.
  // ════════════════════════════════════════════════════════════

  var vBtn  = document.getElementById("vBtn");
  var micBtn = document.getElementById("mic");
  var hearEl = document.getElementById("hear");

  var voiceMode = false;
  try { voiceMode = localStorage.getItem("mechan_voice") === "1"; } catch(e) {}

  var audioEl = null;
  var speakQ = [];
  var speaking = false;

  var SR = window.SpeechRecognition || window.webkitSpeechRecognition || null;
  var sr = null;
  var srOn = false;
  var srRestart = false;
  var srText = "";

  var LANG = "hi-IN";

  function micOk(){ return !!SR; }

  function applyVoiceMode(){
    vBtn.classList.toggle("on", voiceMode);
    vBtn.title = voiceMode ? "Awaaz mode ON — har reply bolegi" : "Awaaz mode";
    try { localStorage.setItem("mechan_voice", voiceMode ? "1" : "0"); } catch(e) {}
  }
  applyVoiceMode();

  vBtn.addEventListener("click", function(){
    voiceMode = !voiceMode;
    applyVoiceMode();
    if (!voiceMode) { speakQ = []; stopSpeak(); }
    toast(voiceMode ? "🔊 Awaaz mode ON" : "🔇 Awaaz mode OFF", 1800);
  });

  function playAudio(url, onEnd){
    stopSpeak();
    audioEl = new Audio(url);
    audioEl.onended = function(){ audioEl = null; if (onEnd) onEnd(); };
    audioEl.onerror = function(){ audioEl = null; if (onEnd) onEnd(); };
    var pr = audioEl.play();
    if (pr && pr.catch) pr.catch(function(){ audioEl = null; if (onEnd) onEnd(); });
  }

  function stopSpeak(){
    if (audioEl) { try { audioEl.pause(); } catch(e) {} audioEl = null; }
  }

  function speak(text, btn){
    var clean = String(text || "");
    clean = clean.split("[IMG:").join(" ").split("[GIF:").join(" ");
    clean = clean.replace(/[\\[\\]*_~]/g, "").replace(/\\s+/g, " ").trim();
    if (!clean) return;
    if (clean.length > 600) clean = clean.slice(0, 600);
    speakQ.push({ t: clean, b: btn });
    pumpSpeak();
  }

  function pumpSpeak(){
    if (speaking) return;
    var job = speakQ.shift();
    if (!job) return;
    speaking = true;
    if (job.b) job.b.textContent = "🔊 bol rahi...";

    fetch("/api/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: job.t, lang: LANG.split("-")[0], sid: sid })
    }).then(function(r){
      if (!r.ok) throw new Error("tts " + r.status);
      return r.blob();
    }).then(function(blob){
      var url = URL.createObjectURL(blob);
      playAudio(url, function(){
        URL.revokeObjectURL(url);
        if (job.b) job.b.textContent = "🔊 bolo";
        speaking = false;
        pumpSpeak();
      });
    }).catch(function(e){
      console.warn("tts fail", e);
      if (job.b) job.b.textContent = "🔊 bolo";
      speaking = false;
      toast("Awaaz nahi bani 😢", 2400);
    });
  }

  function hearShow(t){ hearEl.textContent = t || "🎤 sun rahi hoon..."; hearEl.classList.add("on"); }
  function hearHide(){ hearEl.classList.remove("on"); }

  if (!micOk()) { micBtn.style.display = "none"; }

  function startSR(){
    if (!SR || srOn) return;
    try { sr = new SR(); } catch(e) { return; }

    sr.lang = LANG;
    sr.continuous = false;
    sr.interimResults = true;
    sr.maxAlternatives = 1;
    srText = "";

    sr.onstart = function(){
      srOn = true;
      micBtn.classList.add("on");
      micBtn.classList.remove("think");
      hearShow("🎤 sun rahi hoon...");
    };

    sr.onresult = function(ev){
      var fin = "";
      var mid = "";
      for (var i = ev.resultIndex; i < ev.results.length; i++) {
        var res = ev.results[i];
        if (res.isFinal) fin += res[0].transcript;
        else mid += res[0].transcript;
      }
      if (fin) srText += fin;
      hearShow("🎤 " + (srText + mid).slice(-65));
    };

    sr.onerror = function(ev){
      var err = ev.error || "unknown";
      if (err === "not-allowed" || err === "service-not-allowed") {
        srRestart = false;
        toast("Mic ki permission do 🎤", 3400);
      } else if (err !== "no-speech" && err !== "aborted") {
        toast("Mic: " + err, 2400);
      }
    };

    sr.onend = function(){
      srOn = false;
      micBtn.classList.remove("on");
      var txt = srText.trim();
      srText = "";

      if (srRestart && !txt) {
        setTimeout(function(){ if (srRestart) startSR(); }, 400);
        return;
      }
      hearHide();

      if (txt) {
        micBtn.classList.add("think");
        box.value = txt;
        autoGrow();
        setTimeout(function(){ doSend(true); }, 60);
      }
    };

    try { sr.start(); } catch(e) { srOn = false; }
  }

  function stopSR(){
    srRestart = false;
    if (sr) { try { sr.abort(); } catch(e) {} }
    srOn = false;
    micBtn.classList.remove("on");
    hearHide();
  }

  micBtn.addEventListener("click", function(){
    if (!micOk()) return;
    if (srOn) { stopSR(); return; }
    srRestart = true;
    startSR();
  });


  // ════════════════════════════════════════════════════════════
  //  Voice block khatam
  // ════════════════════════════════════════════════════════════

  nsfwBtn.addEventListener("click", function(){
    if (nsfw) {
      nsfw = false;
      applyNsfw();
      toast("🌸 SFW mode ON — safe content", 2000);
      var w = document.getElementById("wel");
      if (w) w.remove();
      addMsg("her", "🌸 **SFW mode ON** — ab sirf safe content jaan. Wapas 18+ ke liye 🔞 dabao.", null, null, null);
      setTimeout(function(){ scrollDown(); }, 60);
      return;
    }
    nsfwModal.classList.add("on");
  });
  document.getElementById("nCancel").addEventListener("click", function(){
    nsfwModal.classList.remove("on");
  });
  document.getElementById("nGo").addEventListener("click", function(){
    nsfwModal.classList.remove("on");
    nsfw = true;
    applyNsfw();
    toast("🔥 18+ mode ON", 2200);
    var w = document.getElementById("wel");
    if (w) w.remove();
    addMsg("her", "🔥 **18+ mode ON** — ab sab allowed hai jaan. Sensitive content aayega 😳", null, null, null);
    setTimeout(function(){ scrollDown(); }, 60);
  });

  // ── media render ──
  function mediaEl(m){
    var isVid = /\\.(mp4|webm|mov)(\\?|$)/i.test(m) || /video/i.test(m);
    var el;
    if (isVid) {
      el = document.createElement("video");
      el.src = m; el.controls = true; el.playsInline = true;
      el.preload = "metadata"; el.muted = true; el.loop = true;
    } else {
      el = document.createElement("img");
      el.src = m; el.loading = "lazy"; el.alt = "";
    }
    el.onclick = function(e){
      e.stopPropagation();
      if (isVid) return;
      lbi.src = m; lb.classList.add("on");
    };
    el.onerror = function(){ el.style.display = "none"; };
    return el;
  }

  // ── embed render ──
  function embedEl(e){
    var d = document.createElement("div");
    d.className = "embed";
    if (e.color) d.style.borderLeftColor = e.color;
    var h = "";
    if (e.title) h += '<div class="etitle" style="'+(e.color?'color:'+esc(e.color):'')+'">'+fmt(e.title)+'</div>';
    if (e.description) h += '<div class="edesc">'+fmt(e.description)+'</div>';
    if (e.fields && e.fields.length) {
      e.fields.forEach(function(f){
        h += '<div class="efield"><div class="en">'+fmt(f.name)+'</div><div class="ev">'+fmt(f.value)+'</div></div>';
      });
    }
    if (e.image) h += '<img src="'+esc(e.image)+'" loading="lazy" alt="">';
    var _ft = e.footer && (e.footer.text || e.footer);
    if (_ft) h += '<div class="efoot">'+esc(_ft)+'</div>';
    d.innerHTML = h;
    // embed image lightbox
    var emi = d.querySelector("img");
    if (emi) emi.onclick = function(ev){ ev.stopPropagation(); lbi.src = emi.src; lb.classList.add("on"); };
    return d;
  }

  // ── buttons render ──
  function buttonsEl(rows){
    if (!rows || !rows.length) return null;
    var wrap = document.createElement("div");
    wrap.className = "btns";
    rows.forEach(function(row){
      row.forEach(function(b){
        var btn = document.createElement("button");
        btn.textContent = (b.emoji ? b.emoji+" " : "") + (b.label || "—");
        btn.setAttribute("data-s", b.style || 2);
        if (b.disabled) btn.disabled = true;
        if (b.url) {
          btn.onclick = function(){ window.open(b.url, "_blank", "noopener"); };
        } else {
          // customId buttons — abhi support nahi, disabled dikhao
          btn.disabled = true;
        }
        wrap.appendChild(btn);
      });
    });
    return wrap;
  }

  // ── add message (rich) ──
  // 429 ke baad "phir se try karo" button — user ko wait karne ka
  // pata chale aur ek click mein retry ho. Pehle sirf toast aata tha
  // jo 4 second mein gayab ho jaata tha.
  function addRetry(text, cmdName, opts){
    var row = document.createElement("div");
    row.className = "row her";
    var bub = document.createElement("div");
    bub.className = "bub";
    var btn = document.createElement("button");
    btn.className = "btn";
    btn.style.marginTop = "6px";
    btn.textContent = "🔄 Phir se try karo";
    var tries = 0;
    btn.onclick = function(){
      tries++;
      btn.disabled = true;
      btn.textContent = "⏳ " + tries + " baar try kiya...";
      setTimeout(function(){
        btn.disabled = false;
        btn.textContent = "🔄 Phir se try karo";
        if (cmdName) runCmd(cmdName, opts || {});
        else { box.value = text || ""; doSend(); }
      }, Math.min(60000, 5000 * tries));
    };
    bub.appendChild(btn);
    row.appendChild(bub);
    chat.appendChild(row);
    scrollBottom();
  }

  function addMsg(who, text, media, embeds, components){
    var row = document.createElement("div");
    row.className = "row " + (who === "me" ? "me" : "her");
    var bub = document.createElement("div");
    bub.className = "bub";
    if (text) {
      var body = document.createElement("div");
      body.innerHTML = fmt(text);
      bub.appendChild(body);
    }
    if (media && media.length) {
      media.forEach(function(m){ bub.appendChild(mediaEl(m)); });
    }
    if (embeds && embeds.length) {
      embeds.forEach(function(e){ bub.appendChild(embedEl(e)); });
    }
    if (components) {
      var bs = buttonsEl(components);
      if (bs) bub.appendChild(bs);
    }
    var t = document.createElement("div");
    t.className = "time";
    t.textContent = nowTime();
    bub.appendChild(t);

    // 🔈 "bolo" button — har Mechan message par
    var spk = null;
    if (who !== "me" && text && micOk !== null) {
      spk = document.createElement("span");
      spk.className = "spk off";
      spk.textContent = "🔊 bolo";
      spk.title = "Awaaz mein suno";
      spk.onclick = function(){
        if (spk.dataset.playing === "1") {
          stopSpeak();
          speakQ = [];
          speaking = false;
          spk.dataset.playing = "0";
          spk.textContent = "🔊 bolo";
          return;
        }
        spk.dataset.playing = "1";
        speak(text, spk);
      };
      bub.appendChild(spk);
      row._spk = spk;
    }

    row.appendChild(bub);
    chat.appendChild(row);
    scrollDown();
    return row;
  }

  // ── RISHTA BADLA — special golden card ──
  function addStageUp(msg, title, emoji){
    var row = document.createElement("div");
    row.className = "row her stageup";

    var card = document.createElement("div");
    card.className = "stagecard";

    var h = document.createElement("div");
    h.className = "stagecard-h";
    h.innerHTML = '<span class="stagecard-e">' + esc(emoji || "💕") + '</span>' +
                  '<span class="stagecard-t">' + esc(title || "") + '</span>';
    card.appendChild(h);

    var b = document.createElement("div");
    b.className = "stagecard-b";
    b.innerHTML = fmt(msg);
    card.appendChild(b);

    var foot = document.createElement("div");
    foot.className = "stagecard-f";
    foot.textContent = "💕 rishta badal gaya";
    card.appendChild(foot);

    row.appendChild(card);
    chat.appendChild(row);
    scrollDown();

    // sparkle effect
    card.classList.add("pop");
    // cooldown ke baad normal ho jaye
    setTimeout(function(){ card.classList.remove("pop"); }, 2400);
    return row;
  }

  // header mein stage badge
  function applyStage(title, emoji, level){
    if (!stageEl) return;
    if (!title) { stageEl.style.display = "none"; return; }
    stageEl.style.display = "";
    stageEl.innerHTML = esc(emoji || "") + ' <b>' + esc(title) + '</b>' +
                        (level ? ' <span class="lvl">Lv' + level + '</span>' : '');
    stageEl.title = "Tumhara rishta: " + title;
  }

  function addTyping(){
    var row = document.createElement("div");
    row.className = "row her";
    row.id = "typingRow";
    var bub = document.createElement("div");
    bub.className = "bub typing";
    bub.innerHTML = "<i></i><i></i><i></i>";
    row.appendChild(bub);
    chat.appendChild(row);
    scrollDown();
  }
  function rmTyping(){
    var r = document.getElementById("typingRow");
    if (r) r.remove();
  }

  function welcome(){
    chat.innerHTML =
      '<div id="wel">' +
        '<div class="big">💕</div>' +
        '<h2>Mechan</h2>' +
        '<p>Baat karo, yaad rakhoongi.<br>' +
        'Koi login nahi, koi password nahi — seedha shuru karo.<br>' +
        '<b>☰</b> se commands · <b>/</b> se type · <b>📷</b> se photo bhejo</p>' +
      '</div>';
  }

  // ── 📷 PHOTO PICKER ──
  //
  //  Browser mein hi resize (1080px max, JPEG q=0.85) — 6MB limit kabhi
  //  cross nahi hoti, upload fast, server memory safe. Koi dependency nahi.
  var PIC_MAX = 1080;

  function clearPhoto(){
    pendingPhoto = null;
    picPrev.classList.remove("on");
    picBtn.classList.remove("has");
    picFile.value = "";
    picPrevImg.removeAttribute("src");
  }

  function resizePhoto(file){
    return new Promise(function(resolve, reject){
      if (!/^image\\//.test(file.type)) {
        return reject(new Error("sirf photo bhej sakte ho (JPG/PNG/WEBP)"));
      }
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function(){
        try {
          var w = img.naturalWidth, h = img.naturalHeight;
          var scale = Math.min(1, PIC_MAX / Math.max(w, h));
          var cw = Math.round(w * scale), ch = Math.round(h * scale);

          var cv = document.createElement("canvas");
          cv.width = cw; cv.height = ch;
          cv.getContext("2d").drawImage(img, 0, 0, cw, ch);
          URL.revokeObjectURL(url);

          var isGif = /gif/i.test(file.type);
          if (isGif) {
            var fr = new FileReader();
            fr.onload = function(){ resolve(String(fr.result)); };
            fr.onerror = function(){ reject(new Error("photo padh nahi paya")); };
            fr.readAsDataURL(file);
          } else {
            resolve(cv.toDataURL("image/jpeg", 0.85));
          }
        } catch (e) { reject(e); }
      };
      img.onerror = function(){
        URL.revokeObjectURL(url);
        reject(new Error("ye photo kholi nahi ja rahi"));
      };
      img.src = url;
    });
  }

  picBtn.addEventListener("click", function(){ picFile.click(); });

  picFile.addEventListener("change", function(){
    var f = picFile.files && picFile.files[0];
    if (!f) return;
    resizePhoto(f).then(function(data){
      pendingPhoto = data;
      picPrevImg.src = data;
      picPrevName.textContent = (f.name || "photo") + " · " + Math.round((data.length * 3) / 4 / 1024) + "KB";
      picPrev.classList.add("on");
      picBtn.classList.add("has");
      box.focus();
    }).catch(function(e){
      clearPhoto();
      toast(e.message || "photo attach nahi hui", 3200);
    });
  });

  picPrevX.addEventListener("click", function(){
    clearPhoto();
    toast("photo hata di", 1400);
  });

  // paste se bhi photo (Ctrl+V)
  box.addEventListener("paste", function(ev){
    var items = (ev.clipboardData && ev.clipboardData.items) || [];
    for (var i = 0; i < items.length; i++) {
      if (items[i].type && items[i].type.indexOf("image/") === 0) {
        var f = items[i].getAsFile();
        if (f) {
          ev.preventDefault();
          resizePhoto(f).then(function(data){
            pendingPhoto = data;
            picPrevImg.src = data;
            picPrevName.textContent = "clipboard se · " + Math.round((data.length * 3) / 4 / 1024) + "KB";
            picPrev.classList.add("on");
            picBtn.classList.add("has");
          }).catch(function(e){ toast(e.message || "photo paste nahi hui", 3200); });
        }
        break;
      }
    }
  });

  // ── send chat ──
  //
  //  🖼️ photo attach ho sakti hai:
  //    • photo + text  → dono jaate hain
  //    • photo akeli   → Mechan khud dekhti hai aur comment karti hai
  async function doSend(forceSpeak){
    var text = (box.value || "").trim();
    var photo = pendingPhoto;           // data URL ya null
    if ((!text && !photo) || busy) return;
    var w = document.getElementById("wel");
    if (w) w.remove();
    var meRow = addMsg("me", text, null, null, null);
    // apni photo chat mein thumbnail ke roop mein dikhao
    if (photo && meRow) {
      var bub = meRow.querySelector(".bub");
      if (bub) {
        var im = document.createElement("img");
        im.className = "mineImg";
        im.src = photo;
        im.alt = "bheji hui photo";
        bub.insertBefore(im, bub.querySelector(".time"));
      }
    }
    box.value = "";
    autoGrow();
    clearPhoto();
    busy = true;
    send.disabled = true;
    addTyping();
    try {
      var payload = { message: text, sid: sid, nsfw: nsfw, real: real, companionStyle: studioPrefs.style, companionMood: studioPrefs.mood };
      if (photo) payload.photo = photo;
      var r = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      rmTyping();
      if (!r.ok) {
        var eb = null;
        try { eb = await r.json(); } catch(e2) {}
        // ⚠️ 429 = rate limit, connection problem NAHI.
        //    Pehle setOnline(false) chalta tha → UI "offline" dikhata,
        //    user ko lagta "bot mar gayi". Ab online hi rakho.
        if (r.status === 429) {
          addMsg("her", (eb && eb.error) || "Thoda dheere jaan~ 🥺", null, null, null);
          addRetry(text);
        } else {
          toast((eb && eb.error) || "Kuch dikkat aa gayi 😢", 4000);
          setOnline(false);
        }
        return;
      }
      var d = await r.json();
      setOnline(true);
      if (d.sid) {
        sid = d.sid;
        try { localStorage.setItem("mechan_sid", sid); } catch(e3) {}
      }
      if (d.nsfw !== undefined) {
        nsfw = d.nsfw === true;
        applyNsfw();
      }
      if (d.real !== undefined && d.real !== real) {
        real = d.real === true;
        applyReal();
      }
      var herMsg = addMsg("her", d.reply || "...", d.media || null, null, null);
      // 🔈 voice mode ON ho ya mic se bola ho → bolo
      if (herMsg && (voiceMode || forceSpeak) && d.reply) {
        speak(d.reply, herMsg._spk);
      }
      // 🎉 rishta badla! Alag special message
      if (d.stageUp) {
        setTimeout(function(){
          addStageUp(d.stageUp, d.stageTitle, d.stageEmoji);
        }, 420);
      }
      // stage badge update
      if (d.stageTitle) applyStage(d.stageTitle, d.stageEmoji, d.level);
    } catch (err) {
      rmTyping();
      setOnline(false);
      toast("Connection nahi bana 😢 — net check karo", 4200);
    } finally {
      busy = false;
      send.disabled = false;
      box.focus();
    }
  }

  // ── run command ──
  async function runCmd(name, opts){
    if (busy) return;
    var w = document.getElementById("wel");
    if (w) w.remove();
    var label = "/" + name;
    if (opts && Object.keys(opts).length) {
      label += " " + Object.entries(opts).map(function(kv){
        return kv[1] ? kv[0] + ":" + kv[1] : "";
      }).filter(Boolean).join(" ");
    }
    addMsg("me", label, null, null, null);
    busy = true;
    send.disabled = true;
    addTyping();
    try {
      var r = await fetch("/api/command", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ command: name, options: opts || {}, sid: sid, nsfw: nsfw, real: real })
      });
      rmTyping();
      var d = null;
      try { d = await r.json(); } catch(e2) {}
      if (!r.ok) {
        if (r.status === 429) {
          // rate limit — message chat mein hi dikhao (toast gayab ho jaata hai)
          addMsg("her", (d && d.error) || "Thoda dheere jaan~ 🥺", null, null, null);
          addRetry(null, name, opts);
        } else {
          toast((d && d.error) || "Command fail hui 😢", 4000);
        }
        return;
      }
      setOnline(true);
      if (d.sid) {
        sid = d.sid;
        try { localStorage.setItem("mechan_sid", sid); } catch(e3) {}
      }
      var cmdRow = addMsg("her", d.content || "", d.files || null, d.embeds || null, d.components || null);
      if (cmdRow && voiceMode && d.content) speak(d.content, cmdRow._spk);
      // followups
      if (d.followUps && d.followUps.length) {
        d.followUps.forEach(function(f){
          addMsg("her", f.content || "", f.files || null, f.embeds || null, f.components || null);
        });
      }
    } catch (err) {
      rmTyping();
      toast("Connection fail 📡", 4000);
    } finally {
      busy = false;
      send.disabled = false;
    }
  }


  // ── Companion Studio: local preferences + existing website commands ──
  var studioEl = document.getElementById("studio");
  var studioPrefs = { style: "caring", mood: "happy" };
  var studioStyles = ["caring","playful","romantic","calm","confident"];
  var studioMoods = ["happy","shy","sleepy","playful","thoughtful"];
  try {
    var savedStudio = JSON.parse(localStorage.getItem("mechan_companion_prefs") || "{}");
    if (studioStyles.indexOf(savedStudio.style) >= 0) studioPrefs.style = savedStudio.style;
    if (studioMoods.indexOf(savedStudio.mood) >= 0) studioPrefs.mood = savedStudio.mood;
    document.getElementById("studioNote").value = localStorage.getItem("mechan_companion_note") || "";
  } catch(e) {}
  function applyStudioPrefs(){
    document.querySelectorAll("[data-style]").forEach(function(b){ b.classList.toggle("on", b.getAttribute("data-style") === studioPrefs.style); });
    document.querySelectorAll("[data-mood]").forEach(function(b){ b.classList.toggle("on", b.getAttribute("data-mood") === studioPrefs.mood); });
    document.getElementById("studioMoodLine").textContent =
      "Mood: " + studioPrefs.mood.charAt(0).toUpperCase() + studioPrefs.mood.slice(1) +
      " · Style: " + studioPrefs.style.charAt(0).toUpperCase() + studioPrefs.style.slice(1);
    try { localStorage.setItem("mechan_companion_prefs", JSON.stringify(studioPrefs)); } catch(e) {}
  }
  function openStudio(){
    studioEl.classList.add("on");
    studioEl.setAttribute("aria-hidden","false");
    applyStudioPrefs();
  }
  function closeStudio(){
    studioEl.classList.remove("on");
    studioEl.setAttribute("aria-hidden","true");
  }
  document.getElementById("studioBtn").addEventListener("click", openStudio);
  document.getElementById("studioClose").addEventListener("click", closeStudio);
  document.getElementById("studioClose2").addEventListener("click", closeStudio);
  studioEl.addEventListener("click", function(e){ if(e.target === studioEl) closeStudio(); });
  document.getElementById("studioStyles").addEventListener("click", function(e){
    var b=e.target.closest("[data-style]"); if(!b) return;
    studioPrefs.style=b.getAttribute("data-style"); applyStudioPrefs();
    toast("Conversation style: "+studioPrefs.style,1800);
  });
  document.getElementById("studioMoods").addEventListener("click", function(e){
    var b=e.target.closest("[data-mood]"); if(!b) return;
    studioPrefs.mood=b.getAttribute("data-mood"); applyStudioPrefs();
    toast("Avatar mood: "+studioPrefs.mood,1800);
  });
  document.querySelectorAll("[data-command]").forEach(function(b){
    b.addEventListener("click", function(){
      var command=b.getAttribute("data-command"); closeStudio(); runCmd(command,{});
    });
  });
  document.getElementById("studioSaveNote").addEventListener("click", function(){
    try {
      localStorage.setItem("mechan_companion_note",document.getElementById("studioNote").value.slice(0,1200));
      toast("Note is device par save ho gaya 💾",2200);
    } catch(e) { toast("Browser storage available nahi hai",2600); }
  });
  document.getElementById("studioCheckin").addEventListener("click", function(){
    var today=new Date().toISOString().slice(0,10), previous="", count=0;
    try {
      previous=localStorage.getItem("mechan_companion_checkin_day")||"";
      count=Number(localStorage.getItem("mechan_companion_checkin_count")||0);
      if(previous===today){toast("Aaj ka check-in pehle hi ho chuka ☀️",2200);return;}
      var yesterday=new Date(Date.now()-86400000).toISOString().slice(0,10);
      count=previous===yesterday?count+1:1;
      localStorage.setItem("mechan_companion_checkin_day",today);
      localStorage.setItem("mechan_companion_checkin_count",String(count));
      toast("Daily check-in complete · "+count+" day streak ☀️",2600);
    } catch(e) { toast("Check-in save nahi ho paya",2200); }
  });
  document.getElementById("studioExport").addEventListener("click", function(){
    var lines=[];
    chat.querySelectorAll(".row").forEach(function(row){
      var bubble=row.querySelector(".bub");
      if(!bubble) return;
      var clone=bubble.cloneNode(true);
      clone.querySelectorAll(".time,.spk,button").forEach(function(n){n.remove();});
      var content=(clone.innerText||clone.textContent||"").trim();
      if(content) lines.push((row.classList.contains("me")?"You":"Mechan")+": "+content);
    });
    if(!lines.length){toast("Abhi export karne ke liye chat nahi hai",2000);return;}
    var blob=new Blob([lines.join("\n\n")],{type:"text/plain;charset=utf-8"});
    var url=URL.createObjectURL(blob), a=document.createElement("a");
    a.href=url; a.download="mechan-chat-"+new Date().toISOString().slice(0,10)+".txt";
    document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    toast("Chat export ho gayi ⬇",1800);
  });
  applyStudioPrefs();

  // ── command drawer ──
  async function loadCmds(){
    try {
      var r = await fetch("/api/commands");
      if (!r.ok) return;
      var d = await r.json();
      CMDS = d.commands || [];
      if (d.nsfwAllowed === false) {
        nsfwBtn.style.display = "none";
      }
      // categories order
      var seen = {};
      CATS = [];
      CMDS.forEach(function(c){
        if (!seen[c.category]) { seen[c.category] = 1; CATS.push(c.category); }
      });
      CATS.sort();
      renderCats();
      renderList();
    } catch (e) { console.warn("cmds load fail", e); }
  }

  function renderCats(){
    dCats.innerHTML = "";
    var all = document.createElement("button");
    all.textContent = "Sab (" + CMDS.length + ")";
    all.className = activeCat === "all" ? "on" : "";
    all.onclick = function(){ activeCat = "all"; renderCats(); renderList(); };
    dCats.appendChild(all);
    CATS.forEach(function(c){
      var b = document.createElement("button");
      var n = CMDS.filter(function(x){ return x.category === c; }).length;
      b.textContent = c + " (" + n + ")";
      b.className = activeCat === c ? "on" : "";
      b.onclick = function(){ activeCat = c; renderCats(); renderList(); };
      dCats.appendChild(b);
    });
  }

  function renderList(){
    var q = (dSearch.value || "").toLowerCase().trim();
    var list = CMDS.filter(function(c){
      if (activeCat !== "all" && c.category !== activeCat) return false;
      if (!q) return true;
      return c.name.indexOf(q) >= 0 || (c.description||"").toLowerCase().indexOf(q) >= 0;
    });
    dList.innerHTML = "";
    if (!list.length) {
      dList.innerHTML = '<div style="text-align:center;color:var(--dim2);padding:28px;font-size:13px">Kuch nahi mila 🥺</div>';
      return;
    }
    // group by category
    var byCat = {};
    list.forEach(function(c){ (byCat[c.category] = byCat[c.category] || []).push(c); });
    Object.keys(byCat).sort().forEach(function(cat){
      var hd = document.createElement("div");
      hd.style.cssText = "font-size:11px;color:var(--dim2);font-weight:700;margin:12px 0 6px;letter-spacing:.4px";
      hd.textContent = cat.toUpperCase();
      dList.appendChild(hd);
      byCat[cat].forEach(function(c){
        var el = document.createElement("div");
        el.className = "cmd";
        var nOpts = (c.options||[]).length;
        el.innerHTML =
          '<div style="flex:1">' +
            '<div class="cn">/' + esc(c.name) + '</div>' +
            '<div class="cd">' + esc(c.description || "") + '</div>' +
            (nOpts ? '<div class="cs">' + nOpts + ' option' + (nOpts>1?'s':'') + ' → click karo</div>' : '') +
          '</div>';
        el.onclick = function(){ pickCmd(c); };
        dList.appendChild(el);
      });
    });
  }

  function pickCmd(c){
    var opts = c.options || [];
    if (!opts.length) {
      closeDrawer();
      runCmd(c.name, {});
      return;
    }
    currentCmd = c;
    mTitle.textContent = "/" + c.name;
    mDesc.textContent = c.description || "";
    mFields.innerHTML = "";
    opts.forEach(function(o, i){
      var f = document.createElement("div");
      f.className = "fld";
      var label = '<label>' + esc(o.name) + (o.required ? ' <span class="req">*</span>' : '') +
                  ' <span style="color:var(--dim2);font-weight:400">— ' + esc(o.description||"") + '</span></label>';
      var inp;
      if (o.choices && o.choices.length) {
        inp = '<select id="opt' + i + '" data-n="' + esc(o.name) + '">' +
              '<option value="">—</option>' +
              o.choices.map(function(x){
                return '<option value="' + esc(x.value) + '">' + esc(x.name) + '</option>';
              }).join("") +
              '</select>';
      } else if (o.type === 5) {
        inp = '<select id="opt' + i + '" data-n="' + esc(o.name) + '">' +
              '<option value="">—</option><option value="true">Haan</option><option value="false">Nahi</option></select>';
      } else if (o.type === 4 || o.type === 10) {
        // number
        inp = '<input id="opt' + i + '" data-n="' + esc(o.name) + '" type="number" inputmode="numeric">';
      } else if (o.type === 3) {
        // text — multiline agar description lambi hai (message/kya/scene)
        var long = /message|kya|scene|text|question|reason|date/i.test(o.name);
        inp = long
          ? '<textarea id="opt' + i + '" data-n="' + esc(o.name) + '" rows="2"></textarea>'
          : '<input id="opt' + i + '" data-n="' + esc(o.name) + '" autocomplete="off">';
      } else {
        // fallback — koi bhi aur type: normal text input.
        // (Discord-specific types web par aate hi nahi — filtered out)
        inp = '<input id="opt' + i + '" data-n="' + esc(o.name) + '" autocomplete="off">';
      }
      f.innerHTML = label + inp;
      mFields.appendChild(f);
    });
    modal.classList.add("on");
  }

  document.getElementById("mCancel").onclick = function(){
    modal.classList.remove("on");
  };
  modal.addEventListener("click", function(e){
    if (e.target === modal) modal.classList.remove("on");
  });
  nsfwModal.addEventListener("click", function(e){
    if (e.target === nsfwModal) nsfwModal.classList.remove("on");
  });

  document.getElementById("mGo").onclick = function(){
    if (!currentCmd) return;
    var opts = {};
    mFields.querySelectorAll("[data-n]").forEach(function(el){
      var v = (el.value || "").trim();
      if (v) opts[el.getAttribute("data-n")] = v;
    });
    // required check
    var missing = (currentCmd.options || []).filter(function(o){
      return o.required && !opts[o.name];
    });
    if (missing.length) {
      toast("Ye zaroori hai: " + missing.map(function(m){return m.name;}).join(", "), 3000);
      return;
    }
    modal.classList.remove("on");
    closeDrawer();
    runCmd(currentCmd.name, opts);
  };

  function openDrawer(){
    drawer.classList.add("on");
    if (!CMDS.length) loadCmds();
    dSearch.focus();
  }
  function closeDrawer(){ drawer.classList.remove("on"); }

  document.getElementById("cmdBtn").onclick = openDrawer;
  document.getElementById("dClose").onclick = closeDrawer;
  dSearch.addEventListener("input", renderList);

  // ── "/" shortcut → drawer ──
  box.addEventListener("input", function(){
    autoGrow();
    var v = box.value;
    if (v === "/") {
      box.value = "";
      autoGrow();
      openDrawer();
    }
  });

  // ── suggestions ──
  sug.addEventListener("click", function(e){
    var b = e.target.closest("button");
    if (!b) return;
    box.value = b.getAttribute("data-t");
    box.focus();
    autoGrow();
  });

  function autoGrow(){
    box.style.height = "auto";
    box.style.height = Math.min(box.scrollHeight, 110) + "px";
  }

  send.addEventListener("click", doSend);
  box.addEventListener("keydown", function(e){
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); doSend(); }
  });

  // reset
  document.getElementById("reset").onclick = function(){
    if (busy) return;
    try { localStorage.removeItem("mechan_sid"); } catch(e) {}
    sid = null;
    fetch("/api/reset", { method: "POST" }).catch(function(){});
    welcome();
    toast("Nayi baat shuru 🌸", 1800);
  };

  // lightbox
  lb.addEventListener("click", function(){ lb.classList.remove("on"); lbi.src = ""; });
  document.addEventListener("keydown", function(e){
    if (e.key === "Escape") {
      lb.classList.remove("on");
      modal.classList.remove("on");
      nsfwModal.classList.remove("on");
      closeDrawer();
    }
  });

  // health
  async function ping(){
    try {
      var r = await fetch("/api/health", { cache: "no-store" });
      setOnline(r.ok);
    } catch(e) { setOnline(false); }
  }
  ping();
  setInterval(ping, 45000);

  // history
  async function loadHistory(){
    if (!sid) { welcome(); return; }
    try {
      var r = await fetch("/api/history?sid=" + encodeURIComponent(sid), { cache: "no-store" });
      if (!r.ok) { welcome(); return; }
      var d = await r.json();
      // stage badge — page refresh par bhi sahi dikhe
      if (d.stageTitle) applyStage(d.stageTitle, d.stageEmoji, d.level);
      // 🌍 real mode state server se (button ON/OFF sahi dikhe)
      if (d.real !== undefined && d.real !== real) {
        real = d.real === true;
        applyReal();
      }
      if (d.nsfw !== undefined) {
        nsfw = d.nsfw === true;
        applyNsfw();
      }
      if (!d.messages || !d.messages.length) { welcome(); return; }
      chat.innerHTML = "";
      d.messages.forEach(function(m){
        addMsg(m.role === "user" ? "me" : "her", m.content, m.media || null, null, null);
      });
    } catch(e) { welcome(); }
  }
  loadHistory();

  // commands preload (drawer khulne par instant)
  setTimeout(loadCmds, 900);

  box.focus();
})();
</script>
</body>
</html>`;
}

module.exports = {
  WEBCHAT_ENABLED,
  WEB_CHANNEL,
  page,
  getSession,
  createSession,
  rateOk,
  sweep,
  sessions,
  listSessions,
  dropSession,
  stats,
};
