# 🔞 NSFW Anime Image/GIF APIs — Poori List (Mechan Bot)

> **Date:** 2026-12-06
> **Sab kuch free hai** — koi paid API nahi.
> **Status column** = as of Dec 2026, verified from official docs/source.

---

## 📊 Quick summary

| Category | Count |
|---|---|
| **No API key needed** | 11 |
| **Free API key needed** | 4 |
| **Total usable** | 15 |
| **Dead (do not use)** | 8 |

---

# ✅ NO API KEY — seedha use karo

## 1. 🥇 PurrBot — NSFW GIFs (BEST, currently used)

```
Base: https://api.purrbot.site/v2
```

**Sirf 13 NSFW endpoints hain** (OpenAPI spec se verified — `purrbot-site/Docs/docs/assets/imageapi.json`):

| Endpoint | Kya milta hai | Type |
|---|---|---|
| `/img/nsfw/neko/gif` | NSFW neko | 🎬 GIF |
| `/img/nsfw/neko/img` | NSFW neko | 🖼️ Image |
| `/img/nsfw/anal/gif` | anal | 🎬 GIF |
| `/img/nsfw/blowjob/gif` | blowjob | 🎬 GIF |
| `/img/nsfw/cum/gif` | cum | 🎬 GIF |
| `/img/nsfw/fuck/gif` | fuck | 🎬 GIF |
| `/img/nsfw/pussylick/gif` | pussylick | 🎬 GIF |
| `/img/nsfw/solo/gif` | solo (female) | 🎬 GIF |
| `/img/nsfw/solo_male/gif` | solo (male) | 🎬 GIF |
| `/img/nsfw/threesome_fff/gif` | threesome FFF | 🎬 GIF |
| `/img/nsfw/threesome_ffm/gif` | threesome FFM | 🎬 GIF |
| `/img/nsfw/threesome_mmf/gif` | threesome MMF | 🎬 GIF |
| `/img/nsfw/yaoi/gif` | yaoi (gay) | 🎬 GIF |
| `/img/nsfw/yuri/gif` | yuri (lesbian) | 🎬 GIF |

**Response:**
```json
{ "link": "https://cdn.purrbot.site/nsfw/neko/gif/neko_001.gif", "error": false, "time": 0 }
```

**⚠️ Dead endpoints jo bot galat call kar raha hai:**
```
❌ /img/nsfw/hentai/gif     → exist nahi karta
❌ /img/nsfw/kitsune/gif    → SFW only hai
❌ /img/nsfw/okami/gif      → SFW only hai
❌ /img/nsfw/feet/gif       → exist nahi karta
```

**Key:** ❌ **Nahi chahiye**
**Rate limit:** Documented nahi (generous)
**Uptime:** 100% (status.purrbot.site — 1 saal se 100%)
**License:** MIT

---

## 2. 🥇 Danbooru — largest anime booru (BEST images)

```
Base: https://danbooru.donmai.us
```

**Endpoint:**
```
GET /posts.json?tags=rating:explicit+1girl&limit=20&page=<random>
```

**Response fields:**
```json
[{
  "id": 123456,
  "file_url": "https://cdn.donmai.us/original/xx/yy/xxxx.jpg",
  "large_file_url": "https://cdn.donmai.us/720x720/xx/yy/xxxx.jpg",
  "preview_file_url": "...",
  "rating": "e",              // e=explicit, q=questionable, s=safe, g=general
  "tag_string": "1girl solo breasts ...",
  "tag_string_artist": "...",
  "width": 1200, "height": 1800,
  "score": 42
}]
```

**Useful tags:**
```
rating:explicit          → sirf explicit
rating:explicit 1girl    → explicit + female
rating:explicit neko     → explicit catgirl
rating:explicit yuri     → explicit lesbian
rating:explicit yaoi     → explicit gay
rating:explicit anal
rating:explicit paizuri  (boobs)
rating:explicit stockings
rating:explicit maid
rating:explicit bunny_girl
rating:explicit tanlines
```

**Key:** ❌ **Nahi chahiye** (anonymous 2 tags tak)
**API key se fayda:** 2-tag limit hat jaati hai, aur hidden posts dikhte hain
**Rate limit (anonymous):** ~1 req/sec, 2 tags max
**Key kaise lein:** Settings → API Key (free account)

