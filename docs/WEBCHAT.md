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

## ⌘ Saare 171 commands website par

**Sab kuch chalega** — jo Discord mein hai, wahi website par. **Koi duplicate
code nahi.**

### Kaise (bina code duplicate kiye)

Commands `interaction` object par likhe hain (`interaction.options.getString`,
`interaction.reply`...). Unhe dobara likhna = 40,000 lines duplicate.

**Solution:** `lib/webcommands.js` — ek **shim** jo Discord interaction ki
naqal karta hai. `handleCommand()` ko lagta hai asli interaction hai, par
saara output JSON mein convert ho jaata hai.

```js
// bot.js
const interaction = WC.makeInteraction({ commandName, options, user, isNsfw });
await handleCommand(interaction);   // ← wahi function jo Discord chalata hai
const out = interaction._snapshot(); // → { content, embeds, components, files }
```

> 💡 **Fayda:** naya command Discord mein add karo → website par **apne aap**
> aa jaata hai. Zero maintenance. Koi drift nahi.

### Categories (auto)

| Category | Count |
|---|---|
| 💬 Chat | 6 |
| 🌸 Images | 6 |
| 🎲 Actions (hug, pat, kiss…) | 78 |
| 🎲 Games | 23 |
| 💬 Fun | 10 |
| 💞 Social | 9 |
| 💞 Relationship | 5 |
| 🔧 Tools | 9 |
| 🔞 NSFW | 2 |
| ❤️ Economy | 7 |
| 🎨 AI Photo | 2 |
| 🛠 Utility | 13 |
| 🛠 Debug | 1 |

### UI

**Header ka ☰** button → command drawer:

```
🔍 [command dhoondho...]

[Sab (171)] [🎲 Actions (78)] [🎲 Games (23)] [💬 Fun (10)] [💞 Social (9)] [🔧 Tools (9)] ...

🎲 ACTIONS
  /hug           Mechan ko Hug karo 🤗
  /pat           Mechan ko Pat karo 🫳
  ...

💰 ECONOMY
  /daily         Daily reward lo 🗓️
  /balance       Apna balance dekho 💰
```

**Options wale commands** par click → **form modal** khulta hai:

```
/waifu
Kya chahiye?

Kya chahiye? *          ← dropdown (choices)
[🌸 Cute pic (SFW)    ▾]

            [Cancel]  [Chalao ▶]
```

**Type `"/"`** karo composer mein → drawer khul jaata hai (Discord jaisa).

### API

**`GET /api/commands`**

```json
{
  "commands": [
    {
      "name": "waifu",
      "description": "Random waifu pic ✅",
      "category": "🌸 Images",
      "options": [
        {
          "name": "type",
          "description": "Kya chahiye?",
          "type": 3,
          "required": true,
          "choices": [
            { "name": "🌸 Cute pic (SFW)", "value": "sfw_pic" },
            { "name": "🐱 Neko (SFW)", "value": "neko" }
          ]
        }
      ]
    }
  ],
  "nsfwAllowed": true
}
```

**`POST /api/command`**

```json
// request
{ "command": "8ball", "options": { "question": "kya main lucky hoon?" }, "sid": "...", "nsfw": false }

// response
{
  "sid": "...",
  "content": "🎱 **kya main lucky hoon?**\n\n> Stars bhi haan keh rahe hain ✨",
  "embeds": [],
  "components": [],
  "files": [],
  "followUps": []
}
```

| Field | Type | Note |
|---|---|---|
| `content` | string | text reply |
| `embeds` | array | title/description/fields/color/image/footer |
| `files` | array | image/GIF URLs |
| `components` | array | button rows (URL buttons clickable, customId disabled) |
| `followUps` | array | extra messages |

**Errors:** `400` (command khaali) · `404` (command exist nahi) · `429` (rate limit) · `500` (crash)

---

## ⚡ Rate limits (naye defaults)

| Bucket | Per session | Per IP | Env var |
|---|---|---|---|
| **Chat** | 30/min | 120/min | `WEBCHAT_RATE_LIMIT` / `WEBCHAT_IP_RATE_LIMIT` |
| **Commands** | 150/min | 500/min | `WEBCHAT_CMD_RATE_LIMIT` / `WEBCHAT_CMD_IP_RATE_LIMIT` |

**Kyun alag buckets:** pehle dono ek hi bucket use karte the. Command
drawer se 30 commands browse karo → chat bhi block. Aur dost log same
WiFi se aayenge to IP limit (120) turant hit hoti thi.

Commands LLM call nahi karte (mostly static replies / cached booru) —
isliye inka limit dheela hai. Chat LLM call karta hai — isliye tight.

---

## 🖼️ Photo repeat bug — root cause

**User:** "agar mene photo manga to uspe hi atak jati he fir wo hi de ti he
and bhut chizo me ase hi atak rhi he kuch command shayd chal bhi nhi rhehe"

### Bug 1: Galat text pe photo check (SABSE BADA)

```js
// ❌ PEHLE — bot.js webResolveMedia()
async function webResolveMedia(text, nsfwMode) {
  let out = text;                    // out = MECHAN KA REPLY
  ...
  if (!imgs.length && isPhotoRequest(out)) {   // ← GALAT!
    media.push(await M.sfwImage("anime"));
  }
}
```

`out` = Mechan ka apna reply. Agar wo kabhi "photo" bol de
("photo bhej di!"), to **har agle message par image attach** ho jaati hai.
User ko lagta hai "atak gayi, wahi de rahi hai".

```js
// ✅ AB — user ka asli message check hota hai
async function webResolveMedia(text, nsfwMode, userText = "") {
  if (!imgs.length && isPhotoRequest(userText || out)) { ... }
}
// call site:
webResolveMedia(reply, nsfwMode, msg);
```

Discord path pehle se sahi tha (`isPhotoRequest(userText)`) — sirf web
path mein bug tha.

### Bug 2: dedupe ka pool exhaust

```js
// ❌ PEHLE
const MAX_RECENT = 250;
// nekos.best = 20 URLs/call → ~12 calls ke baad poora pool "recent"
// → source DEAD → niche wale chhote sources → SAME IMAGE
```

```js
// ✅ AB
const MAX_RECENT = 1200;    // ~60 calls ka buffer

// + dedupe ab null nahi deti — last url de deti hai
if (lastUrl) { remember(lastUrl); return lastUrl; }
```

### Bug 3: isPhotoRequest bahut aggressive

```js
// ❌ PEHLE — "kuch bhejo" bhi photo request thi!
if (/\b(kuch bhej|kuch dikhao)\b/i.test(t)) return true;
```

```js
// ✅ AB
// 1) Negation check pehle — "photo mat bhejo" = FALSE
// 2) Saaf photo words = TRUE
// 3) Ambiguous "kuch bhejo" = FALSE (normal baat)
```

| Input | Pehle | Ab |
|---|---|---|
| "photo bhejo" | ✅ image | ✅ image |
| "photo mat bhejo" | ❌ image aati thi | ✅ **koi image nahi** |
| "kuch bhejo" | ❌ image aati thi | ✅ normal baat |
| "tum kaise ho" | ✅ sahi | ✅ sahi |

### Bug 4: Rate limit 12/min (commands "nahi chal rahe")

```js
// ❌ PEHLE
const RATE_LIMIT = 12;   // 3-4 commands browse karo → 429
```

```js
// ✅ AB
const RATE_LIMIT = 30;   // dost ke liye kaafi, spam ke liye nahi
```

### Bug 5: Ghost sessions (memory leak)

```js
// ❌ PEHLE — bina sid aaye har request NAYA session
if (!sess) { sid = W.createSession(null); }
// → sessions Map bharta hai → Render 512MB crash risk
```

```js
// ✅ AB — IP se purana session reuse (10 min)
const cached = W.ipSession(ip);
if (cached) { sid = cached; }
else { sid = W.createSession(null); W.setIpSession(ip, sid); }
```

Test: 15 requests bina sid → **pehle 15 sessions**, ab **1 session**.

### Bug 6: UI "offline" dikhata tha 429 par

```js
// ❌ PEHLE
if (!r.ok) { toast(...); setOnline(false); }   // 429 = rate limit, offline nahi!
```

```js
// ✅ AB — 429 par online hi raho + retry button
if (r.status === 429) {
  addMsg("her", eb.error);
  addRetry(text);           // 🔄 Phir se try karo
} else { setOnline(false); }
```

### Verify

```
tests/photo-request.js         18/18  isPhotoRequest cases
tests/webchat-photo-repeat.js   6/6   photo 5x alag, negation, /img 3x
All 171 commands:              171/171 PASS
```

---

## 🧠 "Baat nahi samajhti" + topic bhatakna — fix

**User:** "ye hamari baat nhi smj ta and ak ye khi ki bAt khi le jata he"

### Problem 1: Context kam tha

