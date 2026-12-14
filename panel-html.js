/**
 * lib/panel-html.js — 🎛️ Mechan Control Panel UI
 *
 * Pure vanilla — koi build step nahi, koi dependency nahi.
 * Server side ~15 KB, browser side ~12 KB.
 *
 * IMPORTANT (bug jo ek baar panel tod chuka):
 *   - Ye ek template literal hai. Client JS ke andar `${` kabhi na aaye.
 *   - Har backslash DOUBLE karna padta hai (\\n → \n browser mein).
 *   - Neeche test `vm.Script` se client script parse karta hai.
 */

module.exports = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#120d18">
<meta name="robots" content="noindex,nofollow">
<title>🎛️ Mechan Panel</title>
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>🎛️</text></svg>">
<style>
*{margin:0;padding:0;box-sizing:border-box;-webkit-tap-highlight-color:transparent}
:root{
  --bg:#0f0a14;--bg2:#161020;--card:#1d1528;--card2:#241b31;--line:#2f2440;
  --pink:#ff6b9d;--purple:#c084fc;--green:#4ade80;--red:#f87171;--amber:#fbbf24;
  --text:#f5e8f0;--dim:#9a8aa8;--dim2:#6d5c7a;
}
body{
  background:var(--bg);color:var(--text);
  font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;
  font-size:14px;line-height:1.5;min-height:100vh;
}
a{color:var(--pink);text-decoration:none}
button{font-family:inherit;font-size:13px;cursor:pointer}