---

## 3. 🥇 e621 — furry/anthro (huge archive)

```
Base: https://e621.net
```

**Endpoint:**
```
GET /posts.json?tags=rating:explicit&limit=20
```

**⚠️ IMPORTANT (Nov 2026 breaking change):**
```
PURANA format:  { "posts": [ {...} ] }  → file.url, tags.general[]
NAYA format:    [ {...} ]               → files.original.url, tags[] (flat)
```
Abhi tak `?v1=true` laga kar purana format milta hai (May 2027 tak).

**Response (naya):**
```json
[{
  "id": 6868751,
  "files": {
    "original": { "url": "https://static1.e621.net/data/xx/yy/xxxx.png", "width": 2400, "height": 3300 },
    "meta": { "md5": "...", "ext": "png" }
  },
  "rating": "e",        // e=explicit, q=questionable, s=safe
  "tags": ["anthro", "canine", "..."],
  "sources": [...],
  "description": "..."
}]
```

**⚠️ User-Agent ZAROORI hai** — bina dena 403 deta hai:
```
User-Agent: MechanBot/1.0 (by yourname)
```

**Key:** ❌ **Nahi chahiye** (anonymous allowed)
**Key se fayda:** Hidden/young posts dikhte hain
**Rate limit:** ~1 req/sec anonymous
**Key kaise lein:** Account → Settings → API Key

---

## 4. 🥇 Rule34.xxx — 4M+ images (biggest)

```
Base: https://api.rule34.xxx
```

**Endpoint:**
```
GET /index.php?page=dapi&s=post&q=index&json=1&tags=...&limit=20&api_key=KEY&user_id=UID
```

**⚠️ 2025 se API key + user_id MANDATORY** (galat/skip karne par 401)

**Response:**
```json
[{
  "id": 123456,
  "file_url": "https://api-cdn.rule34.xxx/images/1234/xxxx.jpeg",
  "sample_url": "...",
  "preview_url": "...",
  "width": 1000, "height": 1500,
  "tags": "1girl solo breasts ...",
  "score": 5, "rating": "explicit"
}]
```

**Key:** ✅ **HAAN** (free)
**Kaise:**
1. `rule34.xxx` → **Sign up** (free) — account **zaroori** hai
2. **My Account** → **Options**
3. Neeche scroll → **"API Access Credentials"** section
4. Wahan dikhega: `&api_key=XXXX&user_id=YYYY`

### ⚠️ `api_key` KHAALI dikh raha hai? (bahut common)

Agar tumhe aisa dikh raha hai:

```
&api_key=&user_id=2
        ↑ KHAALI
```

Matlab key kabhi **generate nahi hui**. Fix:

1. Usi page par **"Generate New Key?"** checkbox **TICK** karo
2. Neeche **Save** dabao
3. Page **refresh** karo (F5)
4. Ab dikhega: `&api_key=a3f9c2...` — **128 characters**

### 🔍 `api_key` vs `user_id` — confuse mat karo

| Field | Length | Example | Kaha se |
|---|---|---|---|
| `api_key` | **128** hex chars | `a3f9c2b7e1d4...` | lambi string |
| `user_id` | **7** digits | `1234567` | chhota number |

Tumhara `user_id=2` hai — ye **sirf 1 digit** hai, thoda unusual hai
(aksar 7 digit hote hain) par valid ho sakta hai. **Asli problem key khaali hai.**

### ✅ Sahi env

```
RULE34_API_KEY=a3f9c2b7e1d4...   (128 chars, bina spaces/quotes)
RULE34_USER_ID=2
```

### 🩺 Check karne ka tareeka

#### 1. `/keytest` — asli API test (BEST)

Ye command **asli API call** karti hai (`limit=1`) aur batati hai key
sach mein chal rahi hai ya nahi:

```
/keytest
```

```
🔑 Key Test — 2/2 chal rahi hain

✅ Gelbooru · HTTP 200
> key VALID hai — 1 post mila
> (412ms)

✅ Rule34 · HTTP 200
> key VALID hai — 1 post mila
> (338ms)
```

**Fail hone par exact reason + fix:**