```js
// ❌ PEHLE
const WEB_HIST_MAX = 16;     // sirf 8 exchanges
while (hist.length > 20) ... // Discord: 10 exchanges
```

8 messages pehle ki baat **bhool** jaati thi. Ab:

```js
const WEB_HIST_MAX = 30;   // 15 exchanges
while (hist.length > 30)   // Discord bhi 30
```

### Problem 2: Prompt mein anti-drift rules nahi the

Prompt sirf "short replies, cute emojis" bolta tha — kaise baat karni
hai, us par kuch nahi. LLM apni marzi se topic badal deti thi.

**Ab naye rules:**

```
🧠 SAMAJHNE KE RULES:
- USER KI EXACT BAAT SAMJHO. Jo usne LITERALLY likha, usi ka jawab do.
- Agar user kuch SPECIFIC pooch raha hai (khana, padhai, kaam, mood),
  to USI cheez ka jawab do — apni mann ki baat MAT likho.
- Chat history dhyaan se padho. Pichhle messages ka reference lo.
- Confuse ho to SAWAAL poochho — "kya matlab? samajh nahi aaya 🥺"
- User ka message chhota hai ("haan", "ok") to aage badhao.

🎯 TOPIC PAR RAHO:
- User ne jo topic chheda hai, USI par raho.
- BURA: User: "aaj khana nahi khaya" →
        Tum: "arre maine aaj pizza khaya, phir main so gayi, sapna aaya..."
        (topic bhatak gaya ❌)
- ACHA: User: "aaj khana nahi khaya" →
        Tum: "pagal hai kya 😾 abhi kuch kha, main dekh rahi hoon"
        (same topic ✅)
- Ek reply mein EK hi cheez par focus — 3-4 alag baatein MAT likho.
- User ne sawaal poochha to PEHLE uska jawab, phir apni baat.
```

---

## 🎬 "Har baat par GIF" — fix

**User:** "web me ye har bAAT ke sath gif de rhi he"

### 3 jagah problem thi

**1. Prompt "har 2-3 messages par GIF" bolta tha**

```js
// ❌ PEHLE — config.js
"Har 2-3 messages par kam se kam ek GIF aana chahiye.
 Cooldown bot khud handle karta hai, tum bas tag lagao."
```

LLM literally har 2-3 messages par `[GIF:]` tag laga deti thi.

```js
// ✅ AB
"GIF sirf tab lagao jab emotion SAAF ho — ro raha hai, bohot khush
 hai, gussa hai, pyaar ka izhaar. NORMAL baat-cheet par GIF MAT lagao.
 Har message par GIF lagana = spam. User irritate hota hai.
 Pehle 5-6 messages mein EK bhi GIF mat lagao."
```

**2. Web par cooldown hi nahi tha**

```js
// ❌ PEHLE — webResolveMedia()
if (gifs.length) {          // har baar GIF
  gif = await M.sfwGif(...);
  media.push(gif);
}
```

```js
// ✅ AB — 3 minute cooldown (Discord jaisa)
const lastGif = webGifCooldown.get(sid) || 0;
const ok = userWantsGif || now - lastGif >= 3 * 60 * 1000;
if (ok) { ...; webGifCooldown.set(sid, now); }
```

**3. `detectEmotion` ka substring bug**

```js
// ❌ PEHLE
if (t.includes(kw)) { ... }
// "khana khaya" → "haya" match → SHY emotion → GIF!
```

```js
// ✅ AB — word boundary
const re = new RegExp("(^|[^a-z0-9])" + safe + "($|[^a-z0-9])", "i");
// "khaya" ab "haya" ko match nahi karta
```

### Verify

```
"haan theek hai"        → 0 GIF  ✅
"kya kar rahe ho"       → 0 GIF  ✅
"aaj school gaya tha"   → 0 GIF  ✅
"i love you"            → 1 GIF  ✅ (cooldown ke baad)
"miss you"              → 0 GIF  (cooldown active)
"ok"                    → 0 GIF  ✅
"khush hoon"            → 0 GIF  (cooldown active)

TOTAL: 1 GIF / 7 messages  (pehle 7/7)
```

---

## 💞 Rishta stages — Stranger se Wife tak

**User:** "jese jese level bhdega to jada wsi baat and suru me kuch wsi
nhi jese phele stranger bhi dost fir bestti fir girlfriend fir pure girl
friend fir wife"

### 5 stages

| Level | Stage | Vibe | Pet names | Touch |
|---|---|---|---|---|
| **1-2** | 🌸 **Stranger** | Formal, shy, chhoti replies | ❌ koi nahi | ❌ |
| **3-4** | 🤝 **Friend** | Masti, hasi, leg-pulling | "yaar" | ❌ |
| **5-7** | 💛 **Best Friend** | Secrets, late-night talks | "bestie" | ✅ |
| **8-11** | 💕 **Girlfriend** | Pyaar, possessive | "jaan", "babu" | ✅ |
| **12+** | 💍 **Wife** | Ghar, future, sukoon | "meri jaan", "mera sab kuch" | ✅ |

`/propose` accept → seedha **Girlfriend** (level ignore).

### Stranger vs Wife — prompt difference

```
STRANGER (Lv1):
- Tum dono abhi MILNAY-JULNAY wale nahi ho — naya insaan ho.
- "jaan"/"babu" MAT use karo abhi.
- Naam poochho, hobbies poochho — jaanna shuru karo.
- Photo maangne par: "abhi to hum naye hain na 🥺"

WIFE (Lv12):
- Ab tum uski WIFE ho 💍 — patni wala pyaar, comfort.
- Ghar ki baatein: "khana banaya? ghar aa rahe ho?"
- Future plans: "hum dono ka ghar", "budhapa saath".
- "Meri jaan", "mera sab kuch"
```

### XP curve (kitna time lagega)

```js
xpNeeded(level) = level * 45 + 30     // 12 XP per message
```

| Stage | Messages | Time (~1 msg/40s) |
|---|---|---|
| 🤝 Friend | ~17 | ~10 min |
| 💛 Best Friend | ~48 | ~30 min |
| 💕 Girlfriend | ~123 | ~1.5 ghanta |
| 💍 Wife | ~275 | ~3 ghante |

> Pehle curve `level*100` tha (8 XP) — wife tak **825 messages** (~9 ghante).
> Ab 275 — reasonable.

### Stage-up par kya hota hai

Rishta badla = bada moment. Alag golden card aata hai:

```
┌─────────────────────────────────────┐
│ 💕  Girlfriend                      │
│                                     │
│ Itna time saath bitaya... ab tum   │
│ sirf mere ho 💍 dheere-dheere dil  │
│ de diya tumhe 😳                    │
│                                     │
│ Ab "jaan" bulane lagungi~ 🥺💕      │
│                                     │
│ 💕 RISHTA BADAL GAYA                │
└─────────────────────────────────────┘
```

Header mein badge bhi update: `💕 Girlfriend Lv8`

### Bug jo fix hua

```js
// ❌ PEHLE — web chat par XP hi nahi milta tha
user.stats.messages += 1;
user.lastSeen = Date.now();
store.save();
// bas! level kabhi nahi badhta → stages dead

// ✅ AB (Discord jaisa)
grantHearts(user, 1);
const oldStage = P.stageFor(user);
const { leveled } = store.addXP(`${WEB_UID_PREFIX}${sid}`, 12);
const newStage = P.stageFor(user);
const stageMsg = leveled ? stageUpMsg(user, oldStage, newStage) : null;
```

### API

```
POST /api/chat → {
  sid, reply, media, nsfw,
  level, xp, hearts,
  stage, stageTitle, stageEmoji,
  stageUp: "..." | null        ← rishta badla to message
}

GET /api/history?sid=... → {
  messages,
  stage, stageTitle, stageEmoji,
  level, xp, hearts
}
```

---

## 🎤 Voice chat — AB HAI (website par)

**User:** "Kya hm asa feature daal skte he ki ye hmare se baat kar paye"

### Haan — aur ye kaam kar raha hai

```
TUM mic dabate ho 🎤
   ↓ browser SpeechRecognition (free, no key)
TUM: bologe — "kya kar rahi ho"
   ↓ wahi text /api/chat par jaata hai
MECHAN: reply karti hai
   ↓ /api/tts → Google TTS (free, no key) → mp3
TUM: sunte ho — "Haan jaan~ bas tumhara wait kar rahi thi"
```

**Bina:** `@discordjs/voice` · `ffmpeg` · paisa · API key

### Kaise use karo

| Cheez | Kaise |
|---|---|
| **Bolke bhejo** | 🎤 mic button dabao → bolo → apne aap bhejta hai + reply bolti hai |
| **Awaaz mode** | 🔊 header button ON → **har** reply bolegi |
| **Ek reply bolo** | har message ke neeche **🔊 bolo** button |
| **Band karo** | 🔊 dobara dabao, ya bolte waqt 🔊 bolo par click |

