# 🌐 Mechan Web Chat — Discord ka backup, same link par

**Date:** 2026-12-06
**Kyun banaya:** User ne bola — "Discord bahut cheezein block kar deta hai, iski ek website bana do jo usi Render link par chale, same baat kare, aur link me koi password na lage kyunki dost bhi dekhne hain."

---

## 🎯 Ek line mein

**Same Render link par ek chat website chalti hai.** Discord down ho, intents block hon,
token expire ho — **website phir bhi chalti rahegi.**

```
https://mechan.onrender.com/     ← ye hi link, ab chat UI hai
```

**Koi login nahi. Koi password nahi. Koi signup nahi.** Link kholo, baat karo. 👌

---

## 📐 Ye kaise kaam karta hai

```
┌─────────────────────────────────────────────┐
│         https://mechan.onrender.com/        │
│                                             │
│   📱 Phone / 🖥️ Laptop / 💻 Kisi ka bhi     │
│              ↓                              │
│   ┌───────────────────────────────────┐     │
│   │  Chat UI  (HTML/CSS/JS, 1 file)   │     │
│   │  • no frameworks, no CDN          │     │
│   │  • 14 KB total                    │     │
│   └───────────┬───────────────────────┘     │
│               │ fetch('/api/chat')          │
│               ▼                             │
│   ┌───────────────────────────────────┐     │
│   │  bot.js — SAME BRAIN              │     │
│   │  • P.buildSystemPrompt()          │     │
│   │  • store.users (Discord = shared) │     │
│   │  • M.sfwImage() / M.emotionGif()  │     │
│   │  • config.llmModelChain           │     │
│   └───────────────────────────────────┘     │
└─────────────────────────────────────────────┘
```

**Discord bot aur website dono ek hi Node process mein chalte hain.**
Same Render free tier. Koi extra service nahi. Koi extra paisa nahi.

---

## 🧠 Kya same hai, kya different

| Cheez | Discord bot | Web chat |
|---|---|---|
| Personality | `P.buildSystemPrompt` | **same** |
| Memory (`facts`, `level`, `hearts`) | `store.users` | **same** (shared namespace) |
| Image sources | `M.sfwImage` (9-source chain) | **same** |
| GIF / emotion | `M.emotionGif` | **same** |
| LLM model chain | `config.llmModelChain` | **same** |
| Photo fallback | `isPhotoRequest` | **same** |
| NSFW | guild/channel par depend | **❌ never** (public link) |
| History storage | `channelId:userId` | `web:<sessionId>` |

> 💡 **Memory shared hai.** Agar tumne Discord par Mechan ko apna naam bataya,
> website par bhi wo yaad rahega (aur ulta bhi). Ek hi `store.users` hai.

---

## 🔌 API endpoints

Sab `/api/*` — baaki **har path** chat page deta hai.
`/ping`, `/healthz`, `/mem`, `/kuch-bhi` → sab wahi chat page. (Purana rule intact.)

### `POST /api/chat`

```json
// request
{ "message": "ek photo bhejo", "sid": "optional-session-id" }

// response 200
{
  "sid": "4I6eNHsB4bg95Tp19tcnPo6v",
  "reply": "ye lo tumhare liye, sirf tumhare liye 🌸",
  "media": ["https://cdn.example.com/anime.jpg"]
}
```

| Field | Type | Note |
|---|---|---|
| `message` | string | 1–900 chars, khaali nahi |
| `sid` | string? | pehli baar nahi bhejo → server dega |
| `reply` | string | text, `[IMG:]`/`[GIF:]` tags already hataye hue |
| `media` | array\|null | image/GIF URLs (max 2) |

**Errors:**

| Code | Kab |
|---|---|
| `400` | message khaali / 900+ chars / invalid JSON |
| `429` | rate limit (per session 12/min, per IP 48/min) |
| `503` | saare LLM models fail |
| `500` | server error (crash nahi hota — catch hai) |

### `GET /api/history?sid=xxx`

```json
{ "messages": [
  { "role": "user", "content": "hi" },
  { "role": "assistant", "content": "Haan jaan~ 💕" }
]}
```

Page refresh par purani baat-cheet wapas milti hai. `sid` invalid/missing → `{ "messages": [] }`.

### `GET /api/health`

```json
{ "ok": true, "ready": false, "discord": "error", "uptime": 2 }
```

`ready: false` + `discord: "error"` ka matlab: **Discord nahi juda, par website chal rahi hai.**
Ye bilkul valid state hai. Dot grey/red dikhega, chat phir bhi kaam karegi.

### `POST /api/reset`

Naya session. Koi body nahi chahiye. `{ "ok": true }`.

---

## 🛡️ Rate limiting (free tier bachao)

Do layer:

| Layer | Limit | Kyun |
|---|---|---|
| **Session** | 12 msg / min | ek bande ka spam |
| **IP** | 48 msg / min | session bypass rokne ke liye |

> ⚠️ **Sirf session limit kaafi nahi thi.** Test mein pakda: `sid` na bhejo →
> naya session → naya bucket → **limit bypass**. Isliye IP bhi track karte hain.
>
> IP `cf-connecting-ip` → `x-forwarded-for` → `x-real-ip` → socket se aata hai.
> **Header spoof nahi hota** — Render/Cloudflare khud set karte hain, client nahi.

IP limit 4× hai kyunki ek ghar/college/hostel se kai log aa sakte hain.

Config:
```
WEBCHAT_RATE_LIMIT=12          # per session
WEBCHAT_IP_RATE_LIMIT=48       # per IP (default = 4x session)
WEBCHAT_ENABLED=true           # false → page 404 (band karne ke liye)
```

