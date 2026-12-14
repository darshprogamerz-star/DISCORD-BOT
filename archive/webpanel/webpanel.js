/**
 * lib/webpanel.js — Mechan Web Control Panel
 *
 * Ek self-contained dashboard jo health server ke saath hi chalta hai.
 * Koi extra dependency nahi — pure Node http + vanilla HTML/CSS/JS.
 *
 * Features:
 *   • Login (PANEL_PASSWORD se protect)
 *   • Dashboard — uptime, guilds, users, messages, memory
 *   • Users — sab players list, search, detail view, edit
 *   • DM — Mechan banke kisi bhi user ko DM bhejo
 *   • Broadcast — sab users ko ek saath
 *   • Config — runtime settings badlo (mood, chances, toggles)
 *   • Logs — recent activity
 */

const http = require("http");
const crypto = require("crypto");

// ---------------- session store ----------------
const sessions = new Map(); // token -> { created, ip }
const SESSION_TTL = 1000 * 60 * 60 * 12; // 12 ghante

function newToken() {
  return crypto.randomBytes(24).toString("hex");
}

function sessionValid(token) {
  if (!token) return false;
  const s = sessions.get(token);
  if (!s) return false;
  if (Date.now() - s.created > SESSION_TTL) {
    sessions.delete(token);
    return false;
  }
  return true;
}

// ---------------- helpers ----------------
function readBody(req, limit = 1024 * 512) {
  return new Promise((resolve, reject) => {
    let data = "";
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) {
        reject(new Error("payload too large"));
        req.destroy();
        return;
      }
      data += c;
    });
    req.on("end", () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch {
        resolve({});
      }
    });
    req.on("error", reject);
  });
}

function send(res, code, body, headers = {}) {
  const isJson = typeof body === "object";
  res.writeHead(code, {
    "Content-Type": isJson ? "application/json; charset=utf-8" : "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "SAMEORIGIN",
    ...headers,
  });
  res.end(isJson ? JSON.stringify(body) : body);
}

function cookieToken(req) {
  const raw = req.headers.cookie || "";
  const m = raw.match(/panel_token=([a-f0-9]{48})/);
  return m ? m[1] : null;
}

function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// ---------------- friendly notices ----------------
function NOTICE_HTML(title, body, color) {
  return `<!doctype html><html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Mechan</title><style>
*{box-sizing:border-box;margin:0;padding:0}
body{min-height:100vh;display:grid;place-items:center;background:#0f0a14;color:#f5e8f0;
     font-family:system-ui,-apple-system,"Segoe UI",sans-serif;padding:24px;text-align:center}
.card{max-width:440px;background:#1a1220;border:1px solid #33223f;border-radius:20px;padding:36px 30px;
      box-shadow:0 20px 60px rgba(255,107,157,.1)}
h1{font-size:23px;margin-bottom:13px;color:#ff6b9d}
p{color:#a08ba8;font-size:14px;line-height:1.75}
code{background:#0f0a14;padding:2px 7px;border-radius:5px;font-size:13px;color:#c084fc}
a.btn{display:inline-block;margin-top:22px;padding:12px 24px;border-radius:11px;text-decoration:none;
      background:linear-gradient(90deg,#ff6b9d,#c084fc);color:#fff;font-weight:700;font-size:14px}
.ic{font-size:44px;margin-bottom:16px}
</style></head><body><div class="card">
<div class="ic">${color === "#f87171" ? "🚫" : color === "#facc15" ? "⏳" : "🌸"}</div>
<h1>${title}</h1><p>${body}</p>
<a class="btn" href="/panel">🎛️ Panel kholo</a>
</div></body></html>`;
}

const NOT_FOUND_HTML = NOTICE_HTML(
  "Path nahi mila",
  "Ye URL exist nahi karta.<br><br>Panel yahan hai: <code>/panel</code><br>" +
  "Health check: <code>/healthz</code>",
  "#facc15"
);

// ---------------- HTML ----------------
const LOGIN_HTML = `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Mechan — Login</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{min-height:100vh;display:grid;place-items:center;background:#0f0a14;color:#f5e8f0;
       font-family:system-ui,-apple-system,"Segoe UI",sans-serif;padding:20px}
  .card{width:100%;max-width:380px;background:#1a1220;border:1px solid #33223f;
        border-radius:20px;padding:32px;box-shadow:0 20px 60px rgba(255,107,157,.12)}
  h1{font-size:26px;margin-bottom:6px;background:linear-gradient(90deg,#ff6b9d,#c084fc);
     -webkit-background-clip:text;background-clip:text;color:transparent}
  p.sub{color:#a08ba8;font-size:13px;margin-bottom:26px}
  label{display:block;font-size:12px;color:#a08ba8;margin-bottom:7px;letter-spacing:.4px;
        text-transform:uppercase;font-weight:600}
  input{width:100%;padding:13px 15px;background:#0f0a14;border:1px solid #33223f;
        border-radius:11px;color:#f5e8f0;font-size:15px;outline:none;transition:.15s}
  input:focus{border-color:#ff6b9d;box-shadow:0 0 0 3px rgba(255,107,157,.13)}
  button{width:100%;margin-top:22px;padding:14px;border:0;border-radius:11px;cursor:pointer;
         background:linear-gradient(90deg,#ff6b9d,#c084fc);color:#fff;font-size:15px;font-weight:700;
         letter-spacing:.3px;transition:.15s}
  button:hover{filter:brightness(1.1)}
  .err{background:rgba(255,80,80,.12);border:1px solid rgba(255,80,80,.3);color:#ff9a9a;
       padding:11px;border-radius:9px;font-size:13px;margin-top:16px}
</style></head><body>
<form class="card" method="POST" action="/panel/login">
  <h1>Mechan 💕</h1>
  <p class="sub">Control Panel — sirf admin ke liye</p>
  <label for="pw">Password</label>
  <input id="pw" name="password" type="password" autocomplete="current-password"
         placeholder="PANEL_PASSWORD" autofocus required>
  <button type="submit">Login</button>
  __ERR__
</form></body></html>`;