### Technical

| Part | Tech | Cost |
|---|---|---|
| **Sunna (STT)** | Browser `SpeechRecognition` / `webkitSpeechRecognition` | **free** |
| **Bolna (TTS)** | `/api/tts` → Google Translate TTS | **free** |
| **Bhejna** | wahi `/api/chat` pipeline | free (Groq) |

```js
// browser — bolne se text
var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
sr.lang = "hi-IN";        // Hindi / Hinglish
sr.interimResults = true; // live dikhta hai "🎤 sun rahi hoon..."
```

```js
// server — text se awaaz
// POST /api/tts {text, lang, sid} → audio/mpeg
const file = await V.googleTTS(text, lang);
res.writeHead(200, { "Content-Type": "audio/mpeg" });
res.end(fs.readFileSync(file));
```

### Browser support

| Browser | Mic (STT) | TTS (sunna) |
|---|---|---|
| **Chrome (Android/PC)** | ✅ | ✅ |
| **Edge** | ✅ | ✅ |
| **Safari (iOS 14.5+)** | ✅ | ✅ |
| **Firefox** | ❌ mic button chhup jaata hai | ✅ |

Firefox par mic button **apne aap gayab** ho jaata hai (`micOk()` check) —
TTS phir bhi kaam karta hai.

### Rate limit

`/api/tts` **commands bucket** use karta hai (150/min per session).
TTS ek external call hai, isliye chat se alag rakha hai.

### Purani limitation (Discord)

| Cheez | Discord par |
|---|---|
| Voice note **sunna** | ✅ `V.whisperTranscribe()` |
| Awaaz mein reply | ✅ `V.googleTTS()` (15% chance) |
| **Voice channel join** | ❌ nahi (ffmpeg chahiye) |
| **Live mic** | ❌ nahi |

Website par voice chat **hai**. Discord par voice **note** hai, voice **channel** nahi.

---



**Sawaal:** "kya ye voice chat kar sakti he kya mere sath?"

### Seedha jawab

| Cheez | Hai? | Detail |
|---|---|---|
| **Voice chat (mic se baat)** | ❌ **NAHI** | Discord voice channel join nahi karti |
| **Voice message sunna** | ✅ **HAAN** | Voice note bhejo → Whisper se transcribe |
| **Awaaz mein reply** | ✅ **HAAN** | Google TTS (Hindi/Hinglish) |
| **Phone call jaisa live** | ❌ **NAHI** | Real-time audio stream nahi |

### To phir kya hota hai

```
TUM: 🎤 (voice note bhejo) "Mechan, kaisi ho?"
            ↓
     Groq Whisper (free) transcribe karta hai
            ↓
TUM: dekhte ho — 🎤 sun liya: "Mechan, kaisi ho?"
            ↓
     LLM reply karti hai
            ↓
     15% chance: 🎤 *Mechan ki awaaz mein~* (mp3)
```

### Discord par

| Feature | Command/Trigger | Kaam karta hai? |
|---|---|---|
| Voice note **sunna** | koi bhi `.ogg`/`.mp3`/`.wav` bhejo | ✅ `V.whisperTranscribe()` |
| Voice **reply** | apne aap (15% chance) | ✅ `V.googleTTS()` |
| Voice reply **off** | `/voice enabled:false` | ✅ |
| Voice channel **join** | — | ❌ **nahi hai** |
| Live **mic baat** | — | ❌ **nahi hai** |

### Website par

| Feature | Status |
|---|---|
| Voice note bhejna | ❌ **nahi** (text only) |
| Voice reply sunna | ❌ **nahi** |
| Voice chat | ❌ **nahi** |

**Kyun:** Browser mic + streaming audio + Render 512MB free tier =
bahut bhaari. Aur `@discordjs/voice` dependency nahi hai.

### Agar voice chat chahiye to

Ye 3 cheezein chahiye hongi (sab free tier se bahar):

1. `@discordjs/voice` + `ffmpeg` → Discord voice join
2. **Live STT** streaming (Whisper batch hai, real-time nahi)
3. Hamesha-on server (Render free 30 min baad sota hai)

**Isliye abhi voice NOTE + voice REPLY hai, voice CHAT nahi.**

### Config

```bash
VOICE_ENABLED=true          # master switch
VOICE_REPLY_CHANCE=0.15     # 15% replies voice mein
TTS_LANG=hi                 # hi = Hindi/Hinglish, en = English
WHISPER_MODEL=whisper-large-v3-turbo
```

---

## 🚫 Discord-specific options web par nahi

**Problem:** `hug`, `ship`, `profile` jaise commands Discord ka **USER**
option maangte hain (type 6). Website par koi Discord account nahi hai —
"User ID daalo" bekaar hai.

### Fix

```js
// bot.js — webCommandList()
const WEB_DROP_TYPES = new Set([6, 7, 8, 11]);
// 6=USER  7=CHANNEL  8=ROLE  11=ATTACHMENT
```

Ye types **web API se hi filter** ho jaate hain. Discord par wahi commands
bina kisi badlaav ke chalte hain.

| Type | Discord par | Web par |
|---|---|---|
| 6 USER | banda choose karo | **hataya** |
| 7 CHANNEL | channel choose karo | **hataya** |
| 8 ROLE | role choose karo | **hataya** |
| 11 ATTACHMENT | file upload | **hataya** |
| 3 STRING | text | ✅ text |
| 4 INTEGER | number | ✅ number |
| 5 BOOLEAN | true/false | ✅ dropdown |
| 10 NUMBER | number | ✅ number |

### Isse kya hua

| Command | Pehle | Ab |
|---|---|---|
| `/hug` | "user choose karo" | ✅ **seedha chalta hai** — "Mechan ne hug kiya!" |
| `/pat` (32 actions) | user option | ✅ seedha |
| `/profile` | user option | ✅ apna profile |
| `/ship` | 2 users choose | ✅ **naam type karo** |

### Kadwa bug (jo test ne pakda)

Pehli koshish mein **32 action commands gayab ho gaye** (106 → 73).

```js
// ❌ Pehla logic — galat
if (hadDropped && !opts.length) continue;
// "user" option optional tha, hataane par koi option nahi bacha
// → command skip ho gaya. Par hug/pat bina target ke bhi kaam karte hain!
```

```js
// ✅ Sahi logic — sirf tab skip karo jab
//    REQUIRED Discord-specific option tha
const hadRequiredDropped = srcOpts.some(o => DROP.has(o.type) && o.required);
if (hadRequiredDropped && !hasFallback && !hasNonDropOpts) continue;
```

### `/ship` — special case

Discord par 2 users choose karte ho. Web par **naam likhte ho**:

```js
// bot.js — WEB_TEXT_FALLBACK
const WEB_TEXT_FALLBACK = {
  ship: [
    { name: "naam1", description: "Pehla banda ka naam", type: 3, required: true },
    { name: "naam2", description: "Doosra banda (khaali = tum)", type: 3, required: false },
  ],
};
```

```js
// handler — dono formats chalte hain
const g1 = interaction.options.getUser?.("user1");       // Discord
const s1 = interaction.options.getString?.("naam1");     // Web
const n1 = g1?.username || s1 || null;
```

```
Web:     /ship naam1:Rahul naam2:Priya
         💞 **Rahul** × **Priya**  — **50%** compatible 💗
```

### Verify (test jo har merge par chalta hai)

```
tests/webchat-no-user-options.js    15/15 PASS
  171 commands · 0 USER · 0 CHANNEL · 0 ROLE · 0 ATTACHMENT
  0 "ID"/discord wording · 20 valid option-commands
  12 actions chale · /ship text · page clean

tests/webchat-option-sweep.js      audit (manual)
  har command ke har option ka type + description check
```

---

---

## 🛍️ Shop v2 + 55 naye commands (Dec 2026)

### Shop — 5 se 36 items

Pehle sirf 5 outfits the. Ab **36 items, 3 categories**:

| Type | Count | Range | Kya karta hai |
|---|---|---|---|
| 👗 **Outfit** | 15 | 100–650 ❤️ | Kharido → Mechan pehanti hai (`/outfit` se change) |
| 🎁 **Gift** | 14 | 20–800 ❤️ | Kharido → Mechan ko do → **hearts + XP wapas** |
| 🍙 **Food** | 7 | 15–60 ❤️ | Khilao → chhoti boost + reaction |

**Outfits (15):** maid 100 · school 150 · kimono 200 · bunny 250 · dress 300 ·
nurse 320 · idol 350 · catgirl 380 · witch 400 · santa 420 · yukata 450 ·
gym 480 · china 500 · angel 600 · devil 650

