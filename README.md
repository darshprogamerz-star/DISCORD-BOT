# Mechan 💕 — Discord Bot (v2, sab free)

Anime waifu girlfriend bot — Hinglish/Hindi/English chat, **voice messages**,
images/GIFs, **games**, **hearts + levels + shop**, mood system, reminders,
date night, roleplay, diary, 18+ gated channels.

**52 slash commands • 0 paid API • Render ready**

---

## ✨ Features

### 💬 Chat
- Mention karo ya DM karo — Mechan reply karti hai (Hindi/Hinglish/English auto-detect)
- **Per-user memory** — 2 log ek channel mein hain to conversations mix nahi hoti
- **Long-term facts** — "mera naam Rahul hai", "mujhe biryani pasand hai" → Mechan permanently yaad rakhti hai
- **Message splitting** — long replies 2-3 parts mein aati hain (koi crash nahi)
- **Typing indicator** — "Mechan typing..." dikhta hai, dead nahi lagta
- **Rate limit** — spam par politely rok deti hai
- `/reset` — memory clear

### 🎭 Personality (insaan jaisi)
- **Kabhi "AI/virtual/bot" nahi bolti** — persona prompt mein hard rule hai + **code-level guard** jo "main AI hoon", "main virtual hoon", "mere paas photos nahi hain", "main roleplay kar rahi hoon" jaisi lines ko automatically hata deta hai. Sirf problem wala sentence jaata hai, baaki reply safe rehta hai.
- **7 moods** — happy, sleepy, jealous, clingy, playful, shy, angry (25 min tak rehta hai)
- **Time-aware** — subah happy, raat ko sleepy/soft tone
- **Rudeness react** — gaali do to sach mein upset ho jaati hai, hearts kam
- **Jealousy trigger** — "ex girlfriend" ka zikr → possessive drama 😤
- **Outfits** — hoodie/maid/kimono/bunny/dress (shop se kharido)
- **Proactive messages** — koi 2+ ghante se nahi aaya → "kahan ho? 🥺"
- `/diary` — pichhli baaton ki cute diary
- `/sapna` — Mechan apna sapna sunati hai

### 🎤 Voice (BILKUL FREE)
- **Voice message sunna** — tum voice bhejo, Mechan samajh ke reply kare (Groq Whisper free)
- **Voice reply** — Mechan apni awaaz mein bhi bolti hai (Google TTS free, no key)
- `/voice on|off` — apne liye band/chalu karo
- `VOICE_REPLY_CHANCE` se control karo kitna %

### 🖼️ Images & GIFs

**Photo maango → photo milegi.** "pic bhejo", "selfie dikhao", "kuch bhejo",
"photo chahiye", "send pic", "tasveer" — sab detect hota hai. LLM tag bhool
jaye to bot khud force add karta hai.

| Command | Kya |
|---|---|
| `/img` | Theme choose karo — Random / Waifu / Neko / Maid / Uniform / Selfie |
| `/waifu` | 23 categories — 5 SFW themes + 18 NSFW (channel gated) |
| `/gif` | Emotion ke hisaab se GIF |
| `/gifsearch` | Free Tenor key se actual search |
| `/neko` | Random neko pic/GIF |
| `/cuddleimg` | Cuddle GIF |
| `/act` | 62 actions mein se koi bhi random GIF |
| `/nsfwsources` | Kaunse NSFW sources active hain |
| `/gen` | **AI se photo banao** — jo chaho likho, 14 SFW + 5 NSFW styles 🎨 |
| `/genstyles` | Saare AI photo styles dekho |
| `/sources` | **Live test** — kaunse sources chal rahe hain 🔍 |

**Next 🔄 button** har image par — ek hi pic repeat nahi hoti.

### ⏰ Render spin-down se bachao (cron / UptimeRobot)

Render free tier **15 minute idle** ke baad so jaata hai. Phir pehla request
**30–60 second** leta hai (cold start) — us dauran browser mein "not found"
ya timeout aa sakta hai.

#### ✅ Sahi cron URL