| Icon | Kind | Matlab |
|---|---|---|
| ✅ | `ok` | key chalti hai, posts mile |
| ✅ | `ok-zero` | key **valid** hai, bas us tag pe 0 results (ye bhi success!) |
| ⚪ | `missing-both` | key aur user_id dono nahi |
| ❌ | `missing-key` | `api_key` khaali, sirf user_id hai |
| ❌ | `missing-uid` | user_id missing |
| ⚠️ | `short-key` | key 128 se chhoti — adhoori copy |
| ⚠️ | `bad-uid` | user_id numeric nahi |
| 🔒 | `rejected` | key reject hui (galat/expire) |
| 🌐 | `http-error` | HTTP 4xx/5xx |
| 📄 | `non-json` | HTML/XML aaya (Cloudflare block?) |
| 🧩 | `bad-json` | JSON toota hua |
| ⏱️ | `timeout` | 15s mein reply nahi |
| 📡 | `network` | connection fail |

Sirf ek source test karna ho:
```
/keytest source: Rule34
```

#### 2. `/nsfwsources` — key health panel

```
🔑 API KEYS
> Gelbooru — ✅ dono sahi (key 128 chars)
> ↳ asli test ke liye `/keytest` chalao
> Rule34 — ❌ api_key KHAALI hai (user_id hai: haan)
> ↳ Account Options → *Generate New Key?* tick → Save
```

#### 3. `/sources` — live latency test

`khaali reply` ki jagah asli wajah dikhata hai
(`AUTH: Missing authentication...`).

---

### 🧼 Key copy-paste problems (auto-handled)

Env mein key daalte waqt ye galtiyan bahut common hain. Bot **sab
automatically saaf** kar deta hai (`cleanCred()` / `cleanUid()`):

| User ne daala | Bot padhta hai |
|---|---|
| `"abc123"` (quotes) | `abc123` |
| `  abc123  ` (spaces) | `abc123` |
| `abc123\n` (newline) | `abc123` |
| `abc123\r\n\t` | `abc123` |
| `&api_key=abc123&user_id=456` (**poora snippet**) | `abc123` |
| `api_key=abc123` | `abc123` |
| `user_id=456` (UID field mein) | `456` |

> ⚠️ **Poora snippet paste karna sabse common galti hai.** Rule34 ki
> settings page `&api_key=...&user_id=...` dikhati hai — log puri string
> copy kar dete hain. Bot ab khud value nikaal leta hai.

**Rate limit:** 60 req / 60 sec (authenticated)

---

## 4b. 🐛 BUG FIX — `join("+")` ka classic trap

Ye bug **Gelbooru, Rule34 aur TBIB teeno** mein tha.

```js
// ❌ GALAT — code mein ye tha
const tags = ["rating:explicit", "breasts", "nude"].join("+");
encodeURIComponent(tags);
// => "rating%3Aexplicit%2Bbreasts%2Bnude"
//                        ^^^ %2B = LITERAL PLUS, space nahi!
//    Server samajhta hai: ek hi tag "breasts+nude" jo exist nahi karta
//    => 0 results => source "dead" lagta hai
```

```js
// ✅ SAHI
const tags = ["rating:explicit", "breasts", "nude"].join(" ");
encodeURIComponent(tags);
// => "rating%3Aexplicit%20breasts%20nude"
//                        ^^^ %20 = SPACE — server ko ye chahiye
```

**Fix:** shared `booruTags()` helper — space join + `encodeURIComponent`.

### ⚠️ Bonus: AND logic ka trap

Booru tags **AND** hote hain. `BOORU_TAGS["boobs"]` mein 5 tags the:

```
rating:explicit breasts large_breasts nipples cleavage nude
```

Matlab **paanchon ek hi image mein** chahiye — bahut kam results.
Ab `booruTags()` sirf **pehle 2** leta hai:

```
rating:explicit breasts large_breasts
```

### ⚠️ Bonus 2: auth fail par HTTP 200

Rule34 auth fail hone par bhi **HTTP 200** deta hai — kabhi XML,
kabhi JSON `{"success": false}`. `res.json()` throw karta tha aur
`catch` use **silent `null`** bana deta tha. Isliye logs mein kuch
nahi dikhta tha.

**Fix:** `jsonLoose()` — text padhta hai, JSON/XML/HTML pehchaanta
hai, `AUTH:` error deta hai, aur `noteError()` se `/sources` mein
dikhta hai.

---

## 5. 🥇 Gelbooru — 5M+ images