**Gifts (14):** flower 20 · chocolate 30 · love_letter 40 · rose 50 · teddy 60 ·
perfume 80 · necklace 200 · photo_album 300 · star 350 · date_night 400 ·
ring 500 · moon 700 · crown 800 · wish 1000

**Food (7):** coffee 15 · icecream 20 · cake 25 · bubbletea 25 · ramen 30 ·
sushi 45 · bento 60

> 🎁 **Gift mechanic:** gift kharidne ke baad `/gift` se do — Mechan blush karti
> hai, hearts ka kuch part wapas milta hai, aur gift tumhare profile mein
> save hota hai (`user.gifts`, max 50).

`/shop` ab type-wise sections mein dikhta hai (Outfit / Gift / Food), har
section mein price + kya hota hai.

### Naye commands — 55

**🎲 Games (14 naye → total 23):**
`/dice` `/coinflip` `/slot` `/roulette` `/rps` `/mathquiz` `/scramble`
`/hangman` `/emojiquiz` `/wouldyou` `/neverhave` `/hottake` `/rate` `/guess`

- `/guess` do-step game hai: pehle bina number (game start), phir `number:` ke
  saath (guess). 100 ke andar, tries count hote hain, jeetne par +20 ❤️.
- `/mathquiz` mein 3 difficulty, 4 options, answer spoiler mein.
- `/rps` mein Mechan ka apna choice + emoji.

**💬 Fun (10 naye):**
`/compliment` `/cheer` `/inspire` `/joke` `/pun` `/fact` `/quote` `/story`
`/riddle` `/hugall`

Sab mein multiple hand-written Hinglish lines hain (random pick), koi LLM call
nahi — **free tier safe**.

**🔞 NSFW (2 naye):**
`/lewd` (12 types) `/lewdgif`

> Discord par sirf `#18plus` ya DM mein. Website par **18+ mode ON** hona
> chahiye (header ka 🔞 button). SFW mode mein ye commands politely block ho
> jaati hain — pehle web par ye galti se allowed thi (`isDMBased()` ki wajah
> se), **ab fix hai**.

**💞 Social (9 naye):**
`/promise` `/apologize` `/forgive` `/jealous` `/confess` `/brag` `/marry`
`/kissgoodnight` `/dateidea`

- `/marry` **stage-gated** hai — Girlfriend/Wife stage se pehle propose nahi
  hota (Level 12 = Wife).
- `/dateidea` 10 ideas deta hai (rooftop chaand se cafe tak).

**🔧 Tools (9 naye):**
`/reverse` `/count` `/password` `/uuid` `/random` `/choose` `/timestamp`
`/invite` `/say`

- `/password` 8–32 chars, symbols included.
- `/count` max 20 tak (spam se bachne ke liye).
- `/say` 500 chars tak trim.
- `/timestamp` IST + Unix epoch dono.

**➕ `/stage`** — abhi ka rishta embed mein (level, hearts, streak, agla stage).

**➕ `/gift`** — gift dene ka alag command (pehle sirf `/buy` tha).

### Actions 59 → 78

19 naye: `awoo` `wag2` `blush2` `snuggle` `hold` `lean` `forehead` `pillow`
`tease` `squeeze` `boop` `nuzzle` `siptea` `peek` `hide` `sleepy2` `shy2`
`pout2` `heart_hands`.

Sab GIF-backed hain (Nekos.best → SFW fallback).

### ⚠️ Discord ki 100 slash limit — action groups

Discord ek bot ko **max 100 top-level slash commands** deta hai. 78 actions +
93 aur commands = **171** — limit cross ho jaati.

**Solution:** actions ko **5 group commands** mein baant diya:

```
/affection  hug cuddle snuggle hold handhold lean forehead kiss ...  (17)
/playful    poke tickle tease boop pillow kabedon bite nom ...        (19)
/reaction   laugh clap thumbsup salute nod smile wink cry ...         (17)
/silly      slap bonk punch kick tableflip facepalm nope ...         (19)
/social     wave handshake highfive feed lurk celebrate              (6)
```

Discord par: `/affection hug` · **Website par: `/hug` seedha** (flat, jaisa
pehle tha). Web list builder groups ko expand kar deta hai, isliye website ke
171 buttons waise hi hain.

**Result:** Discord registration = **98 commands** (100 ke andar ✓), website =
**171 commands**.

### Naye tests

`tests/shop-and-new-commands.js` — **99 checks**:

- 171 web commands, sahi categories
- saare 14 games chale + edge cases (dice count, mathquiz 4 options, slot 3
  reels, rps invalid, guess two-step)
- 10 fun commands
- NSFW: SFW block + 18+ mode ON chala
- 9 social (marry level gate)
- 9 tools (reverse, count cap, password min/max, uuid v4 format, random swap,
  say 500 trim)
- `/stage` embed fields
- shop: 3 sections + 9 items present, buy/gift wallet check, outfit list
- action groups: 5 groups defined, web par flat
- Discord count ≤ 100

```
node tests/shop-and-new-commands.js
→ PASS: 99   FAIL: 0
```

### Jo bug mile aur fix hue

1. **`\n` literal** — heredoc se likhe handlers mein `\\n` double-escape ho gaya
   tha, isliye Discord/website par literal `\n` dikh raha tha. 74 jagah fix.
2. **Web par NSFW allowed tha** — `isAdultAllowed()` web channel ko DM samajh
   ke `true` return karta tha. Ab `web:` channel ke liye `channel.nsfw` (18+
   modal consent) check hota hai.
3. **Embed footer web par gayab** — `/help` ka footer object `{text}` tha,
   serializer string expect kar raha tha. Dono handle.
4. **Actions sab "Utility" category mein** — naye builders ke liye
   `CMD_CATEGORY` entries missing thi. 45+ entries add ki.
5. **Test counts purane** — 106 → 171, 20 → 34 options.
6. **discord.js stub** mein `addSubcommand` ke andar options support nahi tha —
   stub update kiya (asli v14 jaisa).

---

## 🌍 Real Mode — anime ↔ asli ladki (sirf website)

Header ka **🌍 button** dabao → Mechan anime se **asli 21 saal ki ladki** ban jaati hai.
Dobara dabao → wapas anime.

> ⚠️ **Sirf website ka feature.** Discord par ye button nahi hai aur kabhi
> nahi hoga — wahan Mechan anime hi rehti hai.

### Button

```
[🔊] [🌍] [🔞] [↻]
```

| State | Button | Avatar | Kya hota hai |
|---|---|---|---|
| **OFF** (default) | grey 🌍 | 💕 pink gradient | Anime Mechan — jaise pehle tha |
| **ON** | green 🌍 (`#4ade80`) | 🌷 warm gradient | Asli ladki — sab real |

State localStorage (`mechan_real`) + server session dono mein save hoti hai —
page refresh ya restart ke baad bhi bani rehti hai.

### ON karte hi kya badalta hai

**1. Persona — anime layer band**

System prompt ke **sabse upar** ek naya block lagta hai jo model ko saaf-saaf
bolta hai:

```
🚫 "anime", "waifu", "catgirl", "kitsune", "neko", "ears", "tail",
   "drawn", "illustration", "cartoon", "2D", "avatar", "AI", "bot" —
   ek baar bhi mat bolna
```

Uske badle real duniya ka detail deta hai:

- Raat ko phone pe leti hui, ek kaan pe earphone
- Chai ka cup, baal bandhe hue
- Cab mein traffic mein phansi
- Hostel room, sirf table lamp
- Tired hone pe aankhon ke neeche halke dark circles

> 💡 Personality (possessive, caring, clingy, jealous) **waisi hi rehti hai**.
> Sirf "duniya" badalti hai — anime se real.

**2. Look — real**

| Anime mode | Real mode |
|---|---|
| long pastel **pink** hair | pastel **pinkish-brown** (box dye) |
| big sparkling **amethyst** eyes | big **dark brown/hazel** eyes |
| 4'11", anime proportions | **5'4"**, normal build, thodi slim |
| neko ears + tail pop out | koi ears/tail nahi |
| "tail wag rahi hai" | normal human body language |

**3. Outfit ka matlab badal jaata hai**

Shop ke 20 outfits real mode mein "aaj kya pehni hai" ban jaate hain:

| Outfit key | Anime mode | Real mode |
|---|---|---|
| `hoodie` | cozy oversized pink hoodie | oversized beige hoodie (ghar ka comfort) |
| `school` | school uniform | simple kurti + jeans |
| `maid` | maid costume | light blue scrubs |
| `devil` | devil horns + dress | black slip dress (date night), |
| `wedding` | wedding dress | white saree |

`REAL_OUTFITS` — poori list `lib/personality.js` mein.

**4. Photos — AI-generated REAL**

```
Anime mode:  Nekos.best / Danbooru / Purrbot  →  anime art
Real mode:   Pollinations 'flux'              →  photorealistic photo
```