---

## 🚨 SABSE IMPORTANT: Discord fail hone par website zinda rehti hai

**Purana behaviour (bug):**
```js
// ❌ bot.js — login fail hone par process.exit(1)
console.error("Login 3 baar fail — process exit");
process.exit(1);
```
Render restart karta → phir login fail → phir exit... **loop**.
Website **kabhi nahi chalti**.

**Naya behaviour:**
```js
// ✅ Process ZINDA rehta hai
console.error("Login 3 baar fail — Discord nahi juda.");
console.error("🌐 Website phir bhi chal rahi hai — browser se baat karo.");
markState("error", { message: msg, webOnly: true });
// 10 min baad apne aap dobara try
setTimeout(() => { conn.loginRetries = 0; tryLogin(); }, 10 * 60 * 1000);
```

| Scenario | Pehle | Ab |
|---|---|---|
| Token galat | bot exit, website dead | **website chalti hai**, 10 min baad retry |
| Intents disallowed | bot exit, website dead | **website chalti hai** |
| Discord API down | bot exit, website dead | **website chalti hai** |
| Token expire | bot exit, website dead | **website chalti hai** |
| LLM fail | — | `503` + friendly message ("thodi busy hoon") |

**Ye hi user ka main point tha.** Discord block kare to website backup hai.

---

## 📱 UI features

| Feature | Detail |
|---|---|
| **No login** | `localStorage.sid` — browser khud manage karta hai |
| **Welcome screen** | "Koi login nahi, koi password nahi. Seedha baat karo" |
| **Suggestion chips** | 👋 Hi · 💭 Kya kar rahi ho? · 📸 Photo bhejo · 🧠 Mera naam yaad? · 💖 I love you |
| **Typing dots** | 3-dot animation jab Mechan soch rahi ho |
| **Image lightbox** | click → fullscreen, click/Esc → band |
| **Video support** | mp4/webm inline player (muted, loop) |
| **History restore** | page refresh par purani baat wapas |
| **Reset button** | ↻ header mein — nayi baat shuru |
| **Online dot** | 45s health ping — green/red |
| **Toast errors** | 429/503/network — friendly message |
| **Markdown-lite** | `**bold**`, `*italic*`, `` `code` `` |
| **Mobile-first** | `100dvh`, safe-area-inset, 42px tap targets |
| **Dark theme** | same pink/purple gradient as bot |
| **No CDN** | zero external requests — fast + no tracking |

**Size:** 14 KB HTML+CSS+JS in one server-rendered string. No build step. No frameworks.

---

## 🧪 Tests (jo chale)

### e2e HTTP tests — `tests/webchat-e2e.js`
```
GET /                    200, html, title, composer, send btn, chips,
                         no password field, no CDN
GET /ping                200, same chat page
GET /api/health          200, ok:true, uptime number
POST /api/chat "hi"      200, sid, reply, tags stripped
POST /api/chat photo     200, media array with URL
GET /api/history         200, user+assistant present
empty message            400
broken JSON              400 (no crash)
1000-char message        400
60 rapid requests        429
GET /favicon.ico         204
server still alive       ✅
```

### media path tests — stubbed sources
```
photo → media[] non-empty, valid https URL
reply text se [IMG:] hati
GIF tag → media resolve
history 4+ messages persist
```

### UI structure tests
```
page() returns valid HTML
client <script> parses via vm.Script   ← yahi bug ek baar panel toda tha
14 KB, no external URLs
```

---

## 🐛 Bugs jo is feature ke saath mile aur fix hue

### 1. `L is not defined` — `/api/health` crash
`L` (`liveStatus()`) `startHealthServer()` ke andar scoped tha.
Mera route usko bahar se use kar raha tha → **unhandledRejection**.
**Fix:** route ke andar `const ls = liveStatus();` direct call.

### 2. Rate limit bypass
`sid` na bhejo → naya session → naya bucket → unlimited messages.
**Fix:** IP-based limit layer add ki (socket/proxy header se, spoof-proof).

### 3. Discord fail = website dead
`process.exit(1)` par website bhi mar jaati thi.
**Fix:** exit hataya, sirf log + `webOnly` state + 10-min retry.

---

## 🔄 Kaise revert kare (agar chahiye)

1. `bot.js` se `const W = require("./lib/webchat");` hatao
2. `webChat` / `webHistoryEndpoint` / `jsonReply` / `readJsonBody` / `clientIp` functions hatao
3. HTTP server ke routes `/api/*` hatao, `res.end(W.page())` → purana simple page
4. `lib/webchat.js` delete karo
5. `render.yaml` se `WEBCHAT_*` hataye

Purana simple page (`Mechan 💕` + ✅ online) wapas mil jaayega.

---

## 💡 Aage kya ho sakta hai

- **Discord login (OAuth2)** — "Discord se jao" button, same profile. *Abhi nahi* — user ne password-free manga tha; OAuth bhi login screen hai. Optional rakhna ho to env flag.
- **Friend / group chat** — link `?room=abc` se shared room.
- **Voice** — WebRTC (bahut heavy, free tier par mushkil).
- **PWA** — installable app icon. Chhota kaam, bada fayda.

---

## 📌 TL;DR

```
https://mechan.onrender.com/     ← kholo, baat karo
```

- Nahi: login, password, signup, OAuth, cookie consent
- Haan: same Mechan, same memory, same photos, same pyaar 💕
- Discord fail? **Website zinda.**