/* ── HEADER ── */
header{
  position:sticky;top:0;z-index:50;
  display:flex;align-items:center;gap:10px;
  padding:12px 14px;padding-top:calc(12px + env(safe-area-inset-top));
  background:rgba(22,16,32,.92);backdrop-filter:blur(14px);
  border-bottom:1px solid var(--line);
}
.logo{font-size:22px}
.ttl{font-weight:800;font-size:16px;letter-spacing:.2px}
.ttl span{background:linear-gradient(90deg,var(--pink),var(--purple));-webkit-background-clip:text;background-clip:text;color:transparent}
.spacer{flex:1}
.pill{
  display:inline-flex;align-items:center;gap:6px;
  padding:5px 11px;border-radius:999px;font-size:11.5px;font-weight:700;
  background:rgba(74,222,128,.12);color:#86efac;border:1px solid rgba(74,222,128,.25);
}
.pill.off{background:rgba(248,113,113,.12);color:#fca5a5;border-color:rgba(248,113,113,.25)}
.pill.warn{background:rgba(251,191,36,.12);color:#fcd34d;border-color:rgba(251,191,36,.25)}
.dot{width:7px;height:7px;border-radius:50%;background:currentColor;box-shadow:0 0 8px currentColor}
.iconbtn{
  background:none;border:1px solid var(--line);color:var(--dim);
  width:34px;height:34px;border-radius:10px;display:grid;place-items:center;
  font-size:15px;transition:.15s;
}
.iconbtn:hover{color:var(--text);border-color:var(--pink)}

/* ── 📜 CHAT VIEWER ── */
.chatWrap{display:flex;gap:14px;align-items:flex-start}
@media(max-width:820px){.chatWrap{flex-direction:column}}
.chatList{flex:0 0 320px;max-height:70vh;overflow-y:auto;padding-right:2px}
@media(max-width:820px){.chatList{flex:1;width:100%;max-height:32vh}}
.chatItem{
  background:var(--card,#1d1528);border:1px solid var(--line,#2a1f38);
  border-radius:12px;padding:11px 13px;margin-bottom:8px;cursor:pointer;transition:.13s;
}
.chatItem:hover{border-color:#ff6b9d;transform:translateX(2px)}
.chatItem.on{border-color:#ff6b9d;background:rgba(255,107,157,.09)}
.chatItem .ciTop{display:flex;align-items:center;gap:6px;margin-bottom:4px}
.chatItem .ciSid{font-size:10.5px;font-family:ui-monospace,monospace;color:#9a8aa8}
.chatItem .ciPrev{
  font-size:11.5px;color:#c4b5d0;line-height:1.35;
  display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;
}
.chatItem .ciMeta{font-size:10px;color:#6d5c7a;margin-top:5px;display:flex;gap:8px;flex-wrap:wrap}
.chatBadge{
  font-size:9px;font-weight:700;padding:1px 5px;border-radius:5px;
  background:rgba(255,107,157,.16);color:#ff9ec7;letter-spacing:.2px;
}
.chatBadge.real{background:rgba(74,222,128,.16);color:#86efac}
.chatBadge.nsfw{background:rgba(248,113,113,.16);color:#fca5a5}
.chatBadge.pic{background:rgba(96,165,250,.16);color:#93c5fd}

.chatView{
  flex:1;min-width:0;background:var(--card,#1d1528);
  border:1px solid var(--line,#2a1f38);border-radius:14px;
  display:flex;flex-direction:column;max-height:70vh;
}
.chatViewHead{
  flex:0 0 auto;padding:11px 14px;border-bottom:1px solid var(--line,#2a1f38);
  display:flex;align-items:center;gap:8px;
}
.chatViewHead .cvT{flex:1;min-width:0;font-size:12.5px;font-weight:600}
.chatBody{flex:1;overflow-y:auto;padding:14px}
.chatEmpty{color:#6d5c7a;font-size:12.5px;text-align:center;padding:40px 10px}

.msg{display:flex;margin-bottom:12px;gap:8px}
.msg.me{flex-direction:row-reverse}
.msg .av2{
  width:26px;height:26px;border-radius:50%;flex:0 0 auto;
  display:grid;place-items:center;font-size:12px;
  background:rgba(255,107,157,.15);
}
.msg.me .av2{background:rgba(96,165,250,.15)}
.msg .body{max-width:78%;min-width:0}
.msg .who{font-size:9.5px;color:#6d5c7a;margin-bottom:3px}
.msg.me .who{text-align:right}
.msg .txt{
  background:rgba(255,255,255,.045);border-radius:11px;padding:8px 11px;
  font-size:12.5px;line-height:1.45;white-space:pre-wrap;word-break:break-word;
}
.msg.me .txt{background:rgba(96,165,250,.12)}
.msg .txt .cmdTag{
  display:inline-block;font-size:10px;background:rgba(255,107,157,.2);
  color:#ff9ec7;padding:1px 6px;border-radius:5px;margin-right:5px;font-weight:600;
}
.msg .meta2{font-size:9.5px;color:#6d5c7a;margin-top:4px;display:flex;gap:8px;flex-wrap:wrap}
.msg.me .meta2{justify-content:flex-end}
.msg img.mimg{
  max-width:180px;max-height:180px;border-radius:9px;margin-top:6px;
  border:1px solid var(--line,#2a1f38);display:block;
}
.msg .photoTag{
  font-size:10px;color:#93c5fd;background:rgba(96,165,250,.12);
  padding:2px 7px;border-radius:5px;margin-top:5px;display:inline-block;
}

/* ── PHOTO UPLOAD WIDGET ── */
.upl{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.uplPrev{
  display:none;align-items:center;gap:8px;
  padding:5px 8px 5px 5px;border-radius:10px;
  background:rgba(255,255,255,.03);border:1px solid var(--line,#2a1f38);
}
.uplPrev.on{display:flex}
.uplPrev img{width:34px;height:34px;border-radius:7px;object-fit:cover;background:#000}
.uplPrev span{font-size:11px;color:var(--muted,#9a8aa8);max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.uplX{
  background:none;border:0;color:var(--muted,#9a8aa8);cursor:pointer;
  font-size:11px;padding:2px 4px;border-radius:5px;
}
.uplX:hover{color:#f87171;background:rgba(248,113,113,.12)}

/* ── TABS ── */
nav{
  display:flex;gap:4px;overflow-x:auto;padding:10px 12px;
  background:var(--bg2);border-bottom:1px solid var(--line);
  scrollbar-width:none;
}
nav::-webkit-scrollbar{display:none}
nav button{
  flex:0 0 auto;background:none;border:1px solid transparent;color:var(--dim);
  padding:8px 14px;border-radius:10px;font-weight:600;font-size:12.5px;
  white-space:nowrap;transition:.15s;
}
nav button:hover{color:var(--text);background:rgba(255,255,255,.04)}
nav button.on{
  color:#fff;background:linear-gradient(135deg,rgba(255,107,157,.22),rgba(192,132,252,.22));
  border-color:rgba(255,107,157,.35);
}

/* ── LAYOUT ── */
main{padding:16px 14px 90px;max-width:1100px;margin:0 auto}
.tab{display:none}
.tab.on{display:block}
h2{font-size:15px;font-weight:700;margin:0 0 10px;display:flex;align-items:center;gap:8px}
h3{font-size:13px;font-weight:700;color:var(--dim);margin:18px 0 8px;text-transform:uppercase;letter-spacing:.6px}
.muted{color:var(--dim);font-size:12px}

/* ── CARDS ── */
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px}
.stat{
  background:var(--card);border:1px solid var(--line);border-radius:14px;
  padding:13px 14px;
}
.stat .k{font-size:10.5px;color:var(--dim2);text-transform:uppercase;letter-spacing:.7px;font-weight:700}
.stat .v{font-size:23px;font-weight:800;margin-top:3px;letter-spacing:-.4px}
.stat .s{font-size:11px;color:var(--dim);margin-top:2px}
.card{
  background:var(--card);border:1px solid var(--line);border-radius:14px;
  padding:14px;margin-bottom:12px;
}
.card h4{font-size:13.5px;font-weight:700;margin-bottom:10px;display:flex;align-items:center;gap:7px}

/* ── ROWS / FORM ── */
.row{
  display:flex;align-items:center;gap:10px;
  padding:10px 0;border-bottom:1px solid rgba(255,255,255,.045);
}
.row:last-child{border-bottom:0}
.row .lbl{flex:1;min-width:0}
.row .lbl b{display:block;font-size:13px;font-weight:600}
.row .lbl small{display:block;color:var(--dim2);font-size:11px;margin-top:1px}
input[type=text],input[type=number],textarea,select{
  background:var(--bg2);border:1px solid var(--line);color:var(--text);
  border-radius:10px;padding:9px 11px;font-size:13px;font-family:inherit;
  width:100%;transition:.15s;
}
input:focus,textarea:focus,select:focus{
  outline:none;border-color:var(--pink);box-shadow:0 0 0 3px rgba(255,107,157,.1);
}
textarea{resize:vertical;min-height:70px}
input[type=number]{width:90px}
.small{width:auto!important;min-width:72px;max-width:110px;text-align:center}
.btn{
  background:linear-gradient(135deg,var(--pink),var(--purple));color:#fff;border:0;
  padding:9px 16px;border-radius:10px;font-weight:700;font-size:13px;
  transition:.15s;white-space:nowrap;
}
.btn:hover{filter:brightness(1.12)}
.btn:active{transform:scale(.97)}
.btn:disabled{opacity:.5;cursor:not-allowed}
.btn.ghost{background:none;border:1px solid var(--line);color:var(--dim)}
.btn.ghost:hover{color:var(--text);border-color:var(--pink)}
.btn.danger{background:rgba(248,113,113,.15);color:#fca5a5;border:1px solid rgba(248,113,113,.3)}
.btn.ok{background:rgba(74,222,128,.15);color:#86efac;border:1px solid rgba(74,222,128,.3)}
.btn.sm{padding:6px 11px;font-size:12px;border-radius:8px}

/* ── TOGGLE SWITCH ── */
.sw{position:relative;width:46px;height:26px;flex:0 0 auto}
.sw input{opacity:0;width:0;height:0;position:absolute}
.sw .sl{
  position:absolute;inset:0;background:#3a2d4a;border-radius:999px;
  transition:.2s;cursor:pointer;
}
.sw .sl:before{
  content:"";position:absolute;width:20px;height:20px;left:3px;top:3px;
  background:#fff;border-radius:50%;transition:.2s;
}
.sw input:checked+.sl{background:linear-gradient(135deg,var(--pink),var(--purple))}
.sw input:checked+.sl:before{transform:translateX(20px)}
.sw input:disabled+.sl{opacity:.4;cursor:not-allowed}

/* ── USER LIST ── */
.ulist{display:flex;flex-direction:column;gap:6px;max-height:none}
.urow{
  display:flex;align-items:center;gap:10px;
  background:var(--card);border:1px solid var(--line);border-radius:12px;
  padding:9px 12px;cursor:pointer;transition:.12s;
}
.urow:hover{border-color:var(--pink);background:var(--card2)}
.av{
  width:34px;height:34px;border-radius:50%;flex:0 0 auto;
  background:linear-gradient(135deg,var(--pink),var(--purple));
  display:grid;place-items:center;font-size:13px;font-weight:800;color:#fff;
}
.av.web{background:linear-gradient(135deg,#4ade80,#22d3ee)}
.uinfo{flex:1;min-width:0}
.uinfo b{display:block;font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.uinfo small{display:block;color:var(--dim2);font-size:10.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.umerge{display:flex;gap:8px;font-size:10.5px;color:var(--dim);flex:0 0 auto}
.umerge span{white-space:nowrap}
.tag{
  display:inline-block;padding:2px 7px;border-radius:6px;font-size:10px;
  font-weight:700;background:rgba(192,132,252,.16);color:#d8b4fe;margin-left:5px;
}
.tag.bf{background:rgba(255,107,157,.18);color:#ffa8c5}
.tag.web{background:rgba(74,222,128,.16);color:#86efac}

/* ── SESSION LIST ── */
.srow{
  display:flex;align-items:center;gap:10px;background:var(--card);
  border:1px solid var(--line);border-radius:12px;padding:9px 12px;
}
.srow .sid{font-family:ui-monospace,monospace;font-size:11px;color:var(--dim2)}

/* ── TOAST ── */
#toast{
  position:fixed;bottom:16px;left:50%;transform:translate(-50%,120%);
  background:var(--card2);border:1px solid var(--line);color:var(--text);
  padding:11px 18px;border-radius:12px;font-size:13px;font-weight:600;
  box-shadow:0 8px 32px rgba(0,0,0,.55);transition:transform .28s;
  z-index:999;max-width:calc(100vw - 32px);text-align:center;
}
#toast.on{transform:translate(-50%,0)}
#toast.err{border-color:rgba(248,113,113,.5);color:#fca5a5}
#toast.ok{border-color:rgba(74,222,128,.5);color:#86efac}

/* ── MODAL (user detail) ── */
#modal{
  position:fixed;inset:0;background:rgba(0,0,0,.72);backdrop-filter:blur(4px);
  display:none;align-items:center;justify-content:center;padding:16px;z-index:100;
}
#modal.on{display:flex}
.sheet{
  background:var(--card);border:1px solid var(--line);border-radius:18px;
  width:100%;max-width:480px;max-height:86vh;overflow-y:auto;
  padding:18px;
}
.sheet h3{margin-top:0;text-transform:none;letter-spacing:0;color:var(--text);font-size:15px}
.field{margin-bottom:12px}
.field label{display:block;font-size:11.5px;color:var(--dim);margin-bottom:5px;font-weight:600}
.field .hint{font-size:10.5px;color:var(--dim2);margin-top:4px}

/* ── MISC ── */
.bar{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px}
.bar input{flex:1;min-width:140px}
.empty{color:var(--dim2);font-size:12.5px;text-align:center;padding:26px 10px}
code{background:rgba(255,255,255,.06);padding:2px 6px;border-radius:5px;font-size:11.5px}
.mono{font-family:ui-monospace,SFMono-Regular,monospace}
.warnbox{
  background:rgba(251,191,36,.1);border:1px solid rgba(251,191,36,.3);
  color:#fcd34d;padding:10px 13px;border-radius:11px;font-size:12px;margin-bottom:12px;
}
@media(min-width:640px){
  nav button{font-size:13px;padding:9px 16px}
  .stat .v{font-size:26px}
}
</style>
</head>
<body>

<header>
  <div class="logo">🎛️</div>
  <div class="ttl"><span>Mechan</span> Panel</div>
  <div class="spacer"></div>
  <div class="pill" id="livePill"><i class="dot"></i><span id="liveTxt">checking…</span></div>
  <button class="iconbtn" id="refreshBtn" title="Refresh">↻</button>
</header>

<nav>
  <button data-tab="dash" class="on">📊 Dashboard</button>
  <button data-tab="discord">💬 Discord</button>
  <button data-tab="users">👥 Users</button>
  <button data-tab="chats">📜 Chats</button>
  <button data-tab="web">🌐 Website</button>
  <button data-tab="bot">🎛️ Bot Control</button>
  <button data-tab="tools">🧰 Tools</button>
</nav>

<main>

<!-- ══════════ DASHBOARD ══════════ -->
<section class="tab on" id="tab-dash">
  <div id="warnHost"></div>
  <div class="grid">
    <div class="stat"><div class="k">Status</div><div class="v" id="dStatus">—</div><div class="s" id="dStatusSub">—</div></div>
    <div class="stat"><div class="k">Uptime</div><div class="v" id="dUptime">—</div><div class="s" id="dPing">—</div></div>
    <div class="stat"><div class="k">Guilds</div><div class="v" id="dGuilds">—</div><div class="s">servers</div></div>
    <div class="stat"><div class="k">Users</div><div class="v" id="dUsers">—</div><div class="s" id="dActive">—</div></div>
    <div class="stat"><div class="k">Messages</div><div class="v" id="dMsgs">—</div><div class="s" id="dHearts">—</div></div>
    <div class="stat"><div class="k">Web Sessions</div><div class="v" id="dWeb">—</div><div class="s" id="dWebSub">—</div></div>
    <div class="stat"><div class="k">RAM</div><div class="v" id="dRam">—</div><div class="s" id="dRamSub">—</div></div>
    <div class="stat"><div class="k">Node</div><div class="v" id="dNode" style="font-size:16px">—</div><div class="s" id="dEnv">—</div></div>
  </div>

  <h3>Quick toggles</h3>
  <div class="card">
    <div class="row">
      <div class="lbl"><b>🤖 Bot enabled</b><small>Band karne par slash commands aur chat band</small></div>
      <label class="sw"><input type="checkbox" data-rt="botEnabled"><span class="sl"></span></label>
    </div>
    <div class="row">
      <div class="lbl"><b>💬 Chat replies</b><small>Sirf chat on/off (commands chalte rahenge)</small></div>
      <label class="sw"><input type="checkbox" data-rt="chatEnabled"><span class="sl"></span></label>
    </div>
    <div class="row">
      <div class="lbl"><b>🌐 Website chat</b><small>Site par chat band kar do</small></div>
      <label class="sw"><input type="checkbox" data-rt="webChatEnabled"><span class="sl"></span></label>
    </div>
    <div class="row">
      <div class="lbl"><b>🔞 NSFW global</b><small>Off = NSFW har jagah band</small></div>
      <label class="sw"><input type="checkbox" data-rt="nsfwEnabled"><span class="sl"></span></label>
    </div>
    <div class="row">
      <div class="lbl"><b>🌍 Real mode (website)</b><small>Site ka real-mode button on/off</small></div>
      <label class="sw"><input type="checkbox" data-rt="webRealEnabled"><span class="sl"></span></label>
    </div>
  </div>
  <div class="muted" id="rtUpdated" style="text-align:center;margin-top:10px"></div>
</section>

<!-- ══════════ DISCORD ══════════ -->
<section class="tab" id="tab-discord">
  <h2>🏠 Servers</h2>
  <div id="guildList" class="card"><div class="empty">load ho raha hai…</div></div>

  <h3>📨 Message bhejo (channel mein)</h3>
  <div class="card">
    <div class="field">
      <label>Server</label>
      <select id="guildSel"><option value="">— server chuno —</option></select>
    </div>
    <div class="field">
      <label>Channel</label>
      <select id="chanSel"><option value="">— pehle server chuno —</option></select>
    </div>
    <div class="field">
      <label>Message</label>
      <textarea id="chanMsg" placeholder="Mechan ki taraf se kya bolna hai?"></textarea>
    </div>
    <div class="field">
      <label>📷 Photo <span class="muted">(optional)</span></label>
      <div class="upl">
        <input type="file" id="chanPic" accept="image/*" hidden>
        <button class="btn ghost sm" id="chanPicBtn">📷 Photo chuno</button>
        <div class="uplPrev" id="chanPicPrev">
          <img alt="">
          <span></span>
          <button class="uplX" title="Hatao">✕</button>
        </div>
      </div>
    </div>
    <button class="btn" id="chanSend">📤 Bhejo</button>
  </div>

  <h3>💌 DM bhejo</h3>
  <div class="card">
    <div class="field">
      <label>User ID <span class="muted">(Discord ID — 17-19 digits)</span></label>
      <input type="text" id="dmUser" placeholder="123456789012345678" inputmode="numeric">
    </div>
    <div class="field">
      <label>Message</label>
      <textarea id="dmMsg" placeholder="Mechan banke kya bolna hai?"></textarea>
    </div>
    <div class="field">
      <label>📷 Photo <span class="muted">(optional — apne phone/PC se)</span></label>
      <div class="upl">
        <input type="file" id="dmPic" accept="image/*" hidden>
        <button class="btn ghost sm" id="dmPicBtn">📷 Photo chuno</button>
        <div class="uplPrev" id="dmPicPrev">
          <img alt="">
          <span></span>
          <button class="uplX" title="Hatao">✕</button>
        </div>
      </div>
    </div>
    <div class="field">
      <label>Ya Image URL <span class="muted">(optional, link se)</span></label>
      <input type="text" id="dmImg" placeholder="https://…">
    </div>
    <button class="btn" id="dmSend">💌 DM bhejo</button>
  </div>

  <h3>📢 Broadcast (sabko DM)</h3>
  <div class="card">
    <div class="warnbox">⚠️ Ye saare Discord users ko DM bhejta hai. Discord rate limit ki wajah se 1.1 sec delay hai — 50 users ≈ 55 sec.</div>
    <div class="field">
      <label>Message</label>
      <textarea id="bcMsg" placeholder="Sabko kya bhejna hai?"></textarea>
    </div>
    <div class="field">
      <label>Kitne users tak?</label>
      <input type="number" id="bcLimit" value="20" min="1" max="200" class="small">
    </div>
    <button class="btn" id="bcSend">📢 Broadcast</button>
    <div id="bcResult" class="muted" style="margin-top:10px"></div>
  </div>
</section>

<!-- ══════════ USERS ══════════ -->
<section class="tab" id="tab-users">
  <div class="bar">
    <input type="text" id="uSearch" placeholder="🔍 naam ya ID se dhoondho…">
    <select id="uSort" style="width:auto;min-width:130px">
      <option value="messages">Messages ↓</option>
      <option value="level">Level ↓</option>
      <option value="hearts">Hearts ↓</option>
      <option value="recent">Recent ↓</option>
    </select>
  </div>
  <div class="muted" id="uCount" style="margin-bottom:10px"></div>
  <div id="uList" class="ulist"><div class="empty">load ho raha hai…</div></div>
</section>

<!-- ══════════ CHATS (TRANSCRIPTS) ══════════ -->
<section class="tab" id="tab-chats">
  <h2>📜 Website Chats</h2>
  <div class="muted" style="margin-bottom:14px">
    Har website conversation ka poora record — user ne kya kaha, Mechan ne kya reply kiya.
  </div>

  <!-- stats -->
  <div class="grid" style="margin-bottom:16px">
    <div class="stat"><div class="k">Total messages</div><div class="v" id="txTotal">—</div><div class="s" id="txConvs">—</div></div>
    <div class="stat"><div class="k">Aaj</div><div class="v" id="txToday">—</div><div class="s">messages</div></div>
    <div class="stat"><div class="k">Photos</div><div class="v" id="txPhotos">—</div><div class="s">uploaded</div></div>
    <div class="stat"><div class="k">Storage</div><div class="v" id="txSize">—</div><div class="s">transcripts.json</div></div>
  </div>

  <!-- search bar -->
  <div class="card" style="margin-bottom:14px">
    <div class="bar" style="margin-bottom:10px">
      <input type="text" id="txSearch" placeholder="🔍 message mein dhoondho..." style="flex:2;min-width:180px">
      <select id="txRole" style="width:auto">
        <option value="">Sab</option>
        <option value="user">Sirf user</option>
        <option value="assistant">Sirf Mechan</option>
      </select>
      <select id="txMode" style="width:auto">
        <option value="">Sab modes</option>
        <option value="real1">Real mode</option>
        <option value="real0">Anime mode</option>
        <option value="nsfw1">18+ ON</option>
      </select>
      <button class="btn sm" id="txGo">🔍 Dhoondo</button>
      <button class="btn ghost sm" id="txClear">✕ Clear</button>
    </div>
    <div class="muted" id="txResult" style="font-size:11.5px"></div>
  </div>

  <!-- list + viewer -->
  <div class="chatWrap">
    <div class="chatList" id="txList">
      <div class="empty">load ho raha hai…</div>
    </div>

    <div class="chatView" id="txView">
      <div class="chatViewHead">
        <div class="cvT" id="txViewTitle">← Ek chat chuno</div>
        <button class="btn ghost sm" id="txExport" title="JSON download" style="display:none">⬇️ Export</button>
        <button class="btn danger sm" id="txDel" title="Ye chat delete karo" style="display:none">🗑️</button>
      </div>
      <div class="chatBody" id="txBody">
        <div class="chatEmpty">Left se koi conversation chuno — poora chat yahan dikhega</div>
      </div>
    </div>
  </div>

  <div class="card" style="margin-top:16px">
    <h4>⚠️ Privacy</h4>
    <p class="muted" style="font-size:11.5px;line-height:1.5;margin:0">
      Ye panel <b>bina auth</b> khulta hai — matlab jise bhi URL pata hai wo ye chats padh sakta hai.
      Production mein live karne se pehle reverse-proxy auth (Cloudflare Access / basic auth) lagana
      ya <code>PANEL_TOKEN</code> env set karna sochna.<br>
      Sirf <b>website</b> chat record hoti hai — Discord DMs nahi.
    </p>
  </div>
</section>

<!-- ══════════ WEBSITE ══════════ -->
<section class="tab" id="tab-web">
  <div class="grid" style="margin-bottom:16px">
    <div class="stat"><div class="k">Live sessions</div><div class="v" id="wTotal">—</div><div class="s">website par</div></div>
    <div class="stat"><div class="k">Real mode</div><div class="v" id="wReal">—</div><div class="s">🌍 on</div></div>
    <div class="stat"><div class="k">18+ mode</div><div class="v" id="wNsfw">—</div><div class="s">🔞 on</div></div>
  </div>

  <h3>Aur website controls</h3>
  <div class="card">
    <div class="row">
      <div class="lbl"><b>🌐 Website chat</b><small>Site par chat band</small></div>
      <label class="sw"><input type="checkbox" data-rt="webChatEnabled"><span class="sl"></span></label>
    </div>
    <div class="row">
      <div class="lbl"><b>🌍 Real mode button</b><small>Anime ↔ real switch allowed</small></div>
      <label class="sw"><input type="checkbox" data-rt="webRealEnabled"><span class="sl"></span></label>
    </div>
    <div class="row">
      <div class="lbl"><b>🔊 Voice chat</b><small>Browser STT + TTS</small></div>
      <label class="sw"><input type="checkbox" data-rt="webVoiceEnabled"><span class="sl"></span></label>
    </div>
  </div>

  <h3>🔴 Live sessions</h3>
  <div id="sessList"><div class="empty">load ho raha hai…</div></div>
  <button class="btn ghost sm" id="sessRefresh" style="margin-top:10px">↻ Refresh</button>
</section>

<!-- ══════════ BOT CONTROL ══════════ -->
<section class="tab" id="tab-bot">
  <h2>🎛️ Live settings</h2>
  <div class="muted" style="margin-bottom:14px">Sab changes turant lagte hain — restart ki zaroorat nahi.</div>

  <h3>Behaviour</h3>
  <div class="card">
    <div class="row">
      <div class="lbl"><b>🤖 Bot enabled</b><small>Master switch</small></div>
      <label class="sw"><input type="checkbox" data-rt="botEnabled"><span class="sl"></span></label>
    </div>
    <div class="row">
      <div class="lbl"><b>💬 Chat</b><small>Replies on/off</small></div>
      <label class="sw"><input type="checkbox" data-rt="chatEnabled"><span class="sl"></span></label>
    </div>
    <div class="row">
      <div class="lbl"><b>🔊 Voice replies</b><small>Discord voice message replies</small></div>
      <label class="sw"><input type="checkbox" data-rt="voiceEnabled"><span class="sl"></span></label>
    </div>
    <div class="row">
      <div class="lbl"><b>💌 Proactive messages</b><small>Mechan khud message kare</small></div>
      <label class="sw"><input type="checkbox" data-rt="proactiveEnabled"><span class="sl"></span></label>
    </div>
    <div class="row">
      <div class="lbl"><b>🔞 NSFW allowed</b><small>Global 18+ switch</small></div>
      <label class="sw"><input type="checkbox" data-rt="nsfwEnabled"><span class="sl"></span></label>
    </div>
  </div>

  <h3>Economy</h3>
  <div class="card">
    <div class="row">
      <div class="lbl"><b>XP per message</b><small>Har message par kitna XP</small></div>
      <input type="number" class="small" data-rt="xpPerMessage" min="0" max="200">
    </div>
    <div class="row">
      <div class="lbl"><b>Hearts per message</b><small>Har message par kitne hearts</small></div>
      <input type="number" class="small" data-rt="heartsPerMessage" min="0" max="100">
    </div>
    <div class="row">
      <div class="lbl"><b>Daily reward</b><small>/daily se milne wale hearts</small></div>
      <input type="number" class="small" data-rt="dailyHearts" min="0" max="10000">
    </div>
  </div>

  <h3>Media & Behaviour</h3>
  <div class="card">
    <div class="row">
      <div class="lbl"><b>GIF cooldown (min)</b><small>Kitne minute tak dobara GIF nahi</small></div>
      <input type="number" class="small" data-rt="gifCooldownMin" min="0" max="1440">
    </div>
    <div class="row">
      <div class="lbl"><b>Reply chance (%)</b><small>Kitne % messages ka jawab de</small></div>
      <input type="number" class="small" data-rt="replyChance" min="0" max="100">
    </div>
    <div class="row">
      <div class="lbl"><b>Proactive chance (%)</b><small>Khud message karne ka probability</small></div>
      <input type="number" class="small" data-rt="proactiveChance" min="0" max="100">
    </div>
  </div>

  <h3>LLM</h3>
  <div class="card">
    <div class="row">
      <div class="lbl"><b>Temperature</b><small>Khaali = config default (0–2)</small></div>
      <input type="number" class="small" data-rt="temperature" step="0.1" min="0" max="2">
    </div>
    <div class="row">
      <div class="lbl"><b>Max tokens</b><small>Khaali = config default (64–8000)</small></div>
      <input type="number" class="small" data-rt="maxTokens" min="64" max="8000">
    </div>
  </div>

  <h3>Maintenance</h3>
  <div class="card">
    <div class="field">
      <label>Maintenance message <span class="muted">(bot off hone par dikhta hai)</span></label>
      <textarea id="maintMsg" placeholder="🌸 Mechan thodi der rest kar rahi hai…"></textarea>
    </div>
  </div>

  <div class="bar" style="margin-top:16px">
    <button class="btn" id="rtSave">💾 Save all</button>
    <button class="btn ghost" id="rtReload">↻ Reload</button>
    <button class="btn danger" id="rtReset">⚠️ Reset defaults</button>
  </div>
  <div class="muted" id="rtMeta" style="text-align:center"></div>
</section>

<!-- ══════════ TOOLS ══════════ -->
<section class="tab" id="tab-tools">
  <h2>🧰 Tools</h2>

  <div class="card">
    <h4>📥 Data export</h4>
    <p class="muted" style="margin-bottom:12px">Saare users + settings ka JSON dump. Backup ke liye.</p>
    <button class="btn" id="exportBtn">⬇️ Download JSON</button>
  </div>

  <div class="card">
    <h4>📋 Commands</h4>
    <p class="muted" style="margin-bottom:12px">Kitne slash commands registered hain, category-wise.</p>
    <div id="cmdStats" class="muted">load ho raha hai…</div>
  </div>

  <div class="card">
    <h4>🧹 Cache clear</h4>
    <p class="muted" style="margin-bottom:12px">Web sessions + cooldown maps clear — fresh start.</p>
    <button class="btn danger" id="clearCache">🧹 Clear caches</button>
  </div>

  <div class="card">
    <h4>ℹ️ Info</h4>
    <div id="infoBox" class="muted">—</div>
  </div>
</section>

</main>

<!-- USER DETAIL MODAL -->
<div id="modal">
  <div class="sheet">
    <div style="display:flex;align-items:center;gap:10px;margin-bottom:14px">
      <div class="av" id="mAv" style="width:42px;height:42px;font-size:15px">U</div>
      <div style="flex:1;min-width:0">
        <h3 id="mTitle" style="margin:0">User</h3>
        <div class="muted mono" id="mId" style="font-size:10.5px"></div>
      </div>
      <button class="iconbtn" id="mClose">✕</button>
    </div>
    <div class="field"><label>Naam</label><input type="text" id="fName"></div>
    <div style="display:flex;gap:10px">
      <div class="field" style="flex:1"><label>Level</label><input type="number" id="fLevel" min="1" max="100"></div>
      <div class="field" style="flex:1"><label>Hearts</label><input type="number" id="fHearts" min="0"></div>
      <div class="field" style="flex:1"><label>XP</label><input type="number" id="fXp" min="0"></div>
    </div>
    <div style="display:flex;gap:10px">
      <div class="field" style="flex:1"><label>Streak (din)</label><input type="number" id="fStreak" min="0"></div>
      <div class="field" style="flex:1"><label>Outfit</label><input type="text" id="fOutfit"></div>
    </div>
    <div class="field">
      <label>Facts <span class="muted">(ek line = ek fact)</span></label>
      <textarea id="fFacts" rows="4"></textarea>
    </div>
    <div class="row" style="border:0;padding:6px 0">
      <div class="lbl"><b>Boyfriend / haan</b><small>isBf flag</small></div>
      <label class="sw"><input type="checkbox" id="fIsBf"><span class="sl"></span></label>
    </div>
    <div class="bar" style="margin-top:14px;margin-bottom:0">
      <button class="btn" id="mSave" style="flex:1">💾 Save</button>
      <button class="btn danger sm" id="mDel" title="Delete user">🗑️</button>
    </div>
  </div>
</div>

<div id="toast"></div>

<script>
(function(){
  "use strict";

  // ── helpers ──
  function el(id){ return document.getElementById(id); }
  function esc(s){
    return String(s == null ? "" : s)
      .replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
  }
  function toast(msg, kind){
    var t = el("toast");
    t.textContent = msg;
    t.className = kind === "err" ? "err" : kind === "ok" ? "ok" : "";
    t.classList.add("on");
    clearTimeout(t._tm);
    t._tm = setTimeout(function(){ t.classList.remove("on"); }, 3400);
  }
  function api(path, opts){
    opts = opts || {};
    return fetch("/panel/api/" + path, {
      method: opts.method || "GET",
      headers: { "Content-Type": "application/json" },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    }).then(function(r){
      return r.json().catch(function(){ return {}; });
    });
  }

  // ── 📷 PHOTO UPLOAD HELPER ──
  //
  //  Panel se photo bhejne ke liye. Browser mein hi resize (1280px)
  //  → data URL → API ko JSON mein bhejo (multipart parser ki zaroorat nahi).
  var UPL_MAX = 1280;
  var PIC_MAX_BYTES = 6 * 1024 * 1024;

  function picResize(file){
    return new Promise(function(resolve, reject){
      if (!/^image\\//.test(file.type)) return reject(new Error("sirf image"));
      if (/gif/i.test(file.type)) {
        // GIF as-is (animation bachi rahe) — par 6MB se bada reject
        if (file.size > PIC_MAX_BYTES) return reject(new Error("GIF bahut badi (6MB max)"));
        var fr = new FileReader();
        fr.onload = function(){ resolve(String(fr.result)); };
        fr.onerror = function(){ reject(new Error("padh nahi paya")); };
        fr.readAsDataURL(file);
        return;
      }
      var u = URL.createObjectURL(file);
      var im = new Image();
      im.onload = function(){
        try {
          var sc = Math.min(1, UPL_MAX / Math.max(im.naturalWidth, im.naturalHeight));
          var cv = document.createElement("canvas");
          cv.width = Math.round(im.naturalWidth * sc);
          cv.height = Math.round(im.naturalHeight * sc);
          cv.getContext("2d").drawImage(im, 0, 0, cv.width, cv.height);
          URL.revokeObjectURL(u);
          resolve(cv.toDataURL("image/jpeg", 0.85));
        } catch (e) { reject(e); }
      };
      im.onerror = function(){ URL.revokeObjectURL(u); reject(new Error("photo kholi nahi ja rahi")); };
      im.src = u;
    });
  }

  // Ek upload widget bind karo (input + preview + clear)
  function bindPic(inputId, btnId, prevId){
    var input = el(inputId), btn = el(btnId), box = el(prevId);
    var state = { data: null, name: "" };
    var img = box.querySelector("img");
    var nm = box.querySelector("span");
    var x = box.querySelector(".uplX");

    btn.addEventListener("click", function(){ input.click(); });

    input.addEventListener("change", function(){
      var f = input.files && input.files[0];
      if (!f) return;
      picResize(f).then(function(d){
        state.data = d;
        state.name = f.name || "photo";
        img.src = d;
        nm.textContent = state.name + " · " + Math.round((d.length * 3) / 4 / 1024) + "KB";
        box.classList.add("on");
      }).catch(function(e){
        toast(e.message || "photo attach nahi hui", "err");
      });
    });

    x.addEventListener("click", function(){
      state.data = null; state.name = "";
      img.removeAttribute("src");
      input.value = "";
      box.classList.remove("on");
    });

    return {
      get: function(){ return state.data; },
      clear: function(){
        state.data = null; state.name = "";
        img.removeAttribute("src");
        input.value = "";
        box.classList.remove("on");
      }
    };
  }

  var DM_PIC = null;
  var CHAN_PIC = null;
  function initPics(){
    if (!DM_PIC) DM_PIC = bindPic("dmPic", "dmPicBtn", "dmPicPrev");
    if (!CHAN_PIC) CHAN_PIC = bindPic("chanPic", "chanPicBtn", "chanPicPrev");
  }
  initPics();

  // ── state ──
  var RT = {};             // runtime settings
  var GUILDS = [];
  var CURUSER = null;

  // ── TABS ──
  var tabs = document.querySelectorAll("nav button[data-tab]");
  var sections = document.querySelectorAll(".tab");
  function showTab(name){
    tabs.forEach(function(b){ b.classList.toggle("on", b.dataset.tab === name); });
    sections.forEach(function(s){ s.classList.toggle("on", s.id === "tab-" + name); });
    try { location.hash = name; } catch(e) {}
    if (name === "discord") loadGuilds();
    if (name === "users") loadUsers();
    if (name === "web") loadSessions();
    if (name === "chats") loadChats();
    if (name === "tools") loadTools();
    if (name === "bot") loadRuntime();
  }
  tabs.forEach(function(b){
    b.addEventListener("click", function(){ showTab(b.dataset.tab); });
  });

  // ── DASHBOARD ──
  function loadStats(){
    api("stats").then(function(d){
      if (!d || !d.bot) { el("liveTxt").textContent = "no data"; return; }

      var b = d.bot, da = d.data, m = d.mem;
      var pill = el("livePill");
      el("liveTxt").textContent = b.ready ? "online" : (b.status || "offline");
      pill.className = "pill" + (b.ready ? "" : ".off");

      el("dStatus").textContent = b.ready ? "Online" : b.status;
      el("dStatusSub").textContent = b.tag || "—";
      el("dUptime").textContent = b.uptime;
      el("dPing").textContent = b.wsPing >= 0 ? b.wsPing + "ms ping" : "no ping";
      el("dGuilds").textContent = b.guilds;
      el("dUsers").textContent = da.totalUsers;
      el("dActive").textContent = da.activeToday + " active today";
      el("dMsgs").textContent = da.messages;
      el("dHearts").textContent = da.hearts + " collected";
      el("dWeb").textContent = da.webSessions;
      el("dWebSub").textContent = da.webReal + " real · " + da.webNsfw + " nsfw";
      el("dRam").textContent = m.rss + " MB";
      el("dRamSub").textContent = "heap " + m.heap + " MB";
      el("dNode").textContent = d.node;
      el("dEnv").textContent = d.env;

      // RT fill (agar pehle nahi hua)
      if (!RT.botEnabled && d.runtime) { RT = d.runtime; syncRTInputs(); }

      // warnings
      var w = "";
      if (!b.ready) w += '<div class="warnbox">⚠️ Bot Discord se connected nahi hai — status: <b>' + esc(b.status) + '</b>' + (b.lastError ? '<br><small>' + esc(b.lastError) + '</small>' : '') + '</div>';
      if (m.rss > 380) w += '<div class="warnbox">⚠️ RAM high: <b>' + m.rss + ' MB</b> / ' + m.limit + ' MB</div>';
      el("warnHost").innerHTML = w;

      if (d.runtime) {
        var upd = d.runtime.updatedAt
          ? "Last change: " + new Date(d.runtime.updatedAt).toLocaleString() + " (" + (d.runtime.updatedBy || "panel") + ")"
          : "Default settings (kabhi badla nahi)";
        el("rtUpdated").textContent = upd;
        el("rtMeta").textContent = upd;
      }

      window.__LAST = d;
    }).catch(function(e){ console.warn("stats", e); });
  }

  // ── RUNTIME SYNC ──
  function syncRTInputs(){
    document.querySelectorAll("[data-rt]").forEach(function(inp){
      var k = inp.dataset.rt;
      var v = RT[k];
      if (!(k in RT)) return;
      if (inp.type === "checkbox") inp.checked = v === true;
      else if (inp.type === "number") inp.value = v == null ? "" : v;
      else inp.value = v == null ? "" : v;
    });
    var mm = el("maintMsg");
    if (mm && RT.maintenanceMsg != null) mm.value = RT.maintenanceMsg;
  }

  function setRT(key, value){
    var body = {};
    body[key] = value;
    return api("runtime", { method: "POST", body: body }).then(function(r){
      if (r.ok) {
        RT[key] = (r.runtime && r.runtime[key] !== undefined) ? r.runtime[key] : value;
        RT.updatedAt = r.runtime && r.runtime.updatedAt;
        RT.updatedBy = r.runtime && r.runtime.updatedBy;
        toast("✅ " + key + " = " + String(RT[key]), "ok");
      } else {
        toast("❌ " + (r.errors || ["fail"]).join(", "), "err");
      }
      return r;
    });
  }

  // data-rt checkboxes/toggles — turant save
  document.querySelectorAll('[data-rt]').forEach(function(inp){
    if (inp.type !== "checkbox") return;
    inp.addEventListener("change", function(){
      setRT(inp.dataset.rt, inp.checked);
    });
  });

  // ── GUILDS ──
  function loadGuilds(){
    api("guilds").then(function(d){
      GUILDS = d.guilds || [];
      var host = el("guildList");
      var sel = el("guildSel");
      if (!GUILDS.length) {
        host.innerHTML = '<div class="empty">Koi server nahi mila — bot kisi server mein nahi hai (ya offline).</div>';
        return;
      }
      host.innerHTML = GUILDS.map(function(g){
        return '<div class="row"><div class="lbl"><b>' + esc(g.name) + '</b>' +
          '<small class="mono">' + esc(g.id) + ' · ' + g.members + ' members · ' + g.channels + ' channels</small></div></div>';
      }).join("");

      sel.innerHTML = '<option value="">— server chuno —</option>' + GUILDS.map(function(g){
        return '<option value="' + esc(g.id) + '">' + esc(g.name) + ' (' + g.members + ')</option>';
      }).join("");
    }).catch(function(){ toast("Guilds load fail", "err"); });
  }

  el("guildSel").addEventListener("change", function(){
    var gid = this.value;
    var cs = el("chanSel");
    if (!gid) { cs.innerHTML = '<option value="">— pehle server chuno —</option>'; return; }
    cs.innerHTML = '<option value="">load…</option>';
    api("channels/" + gid).then(function(d){
      var chans = d.channels || [];
      if (!chans.length) { cs.innerHTML = '<option value="">koi channel nahi</option>'; return; }
      cs.innerHTML = '<option value="">— channel chuno —</option>' + chans.map(function(c){
        var ic = c.type === 2 ? "🔊" : c.type === 5 ? "📣" : c.type === 15 ? "🧵" : "#";
        return '<option value="' + esc(c.id) + '">' + ic + " " + esc(c.name) + (c.nsfw ? " 🔞" : "") + "</option>";
      }).join("");
    });
  });

  el("chanSend").addEventListener("click", function(){
    var cid = el("chanSel").value;
    var msg = el("chanMsg").value.trim();
    var pic = CHAN_PIC && CHAN_PIC.get();
    if (!cid) return toast("Channel chuno pehle", "err");
    if (!msg && !pic) return toast("Message ya photo daalo", "err");
    var btn = el("chanSend");
    btn.disabled = true;
    btn.textContent = "⏳ bhej rahe…";
    api("channelmsg", { method: "POST", body: {
      channelId: cid, message: msg, photo: pic || null,
    } }).then(function(r){
      btn.disabled = false;
      btn.textContent = "📤 Bhejo";
      if (r.ok) {
        toast("✅ Message bhej diya!", "ok");
        el("chanMsg").value = "";
        if (CHAN_PIC) CHAN_PIC.clear();
      }
      else toast("❌ " + (r.error || "fail"), "err");
    }).catch(function(){
      btn.disabled = false; btn.textContent = "📤 Bhejo";
      toast("❌ network error", "err");
    });
  });

  // ── DM ──
  el("dmSend").addEventListener("click", function(){
    var uid = el("dmUser").value.trim();
    var msg = el("dmMsg").value.trim();
    var img = el("dmImg").value.trim();
    var pic = DM_PIC && DM_PIC.get();
    if (!uid) return toast("User ID daalo", "err");
    if (!msg && !pic) return toast("Message ya photo daalo", "err");   // photo akeli bhi chalegi
    var btn = el("dmSend");
    btn.disabled = true;
    btn.textContent = "⏳ bhej rahe…";
    api("dm", { method: "POST", body: {
      userId: uid, message: msg, image: img || null, photo: pic || null,
    } }).then(function(r){
      btn.disabled = false;
      btn.textContent = "💌 DM bhejo";
      if (r.ok) {
        toast("✅ DM bhej diya → " + (r.sentTo || uid), "ok");
        el("dmMsg").value = "";
        el("dmImg").value = "";
        if (DM_PIC) DM_PIC.clear();
      }
      else toast("❌ " + (r.error || "fail"), "err");
    }).catch(function(){
      btn.disabled = false; btn.textContent = "💌 DM bhejo";
      toast("❌ network error", "err");
    });
  });

  // ── BROADCAST ──
  el("bcSend").addEventListener("click", function(){
    var msg = el("bcMsg").value.trim();
    var lim = parseInt(el("bcLimit").value, 10) || 20;
    if (!msg) return toast("Message khaali hai", "err");
    if (!confirm("Sabko DM bhejna hai? (" + lim + " users tak)")) return;
    var btn = el("bcSend");
    btn.disabled = true;
    btn.textContent = "⏳ bhej rahe hain…";
    el("bcResult").textContent = "…";
    api("broadcast", { method: "POST", body: { message: msg, limit: lim } }).then(function(r){
      btn.disabled = false;
      btn.textContent = "📢 Broadcast";
      if (r.ok) {
        el("bcResult").textContent = "✅ Sent: " + r.sent + " · Failed: " + r.failed + " · Total: " + r.total;
        toast("Broadcast done: " + r.sent + " sent", "ok");
      } else toast("❌ " + (r.error || "fail"), "err");
    }).catch(function(){
      btn.disabled = false; btn.textContent = "📢 Broadcast";
      toast("❌ network error", "err");
    });
  });

  // ── USERS ──
  function loadUsers(){
    var q = el("uSearch").value.trim();
    var sort = el("uSort").value;
    var qs = "users?sort=" + encodeURIComponent(sort) + (q ? "&q=" + encodeURIComponent(q) : "");
    el("uList").innerHTML = '<div class="empty">load ho raha hai…</div>';
    api(qs).then(function(d){
      var us = d.users || [];
      el("uCount").textContent = us.length + " / " + (d.total || us.length) + " users";
      if (!us.length) {
        el("uList").innerHTML = '<div class="empty">Koi user nahi mila' + (q ? ' — "' + esc(q) + '"' : "") + '</div>';
        return;
      }
      el("uList").innerHTML = us.map(function(u){
        var initial = (u.name || u.id).slice(0, 1).toUpperCase();
        return '<div class="urow" data-uid="' + esc(u.id) + '">' +
          '<div class="av' + (u.web ? " web" : "") + '">' + esc(initial) + '</div>' +
          '<div class="uinfo"><b>' + esc(u.name || "anon") +
            (u.isBf ? '<span class="tag bf">💕 bf</span>' : "") +
            (u.web ? '<span class="tag web">web</span>' : "") +
          '</b><small>' + esc(u.id) + ' · ' + u.lastSeenAgo + '</small></div>' +
          '<div class="umerge"><span>Lv<b>' + u.level + '</b></span><span>❤️' + u.hearts + '</span><span>💬' + u.messages + '</span></div>' +
        '</div>';
      }).join("");
      el("uList").querySelectorAll(".urow").forEach(function(row){
        row.addEventListener("click", function(){ openUser(row.dataset.uid); });
      });
    }).catch(function(){ toast("Users load fail", "err"); });
  }

  el("uSearch").addEventListener("input", debounce(loadUsers, 300));
  el("uSort").addEventListener("change", loadUsers);

  function debounce(fn, ms){
    var t;
    return function(){ clearTimeout(t); t = setTimeout(fn, ms); };
  }

  // ── USER MODAL ──
  function openUser(uid){
    api("user/" + encodeURIComponent(uid)).then(function(d){
      var u = d.user;
      if (!u) return toast("User nahi mila", "err");
      CURUSER = uid;
      el("mAv").textContent = (u.name || uid).slice(0, 1).toUpperCase();
      el("mTitle").textContent = u.name || "anon";
      el("mId").textContent = uid;
      el("fName").value = u.name || "";
      el("fLevel").value = u.level || 1;
      el("fHearts").value = u.hearts || 0;
      el("fXp").value = u.xp || 0;
      el("fStreak").value = u.streak || 0;
      el("fOutfit").value = u.outfit || "hoodie";
      el("fFacts").value = (u.facts || []).join("\\n");
      el("fIsBf").checked = !!u.isBf;
      el("modal").classList.add("on");
    });
  }

  el("mClose").addEventListener("click", function(){ el("modal").classList.remove("on"); });
  el("modal").addEventListener("click", function(e){ if (e.target === el("modal")) el("modal").classList.remove("on"); });

  el("mSave").addEventListener("click", function(){
    if (!CURUSER) return;
    var body = {
      name: el("fName").value.trim() || null,
      level: parseInt(el("fLevel").value, 10),
      hearts: parseInt(el("fHearts").value, 10),
      xp: parseInt(el("fXp").value, 10),
      streak: parseInt(el("fStreak").value, 10),
      outfit: el("fOutfit").value.trim(),
      isBf: el("fIsBf").checked,
      facts: el("fFacts").value.split("\\n").map(function(s){ return s.trim(); }).filter(Boolean),
    };
    api("user/" + encodeURIComponent(CURUSER), { method: "POST", body: body }).then(function(r){
      if (r.ok) { toast("✅ Saved", "ok"); el("modal").classList.remove("on"); loadUsers(); }
      else toast("❌ " + (r.error || "fail"), "err");
    });
  });

  el("mDel").addEventListener("click", function(){
    if (!CURUSER) return;
    if (!confirm("Is user ko delete karna hai? (data + history permanent)")) return;
    api("user/" + encodeURIComponent(CURUSER), { method: "DELETE" }).then(function(r){
      if (r.ok) { toast("🗑️ Delete ho gaya", "ok"); el("modal").classList.remove("on"); loadUsers(); }
      else toast("❌ " + (r.error || "fail"), "err");
    });
  });

  // ── WEB SESSIONS ──
  function loadSessions(){
    api("websessions").then(function(d){
      var ss = d.sessions || [];
      el("wTotal").textContent = ss.length;
      el("wReal").textContent = ss.filter(function(s){ return s.real; }).length;
      el("wNsfw").textContent = ss.filter(function(s){ return s.nsfw; }).length;

      var host = el("sessList");
      if (!ss.length) { host.innerHTML = '<div class="empty">Abhi koi live web session nahi hai</div>'; return; }
      host.innerHTML = ss.map(function(s){
        return '<div class="srow" style="margin-bottom:6px">' +
          '<div style="flex:1;min-width:0"><b style="font-size:12.5px">' + esc(s.name || "anon") + '</b>' +
          '<div class="sid">' + esc(s.sid.slice(0, 10)) + '… · ' + s.messages + ' msgs · ' + s.lastSeenAgo + '</div></div>' +
          '<label class="sw" title="Real mode"><input type="checkbox" data-ws-real="' + esc(s.sid) + '"' + (s.real ? " checked" : "") + '><span class="sl"></span></label>' +
        '</div>';
      }).join("");
      // attach handlers
      host.querySelectorAll("[data-ws-real]").forEach(function(inp){
        inp.addEventListener("change", function(){
          api("websession", { method: "POST", body: { sid: inp.dataset.wsReal, real: inp.checked } })
            .then(function(r){
              if (r.ok) toast("✅ Real mode " + (inp.checked ? "ON" : "OFF"), "ok");
              else toast("❌ " + (r.error || "fail"), "err");
            });
        });
      });
    }).catch(function(){ toast("Sessions load fail", "err"); });
  }
  el("sessRefresh").addEventListener("click", loadSessions);

  // ══════════════════════════════════════════════
  //  📜 CHATS — transcripts viewer
  // ══════════════════════════════════════════════
  var CUR_CHAT = null;        // abhi khula sid
  var ALL_CONVS = [];

  function fmtTs(ts){
    if (!ts) return "—";
    var d = new Date(ts);
    var now = new Date();
    var sameDay = d.toDateString() === now.toDateString();
    var hm = String(d.getHours()).padStart(2,"0") + ":" + String(d.getMinutes()).padStart(2,"0");
    if (sameDay) return "aaj " + hm;
    var dm = String(d.getDate()).padStart(2,"0") + "/" + String(d.getMonth()+1).padStart(2,"0");
    return dm + " " + hm;
  }
  function fmtAgo(ts){
    if (!ts) return "—";
    var s = Math.floor((Date.now() - ts) / 1000);
    if (s < 60) return s + "s pehle";
    if (s < 3600) return Math.floor(s/60) + "m pehle";
    if (s < 86400) return Math.floor(s/3600) + "h pehle";
    return Math.floor(s/86400) + "d pehle";
  }
  function fmtBytes(b){
    if (!b) return "0 KB";
    if (b < 1024) return b + " B";
    if (b < 1048576) return (b/1024).toFixed(0) + " KB";
    return (b/1048576).toFixed(1) + " MB";
  }

  function loadChats(){
    api("chats").then(function(d){
      ALL_CONVS = d.conversations || [];
      var st = d.stats || {};

      el("txTotal").textContent = st.total != null ? st.total : "—";
      el("txConvs").textContent = (st.conversations || 0) + " chats";
      el("txToday").textContent = st.today != null ? st.today : "—";
      el("txPhotos").textContent = st.photos != null ? st.photos : "—";
      el("txSize").textContent = fmtBytes(st.storage || st.approxBytes || 0);

      renderConvList(ALL_CONVS);
    }).catch(function(){
      el("txList").innerHTML = '<div class="empty">Chats load fail — koi transcript abhi nahi</div>';
    });
  }

  function renderConvList(convs){
    var host = el("txList");
    if (!convs.length) {
      host.innerHTML = '<div class="empty">Abhi koi chat record nahi hua.<br>' +
        '<span style="font-size:11px">Website par baat karo, phir yahan dikhega.</span></div>';
      return;
    }
    host.innerHTML = convs.map(function(c){
      var badges = "";
      if (c.real) badges += '<span class="chatBadge real">🌷 Real</span>';
      if (c.nsfw) badges += '<span class="chatBadge nsfw">🔞 18+</span>';
      if (c.photos) badges += '<span class="chatBadge pic">📷 ' + c.photos + '</span>';
      return '<div class="chatItem' + (c.sid === CUR_CHAT ? " on" : "") + '" data-sid="' + esc(c.sid) + '">' +
        '<div class="ciTop">' +
          '<span class="ciSid">' + esc(c.sid.slice(0, 12)) + '…</span>' +
          badges +
        '</div>' +
        '<div class="ciPrev">' + esc(c.preview || "(photo bheji)") + '</div>' +
        '<div class="ciMeta">' +
          '<span>' + c.messages + ' msgs</span>' +
          '<span>' + c.userMsgs + ' user</span>' +
          '<span>' + fmtAgo(c.last) + '</span>' +
        '</div>' +
      '</div>';
    }).join("");

    host.querySelectorAll("[data-sid]").forEach(function(card){
      card.addEventListener("click", function(){ openChat(card.dataset.sid); });
    });
  }

  function openChat(sid){
    CUR_CHAT = sid;
    el("txList").querySelectorAll(".chatItem").forEach(function(c){
      c.classList.toggle("on", c.dataset.sid === sid);
    });
    el("txViewTitle").textContent = "load…";
    el("txBody").innerHTML = '<div class="chatEmpty">load ho raha hai…</div>';
    el("txExport").style.display = "";
    el("txDel").style.display = "";

    api("chats/session?sid=" + encodeURIComponent(sid)).then(function(d){
      var entries = d.entries || [];
      el("txViewTitle").textContent = sid.slice(0, 14) + "… · " + entries.length + " messages";

      if (!entries.length) {
        el("txBody").innerHTML = '<div class="chatEmpty">Ye chat khaali hai</div>';
        return;
      }

      el("txBody").innerHTML = entries.map(function(e){
        var me = e.role === "user";
        var badges = "";
        if (e.real) badges += '<span class="chatBadge real">🌷</span>';
        if (e.nsfw) badges += '<span class="chatBadge nsfw">🔞</span>';

        var txt = "";
        if (e.cmd) {
          txt = '<span class="cmdTag">/' + esc(e.cmd) + '</span>' + esc(e.text).replace(/^\\/\\w+\\s?/, "");
        } else {
          txt = esc(e.text) || "<i style='color:#6d5c7a'>(khaali)</i>";
        }

        var media = "";
        if (e.media && e.media.length) {
          media = e.media.map(function(m){
            if (/\\.(mp4|webm|mov)(\\?|$)/i.test(m)) {
              return '<video src="' + esc(m) + '" controls playsinline class="mimg"></video>';
            }
            return '<a href="' + esc(m) + '" target="_blank" rel="noopener">' +
                   '<img src="' + esc(m) + '" loading="lazy" class="mimg" alt=""></a>';
          }).join("");
        }

        var photo = e.photo ? '<span class="photoTag">📷 photo bheji: ' + esc(e.photo) + '</span>' : '';

        return '<div class="msg ' + (me ? "me" : "") + '">' +
          '<div class="av2">' + (me ? "👤" : "💕") + '</div>' +
          '<div class="body">' +
            '<div class="who">' + (me ? "User" : "Mechan") + ' · ' + fmtTs(e.ts) + '</div>' +
            '<div class="txt">' + txt + '</div>' +
            photo + media +
            '<div class="meta2">' + badges + '</div>' +
          '</div>' +
        '</div>';
      }).join("");

      var body = el("txBody");
      body.scrollTop = body.scrollHeight;
    }).catch(function(){
      el("txBody").innerHTML = '<div class="chatEmpty">Ye chat load nahi hui</div>';
      el("txViewTitle").textContent = "error";
    });
  }

  // search
  function doSearch(){
    var text = el("txSearch").value.trim();
    var role = el("txRole").value;
    var mode = el("txMode").value;

    if (!text && !role && !mode) { loadChats(); el("txResult").textContent = ""; return; }

    var qs = "chats/search?";
    if (text) qs += "text=" + encodeURIComponent(text) + "&";
    if (role) qs += "role=" + role + "&";
    if (mode === "real1") qs += "real=1&";
    if (mode === "real0") qs += "real=0&";
    if (mode === "nsfw1") qs += "nsfw=1&";

    api(qs).then(function(d){
      var entries = d.entries || [];
      el("txResult").textContent = entries.length
        ? entries.length + " messages mile" + (d.total && d.total !== entries.length ? " (aur bhi hain)" : "")
        : "kuch nahi mila";

      if (!entries.length) {
        el("txList").innerHTML = '<div class="empty">"' + esc(text) + '" ke liye kuch nahi mila</div>';
        return;
      }

      // results ko conversation cards ki tarah group karo
      var bySid = {};
      var order = [];
      entries.forEach(function(e){
        if (!bySid[e.sid]) {
          bySid[e.sid] = { sid: e.sid, messages: 0, userMsgs: 0, photos: 0, real: false, nsfw: false, preview: "", last: 0 };
          order.push(e.sid);
        }
        var c = bySid[e.sid];
        c.messages++;
        if (e.role === "user") { c.userMsgs++; if (!c.preview) c.preview = e.text.slice(0, 90); }
        if (e.photo) c.photos++;
        if (e.real) c.real = true;
        if (e.nsfw) c.nsfw = true;
        c.last = Math.max(c.last, e.ts);
      });
      renderConvList(order.map(function(s){ return bySid[s]; }));
    }).catch(function(){ toast("Search fail", "err"); });
  }

  el("txGo").addEventListener("click", doSearch);
  el("txSearch").addEventListener("keydown", function(e){
    if (e.key === "Enter") { e.preventDefault(); doSearch(); }
  });
  el("txClear").addEventListener("click", function(){
    el("txSearch").value = ""; el("txRole").value = ""; el("txMode").value = "";
    el("txResult").textContent = "";
    CUR_CHAT = null;
    el("txViewTitle").textContent = "← Ek chat chuno";
    el("txBody").innerHTML = '<div class="chatEmpty">Left se koi conversation chuno — poora chat yahan dikhega</div>';
    el("txExport").style.display = "none";
    el("txDel").style.display = "none";
    loadChats();
  });

  el("txExport").addEventListener("click", function(){
    if (!CUR_CHAT) return;
    window.open("/panel/api/chats/export?sid=" + encodeURIComponent(CUR_CHAT), "_blank");
  });

  el("txDel").addEventListener("click", function(){
    if (!CUR_CHAT) return;
    if (!confirm("Ye chat permanently delete kar denge? Wapas nahi aayegi.")) return;
    api("chats/delete", { method: "POST", body: { sid: CUR_CHAT } }).then(function(r){
      if (r.ok) {
        toast("🗑️ Chat delete hui (" + r.removed + " messages)", "ok");
        CUR_CHAT = null;
        el("txViewTitle").textContent = "← Ek chat chuno";
        el("txBody").innerHTML = '<div class="chatEmpty">Chat delete ho gayi</div>';
        el("txExport").style.display = "none";
        el("txDel").style.display = "none";
        loadChats();
      } else toast("❌ " + (r.error || "fail"), "err");
    });
  });

  // ── RUNTIME ──
  function loadRuntime(){
    api("runtime").then(function(d){
      RT = d.runtime || {};
      syncRTInputs();
    }).catch(function(){ toast("Runtime load fail", "err"); });
  }

  el("rtSave").addEventListener("click", function(){
    var patch = {};
    document.querySelectorAll('[data-rt]').forEach(function(inp){
      var k = inp.dataset.rt;
      if (inp.type === "checkbox") patch[k] = inp.checked;
      else if (inp.type === "number") {
        var v = inp.value.trim();
        patch[k] = v === "" ? null : Number(v);
      }
    });
    if (el("maintMsg")) patch.maintenanceMsg = el("maintMsg").value.trim();
    var btn = el("rtSave");
    btn.disabled = true;
    api("runtime", { method: "POST", body: patch }).then(function(r){
      btn.disabled = false;
      if (r.ok) { RT = r.runtime || RT; syncRTInputs(); toast("✅ Saved " + r.changed.length + " settings", "ok"); }
      else toast("❌ " + (r.errors || ["fail"]).join(", "), "err");
    }).catch(function(){ btn.disabled = false; toast("❌ network error", "err"); });
  });

  el("rtReload").addEventListener("click", loadRuntime);

  el("rtReset").addEventListener("click", function(){
    if (!confirm("Sab settings default par le jaane hain?")) return;
    api("runtime/reset", { method: "POST" }).then(function(r){
      if (r.ok) { RT = r.runtime || {}; syncRTInputs(); toast("↺ Defaults restore ho gaye", "ok"); }
      else toast("❌ fail", "err");
    });
  });

  // ── TOOLS ──
  function loadTools(){
    api("commands").then(function(d){
      var cs = d.commands || [];
      var cats = {};
      cs.forEach(function(c){ cats[c.category] = (cats[c.category] || 0) + 1; });
      var html = '<b>' + cs.length + '</b> commands registered<br><br>';
      Object.keys(cats).sort().forEach(function(k){
        html += "· " + esc(k) + " — <b>" + cats[k] + "</b><br>";
      });
      el("cmdStats").innerHTML = html || "koi command nahi";
    }).catch(function(){ el("cmdStats").textContent = "fail"; });

    var L = window.__LAST;
    if (L) {
      el("infoBox").innerHTML =
        "Node: <b>" + esc(L.node) + "</b><br>" +
        "Env: <b>" + esc(L.env) + "</b><br>" +
        "Data dir: <code>" + esc(L.dataDir) + "</code><br>" +
        "RAM: <b>" + L.mem.rss + " MB</b> / " + L.mem.limit + " MB<br>" +
        "Uptime: <b>" + esc(L.bot.uptime) + "</b>";
    }
  }

  el("exportBtn").addEventListener("click", function(){
    window.open("/panel/api/export", "_blank");
  });

  el("clearCache").addEventListener("click", function(){
    if (!confirm("Caches clear karni hain? Web sessions band ho jaayenge.")) return;
    api("clearcache", { method: "POST" }).then(function(r){
      toast(r.ok ? "🧹 Caches clear" : "❌ fail", r.ok ? "ok" : "err");
    });
  });

  // ── REFRESH ──
  el("refreshBtn").addEventListener("click", function(){
    loadStats();
    toast("↻ Refreshed");
  });

  // ── BOOT ──
  loadStats();
  setInterval(loadStats, 8000); // live dashboard

  // hash se tab
  if (location.hash) {
    var h = location.hash.slice(1);
    if (document.getElementById("tab-" + h)) showTab(h);
  }
})();
</script>
</body>
</html>`;
