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
const RATE_LIMIT = Number(process.env.WEBCHAT_RATE_LIMIT) || 12;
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

function rateOk(sid, ip) {
  // 1) session limit
  const s = bump("s:" + sid, RATE_LIMIT);
  if (!s.ok) return s;
  // 2) IP limit (agar IP pata hai)
  if (ip) {
    const i = bump("ip:" + ip, IP_RATE_LIMIT);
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
<meta name="description" content="Mechan — tumhari anime girlfriend. Seedha baat karo, koi login nahi.">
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
  display:flex; flex-direction:column; overflow:hidden;
  height:100dvh;
}
/* ── HEADER ── */
header{
  flex:0 0 auto; display:flex; align-items:center; gap:11px;
  padding:11px 15px; background:var(--bg2);
  border-bottom:1px solid var(--line);
  padding-top:calc(11px + env(safe-area-inset-top));
}
.av{
  width:40px;height:40px;border-radius:50%;flex:0 0 auto;
  background:linear-gradient(135deg,#ff6b9d,#c084fc);
  display:grid;place-items:center;font-size:21px;
  box-shadow:0 0 20px rgba(255,107,157,.32);
}
.hd{flex:1;min-width:0}
.hd b{font-size:15.5px;display:block;letter-spacing:.2px}
.hd span{font-size:11.5px;color:var(--dim);display:flex;align-items:center;gap:5px;margin-top:1px}
.dot{width:6px;height:6px;border-radius:50%;background:#4ade80;box-shadow:0 0 7px #4ade80}
.dot.off{background:#f87171;box-shadow:0 0 7px #f87171}
.hbtn{
  background:none;border:1px solid var(--line);color:var(--dim);
  width:33px;height:33px;border-radius:9px;cursor:pointer;font-size:15px;
  display:grid;place-items:center;transition:.15s;flex:0 0 auto;
}
.hbtn:hover{color:var(--text);border-color:var(--pink)}
/* ── CHAT ── */
#chat{
  flex:1 1 auto; overflow-y:auto; overflow-x:hidden;
  padding:16px 13px 8px; display:flex; flex-direction:column; gap:9px;
  scroll-behavior:smooth; overscroll-behavior:contain;
}
#chat::-webkit-scrollbar{width:5px}
#chat::-webkit-scrollbar-thumb{background:var(--line);border-radius:9px}
.row{display:flex;gap:8px;align-items:flex-end;max-width:100%}
.row.me{flex-direction:row-reverse}
.bub{
  max-width:min(78%,600px); padding:9px 13px;
  border-radius:16px 16px 16px 5px;
  background:var(--card); border:1px solid var(--line);
  font-size:14.7px; line-height:1.52; word-wrap:break-word; overflow-wrap:anywhere;
  animation:pop .2s ease-out;
}
.row.me .bub{
  border-radius:16px 16px 5px 16px;
  background:linear-gradient(135deg,#ff6b9d,#e8578a);
  border-color:#ff85b0; color:#fff;
}
@keyframes pop{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
.bub img,.bub video{
  max-width:100%; border-radius:11px; display:block; margin-top:7px;
  max-height:min(56vh,420px); object-fit:contain; background:#000; cursor:pointer;
}
.bub .time{font-size:9.5px;color:var(--dim2);margin-top:5px;text-align:right}
.row.me .bub .time{color:rgba(255,255,255,.62)}
/* typing */
.typing{display:flex;gap:4px;padding:12px 15px;align-items:center}
.typing i{
  width:7px;height:7px;border-radius:50%;background:var(--dim);
  animation:bo 1.2s infinite;font-style:normal
}
.typing i:nth-child(2){animation-delay:.16s}
.typing i:nth-child(3){animation-delay:.32s}
@keyframes bo{0%,60%,100%{transform:translateY(0);opacity:.45}30%{transform:translateY(-5px);opacity:1}}
/* ── SUGGESTIONS ── */
#sug{
  flex:0 0 auto; display:flex; gap:7px; padding:0 13px 9px;
  overflow-x:auto; scrollbar-width:none;
}
#sug::-webkit-scrollbar{display:none}
#sug button{
  flex:0 0 auto; padding:7px 13px; border-radius:999px; cursor:pointer;
  background:var(--card); border:1px solid var(--line); color:var(--dim);
  font-size:12.5px; font-family:inherit; transition:.15s; white-space:nowrap;
}
#sug button:hover{color:var(--pink);border-color:var(--pink)}
#sug button:disabled{opacity:.4;cursor:default}
/* ── COMPOSER ── */
footer{
  flex:0 0 auto; display:flex; gap:8px; align-items:flex-end;
  padding:9px 13px; padding-bottom:calc(9px + env(safe-area-inset-bottom));
  background:var(--bg2); border-top:1px solid var(--line);
}
#box{
  flex:1; background:var(--card); border:1px solid var(--line);
  border-radius:21px; color:var(--text); font-family:inherit;
  font-size:15px; padding:10px 15px; resize:none; max-height:120px;
  line-height:1.42; outline:none; transition:.15s;
}
#box:focus{border-color:var(--pink)}
#box::placeholder{color:var(--dim2)}
#send{
  flex:0 0 auto; width:41px;height:41px; border-radius:50%; border:none;
  background:linear-gradient(135deg,var(--pink),var(--purple));
  color:#fff; font-size:17px; cursor:pointer; transition:.15s;
  display:grid;place-items:center;
}
#send:hover:not(:disabled){transform:scale(1.07)}
#send:disabled{opacity:.4;cursor:default;transform:none}
/* ── WELCOME ── */
#wel{
  text-align:center; padding:26px 18px 16px; color:var(--dim);
  animation:pop .35s ease-out;
}
#wel .big{font-size:44px;margin-bottom:11px;filter:drop-shadow(0 0 18px rgba(255,107,157,.4))}
#wel h2{
  font-size:21px;margin-bottom:7px;font-weight:650;
  background:linear-gradient(90deg,var(--pink),var(--purple));
  -webkit-background-clip:text;background-clip:text;color:transparent;
}
#wel p{font-size:13px;line-height:1.7;max-width:330px;margin:0 auto}
/* ── LIGHTBOX ── */
#lb{
  position:fixed;inset:0;background:rgba(8,4,12,.96);z-index:99;
  display:none;place-items:center;padding:12px;cursor:zoom-out;
}
#lb.on{display:grid}
#lb img,#lb video{max-width:100%;max-height:100%;border-radius:9px;object-fit:contain}
/* ── ERROR TOAST ── */
#toast{
  position:fixed;left:50%;bottom:88px;transform:translate(-50%,26px);
  background:#3b1d27;border:1px solid #7f3348;color:#ffc9d6;
  padding:10px 17px;border-radius:11px;font-size:13px;
  opacity:0;transition:.25s;pointer-events:none;z-index:98;
  max-width:calc(100vw - 30px);text-align:center;
}
#toast.on{opacity:1;transform:translate(-50%,0)}
@media(max-width:420px){
  .bub{max-width:84%;font-size:14.2px}
  #wel .big{font-size:38px}
}
</style>
</head>
<body>