const DASH_HTML = `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Mechan — Panel</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  :root{--bg:#0f0a14;--card:#1a1220;--line:#33223f;--text:#f5e8f0;--dim:#a08ba8;
        --pink:#ff6b9d;--purple:#c084fc;--green:#4ade80;--red:#f87171}
  body{background:var(--bg);color:var(--text);font-family:system-ui,-apple-system,"Segoe UI",sans-serif;
       min-height:100vh;display:flex}
  /* ---- sidebar ---- */
  aside{width:212px;background:#140e1a;border-right:1px solid var(--line);padding:22px 14px;
        display:flex;flex-direction:column;gap:5px;flex-shrink:0}
  .brand{font-size:19px;font-weight:800;margin-bottom:20px;padding-left:8px;
         background:linear-gradient(90deg,#ff6b9d,#c084fc);-webkit-background-clip:text;
         background-clip:text;color:transparent}
  .nav{padding:11px 13px;border-radius:10px;cursor:pointer;font-size:14px;color:var(--dim);
       transition:.13s;display:flex;align-items:center;gap:9px}
  .nav:hover{background:#1f1528;color:var(--text)}
  .nav.on{background:linear-gradient(90deg,rgba(255,107,157,.16),rgba(192,132,252,.1));
          color:var(--pink);font-weight:650}
  .out{margin-top:auto;color:var(--red);font-size:13px}
  /* ---- main ---- */
  main{flex:1;padding:26px 30px;overflow-y:auto;min-width:0}
  h2{font-size:22px;margin-bottom:4px}
  .sub{color:var(--dim);font-size:13px;margin-bottom:22px}
  .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(158px,1fr));gap:14px;margin-bottom:26px}
  .stat{background:var(--card);border:1px solid var(--line);border-radius:15px;padding:17px}
  .stat .k{font-size:11px;color:var(--dim);text-transform:uppercase;letter-spacing:.7px;
           font-weight:650;margin-bottom:9px}
  .stat .v{font-size:27px;font-weight:800;background:linear-gradient(90deg,#ff6b9d,#c084fc);
           -webkit-background-clip:text;background-clip:text;color:transparent}
  .stat .s{font-size:11px;color:var(--dim);margin-top:5px}
  .panel{background:var(--card);border:1px solid var(--line);border-radius:15px;padding:20px;
         margin-bottom:18px}
  .panel h3{font-size:15px;margin-bottom:15px;display:flex;align-items:center;gap:8px}
  input,textarea,select{width:100%;padding:11px 13px;background:#0f0a14;border:1px solid var(--line);
        border-radius:9px;color:var(--text);font-size:14px;outline:none;font-family:inherit;transition:.13s}
  input:focus,textarea:focus,select:focus{border-color:var(--pink);box-shadow:0 0 0 3px rgba(255,107,157,.1)}
  label{display:block;font-size:11px;color:var(--dim);margin:13px 0 6px;
        text-transform:uppercase;letter-spacing:.5px;font-weight:650}
  label:first-of-type{margin-top:0}
  button{padding:11px 20px;border:0;border-radius:9px;cursor:pointer;font-size:14px;font-weight:650;
         background:linear-gradient(90deg,#ff6b9d,#c084fc);color:#fff;transition:.13s}
  button:hover{filter:brightness(1.12)}
  button:disabled{opacity:.45;cursor:not-allowed}
  button.ghost{background:#241833;color:var(--text);border:1px solid var(--line)}
  button.sm{padding:7px 13px;font-size:12px}
  table{width:100%;border-collapse:collapse;font-size:13px}
  th{text-align:left;padding:9px 11px;color:var(--dim);font-size:11px;text-transform:uppercase;
     letter-spacing:.6px;border-bottom:1px solid var(--line);font-weight:650}
  td{padding:10px 11px;border-bottom:1px solid #241833}
  tr:hover td{background:#1f1528}
  .tag{display:inline-block;padding:3px 9px;border-radius:20px;font-size:11px;font-weight:700}
  .tag.bf{background:rgba(255,107,157,.16);color:var(--pink)}
  .tag.lv{background:rgba(192,132,252,.16);color:var(--purple)}
  .tag.g{background:rgba(74,222,128,.14);color:var(--green)}
  .tag.r{background:rgba(248,113,113,.14);color:var(--red)}
  .row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
  .toast{position:fixed;bottom:22px;right:22px;background:var(--card);border:1px solid var(--line);
         border-left:3px solid var(--green);padding:14px 18px;border-radius:11px;font-size:13px;
         box-shadow:0 14px 40px rgba(0,0,0,.5);opacity:0;transform:translateY(12px);
         transition:.25s;pointer-events:none;max-width:340px;z-index:99}
  .toast.show{opacity:1;transform:translateY(0)}
  .toast.err{border-left-color:var(--red)}
  .empty{color:var(--dim);font-size:13px;text-align:center;padding:30px}
  .hide{display:none!important}
  .muted{color:var(--dim);font-size:12px}
  @media(max-width:760px){
    body{flex-direction:column}
    aside{width:100%;flex-direction:row;overflow-x:auto;padding:11px;gap:4px}
    .brand{margin:0 14px 0 4px;font-size:16px}
    .nav{white-space:nowrap;padding:9px 12px}
    .out{margin:0}
    main{padding:18px}
  }
</style></head><body>
<aside>
  <div class="brand">Mechan 💕</div>
  <div class="nav on" data-v="dash">📊 Dashboard</div>
  <div class="nav" data-v="users">👥 Users</div>
  <div class="nav" data-v="dm">💬 DM Bhejo</div>
  <div class="nav" data-v="broadcast">📢 Broadcast</div>
  <div class="nav" data-v="config">⚙️ Config</div>
  <div class="nav out" data-v="logout">🚪 Logout</div>
</aside>
<main>

<!-- ============ DASHBOARD ============ -->
<section id="v-dash">
  <h2>Dashboard</h2>
  <p class="sub">Mechan ka live status</p>
  <div class="grid" id="stats"><div class="empty">loading…</div></div>
  <div class="panel">
    <h3>🩺 Health</h3>
    <div id="health"></div>
  </div>
  <div class="panel">
    <h3>🗂️ Storage</h3>
    <div id="storageInfo"></div>
  </div>
</section>

<!-- ============ USERS ============ -->
<section id="v-users" class="hide">
  <h2>Users</h2>
  <p class="sub">Sab players — jo Mechan se DM mein baat kar rahe hain</p>
  <div class="panel">
    <div class="row">
      <input id="q" placeholder="Search naam ya ID…" style="flex:1;min-width:180px">
      <select id="sort" style="width:auto">
        <option value="lastSeen">Recent first</option>
        <option value="messages">Most messages</option>
        <option value="level">Highest level</option>
        <option value="hearts">Most hearts</option>
      </select>
      <button class="ghost sm" onclick="loadUsers()">Refresh</button>
    </div>
  </div>
  <div class="panel" style="padding:0;overflow-x:auto">
    <table>
      <thead><tr>
        <th>User</th><th>ID</th><th>Lvl</th><th>Hearts</th><th>Msgs</th>
        <th>Last seen</th><th></th>
      </tr></thead>
      <tbody id="userRows"><tr><td colspan="7" class="empty">loading…</td></tr></tbody>
    </table>
  </div>
</section>

<!-- ============ USER DETAIL ============ -->
<section id="v-user" class="hide">
  <h2 id="u-title">User</h2>
  <p class="sub" id="u-sub"></p>
  <div class="row" style="margin-bottom:18px">
    <button class="ghost sm" onclick="go('users')">← Back</button>
    <button class="sm" onclick="quickDM()">💬 Isko DM bhejo</button>
  </div>
  <div class="grid" id="u-stats"></div>
  <div class="panel">
    <h3>📝 Details edit karo</h3>
    <label>Display name</label><input id="e-name">
    <label>Hearts</label><input id="e-hearts" type="number">
    <label>Level</label><input id="e-level" type="number">
    <label>XP</label><input id="e-xp" type="number">
    <label>Mood</label><input id="e-mood" placeholder="khush / udaas / naraz…">
    <label>Outfit</label><input id="e-outfit">
    <label>Bae hai? (isBf)</label>
    <select id="e-bf"><option value="false">nahi</option><option value="true">haan 💕</option></select>
    <label>Facts (ek line mein ek)</label>
    <textarea id="e-facts" rows="4" placeholder="naam Rahul hai&#10;Delhi se hai"></textarea>
    <div class="row" style="margin-top:17px">
      <button onclick="saveUser()">💾 Save</button>
      <button class="ghost" onclick="loadUser(curUser)">↺ Reset</button>
    </div>
  </div>
  <div class="panel">
    <h3>📋 Raw data</h3>
    <pre id="u-raw" class="muted" style="white-space:pre-wrap;word-break:break-all;font-size:11px;max-height:260px;overflow:auto"></pre>
  </div>
</section>

<!-- ============ DM ============ -->
<section id="v-dm" class="hide">
  <h2>DM Bhejo</h2>
  <p class="sub">Mechan banke kisi ko bhi message bhejo — bilkul uske jaise</p>
  <div class="panel">
    <label>User ID</label>
    <input id="dm-id" placeholder="123456789012345678">
    <label>Message</label>
    <textarea id="dm-msg" rows="6" placeholder="jaan, kahan thi tum? miss kiya…"></textarea>
    <label>GIF/image bhejna hai? (optional URL)</label>
    <input id="dm-img" placeholder="https://…">
    <div class="row" style="margin-top:17px">
      <button onclick="sendDM()">💬 Send</button>
      <span class="muted" id="dm-status"></span>
    </div>
    <p class="muted" style="margin-top:14px;line-height:1.6">
      ⚠️ User ko bot se pehle kam se kam ek baar DM aana chahiye, warna Discord block karega.
      Server member ho to usually kaam karta hai.
    </p>
  </div>
</section>

<!-- ============ BROADCAST ============ -->
<section id="v-broadcast" class="hide">
  <h2>Broadcast</h2>
  <p class="sub">Sab users ko ek saath message</p>
  <div class="panel">
    <label>Message</label>
    <textarea id="bc-msg" rows="5" placeholder="sabko Good morning! ☀️"></textarea>
    <label>Kitne users ko? (max)</label>
    <input id="bc-limit" type="number" value="50" min="1" max="500">
    <div class="row" style="margin-top:17px">
      <button onclick="sendBroadcast()">📢 Bhejo</button>
      <span class="muted" id="bc-status"></span>
    </div>
    <p class="muted" style="margin-top:14px;line-height:1.6">
      ⚠️ Discord rate limit — 1 second ka gap rakha jayega. 50 users ≈ 1 minute.
    </p>
  </div>
</section>

<!-- ============ CONFIG ============ -->
<section id="v-config" class="hide">
  <h2>Config</h2>
  <p class="sub">Runtime settings — turant apply hote hain</p>
  <div class="panel">
    <h3>🎛️ Live settings</h3>
    <div id="cfgList"><div class="empty">loading…</div></div>
    <div class="row" style="margin-top:17px">
      <button onclick="saveConfig()">💾 Apply</button>
      <span class="muted" id="cfg-status"></span>
    </div>
  </div>
  <div class="panel">
    <h3>📊 Read-only (env se)</h3>
    <div id="cfgRO"></div>
  </div>
</section>

</main>
<div class="toast" id="toast"></div>

<script>
const $ = (s) => document.querySelector(s);
let curUser = null;
let cfg = {};

function toast(msg, isErr) {
  const t = $("#toast");
  t.textContent = msg;
  t.className = "toast show" + (isErr ? " err" : "");
  clearTimeout(t._tm);
  t._tm = setTimeout(() => { t.className = "toast"; }, 3600);
}

// Render free tier 15 min idle par so jaata hai. Phir pehla request
// 30-60 sec leta hai (cold start) — us dauran fetch fail hota hai.
// Isliye retry with backoff.
async function api(url, opts) {
  const tries = 4;
  let lastErr = null;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, Object.assign(
        { headers: { "Content-Type": "application/json" }, cache: "no-store" },
        opts || {}
      ));
      if (r.status === 401) { location.href = "/panel"; throw new Error("auth"); }
      if (r.status === 502 || r.status === 503 || r.status === 504) {
        lastErr = new Error("Server jaag raha hai… (" + r.status + ")");
        await new Promise(s => setTimeout(s, 1500 * (i + 1)));
        continue;
      }
      const txt = await r.text();
      let j = {};
      try { j = txt ? JSON.parse(txt) : {}; } catch { j = { error: "Bad response" }; }
      if (!r.ok) throw new Error(j.error || ("HTTP " + r.status));
      return j;
    } catch (e) {
      lastErr = e;
      if (e.message === "auth") throw e;
      // network fail (cold start / offline) → backoff
      if (i < tries - 1) await new Promise(s => setTimeout(s, 1200 * (i + 1)));
    }
  }
  throw lastErr || new Error("network fail");
}

// ---------- nav ----------
function go(v) {
  if (v === "logout") {
    fetch("/panel/logout", { method: "POST" }).then(() => location.href = "/panel/login");
    return;
  }
  document.querySelectorAll("section").forEach(s => s.classList.add("hide"));
  const el = $("#v-" + v);
  if (el) el.classList.remove("hide");
  document.querySelectorAll(".nav").forEach(n =>
    n.classList.toggle("on", n.dataset.v === v));
  if (v === "dash") loadDash();
  if (v === "users") loadUsers();
  if (v === "config") loadConfig();
  if (v === "dm") $("#dm-status").textContent = "";
}
document.querySelectorAll(".nav").forEach(n =>
  n.onclick = () => go(n.dataset.v));

// ---------- dashboard ----------
function stat(k, v, s) {
  return '<div class="stat"><div class="k">' + k + '</div><div class="v">' + v +
         '</div>' + (s ? '<div class="s">' + s + '</div>' : '') + '</div>';
}
function fmtUp(sec) {
  const d = Math.floor(sec / 86400), h = Math.floor(sec % 86400 / 3600),
        m = Math.floor(sec % 3600 / 60);
  if (d) return d + "d " + h + "h";
  if (h) return h + "h " + m + "m";
  return m + "m";
}
let dashLoading = false;
async function loadDash() {
  if (dashLoading) return;
  dashLoading = true;
  try {
    const d = await api("/panel/api/stats");
    $("#stats").innerHTML =
      stat("Uptime", fmtUp(d.uptimeSec)) +
      stat("Guilds", d.ready ? d.guilds : "—") +
      stat("Users", d.users) +
      stat("Messages", d.messages) +
      stat("Memory", d.memMB + " MB") +
      stat("Ping", d.wsPing + " ms");
    // ── Real Discord status ──
    const ST = {
      ready:        { txt: "BOT ONLINE",     cls: "g", ic: "🟢", note: "" },
      connecting:   { txt: "CONNECTING",     cls: "l", ic: "🟡", note: "Discord se connect ho raha hai…" },
      reconnecting: { txt: "RECONNECTING",   cls: "l", ic: "🟡", note: "Connection toota — wapas jud raha hai…" },
      disconnected: { txt: "OFFLINE",        cls: "r", ic: "🔴", note: "Discord se connection toot gaya" },
      error:        { txt: "ERROR",          cls: "r", ic: "🔴", note: d.lastError || "Error aayi hai" },
      idle:         { txt: "STARTING",       cls: "l", ic: "⚪", note: "Boot ho raha hai…" },
    };
    const st = ST[d.status] || ST[d.ready ? "ready" : "idle"];
    $("#health").innerHTML =
      '<div class="row" style="gap:18px;margin-bottom:12px">' +
        tag(st.ic + " " + st.txt, st.cls) +
        '<span class="muted">' + esc(d.tag) + '</span>' +
        '<span class="muted">Node ' + esc(d.node) + '</span>' +
      '</div>' +
      (st.note ? '<p class="muted" style="margin-bottom:12px;line-height:1.7">' + esc(st.note) +
        (d.lastDisconnectAt ? '<br><small>' + ago(d.lastDisconnectAt) + '</small>' : '') + '</p>' : '') +
      '<div class="muted" style="line-height:1.9">' +
        'Ping: <b style="color:#f5e8f0">' + (d.wsPing >= 0 ? d.wsPing + " ms" : "—") + '</b><br>' +
        'Disconnects: <b style="color:' + (d.disconnects ? "#f87171" : "#f5e8f0") + '">' + (d.disconnects || 0) + '</b><br>' +
        'Reconnects: <b style="color:#f5e8f0">' + (d.reconnects || 0) + '</b><br>' +
        (d.lastReadyAt ? 'Last online: <b style="color:#f5e8f0">' + ago(d.lastReadyAt) + '</b>' : '') +
      '</div>';
    $("#storageInfo").innerHTML = '<div class="muted" style="line-height:1.9">' +
      'Saving: ' + (d.storeReady ? tag("OK", "g") : tag("FAIL", "r")) + '<br>' +
      'Data dir: <code>' + esc(d.dataDir || "?") + '</code><br>' +
      'Disk mode: <code>' + esc(d.persistMode || "ephemeral") + '</code></div>';
  } catch (e) {
    $("#stats").innerHTML =
      '<div class="panel" style="grid-column:1/-1;border-color:#5a2a2a">' +
      '<h3 style="color:#f87171">⚠️ Connect nahi ho paya</h3>' +
      '<p class="muted" style="line-height:1.8;margin-bottom:14px">' +
      esc(e.message || "network error") + '<br><br>' +
      'Render free tier 15 min idle par so jaata hai. Pehla request ' +
      '30-60 sec leta hai — <b>Retry</b> dabao.</p>' +
      '<button onclick="dashLoading=false;loadDash()">🔄 Retry</button></div>';
  } finally {
    dashLoading = false;
  }
}
function tag(txt, cls) {
  return '<span class="tag ' + cls + '">' + esc(txt) + '</span>';
}
function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

// ---------- users ----------
let allUsers = [];
async function loadUsers() {
  try {
    const d = await api("/panel/api/users");
    allUsers = d.users || [];
    renderUsers();
  } catch (e) { toast(e.message, 1); }
}
function renderUsers() {
  const q = ($("#q").value || "").toLowerCase().trim();
  const sortBy = $("#sort").value;
  let list = allUsers.filter(u =>
    !q || (u.name || "").toLowerCase().includes(q) || String(u.id).includes(q));
  list.sort((a, b) => (b[sortBy] || 0) - (a[sortBy] || 0));
  if (!list.length) {
    $("#userRows").innerHTML = '<tr><td colspan="7" class="empty">koi user nahi mila</td></tr>';
    return;
  }
  $("#userRows").innerHTML = list.map(u =>
    "<tr>" +
    "<td><b>" + esc(u.name || "—") + "</b>" + (u.isBf ? ' <span class="tag bf">bae</span>' : "") + "</td>" +
    '<td><code class="muted">' + esc(u.id) + '</code></td>' +
    '<td><span class="tag lv">' + u.level + "</span></td>" +
    "<td>" + u.hearts + "</td>" +
    "<td>" + u.messages + "</td>" +
    '<td class="muted">' + ago(u.lastSeen) + "</td>" +
    '<td><button class="ghost sm" data-uid="' + esc(u.id) + '">Open</button></td>' +
    "</tr>").join("");
}
function ago(ts) {
  if (!ts) return "—";
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 60) return s + "s ago";
  if (s < 3600) return Math.floor(s / 60) + "m ago";
  if (s < 86400) return Math.floor(s / 3600) + "h ago";
  return Math.floor(s / 86400) + "d ago";
}
$("#q").oninput = renderUsers;
$("#sort").onchange = renderUsers;

// Open button — event delegation (inline onclick se safe)
$("#userRows").addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-uid]");
  if (btn) openUser(btn.dataset.uid);
});

async function openUser(id) {
  curUser = id;
  go("user");
  try {
    const d = await api("/panel/api/user/" + encodeURIComponent(id));
    const u = d.user;
    $("#u-title").textContent = u.name || id;
    $("#u-sub").textContent = "ID " + id + " · last seen " + ago(u.lastSeen);
    $("#u-stats").innerHTML =
      stat("Level", u.level) + stat("Hearts", u.hearts) +
      stat("Messages", u.stats.messages) + stat("Hugs", u.stats.hugs) +
      stat("Games", u.stats.games) + stat("Voice", u.stats.voice);
    $("#e-name").value = u.name || "";
    $("#e-hearts").value = u.hearts;
    $("#e-level").value = u.level;
    $("#e-xp").value = u.xp;
    $("#e-mood").value = u.mood || "";
    $("#e-outfit").value = u.outfit || "";
    $("#e-bf").value = String(!!u.isBf);
    $("#e-facts").value = (u.facts || []).join("\\n");
    $("#u-raw").textContent = JSON.stringify(u, null, 2);
  } catch (e) { toast(e.message, 1); }
}
async function saveUser() {
  const body = {
    name: $("#e-name").value,
    hearts: +$("#e-hearts").value,
    level: +$("#e-level").value,
    xp: +$("#e-xp").value,
    mood: $("#e-mood").value || null,
    outfit: $("#e-outfit").value,
    isBf: $("#e-bf").value === "true",
    facts: $("#e-facts").value.split("\\n").map(s => s.trim()).filter(Boolean),
  };
  try {
    await api("/panel/api/user/" + encodeURIComponent(curUser), {
      method: "POST", body: JSON.stringify(body)
    });
    toast("Save ho gaya ✅");
    openUser(curUser);
  } catch (e) { toast(e.message, 1); }
}
function quickDM() {
  $("#dm-id").value = curUser;
  go("dm");
}

// ---------- DM ----------
async function sendDM() {
  const id = $("#dm-id").value.trim();
  const msg = $("#dm-msg").value.trim();
  const img = $("#dm-img").value.trim();
  if (!id || !msg) return toast("ID aur message dono chahiye", 1);
  $("#dm-status").textContent = "bhej rahi hoon…";
  try {
    const d = await api("/panel/api/dm", {
      method: "POST", body: JSON.stringify({ userId: id, message: msg, image: img || null })
    });
    $("#dm-status").textContent = "";
    if (d.ok) { toast("Bhej diya 💕"); $("#dm-msg").value = ""; $("#dm-img").value = ""; }
    else toast(d.error || "fail", 1);
  } catch (e) { $("#dm-status").textContent = ""; toast(e.message, 1); }
}

// ---------- broadcast ----------
async function sendBroadcast() {
  const msg = $("#bc-msg").value.trim();
  const limit = +$("#bc-limit").value || 50;
  if (!msg) return toast("message likho", 1);
  if (!confirm("Sab users ko bhejna hai? (" + limit + " max)")) return;
  $("#bc-status").textContent = "bhej rahi hoon… (thoda time lagega)";
  try {
    const d = await api("/panel/api/broadcast", {
      method: "POST", body: JSON.stringify({ message: msg, limit })
    });
    $("#bc-status").textContent = "";
    toast("✅ " + d.sent + " bheje, ❌ " + d.failed + " fail");
  } catch (e) { $("#bc-status").textContent = ""; toast(e.message, 1); }
}

// ---------- config ----------
async function loadConfig() {
  try {
    const d = await api("/panel/api/config");
    cfg = d.config;
    const LIVE = [
      ["voiceReplyChance", "Voice reply chance (0-1)", "number", 0, 0.01],
      ["autoReactChance", "Auto react chance (0-1)", "number", 0, 0.01],
      ["proactiveChance", "Proactive message chance (0-1)", "number", 0, 0.01],
      ["maxRepliesPerMinute", "Max replies/min", "number", 1, 1],
      ["llmTemperature", "LLM temperature (0.1-2)", "number", 0.1, 0.05],
      ["maxTokens", "Max tokens", "number", 500, 100],
      ["reasoningEffort", "Reasoning effort (low/medium/high)", "text", 0, 0],
      ["genDefaultStyle", "Default AI photo style", "text", 0, 0],
      ["gifCooldownMs", "GIF cooldown (ms)", "number", 0, 1000],
      ["genCooldownMs", "Photo cooldown per user (ms)", "number", 0, 1000],
    ];
    $("#cfgList").innerHTML = LIVE.map(([k, label, type, min, step]) =>
      '<label>' + esc(label) + '</label><input data-k="' + k + '" type="' + type +
      '"' + (type === "number" ? ' min="' + min + '" step="' + step + '"' : '') +
      ' value="' + esc(cfg[k]) + '">').join("");
    const RO = [
      ["llmModel", "LLM model"], ["llmModelChain", "Model chain"],
      ["llmBaseUrl", "Base URL"], ["nsfwSource", "NSFW source"],
      ["maxImagesPerReply", "Max images/reply"], ["ttsLang", "TTS lang"],
    ];
    $("#cfgRO").innerHTML = RO.map(([k, label]) =>
      '<div class="muted" style="margin-bottom:9px"><b style="color:#f5e8f0">' +
      esc(label) + ':</b> <code>' + esc(Array.isArray(cfg[k]) ? cfg[k].join(" → ") : cfg[k]) +
      '</code></div>').join("");
  } catch (e) { toast(e.message, 1); }
}
async function saveConfig() {
  const patch = {};
  document.querySelectorAll("#cfgList input").forEach(i => {
    patch[i.dataset.k] = i.type === "number" ? parseFloat(i.value) : i.value;
  });
  try {
    await api("/panel/api/config", { method: "POST", body: JSON.stringify(patch) });
    toast("Config apply ho gaya ⚙️");
    loadConfig();
  } catch (e) { toast(e.message, 1); }
}

// boot
loadDash();
setInterval(() => {
  if (document.hidden) return;                    // tab hidden → request band
  if (!$("#v-dash").classList.contains("hide")) loadDash();
}, 8000);   // 8s — bot offline/online turant dikhe

// Network wapas aaye to turant refresh
window.addEventListener("online", () => { if (!$("#v-dash").classList.contains("hide")) loadDash(); });
</script>
</body></html>`;