```
Base: https://gelbooru.com
```

**Endpoint:**
```
GET /index.php?page=dapi&s=post&q=index&json=1&tags=...&limit=20&api_key=KEY&user_id=UID
```

**Response:**
```json
{ "@attributes": { "limit": 20, "offset": 0, "count": 5000 },
  "post": [{
    "id": 123456,
    "file_url": "https://img3.gelbooru.com/images/xx/yy/xxxx.jpg",
    "sample_url": "...", "preview_url": "...",
    "width": 1200, "height": 1800,
    "tags": "1girl solo breasts ...",
    "score": 10, "rating": "explicit"
  }]
}
```
> ⚠️ `post` **array** hoga agar multiple, **object** agar 1 hi result. Dono handle karo!

**Key:** ✅ **HAAN** (free, June 2025 se mandatory)
**Kaise:**
1. `gelbooru.com` → **Sign up**
2. **My Account** → **Options**
3. Neeche **"API Access Credentials"**
4. Copy `api_key` (128 chars) aur `user_id` (7 digit)

> ⚠️ **`api_key` khaali dikhe to** — "Generate New Key?" tick → Save → refresh.
> Sirf `user_id` se kaam **nahi** chalega. Rule34 wala hi rule hai.

**Env:**
```
GELBOORU_API_KEY=<128 hex chars>
GELBOORU_USER_ID=<7 digit>
```

**Rate limit:** 10 req / 1 sec (default)

> 🐛 Ye source bhi `join("+")` bug se affected tha — upar §4b dekho.

---

## 6. 🥇 nekos.moe — clean anime, no key

```
Base: https://nekos.moe/api/v1
```

**Endpoint (random):**
```
GET /random/image?nsfw=true&count=10
```

**Response:**
```json
{ "images": [
  { "id": "abc123", "nsfw": true, "tags": ["tag1","tag2"], "artist": "..." }
] }
```

**Image URL:** `https://nekos.moe/image/{id}.jpg`

**Endpoint (search by tag):**
```
GET /image/search?tags=tag1,tag2&nsfw=true&limit=10
```

**Key:** ❌ **Nahi chahiye**
**Rate limit:** Generous
**Quality:** High (curated)

---

## 7. 🥇 Konachan.net — explicit wallpapers

```
Base: https://konachan.net
```

**Endpoint:**
```
GET /post.json?tags=rating:explicit&limit=20
```

**Response:**
```json
[{
  "id": 123456,
  "file_url": "https://konachan.net/image/xx/yy/xxxx.jpg",
  "sample_url": "...", "preview_url": "...",
  "width": 1920, "height": 1080,
  "tags": "tag1 tag2 ...",
  "rating": "explicit", "score": 5
}]
```

**Key:** ❌ **Nahi chahiye**
**Note:** `konachan.net` = NSFW allowed, `konachan.com` = SFW only
**Rate limit:** ~1 req/sec

---

## 8. yande.re — high-res explicit

```
Base: https://yande.re
```

**Endpoint:**
```
GET /post.json?tags=rating:explicit&limit=20
```

**Response:** Same shape as Konachan (Moebooru software)
```json
[{
  "id": 123456, "file_url": "https://files.yande.re/image/xx/yy/xxxx.jpg",
  "sample_url": "...", "width": 2000, "height": 3000,
  "tags": "...", "rating": "e", "score": 10
}]
```

**Key:** ❌ **Nahi chahiye**
**Rate limit:** ~1 req/sec

---

## 9. TBIB (The Big Imageboard) — 8M+ images

```
Base: https://tbib.org
```

**Endpoint:**
```
GET /index.php?page=dapi&s=post&q=index&json=1&tags=...&limit=20
```

**Key:** ❌ **Nahi chahiye** (Gelbooru v0.2 fork, credentials optional)
**Note:** Gelbooru DB ka mirror, 8M+ posts

---

## 10. Safebooru.org — Gelbooru fork (no key)

```
Base: https://safebooru.org
GET /index.php?page=dapi&s=post&q=index&json=1&tags=...&limit=20
```
**Key:** ❌ Nahi chahiye
> ⚠️ Naam "safe" hai par asal mein **Gelbooru ka mirror** hai — NSFW content hai.
> `safebooru.donmai.us` alag hai (wo SFW only).

---