Koi anime source **bilkul** nahi chhoota — ek bhi CDN nahi. Prompt:
`21 year old Indian woman, pastel pinkish-brown wavy hair, dark brown eyes,
soft freckles, oversized beige hoodie, casual smartphone selfie, window light,
realistic photo, shot on smartphone...`

Har photo ka scene alag hota hai (`REAL_SELF_SCENES`):

| Tag | Scene |
|---|---|
| `selfie` | smartphone selfie, bedroom window light |
| `cute` | bed pe blanket ke saath, warm lamp |
| `neko` | kamre mein billi ke saath, afternoon light |
| `maid` | kitchen mein apron pehne |
| `uniform` | kurti mein, khidki ke paas chai |
| `any` | cozy bedroom, window light |

**5. NSFW bhi real**

18+ mode ON + real mode ON → **real** tasteful private photo. Koi hentai /
danbooru / rule34 / gelbooru source nahi. Prompt mein `adult woman`,
`realistic skin texture`, `tasteful` — par anime ka naam-o-nishan nahi.

**6. GIF band**

Real mode mein `[GIF:]` tags **ignore** ho jaate hain. Kyun? Saare GIFs anime
hain — real mode mein anime GIF aa jaaye to mix ho jaayega. User ne GIF maanga
ho to bhi real mode mein koi GIF nahi.

> Bolo to real mode ke liye GIF/VOICE alag bhi bana sakte hain — abhi simple
> rakha hai: real = sirf photo.

### API

| Endpoint | Body | Kaam |
|---|---|---|
| `POST /api/real` | `{sid, real: true/false}` | toggle + persist |
| `POST /api/chat` | `{message, sid, real, nsfw}` | real flag ke saath chat |
| `GET /api/history?sid=` | — | `real`, `nsfw` state wapas |

Response mein `real: true/false` bhi aata hai — client UI sync kar leta hai
(jaise `nsfw` karta hai).

### Kya NAHI badalta

- **Discord** — bilkul untouched. `handleCommand()`, `messageCreate`, persona
  sab waisa hi. Test bhi verify karta hai.
- **Levels / hearts / XP / rishta stages** — same
- **Commands** — saare 171 same
- **NSFW rules** — same (minors/real persons ka block hamesha)

### Tests

`tests/webchat-real-mode.js` — **69 checks**:

- UI: button, CSS, JS wiring, localStorage, avatar switch
- Persona: real block present, anime words blocked, look real, 19 outfits resolve
- Self-photo prompt: har category mein koi anime word nahi, realistic/photo detail
- Pollinations: `flux` model, **anime suffix bypass** (normal
  `pollinationsImage()` suffix lagata hai — `pollinationsRealImage()` nahi)
- API: toggle persist, history restore, invalid sid → 400
- E2E: real photo = pollinations url, **koi anime CDN nahi**; NSFW = real, koi
  hentai source nahi
- OFF: wapas anime source, pollinations nahi
- Real mode: GIF band
- Discord: `handleCommand` aur `messageCreate` untouched

```
node tests/webchat-real-mode.js
→ PASS: 69   FAIL: 0
```

### Preview

`docs/real-mode-preview.jpg` — real mode ka sample photo (Pollinations flux):
pinkish-brown wavy hair, brown eyes, freckles, beige hoodie, window light,
phone selfie. Bilkul anime nahi.

## 🔞 NSFW mode (website par)

User ne bola: *"NSFW waha use kar pau wo mana kar rhi he abhi"* — pehle website
par hard-coded SFW tha. **Ab allowed hai**, par **opt-in** ke saath.

### Kaise kaam karta hai

```
Header → 🔞 button → 18+ confirm modal → ON
```

```
⚠️ SIRF 18+ KE LIYE
Ye mode adult content dikhayega. Confirm karo ki tumhari age
18 ya zyada hai aur tum apni marzi se ye dekhna chahte ho.

        [Rehne do]  [Haan, 18+ hoon ✅]
```

Enable karne par:
- `localStorage.mechan_nsfw = "1"` — browser mein yaad rehta hai
- Har request mein `nsfw: true` jaata hai
- Server session mein bhi save hota hai
- 🔞 button **red** ho jaata hai

### Kya badalta hai

| Cheez | SFW (default) | NSFW ON |
|---|---|---|
| System prompt | "cute refusal do" | "18+ allowed, refuse mat karo" |
| `[IMG:nsfw_pic]` | blocked | 14-source NSFW chain |
| `[IMG:boobs]` | blocked | full chain |
| `[GIF:...]` | SFW gifs | NSFW gifs bhi |
| `/waifu` NSFW choices | "sources busy" | asli image |

### Band kaise kare

```
WEBCHAT_NSFW=false
```

Isse 🔞 button **gayab** ho jaata hai aur API `nsfwAllowed: false` bhejti hai.

> ⚠️ **Default ON hai** (`WEBCHAT_NSFW !== "false"`). User ne explicitly
> maanga. Chahiye to env se band karo.

---

---

---

## 🎨 Anime ↔ Real — ab poora alag (Dec 2026 fix)

Pehle problem thi: **real mode mein bhi anime aa raha tha**, aur buttons
mix ho rahe the. Ab dono alag-alag hain — koi leak nahi.

### Kya galat tha

| Problem | Kyun |
|---|---|
| `/hug`, `/kiss`, `/pat` + 75 aur actions real mode mein **anime GIF** de rahe the | action handler seedha `M.fetchNekosBest()` call karta tha, real flag dekhta hi nahi |
| `/img`, `/waifu`, `/neko`, `/act`, `/cuddleimg` real mode mein **anime** | same — koi real branch nahi |
| NSFW real prompt mein **hoodie** pehni hui thi | `REAL_SELF_LOOK` mein hoodie hardcoded tha, "intimate" ke saath contradiction → model confuse → SFW image |
| `[IMG:boobs]` jaisa tag real mode mein seedha prompt jaata tha | Pollinations explicit block karta hai → blank/fail |
| Header mein **5 buttons** ek row mein | mobile par squeeze, "mix" lagta tha |

### Fix 1 — ek hi gate (`_webReal`)

```js
// runWebCommand — sirf website par set hota hai
if (realMode) interaction._webReal = true;

// helper
function wantsReal(i) { return i && i._webReal === true; }

function realOrAnimeImage(interaction, category, nsfw) {
  if (wantsReal(interaction)) {
    const scene = NSFW_TAG_RE.test(category) ? realSceneForTag(category) : category;
    return GEN.pollinationsRealImage(P.realSelfPrompt(scene, nsfw), {model:"flux"}).url;
  }
  return null; // caller apna anime path chalaye
}
```

**Discord par `_webReal` kabhi set nahi hota** → Discord bilkul untouched.

### Fix 2 — saare image commands real-aware

| Command | Real mode |
|---|---|
| `/hug` `/kiss` `/pat` + 75 actions | **real photo** (soft actions → cute scene) |
| `/img` | real photo, `theme` ka scene |
| `/waifu` | real photo, `type` ka scene |
| `/neko` | real photo (billi ke saath) |
| `/act` | real photo — anime GIF bilkul nahi |
| `/cuddleimg` | real photo |
| `/gen` | style force `realistic` |

### Fix 3 — NSFW real prompts alag

Pehle: `...wearing an oversized beige hoodie... intimate private photo` ←
hoodie + intimate = model confused.

Ab do alag looks:

```js
// SFW
REAL_SELF_LOOK = "...wearing an oversized beige hoodie..."

// NSFW — alag look, alag scenes
REAL_NSFW_LOOK   = "...slim curvy figure, natural body, adult woman"
REAL_NSFW_SCENES = {
  selfie: "lying on bed, mirror selfie, warm fairy lights, intimate private moment",
  cute:   "in bed under white sheets, morning light, intimate private moment",
  ...
}
// + boudoir photography, tasteful sensual, soft warm lighting
```

Anime tags ka mapping — explicit tag seedha nahi jaata:

```js
function realSceneForTag(tag) {
  if (/boobs|pussy|anal|cum|blowjob|masturbation|hentai|ero|ahegao/.test(t)) return "selfie";
  if (/nsfw|nsfwneko|booru|yuri/.test(t)) return "cute";
  if (/neko/.test(t)) return "neko";
  return "selfie";
}
```

**Result:** `/waifu boobs` + real + 18+ → real boudoir photo (hoodie nahi,
explicit block nahi).

### Fix 4 — header redesign (buttons mix nahi honge)

**Pehle** — ek row, 5 buttons:
```
[💕 Mechan online] [🌙 Stranger Lv1] [🔊] [🌍] [🔞] [↻] [🎛️]
              ← mobile par sab squeeze ho jaate the
```

**Ab** — do rows, saaf:

```
┌──────────────────────────────────────────┐
│ 💕 Mechan              🌸 Anime          │  ← row 1: naam + mode badge
│    ● online                              │
├──────────────────────────────────────────┤
│ [🌙 Lv1] [🌸 Anime] [🔞 SFW] [🔊] [↻] [🎛️] │  ← row 2: scrollable
└──────────────────────────────────────────┘
```

- **Mode badge** (top-right) — ek nazar mein pata: `🌸 Anime` ya `🌷 Real`
- **Segmented buttons** — `🌸 Anime` / `🌷 Real` aur `🔞 SFW` / `🔥 18+`
- ON state par **gradient fill** (green = real, red/pink = 18+)
- Row 2 horizontally **scroll** hoti hai — chhoti screen par bhi kuch na toote
- 380px se chhoti screen par labels chhup jaate hain, sirf emoji

### Fix 5 — chat mein confirmation bubble

Button dabate hi chat mein ek chhota message aata hai — mix-up na ho:

> 🌷 **Real mode ON** — ab main asli hoon jaan. Koi anime nahi.
> Photo maango to real selfie milegi 💕

> 🔥 **18+ mode ON** — ab sab allowed hai jaan. Sensitive content aayega 😳

### Fix 6 — suggestions mode ke hisaab se

| Suggestion | Anime | Real |
|---|---|---|
| 👋 Hi | ✅ | ✅ |
| 💭 Kya kar rahi ho? | ✅ | ✅ |
| 📸 Photo bhejo | ✅ | ✅ |
| 🤳 Selfie | — | ✅ |
| 🧠 Mera naam yaad? | ✅ | ✅ |
| 💖 I love you | ✅ | ✅ |

### Final matrix

| | Anime mode | Real mode |
|---|---|---|
| **Persona** | anime waifu, ears/tail | asli ladki, anime ka zikr nahi |
| **Chat photo** | Nekos.best / Danbooru / Purrbot | Pollinations flux (real photo) |
| **`/hug` etc (78)** | anime action GIF | real photo |
| **`/img` `/waifu` `/neko`** | anime art | real photo |
| **`/act`** | anime GIF | real photo |
| **GIF tags** | allowed (cooldown) | **band** |
| **`/gen` style** | user choice | forced `realistic` |
| **NSFW photo** | hentai/booru sources | real boudoir |
| **Outfits** | costume (maid, bunny) | aaj ka kapda (hoodie, saree) |
| **Avatar** | 💕 pink gradient | 🌷 warm gradient |
| **Badge** | 🌸 Anime | 🌷 Real |

### Tests

`tests/webchat-real-mode.js` — **103 checks** (34 naye):

- 4 action commands (`/hug` `/kiss` `/pat` `/boop`) real photo + no anime CDN
- 5 image commands (`/img` `/waifu` `/neko` `/act` `/cuddleimg`) real photo
- `_webReal` flag + `wantsReal` + `realOrAnimeImage` helpers
- NSFW prompt: no hoodie, boudoir, adult, no anime words
- `realSceneForTag` + NSFW tag mapping
- Header: 2 rows, mode badge, `.seg`, no `.armed`
- Client JS parse + no `${` leak

```
node tests/webchat-real-mode.js
→ PASS: 103   FAIL: 0
```

Suite total: **650 checks, 0 fail.**

---

## 📷 Photo Upload — website + panel (Dec 2026)

**Kya tha:** user photo nahi bhej sakta tha. Panel se sirf URL daal ke
image bhej sakte the (khud ki photo nahi).

**Ab:** normal website par 📷 button, panel mein DM + channel ke liye
"Photo chuno" — dono jagah apne phone/PC se seedha photo.

### Website — 📷 button

Footer mein naya button:

```
[☰] [📷] [ Mechan se baat karo...        ] [🎤] [➤]
```

- **Photo + text** → dono jaate hain
- **Sirf photo** (text khaali) → Mechan khud dekhti hai aur comment karti hai
- **Ctrl+V paste** → clipboard se seedha attach
- Attach karte hi **preview strip** aata hai (thumbnail + size + ✕)

### Browser mein hi resize

Photo server par bhejne ki zaroorat nahi — browser khud chhota karta hai:

```js
PIC_MAX = 1080;                                  // max side
canvas.drawImage(img, 0, 0, cw, ch);             // resize
cv.toDataURL("image/jpeg", 0.85);                // compress
```

| | |
|---|---|
| 12MP iPhone photo | ~4MB → **~180KB** |
| Upload time | 5s → **0.3s** (4G par) |
| Server memory | bacha hua |

GIF ho to as-is jaata hai (animation bachi rahe).

### Mechan photo dekhti hai

`describeImage()` ab **buffer** bhi leta hai (pehle sirf URL):

```js
const desc = await describeImage(buf, { mime, prompt: ... });
// → "ek ladki mirror selfie le rahi hai, pink hoodie..."
msg = `[user ne photo bheji: ${desc}]\n${msg}`;
```

Discord ka **same format** — persona code ek line bhi nahi badla.

### Panel — do jagah photo

**💌 DM tab:**
```
User ID:  [123456789012345678]
Message:  [Mechan banke kya bolna hai?]
📷 Photo: [📷 Photo chuno]  (optional)
Ya URL:   [https://…]        (optional, purana feature bacha hai)
```

**📨 Channel tab:**
```
Server:   [Mechan's Server]
Channel:  [# general]
Message:  [Mechan ki taraf se kya bolna hai?]
📷 Photo: [📷 Photo chuno]   (optional)
```

Photo akele bhi bhej sakte ho — message optional ho jaata hai.

### Security

| Check | Kaise |
|---|---|
| **File type** | magic bytes (FF D8 FF = JPEG), `content-type` par bharosa **nahi** |
| **SVG block** | SVG = XSS vector → reject (magic bytes match nahi) |
| **Size** | 6MB max (base64 overhead ke baad ~8MB JSON) |
| **Body limit** | `api/chat` 64KB → **9MB**; panel routes bhi 9MB |
| **Memory** | buffer only, disk par kuch nahi likha → Render 512MB safe |

```js
// lib/upload.js — magic byte check
const MAGIC = [
  { mime: "image/jpeg", test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: "image/png",  test: (b) => b[0] === 0x89 && b[1] === 0x50 },
  ...
];
```

Test: text file ko `data:image/jpeg` bol ke bhejo → reject.
SVG → reject. 7MB → reject. Sab covered.

### Naya file

`lib/upload.js` — 130 lines, koi dependency nahi:
- `parseDataUrl()` — data URL → buffer + real mime
- `sniffMime()` — magic bytes
- `toAttachment()` — Discord ke liye
- `toDataUrl()` — vision ke liye

---

## 🧹 Panel link website se hataya (Dec 2026)

**User request:** "website se panel ka option hta de"

Pehle header mein 6th button tha:

```
[🌙 Lv1] [🌸Anime] [🔞SFW] [🔊] [↻] [🎛️]
                                          ↑ ye hata diya
```

**Ab:** normal visitors ko panel ka pata hi nahi chalega. Panel sirf
`/panel` URL type karne se khulta hai.

```
[🌙 Lv1] [🌸Anime] [🔞SFW] [🔊] [↻]
```

Kyun better hai:
- Admin panel normal users ke liye nahi hota
- Header ek button halka hua
- Panel URL ab bhi kaam karta hai (`/panel`)

---

## 🌍 Real mode — ab bilkul zero anime (Dec 2026)

**Pichli baar kya bacha tha:** image commands real-aware ho gaye the, par
**baaki 165 commands** abhi bhi anime de rahe the:

| Command | Pehle real mode mein | Ab |
|---|---|---|
| `/joke` | "Anime dekhne wale ko kya kehte hain?" | "Show dekhne wale ko..." |
| `/scramble` | anime word (SAKURA, NEKO) | chai, barish, samosa |
| `/hangman` | "🌸 pink flower" hint | "☕ subah ki shuruat" |
| `/animeguess` | anime quiz | saaf mana karta hai |
| `/blush2` | "🌸" emoji | emoji hata |
| `/gif` | nekos.best GIF | real photo |
| `/gifsearch` | nekos.best URL | real photo |
| `/lewd` | "nsfwNeko" label | "adult" |
| `/marry` | "🌸 Stranger" | "Stranger" |

### Solution — ek choke point

Har command ka output `runWebCommand()` se guzarta hai. Wahan ek
sanitizer lagaya:

```js
if (realMode) {
  snap = RM.sanitizeSnapshot(snap, realPhotoFor);
}
```

`lib/realmode.js`:
- **Text** — 20+ anime words replace (`waifu→girlfriend`, `neko→cat`,
  `anime→show`, `kawaii→cute`, ...)
- **Emoji** — 🌸🎌🦊👗🎀 hatao
- **Files** — anime CDN URL (nekos.best, purrbot, danbooru...) →
  Pollinations real photo
- **Embeds** — title/description/image/thumbnail saaf