<header>
  <div class="av">💕</div>
  <div class="hd">
    <b>Mechan</b>
    <span><i class="dot" id="dot"></i><span id="st">online</span></span>
  </div>
  <button class="hbtn" id="reset" title="Nayi baat shuru karo">↻</button>
</header>

<div id="chat"></div>

<div id="sug">
  <button data-t="hi">👋 Hi</button>
  <button data-t="kya kar rahi ho?">💭 Kya kar rahi ho?</button>
  <button data-t="ek photo bhejo">📸 Photo bhejo</button>
  <button data-t="mera naam yaad hai?">🧠 Mera naam yaad?</button>
  <button data-t="i love you">💖 I love you</button>
</div>

<footer>
  <textarea id="box" rows="1" placeholder="Mechan se kuch bhi poocho..." maxlength="900" autocomplete="off"></textarea>
  <button id="send" title="Bhejo">➤</button>
</footer>

<div id="lb"><img id="lbi" alt=""></div>
<div id="toast"></div>

<script>
(function(){
  "use strict";

  var chat   = document.getElementById("chat");
  var box    = document.getElementById("box");
  var send   = document.getElementById("send");
  var dot    = document.getElementById("dot");
  var stEl   = document.getElementById("st");
  var lb     = document.getElementById("lb");
  var lbi    = document.getElementById("lbi");
  var toastEl= document.getElementById("toast");
  var sug    = document.getElementById("sug");

  var busy = false;
  var sid  = null;

  // ── session id (localStorage — no login, no password) ──
  try { sid = localStorage.getItem("mechan_sid"); } catch(e) {}

  // ── helpers ──
  function esc(s){
    return String(s == null ? "" : s)
      .replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
  }
  function scrollDown(){
    chat.scrollTop = chat.scrollHeight;
  }
  function nowTime(){
    var d = new Date();
    return ("0"+d.getHours()).slice(-2) + ":" + ("0"+d.getMinutes()).slice(-2);
  }
  function toast(msg, ms){
    toastEl.textContent = msg;
    toastEl.classList.add("on");
    clearTimeout(toastEl._t);
    toastEl._t = setTimeout(function(){ toastEl.classList.remove("on"); }, ms || 3200);
  }
  function setOnline(ok){
    dot.className = ok ? "dot" : "dot off";
    stEl.textContent = ok ? "online" : "offline";
  }

  // ── markdown-lite: **bold**, *italic*, \`code\` ──
  function fmt(s){
    return esc(s)
      .replace(/\\*\\*([^*]+)\\*\\*/g, "<b>$1</b>")
      .replace(/(^|\\s)\\*([^*\\n]+)\\*/g, "$1<i>$2</i>")
      .replace(/\`([^\`]+)\`/g, "<code>$1</code>");
  }

  // ── message bubbles ──
  function addMsg(who, text, media){
    var row = document.createElement("div");
    row.className = "row " + (who === "me" ? "me" : "her");

    var bub = document.createElement("div");
    bub.className = "bub";

    var body = document.createElement("div");
    body.innerHTML = fmt(text || "");
    bub.appendChild(body);

    // media — image ya video
    if (media && media.length) {
      media.forEach(function(m){
        var isVid = /\\.(mp4|webm|mov)(\\?|$)/i.test(m) || /video/i.test(m);
        var el;
        if (isVid) {
          el = document.createElement("video");
          el.src = m; el.controls = true; el.playsInline = true;
          el.preload = "metadata"; el.muted = true; el.loop = true;
        } else {
          el = document.createElement("img");
          el.src = m; el.loading = "lazy"; el.alt = "Mechan ne bheja";
        }
        el.onclick = function(e){
          e.stopPropagation();
          if (isVid) return;
          lbi.src = m;
          lb.classList.add("on");
        };
        el.onerror = function(){ el.style.display = "none"; };
        bub.appendChild(el);
      });
    }

    var t = document.createElement("div");
    t.className = "time";
    t.textContent = nowTime();
    bub.appendChild(t);

    row.appendChild(bub);
    chat.appendChild(row);
    scrollDown();
    return row;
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
    return row;
  }
  function rmTyping(){
    var r = document.getElementById("typingRow");
    if (r) r.remove();
  }

  // ── welcome screen ──
  function welcome(){
    chat.innerHTML =
      '<div id="wel">' +
        '<div class="big">💕</div>' +
        '<h2>Mechan</h2>' +
        '<p>Tumhari anime girlfriend 🌸<br>' +
        'Koi login nahi, koi password nahi. Seedha baat karo — ' +
        'photo maango, baat karo, kuch bhi. Main yahan hoon 💕</p>' +
      '</div>';
  }

  // ── suggestions ──
  sug.addEventListener("click", function(e){
    var b = e.target.closest("button");
    if (!b) return;
    box.value = b.getAttribute("data-t");
    box.focus();
    autoGrow();
  });

  // ── textarea autogrow ──
  function autoGrow(){
    box.style.height = "auto";
    box.style.height = Math.min(box.scrollHeight, 120) + "px";
  }
  box.addEventListener("input", autoGrow);

  // ── send ──
  async function doSend(){
    var text = (box.value || "").trim();
    if (!text || busy) return;

    // welcome hatao
    var w = document.getElementById("wel");
    if (w) w.remove();

    addMsg("me", text, null);
    box.value = "";
    autoGrow();
    busy = true;
    send.disabled = true;
    disableSug(true);
    addTyping();

    try {
      var r = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text, sid: sid })
      });

      rmTyping();

      if (!r.ok) {
        var errBody = null;
        try { errBody = await r.json(); } catch(e2) {}
        if (r.status === 429) {
          toast((errBody && errBody.error) || "Thoda dheere jaan~ 🥺", 4000);
        } else {
          toast((errBody && errBody.error) || "Kuch dikkat aa gayi 😢", 4000);
        }
        setOnline(false);
        return;
      }

      var d = await r.json();
      setOnline(true);

      if (d.sid) {
        sid = d.sid;
        try { localStorage.setItem("mechan_sid", sid); } catch(e3) {}
      }

      addMsg("her", d.reply || "...", d.media || null);
    } catch (err) {
      rmTyping();
      setOnline(false);
      toast("Connection nahi bana 😢 — net check karo", 4200);
    } finally {
      busy = false;
      send.disabled = false;
      disableSug(false);
      box.focus();
    }
  }

  function disableSug(dis){
    var btns = sug.querySelectorAll("button");
    for (var i = 0; i < btns.length; i++) btns[i].disabled = dis;
  }

  send.addEventListener("click", doSend);

  box.addEventListener("keydown", function(e){
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      doSend();
    }
  });

  // ── reset ──
  document.getElementById("reset").addEventListener("click", function(){
    if (busy) return;
    try { localStorage.removeItem("mechan_sid"); } catch(e) {}
    sid = null;
    // server par bhi naya session
    fetch("/api/reset", { method: "POST" }).catch(function(){});
    welcome();
    toast("Nayi baat shuru 🌸", 1800);
  });

  // ── lightbox ──
  lb.addEventListener("click", function(){
    lb.classList.remove("on");
    lbi.src = "";
  });
  document.addEventListener("keydown", function(e){
    if (e.key === "Escape") lb.classList.remove("on");
  });

  // ── health ping — online/offline dot ──
  async function ping(){
    try {
      var r = await fetch("/api/health", { cache: "no-store" });
      setOnline(r.ok);
    } catch(e) { setOnline(false); }
  }
  ping();
  setInterval(ping, 45000);

  // ── history wapas (page refresh par) ──
  async function loadHistory(){
    if (!sid) { welcome(); return; }
    try {
      var r = await fetch("/api/history?sid=" + encodeURIComponent(sid), { cache: "no-store" });
      if (!r.ok) { welcome(); return; }
      var d = await r.json();
      if (!d.messages || !d.messages.length) { welcome(); return; }
      chat.innerHTML = "";
      d.messages.forEach(function(m){
        addMsg(m.role === "user" ? "me" : "her", m.content, m.media || null);
      });
    } catch(e) { welcome(); }
  }
  loadHistory();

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
};
