# 🗄️ Web Panel — ARCHIVED (temporarily removed)

**Date:** 2026-12-04
**Reason:** User request — "panel jada storage/RAM kha raha hai, hata do, baad me daalunga"

---

## 📊 Reality check (measured, not guessed)

| Metric | Value |
|---|---|
| File size | 41 KB (`webpanel.js`, 1019 lines) |
| Heap on `require()` | **1.32 MB** |
| RSS on `require()` | 4.24 MB |
| `createPanelHandler()` | 0.08 MB |
| Load time | 7 ms |

**Render free tier = 512 MB.** Panel ka total footprint **~1.4 MB** tha —
matlab **0.27%** of available RAM.

> ⚠️ Panel bot ko offline **nahi** kar raha tha. Asli RAM leak alag jagah thi
> (neeche dekho). Panel tab bhi hata diya gaya hai jaisa user ne bola.

---

## 🔍 Asli RAM leak (jo actually theek hua)

### 1. `rateBuckets` Map — kabhi delete nahi hota tha
```js
const rateBuckets = new Map(); // userId -> [timestamps]
// har message par entries add, purane timestamps kabhi clean nahi
```
Agar 500 users ne 100 messages kiye → 500 arrays memory mein hamesha.

### 2. `gifCooldown` Map — kabhi delete nahi hota tha
```js
const gifCooldown = new Map(); // channelId -> ts
```
Har channel jahan gif bheja → permanent entry.

### 3. 💀 `store.channels` history — **sabse bada**
```js
function historyKey(channelId, userId) {
  return `${channelId}:${userId}`;   // naya channel+user = naya key
}
```
Har `channel:user` combo ke liye **permanent key** banti thi. History 20 messages
tak cap thi, par **keys kabhi delete nahi hote the.** 100 channel × 50 user =
5000 keys. Har restart par JSON file bhi badi hoti jaati → load par zyada RAM.

### 4. `pending` Map — dead code
Set kahin nahi hota tha, sirf declare. Removed.

---

## ✅ Kya fix hua

### `sweepMaps()` — har 5 min
```js
rateBuckets  → 60s se purane timestamps clean
gifCooldown  → 1h se purane entries delete
sessions     → expired roleplay/date delete
```

### `store.pruneHistory()` — har 5 min
```js
khaali history arrays  → delete
40+ messages wali history → last 20 tak trim
```

### Memory pressure alarm — har 2 min
```
380 MB+ → ⚠️ warning log
450 MB+ → 🚨 MEMORY HIGH + forced sweep + gc
```

### 🆕 `/mem` endpoint
```
https://your-app.onrender.com/mem
```
```json
{
  "rss_mb": 124.5,
  "heapUsed_mb": 48.2,
  "limit_mb": 512,
  "usagePct": 24,
  "inMemoryMaps": { "rateBuckets": 12, "gifCooldown": 3, "sessions": 1 },
  "store": { "channelHistoryKeys": 45, "users": 30 },
  "uptimeSec": 7200
}
```

`usagePct` 60% se neeche rehna chahiye. Upar jaaye to `/mem` bhejo.

---

## 🔄 Wapas kaise daale (3 steps)

### Step 1 — file wapas laao
```bash
mkdir -p lib
cp archive/webpanel/webpanel.js lib/webpanel.js
```

### Step 2 — `bot.js` mein 4 jagah add karo

**(a)** Imports ke paas (line ~57):
```js
const { createPanelHandler } = require("./lib/webpanel");
```

**(b)** `let botReady = false;` ke baad (line ~118):
```js
let panelHandler = null;
```

**(c)** `startHealthServer()` ke andar, `http.createServer` se **pehle**:
```js
panelHandler = createPanelHandler({
  config,
  store,
  client,
  isReady: () => liveStatus().ready,
  liveStatus,
});
```

**(d)** Request handler mein, favicon block ke **baad** aur `/ping` se **pehle**:
```js
if (req.url && (req.url === "/panel" || req.url.startsWith("/panel/"))) {
  try {
    await panelHandler(req, res);
    return;
  } catch (e) {
    console.warn("panel error:", e.message);
    if (!res.headersSent) {
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "panel crash" }));
    }
    return;
  }
}
```

### Step 3 — env vars + landing page (optional)

`render.yaml` mein wapas add:
```yaml
      - key: PANEL_PASSWORD
        sync: false
      - key: PANEL_ENABLED
        value: "true"
```

Landing page button (`/` route ke HTML mein):
```js
'<a class="b" href="/panel">🛠️ Control Panel</a>' +
```

---

## 🧪 Tests jo panel ke saath the

Ye tests `lib/webpanel.js` ke saath archived hain. Restore karne par
`.tmp/jsontest.js` (17 checks) dobara banao — ye verify karta tha:
- `DASH_HTML` ka `<script>` block `vm.Script` se parse ho
- Client JS mein syntax error na ho (yahi bug ek baar panel tod chuka hai)
- 10 client functions define hon
- Template literal `${` leak na ho

---

## 🎯 Panel kya karta tha

| Feature | Route |
|---|---|
| Password login | `/panel` |
| Users list / detail | `/panel/app` → API `users`, `user/:id` |
| Mechan banke DM bhejo | API `dm` |
| Broadcast (sabko) | API `broadcast` |
| Live config edit | API `config` |
| Stats | API `stats` |

Auth: 48-hex token, HttpOnly cookie, 12h expiry, `timingSafeEqual`.

---

## 💡 Agar wapas daalna ho to pehle `/mem` check karo

Panel 1.4 MB leta hai. Restore ke baad `/mem` kholo:

```
usagePct < 40%  → ✅ safe, aaram se chalao
usagePct 40-60% → ✅ theek hai
usagePct > 70%  → ⚠️ pehle leak check karo
```

Asli leak ab fix hai, to panel wapas daalne se kuch nahi bigdega.