**Discord par ye block kabhi nahi chalta** (`realMode=false`) → untouched.

### Scan result

```
171 commands × real mode
Pehle: 12 leaks
Ab:     1 leak → fix → 0 leaks
```

---

## ✨ Professional polish (Dec 2026)

| Pehle | Ab |
|---|---|
| "Mechan — anime girlfriend" (meta) | "Mechan — ek dost jisse baat karo" |
| Welcome: "Tumhari anime girlfriend 🌸" | "Baat karo, yaad rakhoongi." |
| `/help` — "💕 Mechan — Commands" | "Mechan" + clean one-line desc |
| "/help" categories: "(23)", "(9)", "(36 items!)" | "🎮 Games", "✨ Fun", "🛍️ Economy" |
| Footer: "Mechan 💕 — 42 commands, sab tumhare liye" | "Mechan · 42 commands" |

Website welcome mein naya hint:
```
Baat karo, yaad rakhoongi.
Koi login nahi, koi password nahi — seedha shuru karo.
☰ se commands · / se type · 📷 se photo bhejo
```

### Tests

`tests/photo-upload.js` — **63 checks**:
- magic bytes (JPEG/PNG/GIF/WEBP detect, SVG/HTML reject)
- data URL parse + content-type spoofing
- 6MB limit
- webchat UI (📷 button, preview, canvas resize, paste)
- panel UI (dono widgets, bindPic, picResize)
- backend wiring (UPL require, body limits, attachment)
- live endpoint (bogus photo → 400, SVG → 400, valid → accept)

```
node tests/photo-upload.js
→ PASS: 63 | FAIL: 0
```

Suite total: **714 checks, 0 fail.**

---

## 📜 Chat History — panel se poora record (Dec 2026)

**User request:** "website me asa bhi add karde ki me usse user ne kya kya chat ki he sab dekh paau"

**Kya tha:** `webHistMap` sirf **30 messages** rakhta tha (LLM context ke liye).
Session expire hote hi (24h) wo bhi chala jaata tha. Admin ko kuch nahi
dikhta tha.

**Ab:** `lib/transcript.js` — har message ka permanent record, panel mein
`📜 Chats` tab.

### Panel — 📜 Chats tab

```
┌──────────────┬─────────────────────────────────────────┐
│ 📜 Website Chats                                        │
│ [12 messages] [12 aaj] [0 photos] [2.1 MB]              │
│                                                          │
│ 🔍 [dhoondho…  ] [Sab▾] [Sab modes▾] [🔍] [✕]         │
│                                                          │
│ ┌────────────┐  ┌────────────────────────────────────┐ │
│ │ edeMlPLk9… │  │ edeMlPLk9… · 12 messages    ⬇️ 🗑️ │ │
│ │ Real 🔞 📷 │  ├────────────────────────────────────┤ │
│ │ "mujhe     │  │        User · aaj 14:32             │ │
│ │  chai..."  │  │        ┌──────────────────────┐     │ │
│ │ 12 msgs    │  │        │ mujhe chai pasand hai│     │ │
│ ├────────────┤  │        └──────────────────────┘     │ │
│ │ xK9pQz2…   │  │  💕 Mechan · aaj 14:32              │ │
│ │ "aaj mau…" │  │     ┌────────────────────────┐      │ │
│ │ 6 msgs     │  │     │ haan jaan, chai best hai│     │ │
│ └────────────┘  │     └────────────────────────┘      │ │
│                  │  🌷 [image thumbnail]                │ │
│                  └────────────────────────────────────┘ │
└──────────────┬─────────────────────────────────────────┘
```

**Left** — conversations (latest activity pehle), badges ke saath:
- 🌷 Real mode mein hui thi
- 🔞 18+ mode mein hui thi
- 📷 kitni photos bheji

**Right** — poora chat, WhatsApp jaisa:
- user ke messages right-aligned (blue), Mechan ke left (pink)
- commands par `/joke` tag
- media thumbnails (image/video, click → full size)
- photo upload par "📷 photo bheji: ..." (vision description)
- timestamp har message par

### Search

| Filter | Kaise |
|---|---|
| **Text** | `?text=chai` — user + Mechan dono ke messages mein |
| **Role** | `?role=user` ya `?role=assistant` |
| **Real mode** | `?real=1` ya `?real=0` |
| **18+ mode** | `?nsfw=1` |
| **Session** | `?sid=xxx` |

Results conversation cards mein group hote hain — jis chat mein match
mila wo highlight hoti hai.

### Actions

| Button | Kya karta hai |
|---|---|
| **⬇️ Export** | Us chat ka JSON download |
| **🗑️ Delete** | Chat permanently delete (memory session bhi clear) |

### Storage

```
DATA_DIR/transcripts.json
{
  "version": 1,
  "entries": [
    { "seq": 1, "ts": 1796644781445, "sid": "edeMlPL…", "role": "user",
      "text": "mujhe chai pasand hai", "real": false },
    { "seq": 2, "ts": 1796644781502, "sid": "edeMlPL…", "role": "assistant",
      "text": "haan jaan, chai best hai", "media": ["https://…"] }
  ]
}
```

- **Alag file** — `mechan.json` (users/settings) se alag, taaki wo bada na ho
- **Debounced save** (5s) — har message par disk write nahi
- **Atomic rename** — `.tmp` → rename, halfway crash par file na toote
- **Caps** — 500 messages/session, 20000 total (purane auto-delete)
- **Corrupt file** → crash nahi, empty se shuru

### 2 asli bugs jo test ne pakde

**Bug 1 — per-session cap kabhi lagta hi nahi tha**

```js
// ❌ PURANA
const cutoff = sameSid[sameSid.length - MAX_PER_SESSION].ts;
log = log.filter(x => !(x.sid === entry.sid && x.ts < cutoff));
```

Fast loop mein saare entries ka `ts` **same millisecond** hota hai →
`x.ts < cutoff` kabhi true nahi → kuch delete nahi hota. 550 entries pade
rehte the.

```js
// ✅ NAYA — index based
const dropCount = sameSid.length - MAX_PER_SESSION;
const dropSeqs = new Set(sameSid.slice(0, dropCount).map(x => x.seq));
log = log.filter(x => !dropSeqs.has(x.seq));
```

**Bug 2 — conversation sort random tha**

`sort((a,b) => b.last - a.last)` — same ms par tie, order arbitrary
(naya chat kabhi neeche, kabhi upar). Ab monotonic `seq` counter se.

### Bug jo maine khud pakda

**Transcript sanitizer se PEHLE record ho raha tha**

```js
// ❌ PURANA (bot.js)
let snap = interaction._snapshot();
TX.record({ text: snap.content });        // raw anime text
snap = RM.sanitizeSnapshot(snap, ...);    // user ko saaf dikhta tha
```

Real mode mein user ko "show" dikhta tha, par archive mein "anime" save hota
tha. Ab sanitizer ke **baad**:

```js
// ✅ NAYA
snap = RM.sanitizeSnapshot(snap, realPhotoFor);
TX.record({ text: snap.content });        // jo dikha wahi save
```

### Memory leak fix

Panel se chat delete karne par transcript to jaata tha, par **memory session
24h tak padi rehti thi** — aur bot ko wahi purana context yaad rehta tha
jo admin ne delete kiya. Ab `dropSession()`:

```js
// lib/webpanel.js — chats/delete route
const removed = TX.deleteSession(sid);
const killed = W.dropSession(sid);   // memory se bhi hatao
// → { ok: true, removed: 12, sessionCleared: true }
```

### Privacy

⚠️ Panel **bina auth** khulta hai. Matlab jise bhi `/panel` ka URL pata hai
wo sab chats padh sakta hai. Panel mein warning banner hai. Production se
pehle `PANEL_TOKEN` env ya reverse-proxy auth lagana chahiye.

**Sirf website chat record hoti hai** — Discord DMs nahi.

### Naya file

`lib/transcript.js` — 300 lines, koi dependency nahi:

| Function | Kaam |
|---|---|
| `record()` | ek message add karo (caps + flags + media) |
| `conversations()` | session-wise summary (latest pehle) |
| `search()` | text + sid + date + role + mode filters |
| `session()` | ek chat ka poora history (chronological) |
| `stats()` | total / aaj / photos / storage |
| `deleteSession()` | ek chat delete |
| `clearAll()` | sab kuch |

### Tests

`tests/chat-transcripts.js` — **98 checks**:
- module (record, truncation, media cap, flags)
- conversations (sort, preview, counts, `(commands)` fallback)
- search (text, case, filters, pagination, caps, bad input)
- session + caps (**500 limit actually lagti hai**)
- stats (totals consistent)
- delete/clear
- persistence (valid JSON, tmp leftover, corrupt file, parallel writes)
- wiring (TX require, **sanitizer ke baad**, panel routes)
- panel UI (tab, inputs, ids, XSS escape)
- live server (chat → panel → search → delete → session cleared)

