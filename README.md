# Mechan 💕 — Discord Bot (Render Ready)

Anime waifu companion bot — Hinglish/Hindi/English chat, anime pics & GIFs,
18+ gated channels, slash commands, per-channel memory.

---

## 🔑 Environment Variables (pura list)

Tumhare purane Railway deployment mein bas **itne hi variables** the — config.js
ke `process.env` se confirm kiya hai. Iske alawa kuch nahi tha.

### Zaroori (bot inke bina start nahi hoga)

| Variable | Kahan se milega | Example |
|---|---|---|
| `DISCORD_TOKEN` | [Discord Developer Portal](https://discord.com/developers/applications) → tumhara App → **Bot** → *Reset Token* → copy | `MTQx...` (long string) |
| `LLM_API_KEY` | [Groq Console](https://console.groq.com/keys) — **free** (default provider Groq hai) | `gsk_...` |

> ⚠️ **Railway ka purana token wapas se use nahi hoga? Ho sakta hai ho jaye** — agar
> tumne token reset nahi kiya hai to wahi `DISCORD_TOKEN` chalega. Bhool gaye ho to
> Developer Portal se naya banao. Purana Railway variable sirf tumhare Railway
> dashboard mein tha — trial khatam hone par wo dikhna band ho gaya, isliye yahan
> list code se hi nikali gayi hai (code hi final source of truth hai).

### Optional (na do to neeche wale default chalenge)

| Variable | Default | Kaam |
|---|---|---|
| `LLM_BASE_URL` | `https://api.groq.com/openai/v1` | LLM API ka endpoint (OpenAI/OpenRouter/Ollama bhi chalega) |
| `LLM_MODEL` | `openai/gpt-oss-120b` | Model name |
| `NSFW_CHANNEL_NAMES` | `18plus` | Kaunse channel naam 18+ mode mein (comma separated) |
| `NSFW_CHANNEL_IDS` | *(khaali)* | Channel IDs se 18+ mode (naam se zyada reliable) |
| `PORT` | Render khud deta hai | **Set mat karo** — Render automatically inject karta hai |

### Variable ke values (copy-paste)

```
DISCORD_TOKEN = <Discord Developer Portal se>
LLM_API_KEY   = <console.groq.com/keys se, free>
LLM_BASE_URL  = https://api.groq.com/openai/v1
LLM_MODEL     = openai/gpt-oss-120b
NSFW_CHANNEL_NAMES = 18plus
NSFW_CHANNEL_IDS   =
```

---

## 🚀 Render par deploy — 2 tareeke

### Tareeka 1: Blueprint (sabse aasan, recommended)

Repo mein `render.yaml` already ready hai.

1. [render.com](https://dashboard.render.com) par login karo (GitHub se).
2. **New +** → **Blueprint**.
3. Repo `darshprogamerz-star/DISCORD-BOT` select karo → branch **`main`**.
   > ⚠️ `render.yaml` `main` branch par hona chahiye. Agar abhi ye branch
   > `arena/...` par hai to pehle PR merge karo (neeche dekho).
4. Render file padh lega, phir **`DISCORD_TOKEN`** aur **`LLM_API_KEY`** puchhega —
   values daalo → **Apply**.
5. Deploy hone do (2-4 min). Logs mein dikhega:
   ```
   🌐 Health server chalu — port 10000 par (Render OK)
   ✅ Mechan online hai — Mechan#1234 💕
   ```

### Tareeka 2: Manual Web Service

1. **New +** → **Web Service** → repo select karo.
2. Settings:

   | Field | Value |
   |---|---|
   | Name | `mechan-discord-bot` |
   | Language | `Node` |
   | Branch | `main` |
   | Build Command | `npm install --omit=dev` |
   | Start Command | `node bot.js` |
   | Instance Type | **Free** |
   | Health Check Path | `/healthz` |

3. **Environment Variables** → `DISCORD_TOKEN`, `LLM_API_KEY` (aur chaaho to
   optional wale) add karo.
4. **Create Web Service** → deploy.

> ⚠️ **Background Worker mat banao** — Render ne free background worker band kar
> diya hai (paid hai). Web Service hi banao; bot.js ke andar chhota HTTP health
> server already hai jo Render ke liye port kholta hai.

---

## 😴 Free plan ka sleep problem (IMPORTANT)

Render ka free Web Service **15 minute bina traffic ke so jaata hai**. Bot ka
Discord connection outbound hota hai, isliye Render usko traffic nahi ginta —
matlab bot so sakta hai aur tab tak messages ka reply nahi aayega.

**Fix — UptimeRobot se jagte rakho (free):**

1. Deploy ke baad Render se apna URL copy karo:
   `https://mechan-discord-bot.onrender.com`
2. [uptimerobot.com](https://uptimerobot.com) par free account banao.
3. **+ Add New Monitor**:
   - Monitor Type: **HTTP(s)**
   - URL: `https://mechan-discord-bot.onrender.com/healthz`
   - Interval: **5 minutes**
4. Save. Ab bot 24/7 online rahega.

> `/healthz` hamesha `200` deta hai (deploy ke waqt bhi), isliye Render ka health
> check bhi pass hota hai. `/ready` tabhi `200` deta hai jab Discord connect ho
> chuka ho — debugging ke liye.

Free plan ke aur limits: mahine ke 750 instance-hours (ek service ke liye kaafi
hai), aur Render kabhi-kabhi service restart kar sakta hai — normal hai.

---

## 🎮 Discord setup checklist

Bot ko server mein add karne se pehle:

1. [Developer Portal](https://discord.com/developers/applications) → **Bot**:
   - ✅ **Message Content Intent** ON karo (warna mention par reply nahi hoga)
   - ✅ **Server Members Intent** optional hai, is bot ko nahi chahiye
2. **OAuth2 → URL Generator**:
   - Scopes: `bot`, `applications.commands`
   - Bot Permissions: `Send Messages`, `Embed Links`, `Attach Files`, `Read Message History`
   - Generated URL se bot ko server mein invite karo.
3. Server mein `#18plus` naam ka channel banao (ya `NSFW_CHANNEL_IDS` mein ID daalo).

Slash commands (`/chat`, `/reset`, `/mode`, `/gif`, `/waifu`) bot start hote hi
automatically register ho jaate hain (global — Discord mein dikhne mein ~1 ghanta
lag sakta hai, DM mein turant).

---

## 💻 Local par test karna

```bash
npm install
cp .env.example .env        # phir .env mein tokens daalo
node --env-file=.env bot.js # ya: npm start (agar .env loader ho)
```

`.env` file `.gitignore` mein hai — GitHub par kabhi nahi jaayegi.

Health check: browser mein `http://localhost:3000/healthz`.

---

## 📁 Files

| File | Kaam |
|---|---|
| `bot.js` | Poora bot — chat, images, GIFs, commands, health server |
| `config.js` | Settings + Mechan ki persona |
| `render.yaml` | Render Blueprint (one-click deploy) |
| `.env.example` | Saare variables ki list + examples |
| `.node-version` | Render par Node 22 pin karta hai |
| `railway.json` | Purana Railway config (chhod diya, koi harm nahi) |

---

## 🩺 Troubleshooting

| Log mein kya dikhe | Matlab / Fix |
|---|---|
| `DISCORD_TOKEN ya LLM_API_KEY missing` | Render → Environment mein variables add karo, phir **Manual Deploy → Clear build cache & deploy** |
| `Discord login FAIL: An invalid token was provided` | Token galat/reset ho gaya — Developer Portal se naya token |
| `Discord login FAIL` + `TOKEN_INVALID` | Wahi upar wala — naya token daalo |
| `Command register error: Missing Access` | Bot invite karte waqt `applications.commands` scope chhoot gaya — naya invite link banao |
| Bot online hai par mention par reply nahi | **Message Content Intent** ON nahi hai → Developer Portal → Bot → toggle ON → redeploy |
| Deploy fail: `Port scan timeout` / no open ports | `node bot.js` start command check karo; bot.js health server PORT par bind karta hai — `PORT` variable manually set mat karo |
| Bot thodi der baad offline | Free plan sleep — UptimeRobot setup karo (upar dekho) |
| Images nahi aa rahi | waifu.im / nekos.moe kabhi-kabhi down hote hain — logs mein `error` dekho, koi crash nahi hoga |
| `LLM 429 / rate limit` | Groq free tier limit — thodi der baad try karo ya `LLM_MODEL` badlo |

---

## 🔒 Security

- `.env` aur `node_modules` `.gitignore` mein hain — tokens kabhi repo mein nahi jaayenge.
- Token kisi ko bhi dikha diya ho to Developer Portal se **Reset** kar dena.
- `render.yaml` mein secrets `sync: false` hain — values sirf Render dashboard mein rehti hain.