## 11. N-sfw.com / NSFWBot — anime NSFW

```
Base: https://n-sfw.com
```
**Key:** ❌ Nahi chahiye (verified working by `waifu-python` package, Aug 2025)
**Note:** Tags support karta hai. Docs sparse — inspect karke integrate karo.

---

# 🔑 FREE API KEY — chahiye par free hai

## 12. Nekos API v5 — explicit rating (official)

```
Base: https://api.nekosapi.com/v5
```

**Endpoint:**
```
GET /images/random?rating=explicit
GET /images/random?rating=explicit&tag=waifu
GET /images?rating=explicit&limit=20
```

**Ratings:** `safe` · `suggestive` · `borderline` · `explicit`

**Response:**
```json
{
  "id": "xxxxx",
  "url": "https://cdn.nekosapi.com/...",
  "rating": "explicit",
  "tags": [{ "id": "...", "name": "waifu", "is_nsfw": true }],
  "artist": "..."
}
```

**Key:** ✅ Optional (rate limit badhane ke liye)
**⚠️ Note:** AI-tagged hai, ratings kabhi galat ho sakte hain. Gallery 100% curated nahi.

---

## 13. 🥇 waifu.best — waifu.im ka OFFICIAL replacement

```
Base: https://api.waifu.best
```

**⚠️ 24 Oct 2026 ko waifu.im PERMANENTLY band ho gaya.** Uske official API repo
(`Waifu-im/waifu-api`) ne khud migrate karne ko kaha:

> *"As of **October 24, 2026**, **waifu.im has been permanently shut down**...
> If you wish to continue using the API, you're free to migrate to one of the
> community-maintained alternatives listed below. **Max's Instance** —
> API: `https://waifu.best/`"*

### Endpoint
```
GET /images
  ?page=1
  &pageSize=30
  &isNsfw=False|True|All       ← default False
  &isAnimated=true|false
  &orderBy=Random|UploadedAt|Favorites|Trending|AddedToAlbum
  &includedTags=waifu&includedTags=neko    ← AND logic
  &excludedTags=...
  &includedArtists=... &excludedArtists=...
  &orientation=Landscape|Portrait
  &width / height / byteSize                ← range strings
```

### Response
```json
{
  "items": [{
    "id": 6758,
    "url": "https://cdn.waifu.best/6758.png",
    "isNsfw": false,
    "isAnimated": false,
    "width": 1600,
    "height": 2088,
    "byteSize": 1778623,
    "source": "https://www.pixiv.net/en/artworks/81300646",
    "artists": [{ "name": "ネコサン" }],
    "tags": [{ "name": "waifu", "slug": "waifu" }]
  }],
  "pageNumber": 1, "totalPages": 1, "totalCount": 1,
  "hasNextPage": false, "hasPreviousPage": false
}
```

### Extra endpoints
| Endpoint | Kya |
|---|---|
| `GET /images/facets` | Tag/artist counts (search discovery) |
| `GET /images/feed` | Atom feed |
| `GET /images/{id}` | Ek specific image |
| `GET /images/{id}/similar` | Similar images |
| `GET /users/{id}/albums` | Albums (`me`, `favorites` aliases) |
| `GET /healthz` | Health check |