| Endpoint | Kya return karta | Use karo |
|---|---|---|
| **`/ping`** | `pong` (plain text) | ⭐ **BEST** — sabse fast |
| `/keepalive` | `pong` | ✅ same |
| `/status` | `pong` | ✅ same |
| `/healthz` | JSON | ✅ (thoda slow) |
| `/` | landing page | ❌ HTML build karta hai |
| `/panel` | dashboard | ❌ heavy |

```
👉 https://your-app.onrender.com/ping
```

#### Cron job setup

| Free service | Interval | Note |
|---|---|---|
| **cron-job.org** | 5 min | ⭐ free, reliable |
| **UptimeRobot** | 5 min | free plan, 50 monitors |
| **Render Cron Job** | — | paid only |

**Important:** har **5 minute** par hit karo — Render 15 min par sota hai,
to 5 min safe margin hai.

#### ⚠️ Common mistake

```
❌ https://your-app.onrender.com/panel/     ← trailing slash
❌ https://your-app.onrender.com/panelX     ← typo
✅ https://your-app.onrender.com/ping        ← ye use karo
```

Ab **trailing slash aur typos tolerant hain** — `/panel/`, `/panel//`,
`/dashboard`, `/dash`, `/admin`, `/webpanel`, `/login` — sab `/panel` par
chale jaate hain. Unknown path par bhi **404 nahi**, friendly page aata hai.

#### Har path jo kaam karta hai

```
/              → landing page (200, kabhi fail nahi)
/ping          → "pong"          ← cron ke liye
/keepalive     → "pong"
/status        → "pong"
/healthz       → JSON status
/health        → JSON status
/ready         → JSON (503 if starting)
/panel         → dashboard
/panel/        → dashboard (trailing slash OK)
/dashboard     → dashboard
/dash          → dashboard
/admin         → dashboard
/control       → dashboard
/webpanel      → dashboard
/login         → dashboard
/panel.html    → dashboard
/index.html    → dashboard
/cokhi-bhi     → landing page (404 nahi)
```

---

### 🎛️ Web Control Panel

Bot deploy hone ke baad: **`https://your-app.onrender.com/panel`**

```
PANEL_PASSWORD=mera-strong-password-123
```

| Tab | Kya kar sakte ho |
|---|---|
| 📊 **Dashboard** | Uptime, guilds, users, total messages, memory, WebSocket ping, storage status |
| 👥 **Users** | Sab players ki list — search, sort by level/hearts/messages. Kisi par click → full detail + edit (name, hearts, level, XP, mood, outfit, bae status, facts) |
| 💬 **DM Bhejo** | Mechan banke kisi bhi user ko DM bhejo — text + optional image URL. Bilkul uske jaise message |
| 📢 **Broadcast** | Sab users ko ek saath message (rate-limit safe, 1s gap) |
| ⚙️ **Config** | Runtime settings live badlo — voice chance, auto-react, proactive, max replies/min, LLM temperature, max tokens, reasoning effort, photo style, cooldowns |

**Security:**
- Password protected (`PANEL_PASSWORD`, timing-safe compare)
- Session cookie — `HttpOnly`, 12 ghante TTL
- `PANEL_ENABLED=false` se pura band
- Sab API routes auth ke peeche

**Kaunsa player DM mein use kar raha hai** — Users tab kholo, "last seen" sort karo. Sab dikh jayega.

---

### 🔑 API Keys — kya chahiye, kya nahi