```
node tests/chat-transcripts.js
→ PASS: 98 | FAIL: 0
```

Suite total: **812 checks, 0 fail.**

## 🎛️ Admin Panel — `/panel` (bina login)

Link: **`https://mechan.onrender.com/panel`**
Ya website ke header mein 🎛️ button.

> ✋ **Koi login/password nahi** — jaisa maanga. URL kholo, seedha panel.
> `noindex` tag hai to Google mein nahi aayega.

### Kyun password nahi — aur iska risk

User ki request thi "login password ki kuch jrurt nhi". Toh panel khula hai.
Iska matlab: **jisko bhi `/panel` ka link mile, wo sab kuch control kar sakta hai**
— DM bhej sakta hai, settings badal sakta hai, users delete kar sakta hai.

Agar kabhi band karna ho:
```bash
# Render → Environment
PANEL_ENABLED=false     # poora panel off
```

Ya code mein `lib/webpanel.js` ke handler ki shuru mein ek check add karo.

### 6 tabs

| Tab | Kya milta hai |
|---|---|
| 📊 **Dashboard** | live stats + quick toggles |
| 💬 **Discord** | servers, channels, DM, broadcast |
| 👥 **Users** | list, search, edit, delete |
| 🌐 **Website** | live web sessions + controls |
| 🎛️ **Bot Control** | saari runtime settings |
| 🧰 **Tools** | export, commands, cache |

### 📊 Dashboard

8 live stat cards (har 8 sec auto-refresh):

| Card | Kya dikhata hai |
|---|---|
| Status | online/offline + bot tag |
| Uptime | kitni der se chalu + WS ping |
| Guilds | kitne servers |
| Users | total + aaj active |
| Messages | total messages + hearts |
| Web Sessions | live sessions + real/nsfw count |
| RAM | RSS + heap |
| Node | version + env |

Neeche **quick toggles** — ek click par on/off: bot, chat, website chat,
NSFW, real mode.

### 💬 Discord tab

**Servers** — saare guilds (name, ID, members, channels).

**Channel message** — server chuno → channel chuno → message likho → bhejo.
Bot ki taraf se us channel mein chala jaata hai.

**DM** — kisi bhi Discord user ID ko Mechan banke DM (image URL optional).

**Broadcast** — saare Discord users ko ek saath. Rate limit ke liye 1.1 sec
delay — 20 users ≈ 22 sec. Progress dikhta hai (`sent / failed / total`).

### 👥 Users tab

Saare users ek list mein — Discord + website dono (web walon par green `web`
tag). Sort: messages / level / hearts / recent. Search naam ya ID se.

Kisi user par click → **detail modal**:

- Naam, Level, Hearts, XP, Streak, Outfit
- Facts (ek line = ek fact) — Mechan ki memory
- `isBf` toggle
- 💾 Save / 🗑️ Delete

Sab changes turant — user ka next message naye stats ke saath chalega.

### 🌐 Website tab

**3 stat cards** — live sessions, kitne real mode mein, kitne 18+ mein.

**Controls** — website chat, real mode button, voice chat (on/off).

**Live sessions** — har session: naam, short SID, kitne msgs, last seen.
Har session par **🌍 real mode toggle** — us user ka real mode dur se on/off.

### 🎛️ Bot Control tab

**Saari settings live badalti hain — restart nahi chahiye.**

| Group | Setting | Default | Range |
|---|---|---|---|
| Behaviour | botEnabled | on | — |
| | chatEnabled | on | — |
| | voiceEnabled | on | — |
| | proactiveEnabled | on | — |
| | nsfwEnabled | on | — |
| Economy | xpPerMessage | 12 | 0–200 |
| | heartsPerMessage | 1 | 0–100 |
| | dailyHearts | 50 | 0–10000 |
| Media | gifCooldownMin | 3 | 0–1440 |
| | replyChance | 100% | 0–100 |
| | proactiveChance | 12% | 0–100 |
| LLM | temperature | null | 0–2 |
| | maxTokens | null | 64–8000 |
| | maintenanceMsg | — | 400 chars |

Validation server-side hoti hai:
- unknown key → reject
- number nahi → reject
- out of bounds → clamp (jaise XP 99999 → 200)
- `"true"` string → boolean true

**Reset defaults** button — sab wapas.

### 🧰 Tools tab

- **📥 Export JSON** — saare users + settings ka dump download
- **📋 Commands** — kitne slash commands, category-wise
- **🧹 Clear caches** — web sessions, cooldowns, guess games
- **ℹ️ Info** — node, env, data dir, RAM, uptime

### Runtime behaviour (`lib/runtime.js`)

Settings `store.global.runtime` mein save hoti hain — restart ke baad bhi
bani rehti hain. Defaults se merge hoti hain (purane store mein naye keys
nahi hote — migration ki zaroorat nahi).

Bot ke gates:

```js
// handleCommand
if (!RT.flag("botEnabled")) return reply(maintenanceMsg);

// messageCreate (Discord chat)
if (!RT.flag("botEnabled") || !RT.flag("chatEnabled")) return;

// NSFW global
let isNsfw = isAdultAllowed(ch);
if (isNsfw && !RT.flag("nsfwEnabled")) isNsfw = false;

// XP / hearts (Discord + website dono)
grantHearts(user, RT.flag("heartsPerMessage"));
store.addXP(uid, RT.flag("xpPerMessage"));

// GIF cooldown
const cdMs = Math.max(0, RT.flag("gifCooldownMin")) * 60 * 1000;

// website chat off → 503
if (!RT.flag("webChatEnabled")) return jsonReply(res, 503, {...});

// real mode globally off
sess.real = RT.flag("webRealEnabled") ? body.real === true : false;
```

### API endpoints

| Route | Method | Kaam |
|---|---|---|
| `/panel` | GET | panel page |
| `/panel/api/stats` | GET | live stats |
| `/panel/api/guilds` | GET | servers |
| `/panel/api/channels/:gid` | GET | channels |
| `/panel/api/users` | GET | list (`?q=` `?sort=` `?limit=`) |
| `/panel/api/user/:id` | GET/POST/DELETE | detail / edit / delete |
| `/panel/api/dm` | POST | DM bhejo |
| `/panel/api/channelmsg` | POST | channel mein bhejo |
| `/panel/api/broadcast` | POST | sabko bhejo |
| `/panel/api/websessions` | GET | live web sessions |
| `/panel/api/websession` | POST | real/nsfw toggle |
| `/panel/api/runtime` | GET/POST | settings |
| `/panel/api/runtime/reset` | POST | defaults |
| `/panel/api/export` | GET | JSON download |
| `/panel/api/commands` | GET | command list |
| `/panel/api/clearcache` | POST | cache clear |

### Tests

`tests/webpanel.js` — **98 checks**:

- Page: 200, no password field, no login, 6 tabs, noindex
- Client JS: `vm.Script` parse, no `${` leak, no duplicate IDs, saare `el()`
  refs exist
- Stats: bot/data/mem/runtime blocks, node version, uptime
- Runtime: 17 settings + 2 meta, defaults, patch, unknown key reject,
  non-number reject, **bounds clamp** (XP 99999→200, replyChance -50→0,
  temperature 5→2), null handling, `"true"`→bool, persist, reset
- **Runtime ka asar**: web chat off → 503, real mode off → false,
  xp field response
- Users: list, detail, edit (7 fields), level clamp (999→100), 404,
  delete
- Web sessions: list, fields, real/nsfw control, 404
- Tools: commands 171, export attachment + dump structure, clearcache
- Edge: unknown api 404, unknown page 404, trailing slash, favicon 204
- Integration: website header link, bot.js gates

```
node tests/webpanel.js
→ PASS: 98   FAIL: 0
```

### Jo bug mile aur fix hue

1. **`updatedAt`/`updatedBy` gayab** — `get()` schema filter unhe hata raha
   tha (wo schema mein nahi hain). `META_KEYS` set add kiya.
2. **Real mode gate bypass** — `/api/real` handler `webRealEnabled` check nahi
   karta tha (sirf `/api/chat` mein tha). Ab dono jagah.
3. **Test uid prefix** — `web:` vs `web_` (asli prefix `web_` hai).

### Purana panel vs naya

| | Purana (archived) | Naya |
|---|---|---|
| Login | password + cookie + 12h token | **koi nahi** |
| Discord control | DM, broadcast | servers, channels, DM, broadcast |
| Website control | ❌ | sessions, real mode, toggles |
| Runtime settings | 10 (in-memory) | **17 (persisted)** |
| User editing | 7 fields | 9 fields + delete |
| Export | ❌ | ✅ JSON |
| Cache clear | ❌ | ✅ |
| Tests | 17 | **98** |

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