// ============================================================
//  PANEL ROUTER
// ============================================================

/**
 * @param {object} deps
 * @param {object} deps.config       — live config object (mutable)
 * @param {object} deps.store        — lib/store.js
 * @param {object} deps.client       — discord.js Client
 * @param {function} deps.isReady    — () => bool
 * @param {function} deps.onBroadcast — optional hook
 */
function createPanelHandler(deps) {
  const { config, store, client, isReady, liveStatus } = deps;
  // liveStatus() = { ready, status, wsPing, wsStatus, disconnects, reconnects, lastError }
  const getLive = typeof liveStatus === "function"
    ? liveStatus
    : () => ({ ready: !!isReady(), status: isReady() ? "ready" : "starting", wsPing: -1 });
  const PASSWORD = () => process.env.PANEL_PASSWORD || "";
  const ENABLED = () => String(process.env.PANEL_ENABLED || "true").toLowerCase() !== "false";

  return async function handlePanel(req, res) {
    let url;
    try {
      url = new URL(req.url, "http://localhost");
    } catch {
      return send(res, 400, "bad request");
    }
    // trailing slash hataao (except root) — "/panel/" === "/panel"
    let path = url.pathname.replace(/\/+$/, "") || "/panel";

    if (!ENABLED()) {
      return send(res, 200, NOTICE_HTML(
        "🎛️ Panel band hai",
        "Admin ne <code>PANEL_ENABLED=false</code> set kiya hai.",
        "#f87171"
      ));
    }

    // ── SMART ALIASES — jo bhi URL type karo, panel mil jaye ──
    const ALIASES = {
      "/": null, // root bot.js handle karega
      "/panel": "/panel",
      "/webpanel": "/panel",
      "/dashboard": "/panel",
      "/dash": "/panel",
      "/admin": "/panel",
      "/control": "/panel",
      "/panel/login": "/panel/login",
      "/login": "/panel",
      "/panel.html": "/panel",
      "/index.html": "/panel",
      "/healthz": null, // bot.js
      "/health": null,
      "/ready": null,
    };
    if (Object.prototype.hasOwnProperty.call(ALIASES, path)) {
      const target = ALIASES[path];
      if (target === null) return false;
      path = target;
    }

    // ---- favicon (browser har page par maangta hai — 404 spam roko) ----
    if (path === "/favicon.ico" || path === "/panel/favicon.ico") {
      res.writeHead(204, { "Cache-Control": "public, max-age=86400" });
      return res.end();
    }

    // ---- login page ----
    if (path === "/panel" || path === "/panel/") {
      if (sessionValid(cookieToken(req))) {
        return send(res, 302, "", { Location: "/panel/app" });
      }
      if (!PASSWORD()) {
        return send(res, 200, LOGIN_HTML.replace("__ERR__",
          '<div class="err">⚠️ <b>PANEL_PASSWORD set nahi hai</b><br>' +
          'Render → Environment → Add:<br>' +
          '<code>PANEL_PASSWORD</code> = koi strong password<br>' +
          'phir redeploy karo.</div>'));
      }
      return send(res, 200, LOGIN_HTML.replace("__ERR__", ""));
    }

    // ---- login POST ----
    if (path === "/panel/login" && req.method === "POST") {
      const expected = PASSWORD();

      // password khaali chhoda? (form POST ya JSON — dono handle)
      let pw = null;
      const rawBody = await new Promise((r) => {
        let d = "";
        req.on("data", (c) => (d += c));
        req.on("end", () => r(d));
      }).catch(() => "");
      const m = String(rawBody).match(/password=([^&]*)/);
      if (m) {
        pw = decodeURIComponent(m[1].replace(/\+/g, " "));
      } else {
        try { pw = JSON.parse(rawBody || "{}").password || null; } catch { pw = null; }
      }

      if (!expected) {
        return send(res, 200, LOGIN_HTML.replace("__ERR__",
          '<div class="err">PANEL_PASSWORD set nahi hai Render env mein.<br>' +
          'Environment → Add: <code>PANEL_PASSWORD</code> = koi strong password</div>'));
      }
      // timing-safe compare
      const a = Buffer.from(String(pw || ""));
      const b = Buffer.from(expected);
      const ok = a.length === b.length && crypto.timingSafeEqual(a, b);

      if (!ok) {
        return send(res, 200, LOGIN_HTML.replace("__ERR__",
          '<div class="err">Galat password. Dobara try karo.</div>'));
      }
      const token = newToken();
      sessions.set(token, { created: Date.now() });
      return send(res, 302, "", {
        Location: "/panel/app",
        "Set-Cookie": `panel_token=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL / 1000}`,
      });
    }

    // ---- logout ----
    if (path === "/panel/logout") {
      const t = cookieToken(req);
      if (t) sessions.delete(t);
      return send(res, 302, "", {
        Location: "/panel/login",
        "Set-Cookie": "panel_token=; Path=/; Max-Age=0",
      });
    }

    // ---- app (protected) ----
    const token = cookieToken(req);
    const authed = sessionValid(token);

    if (path === "/panel/app") {
      if (!authed) return send(res, 302, "", { Location: "/panel/login" });
      return send(res, 200, DASH_HTML);
    }

    // ---- API (protected) ----
    if (path.startsWith("/panel/api/")) {
      if (!authed) return send(res, 401, { error: "login required" });

      // ---------- GET /panel/api/stats ----------
      if (path === "/panel/api/stats" && req.method === "GET") {
        const d = store.isReady && store.isReady() ? store.get() : { users: {}, global: {} };
        const users = d.users || {};
        let msgs = 0;
        for (const u of Object.values(users)) {
          msgs += (u.stats && u.stats.messages) || 0;
        }
        const mem = process.memoryUsage();
        const L = getLive();
        return send(res, 200, {
          ready: !!L.ready,
          status: L.status || (L.ready ? "ready" : "offline"),
          tag: client.user ? client.user.tag : "connecting",
          uptimeSec: Math.round(process.uptime()),
          guilds: L.ready ? (client.guilds?.cache?.size || 0) : 0,
          users: Object.keys(users).length,
          messages: msgs,
          memMB: Math.round(mem.rss / 1048576),
          wsPing: Number.isFinite(L.wsPing) && L.wsPing >= 0 ? Math.round(L.wsPing) : -1,
          disconnects: L.disconnects || 0,
          reconnects: L.reconnects || 0,
          lastError: L.lastError || null,
          lastReadyAt: L.lastReadyAt || 0,
          lastDisconnectAt: L.lastDisconnectAt || 0,
          node: process.version,
          storeReady: store.isReady ? store.isReady() : false,
          dataDir: process.env.DATA_DIR || "./data",
          persistMode: d.__persistMode || (process.env.KV_URL ? "redis" : "ephemeral"),
        });
      }

      // ---------- GET /panel/api/users ----------
      if (path === "/panel/api/users" && req.method === "GET") {
        const d = store.isReady && store.isReady() ? store.get() : { users: {} };
        const list = Object.entries(d.users || {}).map(([id, u]) => ({
          id,
          name: u.name || null,
          level: u.level || 1,
          hearts: u.hearts || 0,
          messages: (u.stats && u.stats.messages) || 0,
          isBf: !!u.isBf,
          lastSeen: u.lastSeen || 0,
        }));
        return send(res, 200, { users: list });
      }

      // ---------- GET /panel/api/user/:id ----------
      const mUser = path.match(/^\/panel\/api\/user\/(\d{5,25})$/);
      if (mUser && req.method === "GET") {
        const d = store.get();
        const u = (d.users || {})[mUser[1]];
        if (!u) return send(res, 404, { error: "user nahi mila" });
        return send(res, 200, { user: u });
      }

      // ---------- POST /panel/api/user/:id ----------
      if (mUser && req.method === "POST") {
        const body = await readBody(req);
        const d = store.get();
        const u = (d.users || {})[mUser[1]];
        if (!u) return send(res, 404, { error: "user nahi mila" });

        const num = (v, dflt) => (Number.isFinite(+v) ? +v : dflt);
        if (typeof body.name === "string") u.name = body.name.slice(0, 60) || null;
        if (body.hearts != null) u.hearts = Math.max(0, num(body.hearts, u.hearts));
        if (body.level != null) u.level = Math.max(1, num(body.level, u.level));
        if (body.xp != null) u.xp = Math.max(0, num(body.xp, u.xp));
        if (body.mood !== undefined) u.mood = body.mood ? String(body.mood).slice(0, 40) : null;
        if (typeof body.outfit === "string") u.outfit = body.outfit.slice(0, 40);
        if (typeof body.isBf === "boolean") u.isBf = body.isBf;
        if (Array.isArray(body.facts)) {
          u.facts = body.facts.map((f) => String(f).slice(0, 200)).filter(Boolean).slice(0, 40);
        }
        await store.save();
        return send(res, 200, { ok: true, user: u });
      }

      // ---------- POST /panel/api/dm ----------
      if (path === "/panel/api/dm" && req.method === "POST") {
        const body = await readBody(req);
        const userId = String(body.userId || "").trim();
        const message = String(body.message || "").trim();
        const image = body.image ? String(body.image).trim() : null;

        if (!/^\d{3,25}$/.test(userId)) return send(res, 400, { error: "galat user ID" });
        if (!message) return send(res, 400, { error: "message khaali hai" });

        try {
          const user = await client.users.fetch(userId);
          if (!user) return send(res, 400, { error: "user nahi mila" });

          const payload = { content: message.slice(0, 1900) };
          if (image && /^https?:\/\//i.test(image)) {
            payload.embeds = [{ image: { url: image } }];
          }
          await user.send(payload);
          return send(res, 200, { ok: true });
        } catch (e) {
          const msg = e.code === 50007
            ? "User ne DMs band kar rakhe hain (ya bot ko block kiya)"
            : e.code === 10013
              ? "Aisa koi user nahi hai"
              : (e.message || "send fail");
          return send(res, 200, { ok: false, error: msg });
        }
      }

      // ---------- POST /panel/api/broadcast ----------
      if (path === "/panel/api/broadcast" && req.method === "POST") {
        const body = await readBody(req);
        const message = String(body.message || "").trim();
        const limit = Math.min(Math.max(parseInt(body.limit, 10) || 50, 1), 500);
        if (!message) return send(res, 400, { error: "message khaali hai" });

        const d = store.get();
        const ids = Object.keys(d.users || {}).slice(0, limit);
        let sent = 0, failed = 0;
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

        for (const id of ids) {
          try {
            const user = await client.users.fetch(id);
            await user.send({ content: message.slice(0, 1900) });
            sent++;
          } catch {
            failed++;
          }
          await sleep(1100); // Discord rate limit
        }
        return send(res, 200, { ok: true, sent, failed, total: ids.length });
      }

      // ---------- GET /panel/api/config ----------
      if (path === "/panel/api/config" && req.method === "GET") {
        return send(res, 200, { config });
      }

      // ---------- POST /panel/api/config ----------
      if (path === "/panel/api/config" && req.method === "POST") {
        const patch = await readBody(req);
        const APPLY = [
          "voiceReplyChance", "autoReactChance", "proactiveChance",
          "maxRepliesPerMinute", "llmTemperature", "maxTokens",
          "reasoningEffort", "genDefaultStyle", "gifCooldownMs", "genCooldownMs",
        ];
        const changed = [];
        for (const k of APPLY) {
          if (patch[k] === undefined) continue;
          const v = typeof config[k] === "number" ? Number(patch[k]) : String(patch[k]);
          if (typeof config[k] === "number" && !Number.isFinite(v)) continue;
          config[k] = v;
          changed.push(k);
        }
        console.log(`🎛️ panel config update: ${changed.join(", ") || "none"}`);
        return send(res, 200, { ok: true, changed });
      }

      return send(res, 404, { error: "unknown api route", hint: "GET /panel/api/stats|users|config" });
    }

    // unknown /panel sub-path — friendly page (bookmark purana ho sakta hai)
    if (path.startsWith("/panel")) {
      return send(res, 404, NOT_FOUND_HTML);
    }

    return false; // not a panel route
  };
}

module.exports = { createPanelHandler };