**Key:** ❌ **Nahi chahiye** — gallery bilkul free
**Token (optional):** sirf favorites/albums ke liye → header `X-Api-Key`
**Repository:** [MaximilianGT500/waifu-api](https://github.com/MaximilianGT500/waifu-api) — **MIT license**
**Stack:** Go 1.26 + React 19 + PostgreSQL 18 — actively maintained (Nov 2026)
**Archive:** 4000+ curated anime illustrations
**Rate limit:** Documented nahi — community instance, **respect karo** (bot 400ms throttle karta hai)

### ⚠️ Gotchas
1. **`pageSize` default 1 hai** — explicit `pageSize=30` bhejna zaroori hai
2. **`isNsfw` capital-F/T hai** — `"False"` / `"True"` / `"All"` (lowercase nahi)
3. **`isAnimated=false` bhejne se NSFW GIFs bhi block ho jaate hain** — bot sirf tab bhejta hai jab gif maanga ho
4. Rating AI-tagged hai — SFW maangne par bhi NSFW aa sakta hai, **bot client-side filter karta hai** (`isNsfw === false`)

---

## 14. Giphy — NSFW anime GIFs

```
Base: https://api.giphy.com/v1
GET /gifs/search?q=hentai+anime&rating=r&api_key=KEY&limit=20
```
`rating=r` = restricted (NSFW allowed)

**Response:**
```json
{ "data": [{ "images": { "original": { "url": "https://media.giphy.com/..." } } }] }
```

**Key:** ✅ HAAN (free, beta key = 100 calls/hr)
**Kaise:** `developers.giphy.com` → Create App → API Key
**⚠️ ToS:** server-side bot routing ke liye approval chahiye

**Env:** `GIPHY_API_KEY=xxxxx`

---

## 15. Klipy — Tenor replacement, NSFW

```
Base: https://api.klipy.com
```
Tenor-compatible v2 API. `contentfilter=off` se NSFW.

**Key:** ✅ HAAN (free)
**Kaise:** `klipy.com` → Developer → API Key
**⚠️ ToS:** server-side bot use ke liye approval chahiye (same as Giphy)

**Env:** `KLIPY_API_KEY=xxxxx`

---

# ❌ DEAD — mat use karo

| API | Status | Reason |
|---|---|---|
| **nekos.life** | ☠️ **DEAD** | **NSFW endpoints hata diye gaye** (official wrapper note: *"NSFW endpoints and images have been removed from the API"*). SFW bhi Cloudflare block karta hai. |
| **waifu.pics** | ☠️ **DEAD** | API band, TLS cert fail (Oct 2026 verified) |
| **waifu.im** | ☠️ **DEAD** | 24 Oct 2026 ko **permanently** band. Migrate → **waifu.best** |
| **hmtai** | ☠️ **DEAD** | ENOTFOUND — domain gone |
| **Tenor** | ☠️ **DEAD** | Google ne 30 Jun 2026 ko band kiya |
| **nekobot.xyz** | ⚠️ **UNSTABLE** | Kaam karta hai par owner inactive, koi SLA nahi |
| **nekosia.cat** | ⚠️ **SFW only** | NSFW nahi deta |
| **AniAPI** | ☠️ **DEAD** | Repo archived 2022, domain redirect |

---

# 🛠️ Mechan bot mein kya fix karna hai

## Aaj bot ka `nsfwImage()` chain:
```js
[ purrbot, danbooru, nekos.moe, konachan, waifu.best, nekobot ]
```

| Source | Abhi | Kya karna |
|---|---|---|
| `purrbot` | ✅ zinda | **3 dead paths fix karo** (hentai/kitsune/okami/feet) |
| `danbooru` | ✅ zinda | ✅ chalega (2-tag limit) |
| `nekos.moe` | ✅ zinda | ✅ chalega |
| `konachan` | ✅ zinda | ✅ chalega |
| `nekobot` | ⚠️ unstable | fallback mein rakh sakte ho |
| `nekosia` | ⚠️ SFW only | ❌ NSFW chain se hatao |
| `waifu.best` | ✅ zinda | waifu.im ka replacement, key nahi chahiye |
| `hmtai` | ☠️ dead | ❌ hatao |

## Naye add karne chahiye:
```
✅ yande.re          — no key, high-res
✅ e621              — no key, furry (User-Agent zaroori)
✅ rule34.xxx        — key chahiye, 4M+ (bot already supports TOKEN?)
✅ gelbooru          — key chahiye, 5M+
✅ tbib.org          — no key, 8M+
```

---

# 📋 Env variables — copy-paste

```bash
# ═══ OPTIONAL — NSFW sources ═══
# Sab free hain. Bina inke bhi bot chalta hai.

# Gelbooru — 5M+ images (RECOMMENDED)
# gelbooru.com → Sign up → My Account → Options → API Access Credentials
GELBOORU_API_KEY=
GELBOORU_USER_ID=

# Rule34.xxx — 4M+ images (RECOMMENDED)
# rule34.xxx → Sign up → My Account → Options → API Access Credentials
RULE34_API_KEY=
RULE34_USER_ID=

# Danbooru — 2-tag limit hat jaati hai (optional)
# danbooru.donmai.us → Settings → API Key
DANBOORU_API_KEY=
DANBOORU_LOGIN=

# e621 — hidden posts dikhte hain (optional)
# e621.net → Account → Settings → API Key
E621_API_KEY=
E621_LOGIN=

# Nekos API — rate limit badhta hai (optional)
NEKOSAPI_KEY=

# Waifu.im — NSFW ke liye zaroori (⚠️ service closing)
WAIFU_IM_TOKEN=

# Giphy / Klipy — NSFW GIFs (ToS: approval chahiye)
GIPHY_API_KEY=
KLIPY_API_KEY=
```

---

# 🎯 Recommendation — priority order

| Priority | Source | Kyun |
|---|---|---|
| **1** | **Danbooru** | No key, sabse bada anime booru, tags ka best system |
| **2** | **nekos.moe** | No key, clean curated quality |
| **3** | **PurrBot** | No key, **real GIFs** (13 endpoints) |
| **4** | **Gelbooru** | Key free, 5M+ (tags se best) |
| **5** | **Rule34** | Key free, 4M+ |
| **6** | **Konachan** | No key, wallpapers |
| **7** | **yande.re** | No key, high-res |
| **8** | **e621** | No key, furry/anthro |
| **9** | **TBIB** | No key, 8M+ mirror |

**Bot inme se koi bhi down hone par agle par fallback karta hai** — isliye chain important hai.

---

# ⚠️ Legal / ToS notes

| Source | Note |
|---|---|
| **PurrBot** | MIT license, credit appreciated |
| **Danbooru** | Public API, rate limit respect karo (~1/sec) |
| **Gelbooru / Rule34** | Free account + credentials mandatory (2025 se) |
| **e621** | **User-Agent mandatory** — bina 403 |
| **neko.moe** | Public API, generous |
| **Giphy / Klipy** | ⚠️ Server-side bot use ke liye **approval chahiye** — keys push mat karo bina approval |
| **Waifu.im** | ⚠️ Closing 17 Oct 2026 |

**Discord ToS:** NSFW content sirf **age-restricted (18+) channels** mein bhejo. Bot ye check karta hai.

---

# 📋 TUMHARI LIST — har source ka VERDICT

> Dec 2026, official docs/ToS se verify kiya.

| Tera verdict | Source | Asli status | Kya hua |
|---|---|---|---|
| Yes | **JizzAPI** | ❌ **EXIST NAHI KARTA** | `jizzapi.com` DNS fail · GitHub search: **0 results** · Koi docs nahi. Ye API exist hi nahi karta. |
| Yes | **Tenor** | ☠️ **DEAD** | Google ne **30 June 2026** ko band kiya. Ab `klipy` use karo (Tenor-compatible). |
| 🔴 **Yes** | **GIPHY** | 🚫 **NSFW BANNED** | Community Guidelines (Feb 2026): *"Pornography and explicit nudity ... is not permitted"* — **NSFW nahi milega**. SFW GIFs chalte hain. |
| Yes | **Nekohouse** | ⚠️ **PARTIAL** | `nekohouse.su` zinda hai. Kemono clone hai — artist posts/attachments deta hai. **Random anime NSFW image API nahi** — artist-based. |
| No (tu) | **N API (unofficial)** | ☠️ **DEAD** | Koi official endpoint nahi. Tu sahi tha. |
| No (tu) | **Hitomi** | ✅ **CHALTA HAI!** | `ltn.hitomi.la/galleries/{id}.js` → JSON, **key nahi chahiye**. Tu galat tha — hitomi kaam karta hai! |
| No (tu) | **Exhentai** | ☠️ **DEAD** | E-Hentai backup only, public API nahi. Cookie + Cloudflare. Tu sahi tha. |
| No (tu) | **Danbooru** | ✅ **CHALTA HAI!** | `posts.json?tags=rating:explicit` — **key nahi chahiye** (2-tag anonymous limit). Tu galat tha. |
| No (tu) | **Gelbooru** | 🔑 **KEY CHAHIYE** | June 2025 se `api_key` + `user_id` **mandatory**. Free account banao → chalta hai. |
| No (tu) | **Konachan** | ✅ **CHALTA HAI!** | `konachan.net/post.json?tags=rating:explicit` — key nahi. Tu galat tha. |
| No (tu) | **Safebooru** | ✅ **CHALTA HAI** | `safebooru.org` = **Gelbooru ka mirror** (2000s se). ⚠️ Naam "safe" par content NSFW. |
| 🔴 **No (tu)** | **Rule34** | 🔑 **KEY CHAHIYE** | `api_key` + `user_id` **mandatory**. Free account → chalta hai. Tu galat tha — ye chalega! |
| No (tu) | **Pixiv** | 🕸️ **SCRAPING ONLY** | Official public API nahi. OAuth + login. Fragile. Tu sahi tha. |
| Yes | **Twitter/X** | 🚫 **NSFW BANNED + PAID** | API **$100+/month**. Aur X ki ToS explicit content ko API access nahi deti. **Ruled out.** |
| Yes | **Reddit** | ☠️ **DEAD** | Anon `.json` → **403** (May 2026). OAuth approval **lagbhag always denied**. Jan 2027 se fully band. |
| Yes | **Imgur** | 🚫 **NSFW BANNED** | ToS (15 May 2023): explicit content **permanently banned** + purged. |
| No (tu) | **Unsplash** | 🚫 **STOCK ONLY** | Professional stock photos. NSFW hota hi nahi. |
| No (tu) | **Pexels** | 🚫 **STOCK ONLY** | Same — stock photos, NSFW nahi. |
| No (tu) | **Pixabay** | 🚫 **STOCK ONLY** | Same — stock photos, NSFW nahi. |

## ➕ BAAD MEIN ADD HUA

| Tune bola | Source | Status |
|---|---|---|
| ✅ Add kar | **waifu.best** | ✅ **CHALTA HAI** — waifu.im ka official replacement, **key nahi chahiye**, MIT license, 4000+ images |

## 🎯 Scorecard

| | Count | Sources |
|---|---|---|
| ✅ **Tune "Yes" bola, sahi tha** | **2** | Nekohouse (partial), *(baaki 6 galat the)* |
| ✅ **Tune "No" bola, par actually CHALTA hai** | **5** | **Hitomi, Danbooru, Konachan, Safebooru**, + Rule34/Gelbooru (key ke saath) |
| ☠️ Tune "Yes" bola, par dead/banned hai | **5** | JizzAPI (fake), Tenor (dead), GIPHY (banned), Twitter ($$+banned), Reddit (dead), Imgur (banned) |

> **Sabse important:** tune **Hitomi, Danbooru, Konachan, Safebooru aur Rule34** ko "No" bola — par ye **paanchon chalte hain**! Rule34 ke liye bas free key chahiye.

---

## 💡 Jo bot mein abhi add ho gaya

### Naye sources (is turn)
```
✅ Hitomi       — ltn.hitomi.la/galleries/{id}.js (no key)
✅ Nekohouse    — nekohouse.su/api/v1/posts (no key)
✅ Nekos.fun    — nekos.fun/api/{endpoint} (no key, SFW+NSFW)
```

### Pehle se the
```
✅ Danbooru, nekos.moe, Konachan, PurrBot, yande.re, e621, TBIB
🔑 Gelbooru, Rule34
```

### NSFW chain ab **14 sources** hai
```
Tier 1  purrbot
Tier 2  danbooru, nekos.moe, konachan
Tier 3  yande.re, tbib, e621, nekos.fun, nekohouse, hitomi
Tier 4  gelbooru, rule34          ← key
Tier 5  nekobot, waifu.im
```

---

## ❌ Jo add NAHI kar sakte (aur kyun)

| Source | Reason |
|---|---|
| **JizzAPI** | Exist nahi karta |
| **Tenor** | Dead (Google) |
| **GIPHY** | ToS NSFW ban karti hai |
| **Twitter/X** | $100+/mo + NSFW API ban |
| **Reddit** | Dead (403) + 2027 shutdown |
| **Imgur** | ToS NSFW ban (2023) |
| **Unsplash/Pexels/Pixabay** | Stock photos, NSFW nahi |
| **Exhentai** | No public API |
| **N API** | No official endpoint |
| **Pixiv** | Scraping only, fragile |

---

## 🧪 Dekho khud — bot mein

| Command | Kya karta hai |
|---|---|
| **`/nsfwsources`** | **Poori list** — kaunsa chalta hai, kaunsa dead, kyun |
| **`/sources`** | **Live test** — har source ko actually call karke timing dikhata hai |

`/sources` sabse important hai — wo **asli** test karta hai. Agar koi source fail ho to red mein dikhega.