| Key | Zaroori? | Free? | Kahan se |
|---|---|---|---|
| `DISCORD_TOKEN` | ✅ **HAAN** | ✅ | discord.com/developers |
| `LLM_API_KEY` | ✅ **HAAN** | ✅ | console.groq.com/keys |
| `HORDE_API_KEY` | ⚪ Optional | ✅ no card | [aihorde.net/register](https://aihorde.net/register) — queue 10x fast |
| `CLOUDFLARE_ACCOUNT_ID` + `_API_TOKEN` | ⚪ Optional | ✅ 10k neurons/day | [Workers AI page](https://dash.cloudflare.com/?to=/:account/ai/workers-ai) → Use REST API |
| `KLIPY_API_KEY` | ⚪ Optional | ✅ 100/hr | [klipy.com](https://klipy.com) — `/gifsearch` ke liye |
| `GIPHY_API_KEY` | ⚪ Optional | ✅ 100/hr | [developers.giphy.com](https://developers.giphy.com/dashboard/) |
| `WAIFU_IM_TOKEN` | ❌ **DEAD** | — | waifu.im band ho gaya |

**Baaki sab (image/GIF sources) — koi key nahi chahiye.**

#### ⚠️ Tenor DEAD hai
Google ne **30 June 2026** ko Tenor API band kar diya. Bot ab **Klipy** use karta hai
(Tenor-compatible hai, Discord khud yahi use karta hai). Giphy bhi fallback hai.

#### Cloudflare keys kaise lein
1. [dash.cloudflare.com/sign-up](https://dash.cloudflare.com/sign-up) — email + password, **card nahi**
2. [Workers AI page](https://dash.cloudflare.com/?to=/:account/ai/workers-ai) kholo
3. **"Use REST API"** click karo
4. **"Create a Workers AI API Token"** → Review → Create → **token copy karo** (sirf 1 baar dikhta hai)
5. Usi page par **"Get Account ID"** — 32-character code copy karo

---

### 🎨 AI Photo Generation (FREE)

Jo chaho likho — AI tumhare liye photo bana degi. **Koi paid API nahi, koi key nahi.**

```
/gen kya: anime girl in pink hoodie holding coffee, cafe mein
/gen kya: sunset beach, cinematic style: cinematic
/gen kya: cute cat wearing tiny hat style: cute fast: true
```

| Source | Key? | SFW | NSFW | Speed |
|---|---|---|---|---|
| **Pollinations** | ❌ nahi | ✅ | ❌ filter lagta hai | ⚡ instant URL |
| **AI Horde** | ❌ `0000000000` | ✅ | ✅ **allowed** | 🐢 queue (30-90s) |
| **Cloudflare** | optional | ✅ | ❌ | ⚡ agar config ho |

**14 SFW styles:** anime, realistic, selfie, portrait, digital art, cute/kawaii,
cyberpunk, fantasy, retro 90s anime, sketch, cinematic, korean manhwa, chibi, watercolor

**5 NSFW styles** *(sirf 18+ channel mein)*: nsfw_anime, nsfw_real, nsfw_art, nsfw_hentai, nsfw_soft

**Kaise kaam karta hai:**
1. `/gen` → pehle AI Horde try (quality better, par queue)
2. Horde busy/timeout → Pollinations fallback (instant, no wait)
3. `fast: true` do to seedha Pollinations (jaldi, quality thodi kam)
4. Har 4.5 sec baad naya user — per-user cooldown lagta hai

**AI Horde free registered key** (optional, queue priority badhti hai):
https://aihorde.net/register — Google/GitHub/Discord se login, no card.

---

### 📚 Source pool (sab free, no key)

**SFW — 7 sources, 128+ endpoints:**
| Source | Kya |
|---|---|
| **nekos.best** | **62 endpoints** — hug, pat, baka, clap, facepalm, tableflip, nya, sip, smug, lappillow, kabedon, teehee... |
| **waifu.pics** | 31 categories |
| **waifu.im** | 9 tags — maid, uniform, selfies, oppai, waifu, character tags |
| **purrbot** | 26 categories (SFW) |
| **nekos.life** | GIF fallback |
| **nekos.moe** | tagged search |
| **gifukai** | **69 endpoints** — pairing filter (ff/mm/fm/mf), anime ka naam bhi deta hai |
| **otakugifs** | **68 endpoints** — reaction GIFs |
| **purrbot extra** | **64 endpoints** — wide action coverage |

> **Har action ke liye 4 sources try hote hain** (nekos.best → gifukai → otakugifs → purrbot).
> Ek fail ho to agla — GIF aana guaranteed hai. **Total 263 GIF endpoints.**

### 🖼️ Image sources — 13 alive (live-tested 2026-12-04)

| Source | Type | Khaas |
|---|---|---|
| **nekos.best** | SFW | 62 endpoints, 99.9% uptime |
| **nekosia** | SFW | 998+ images, **artist credit**, dominant colour |
| **nekosapi v5** | SFW | rich metadata, rating filter |
| **danbooru** | SFW+NSFW | **millions** of images, tag search |
| **safebooru** | SFW | danbooru ka SFW mirror |
| **konachan.net** | SFW | SFW mirror |
| **konachan.com** | NSFW | explicit rated |
| **purrbot** | SFW+NSFW | 26 img + 90 gif |
| **nekos.moe** | SFW+NSFW | tagged search |
| **nekos.life** | SFW | classic gallery |
| **pic.re** | SFW | HD illustrations, tags |
| **nekobot.xyz** | SFW+NSFW | 27 categories |
| **gifukai / otakugifs** | SFW GIF | 137 reaction endpoints |

> 💀 **Dead (verified):** waifu.im (17 Oct 2026 shutdown), waifu.pics, hmtai, AnimeFacts
>
> 🔍 **`/sources`** chalao — live test hoga, working/failed dono dikhenge.

**NSFW — 5 sources:**
| Source | Key chahiye? |
|---|---|
| **Purrbot** `api.purrbot.site/v2/img/nsfw/...` | ❌ nahi |
| **nekos.moe** tagged search | ❌ nahi |
| **Konachan** (`rating:explicit`, booru tags) | ❌ nahi |
| **waifu.im** | ⚠️ free token optional |
| **hmtai** | dead, backup only |

### 🎭 Emotion → GIF engine (auto)
Bot message ka **emotion detect** karke matching GIF khud bhejta hai — chahe LLM tag lagaye ya na lagaye:

| Emotion | GIF |
|---|---|
| Sad / rona / dukh | cry, sad hug |
| Khush / excited / party | happy dance, jump |
| Gussa / jealous / possessive | angry pout, glare |
| Pyaar / kiss / romantic | kiss, hug, blush |
| Sharm / blush / shy | shy blush |
| Miss / "kahan the" | hug |
| Neend / good night | sleepy yawn |
| Subah / good morning | morning smile |
| Bye / farewell | waving, blowing kiss |
| Sorry / maafi | sad sorry hug |
| Thanks / shukriya | happy blush |
| Akela / tired / sick | comfort hug, pat |
| Bored / masti | playful tease |

22 emotions, Hinglish + English keywords. 2.5 min cooldown taaki spam na lage.

### 🎲 Games
`/8ball` `/truth` `/dare` `/truthordare` `/wouldyourather` `/neverhaveiever`
`/ship` `/trivia` (buttons) `/animeguess` (buttons)

### ❤️ Economy & Relationship
- Chat/daily se **hearts** kamao, **XP** se level badhao
- `/daily` — streak bonus (50 + streak×5 ❤️)
- `/daily` `/balance` `/profile` — full card
- `/shop` `/buy` — outfits kharido
- `/propose` — **Level 10 + 300 ❤️** → Mechan permanently tumhari GF 💍
- `/birthday` `/anniversary` — us din Mechan special celebrate karegi

### 🤗 Actions — **59 commands**, har ek GIF ke saath

**Pyaar wale:** `/hug` `/pat` `/kiss` `/slap` `/bonk` `/cuddle` `/poke` `/tickle`
`/bite` `/highfive` `/handhold` `/wave` `/dance` `/cry` `/laugh` `/blowkiss`
`/peck` `/kiss_love` `/comfort` `/celebrate` `/feed` `/lappillow` `/kabedon` `/carry`

**Masti / meme wale:** `/baka` `/bleh` `/bored` `/clap` `/confused` `/facepalm`
`/handshake` `/kick` `/nom` `/nya` `/pout` `/punch` `/salute` `/shake` `/shrug`
`/sip` `/smug` `/spin` `/stare` `/tableflip` `/teehee` `/think` `/thumbsup`
`/wag` `/yawn` `/yeet` `/lurk` `/nope` `/run` `/wink` `/smile` `/sleep`
`/nod` `/shocked` `/shoot`

### 🎭 Immersive
- `/date` — 20 min date night, Mechan khud scene chalati hai
- `/roleplay` — cafe / college / hospital / fantasy / maid
- `/study` — pomodoro timer, break pe Mechan motivate karti hai

### 🛠️ Utility
`/remind` (30m, 2h, 1d) `/reminders` `/afk` `/stats` `/help` `/voice` `/autoreact`

---

## 🔑 Environment Variables

### Zaroori (2)

| Variable | Kahan se | Free? |
|---|---|---|
| `DISCORD_TOKEN` | Developer Portal → Bot → Reset Token | ✅ |
| `LLM_API_KEY` | [console.groq.com/keys](https://console.groq.com/keys) | ✅ free tier |

### Optional (sab default ke saath aate hain)

| Variable | Default | Kaam |
|---|---|---|
| `LLM_BASE_URL` | `https://api.groq.com/openai/v1` | LLM endpoint |
| `LLM_MODEL` | `openai/gpt-oss-120b` | Chat model |
| `LLM_VISION_MODEL` | `meta-llama/llama-4-scout-17b-16e-instruct` | Image samajhne ke liye |
| `LLM_MAX_TOKENS` | `600` | Reply length |
| `VOICE_ENABLED` | `true` | Voice on/off |
| `TTS_LANG` | `hi` | `hi` ya `en` |
| `VOICE_REPLY_CHANCE` | `0.15` | Kitne % voice reply |
| `TENOR_API_KEY` | *(khaali)* | `/gifsearch` ke liye free key (optional) |
| `NSFW_CHANNEL_NAMES` | `18plus` | 18+ channels (naam) |
| `NSFW_CHANNEL_IDS` | *(khaali)* | 18+ channels (ID) |
| `AUTO_REACT_CHANCE` | `0.15` | Auto emoji react % |
| `PROACTIVE_CHANCE` | `0.3` | Miss-you messages % |
| `PROACTIVE_CHANNEL_ID` | *(khaali)* | Proactive messages kahan |
| `MAX_REPLIES_PER_MINUTE` | `8` | Spam protection |
| `DATA_DIR` | `./data` | Storage folder |
| `DATA_JSON_URL` | *(khaali)* | Optional remote JSON restore |
| `PORT` | Render deta hai | **Set mat karo** |

---

## 🚀 Render deploy

### Blueprint (recommended)

1. [dashboard.render.com](https://dashboard.render.com) → **New +** → **Blueprint**
2. Repo `darshprogamerz-star/DISCORD-BOT` → branch **`main`**
3. Render `DISCORD_TOKEN` + `LLM_API_KEY` puchhega → daalo → **Apply**
4. Logs mein dikhega:
   ```
   🗃️ storage: local file se load hua
   🌐 Health server — port 10000
   ✅ 52 commands registered
   ✅ Mechan online — Mechan#1234 💕
   ```

### Manual

| Field | Value |
|---|---|
| Type | **Web Service** (Background Worker nahi — free nahi hai) |
| Language | Node |
| Build Command | `npm install --omit=dev` |
| Start Command | `node bot.js` |
| Instance | **Free** |
| Health Check Path | `/healthz` |

---

## 😴 Free plan sleep — UptimeRobot se fix

Render free service **15 min idle** par so jaati hai. Discord connection outbound
hai, Render usko traffic nahi ginta → bot so sakta hai.

1. Render se URL copy: `https://mechan-discord-bot.onrender.com`
2. [uptimerobot.com](https://uptimerobot.com) → free account
3. **+ Add New Monitor** → **HTTP(s)** → URL `https://.../healthz` → **5 min**
4. Done — bot 24/7 jagta rahega

Endpoints:
- `/healthz` — hamesha `200` (health check + UptimeRobot)
- `/ready` — `200` sirf jab Discord connect ho
- `/` — "Mechan is alive 💕"

---

## 🎮 Discord setup

1. Developer Portal → **Bot** → ✅ **Message Content Intent** ON
   *(iski zarurat hai — warna mention par reply nahi hoga)*
2. **OAuth2 → URL Generator**:
   - Scopes: `bot`, `applications.commands`
   - Permissions: Send Messages, Attach Files, Embed Links, Read Message History, Add Reactions
3. `#18plus` channel banao (ya `NSFW_CHANNEL_IDS` set karo)
4. Slash commands start pe auto-register hote hain
   (global commands ko Discord par dikhne mein ~1 ghanta lag sakta hai)

---

## 💻 Local test

```bash
npm install
cp .env.example .env          # tokens daalo
node --env-file=.env bot.js
```

Health: `http://localhost:3000/healthz`

---

## 🩺 Troubleshooting

| Log | Fix |
|---|---|
| `DISCORD_TOKEN ya LLM_API_KEY missing` | Render → Environment mein add karo → redeploy |
| `Discord login FAIL: invalid token` | Developer Portal se naya token |
| `Command register error: Missing Access` | Invite mein `applications.commands` scope chhut gaya |
| Mention par reply nahi | **Message Content Intent** ON karo |
| Voice reply nahi aa rahi | `/voice on` karo, ya `VOICE_REPLY_CHANCE` badhao |
| Image / GIF nahi aa rahi | Free image APIs kabhi down hote hain — logs mein `fetch failed` dekho, bot crash nahi hoga |
| `/gifsearch` nahi chalta | `TENOR_API_KEY` add karo (free) — bina key `/gif` chalta hai |
| Bot thodi der baad offline | UptimeRobot setup karo (upar) |
| Levels/hearts reset ho gaye | Render ka disk ephemeral hai — `DATA_DIR` + remote backup dekho |
| `/gifsearch` nahi chalta | Tenor dead hai — `KLIPY_API_KEY` ya `GIPHY_API_KEY` lo (dono free) |
| `LLM 429` | Groq free limit — thodi der baad, ya `LLM_MODEL` badlo |
| **Chat nahi karti, "kuch gadbad ho gayi" bolti hai** | **Reasoning budget khatam.** `gpt-oss-120b` reasoning model hai — thinking tokens `max_tokens` mein se kharch hote hain. `LLM_MAX_TOKENS` ko `2500`+ karo aur `LLM_REASONING_EFFORT=low` rakho. `/debug` command se check karo |
| Commands chalte hain par chat nahi | `/debug` chalao — LLM test line dekho. `KHAALI reply` likha ho to `LLM_MAX_TOKENS` badhao |
| Purana data load karte hi crash | Ab fix hai — bot automatically purane user records repair karta hai |

---

## 📁 Files

| File | Kaam |
|---|---|
| `bot.js` | Main bot — handlers, commands, health server |
| `lib/store.js` | Persistent storage (users, levels, memory) |
| `lib/personality.js` | Mood, time, facts, jealousy, rudeness, prompts |
| `lib/media.js` | Image/GIF sources (sab free) |
| `lib/voice.js` | Google TTS (free) + Groq Whisper STT |
| `lib/games.js` | 8ball, truth/dare, ship, trivia, anime, date scenes |
| `config.js` | Settings + Mechan persona |
| `render.yaml` | Render Blueprint |
| `.env.example` | Saare variables |
| `.node-version` | Node 22 pin |

---

## ⚠️ Data persistence note

Render ka filesystem **ephemeral** hai — redeploy/restart pe `data/mechan.json`
gayab ho sakta hai (users, levels, hearts, facts reset).

**Options:**
- **Free:** GitHub Gist (secret) mein periodic backup + `DATA_JSON_URL` se restore
- **Free:** Supabase/Neon Postgres + chhota adapter (bolo to bana doonga)
- **Paid:** Render persistent disk attach karo (`DATA_DIR=/data`)

Abhi setup local JSON par chalta hai — bot kaam karega, bas restart pe naye
users se start ho sakta hai.

---

## 🔒 Security

- `.env`, `node_modules`, `data/` `.gitignore` mein
- `render.yaml` mein secrets `sync: false` (values sirf dashboard mein)
- Token leak ho gaya to Developer Portal se **Reset** karo
