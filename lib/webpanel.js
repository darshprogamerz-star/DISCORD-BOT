/**
 * lib/webpanel.js — 🎛️ Mechan Control Panel (v2)
 *
 * URL: /panel
 * Login: HTTP Basic auth (PANEL_USERNAME + PANEL_PASSWORD env vars)
 *
 * Kya control hota hai:
 *   DISCORD SIDE
 *     • Bot on/off, chat on/off, proactive on/off
 *     • Guilds list + per-guild info
 *     • Users list / search / detail / edit (level, hearts, xp, outfit, isBf)
 *     • DM bhejo (Mechan banke)
 *     • Broadcast sabko (safe delay ke saath)
 *     • Channels (jo bot dekh sakta hai) → wahan message bhejo
 *
 *   WEBSITE SIDE
 *     • Web chat on/off, Real mode button on/off, voice on/off
 *     • Live web sessions list (kaun online hai, kitne msgs)
 *     • Kisi bhi web session ka real/nsfw toggle
 *
 *   SHARED
 *     • Live stats (uptime, RAM, ping, guilds, users, msgs)
 *     • Runtime settings — sab live, restart ke bina
 *     • NSFW global switch
 *     • XP / hearts per message tuning
 *     • Maintenance mode + message
 *     • Data export (JSON download)
 *
 * Koi extra dependency nahi — pure Node http + vanilla HTML/CSS/JS.
 */

const http = require("http");
const PANEL_AUTH = require("./panel-auth");

// ────────────────────────────────────────────────────────────
//  helpers
// ────────────────────────────────────────────────────────────
function readBody(req, limit = 1024 * 512) {
  return new Promise((resolve) => {
    let data = "";
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) {
        req.destroy();
        resolve({});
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
    req.on("error", () => resolve({}));
  });
}

function send(res, code, body, headers = {}) {
  const isJson = typeof body === "object" && body !== null;
  if (res.headersSent) return;
  res.writeHead(code, {
    "Content-Type": isJson ? "application/json; charset=utf-8" : "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    ...headers,
  });
  res.end(isJson ? JSON.stringify(body) : body);
}

function json(res, code, obj) {
  return send(res, code, obj);
}

// 📷 photo upload — panel se Discord par asli file bhejne ke liye
let UPL = null;
try { UPL = require("./upload"); } catch (e) { console.warn("panel: upload module nahi mila"); }

// 📜 transcripts — "user ne kya chat kiya" tab ke liye
let TX = null;
try { TX = require("./transcript"); } catch (e) { console.warn("panel: transcript module nahi mila"); }

function fmtUptime(sec) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m`;
  return `${Math.round(sec)}s`;
}

function ago(ts) {
  if (!ts) return "kabhi nahi";
  const d = Math.floor((Date.now() - ts) / 1000);
  if (d < 60) return `${d}s pehle`;
  if (d < 3600) return `${Math.floor(d / 60)}m pehle`;
  if (d < 86400) return `${Math.floor(d / 3600)}h pehle`;
  return `${Math.floor(d / 86400)}d pehle`;
}

function hasForeignOrigin(req) {
  const source = req.headers.origin || req.headers.referer;
  if (!source) return false; // Non-browser clients may omit both headers.
  try {
    const sourceUrl = new URL(source);
    const requestHost = String(req.headers.host || "").toLowerCase();
    return !requestHost || sourceUrl.host.toLowerCase() !== requestHost;
  } catch {
    return true;
  }
}

// ────────────────────────────────────────────────────────────
//  main handler
// ────────────────────────────────────────────────────────────
function createPanelHandler(deps) {
  const { config, store, client, runtime, liveStatus, W } = deps;

  const getLive =
    typeof liveStatus === "function"
      ? liveStatus
      : () => ({ ready: false, status: "unknown", wsPing: -1 });

  const DATA = () => (store.isReady && store.isReady() ? store.get() : { users: {}, global: {} });

  return async function handlePanel(req, res) {
    const auth = PANEL_AUTH.authorize(req);
    if (!auth.ok) {
      const headers = auth.status === 401
        ? { "WWW-Authenticate": 'Basic realm="Mechan Admin Panel", charset="UTF-8"' }
        : {};
      res.writeHead(auth.status, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        ...headers,
      });
      return res.end(JSON.stringify({ error: auth.error }));
    }

    let url;
    try {
      url = new URL(req.url, "http://localhost");
    } catch {
      return send(res, 400, "bad request");
    }
    const path = url.pathname.replace(/\/+$/, "") || "/panel";

    // ── PAGE ──
    if (path === "/panel") {
      return send(res, 200, PANEL_HTML);
    }

    if (!path.startsWith("/panel/api/")) {
      // favicon spam roko
      if (path === "/panel/favicon.ico") {
        res.writeHead(204, { "Cache-Control": "public, max-age=86400" });
        return res.end();
      }
      return send(res, 404, PAGE_404);
    }

    const route = path.slice("/panel/api/".length);
    const method = req.method || "GET";

    // Basic Auth alone does not prevent a browser from attaching saved
    // credentials to a cross-site request. Reject foreign browser origins
    // on every state-changing panel API method.
    if (["POST", "PUT", "PATCH", "DELETE"].includes(method) && hasForeignOrigin(req)) {
      return json(res, 403, { error: "cross-origin request blocked" });
    }

    try {
      // ══════════════════════════════════════════════
      //  STATS
      // ══════════════════════════════════════════════
      if (route === "stats" && method === "GET") {
        const d = DATA();
        const users = d.users || {};
        let msgs = 0;
        let hearts = 0;
        let activeToday = 0;
        const dayAgo = Date.now() - 86400000;
        for (const u of Object.values(users)) {
          msgs += (u.stats && u.stats.messages) || 0;
          hearts += u.hearts || 0;
          if ((u.lastSeen || 0) > dayAgo) activeToday++;
        }
        const mem = process.memoryUsage();
        const L = getLive();
        const rt = runtime ? runtime.get() : {};

        // web sessions
        let webSessions = 0;
        let webReal = 0;
        let webNsfw = 0;
        try {
          if (W && W.stats) {
            const ws = W.stats();
            webSessions = ws.count || 0;
            webReal = ws.real || 0;
            webNsfw = ws.nsfw || 0;
          }
        } catch (_) {}

        return json(res, 200, {
          bot: {
            ready: !!L.ready,
            status: L.status || "unknown",
            tag: client?.user?.tag || null,
            avatar: client?.user?.displayAvatarURL?.() || null,
            uptimeSec: Math.round(process.uptime()),
            uptime: fmtUptime(process.uptime()),
            wsPing: Number.isFinite(L.wsPing) && L.wsPing >= 0 ? Math.round(L.wsPing) : -1,
            guilds: client?.guilds?.cache?.size || 0,
            disconnects: L.disconnects || 0,
            reconnects: L.reconnects || 0,
            lastError: L.lastError || null,
            lastReadyAt: L.lastReadyAt || 0,
          },
          data: {
            totalUsers: Object.keys(users).length,
            activeToday,
            messages: msgs,
            hearts,
            webSessions,
            webReal,
            webNsfw,
          },
          mem: {
            rss: Math.round(mem.rss / 1048576),
            heap: Math.round(mem.heapUsed / 1048576),
            limit: Math.round((require("os").totalmem() / 1048576)),
          },
          runtime: rt,
          node: process.version,
          env: process.env.NODE_ENV || "production",
          dataDir: process.env.DATA_DIR || "./data",
        });
      }

      // ══════════════════════════════════════════════
      //  DISCORD — GUILDS / CHANNELS
      // ══════════════════════════════════════════════
      if (route === "guilds" && method === "GET") {
        const out = [];
        try {
          for (const [, g] of client?.guilds?.cache || []) {
            out.push({
              id: g.id,
              name: g.name,
              icon: g.iconURL?.() || null,
              members: g.memberCount || 0,
              channels: g.channels?.cache?.size || 0,
              ownerId: g.ownerId || null,
              joinedAt: g.joinedTimestamp || 0,
            });
          }
        } catch (e) {
          console.warn("panel guilds:", e.message);
        }
        out.sort((a, b) => b.members - a.members);
        return json(res, 200, { guilds: out });
      }

      if (route.startsWith("channels/") && method === "GET") {
        const gid = route.split("/")[1];
        const g = client?.guilds?.cache?.get(gid);
        if (!g) return json(res, 404, { error: "guild nahi mila" });
        const chans = [];
        for (const [, c] of g.channels.cache) {
          // 0 = text, 5 = announcement, 15 = forum, 2 = voice
          if (![0, 5, 15, 2].includes(c.type)) continue;
          chans.push({
            id: c.id,
            name: c.name,
            type: c.type,
            nsfw: !!c.nsfw,
            position: c.rawPosition ?? c.position ?? 0,
          });
        }
        chans.sort((a, b) => a.position - b.position);
        return json(res, 200, { guild: { id: g.id, name: g.name }, channels: chans });
      }

      // ══════════════════════════════════════════════
      //  DISCORD — USERS
      // ══════════════════════════════════════════════
      if (route === "users" && method === "GET") {
        const d = DATA();
        const q = (url.searchParams.get("q") || "").toLowerCase();
        const sort = url.searchParams.get("sort") || "messages";
        const limit = Math.min(500, parseInt(url.searchParams.get("limit"), 10) || 200);

        let list = Object.entries(d.users || {}).map(([id, u]) => {
          const isWeb = id.startsWith("web:");
          return {
            id,
            web: isWeb,
            name: u.name || null,
            level: u.level || 1,
            xp: u.xp || 0,
            hearts: u.hearts || 0,
            messages: (u.stats && u.stats.messages) || 0,
            streak: u.streak || 0,
            outfit: u.outfit || "hoodie",
            isBf: !!u.isBf,
            lastSeen: u.lastSeen || 0,
            lastSeenAgo: ago(u.lastSeen),
          };
        });

        if (q) {
          list = list.filter(
            (u) =>
              (u.name || "").toLowerCase().includes(q) ||
              u.id.toLowerCase().includes(q)
          );
        }

        if (sort === "level") list.sort((a, b) => b.level - a.level);
        else if (sort === "hearts") list.sort((a, b) => b.hearts - a.hearts);
        else if (sort === "recent") list.sort((a, b) => b.lastSeen - a.lastSeen);
        else list.sort((a, b) => b.messages - a.messages);

        return json(res, 200, { users: list.slice(0, limit), total: list.length });
      }

      const mUser = route.match(/^user\/(.+)$/);
      if (mUser && method === "GET") {
        const uid = decodeURIComponent(mUser[1]);
        const d = DATA();
        const u = (d.users || {})[uid];
        if (!u) return json(res, 404, { error: "user nahi mila" });
        return json(res, 200, { user: u, id: uid });
      }

      if (mUser && mUser[1].length < 60 && method === "POST") {
        const uid = decodeURIComponent(mUser[1]);
        const body = await readBody(req);
        const d = DATA();
        const u = (d.users || {})[uid];
        if (!u) return json(res, 404, { error: "user nahi mila" });

        const num = (v, dflt) => (Number.isFinite(+v) ? +v : dflt);
        if (typeof body.name === "string") u.name = body.name.slice(0, 60) || null;
        if (body.hearts != null) u.hearts = Math.max(0, num(body.hearts, u.hearts));
        if (body.level != null) u.level = Math.max(1, Math.min(100, num(body.level, u.level)));
        if (body.xp != null) u.xp = Math.max(0, num(body.xp, u.xp));
        if (body.streak != null) u.streak = Math.max(0, num(body.streak, u.streak));
        if (body.mood !== undefined) u.mood = body.mood ? String(body.mood).slice(0, 40) : null;
        if (typeof body.outfit === "string") u.outfit = body.outfit.slice(0, 40);
        if (typeof body.isBf === "boolean") u.isBf = body.isBf;
        if (body.afk !== undefined) u.afk = body.afk || null;
        if (Array.isArray(body.facts)) {
          u.facts = body.facts
            .map((f) => String(f).slice(0, 200))
            .filter(Boolean)
            .slice(0, 40);
        }
        await store.save();
        return json(res, 200, { ok: true, user: u });
      }

      if (mUser && method === "DELETE") {
        const uid = decodeURIComponent(mUser[1]);
        const d = DATA();
        if (!(d.users || {})[uid]) return json(res, 404, { error: "user nahi mila" });
        delete d.users[uid];
        // uski history bhi
        for (const key of Object.keys(d.channels || {})) {
          if (key.endsWith(`:${uid}`)) delete d.channels[key];
        }
        await store.save();
        return json(res, 200, { ok: true, deleted: uid });
      }

      // ══════════════════════════════════════════════
      //  DISCORD — DM
      // ══════════════════════════════════════════════
      if (route === "dm" && method === "POST") {
        // 📷 photo ke saath → 6MB base64 ≈ 8MB JSON, isliye bada limit
        const body = await readBody(req, 9 * 1024 * 1024);
        const userId = String(body.userId || "").trim();
        const message = String(body.message || "").trim();
        const image = body.image ? String(body.image).trim() : null;
        const photo = body.photo || null;   // 📷 base64 data URL (upload)

        if (!userId) return json(res, 400, { error: "user ID khaali hai" });
        if (!message && !photo) return json(res, 400, { error: "message ya photo zaroori hai" });

        // 📷 photo validate karo PEHLE — taaki galat file ka error mile,
        //    "bot offline" ka nahi (order matter karta hai).
        let att = null;
        if (photo) {
          if (!UPL) return json(res, 400, { error: "upload module missing" });
          try {
            const { buf, mime } = UPL.parseDataUrl(photo);
            att = UPL.toAttachment(buf, mime);
          } catch (e) {
            return json(res, 400, { error: e.message || "photo galat hai" });
          }
        }

        if (!client?.isReady?.()) {
          return json(res, 400, { error: "bot online nahi hai — Discord se connect nahi" });
        }

        try {
          const user = await client.users.fetch(userId);
          if (!user) return json(res, 400, { error: "user nahi mila" });
          const payload = { content: message.slice(0, 1900) || undefined };
          if (att) {
            payload.files = [att];
            if (!payload.content) payload.content = "💕";
          }
          if (image && /^https?:\/\//i.test(image)) {
            payload.embeds = [{ image: { url: image } }];
          }
          await user.send(payload);
          return json(res, 200, { ok: true, sentTo: user.tag || user.username, photo: !!att });
        } catch (e) {
          const msg =
            e.code === 50007
              ? "User ne DMs band kar rakhe hain (ya bot ko block kiya)"
              : e.code === 10013
                ? "Aisa koi user nahi hai"
                : e.message || "send fail";
          return json(res, 200, { ok: false, error: msg });
        }
      }

      // ══════════════════════════════════════════════
      //  DISCORD — CHANNEL MESSAGE
      // ══════════════════════════════════════════════
      if (route === "channelmsg" && method === "POST") {
        const body = await readBody(req, 9 * 1024 * 1024);   // 📷 photo */

        const channelId = String(body.channelId || "").trim();
        const message = String(body.message || "").trim();
        const photo = body.photo || null;
        if (!channelId) return json(res, 400, { error: "channel chuno pehle" });
        if (!message && !photo) return json(res, 400, { error: "message ya photo zaroori hai" });

        let att = null;
        if (photo) {
          if (!UPL) return json(res, 400, { error: "upload module missing" });
          try {
            const { buf, mime } = UPL.parseDataUrl(photo);
            att = UPL.toAttachment(buf, mime);
          } catch (e) {
            return json(res, 400, { error: e.message || "photo galat hai" });
          }
        }

        if (!client?.isReady?.()) return json(res, 400, { error: "bot online nahi" });

        try {
          const ch = await client.channels.fetch(channelId);
          if (!ch || !ch.send) return json(res, 400, { error: "channel nahi mila" });
          const payload = { content: message.slice(0, 1900) || undefined };
          if (att) {
            payload.files = [att];
            if (!payload.content) payload.content = "💕";
          }
          await ch.send(payload);
          return json(res, 200, { ok: true, photo: !!att });
        } catch (e) {
          return json(res, 200, { ok: false, error: e.message || "send fail" });
        }
      }

      // ══════════════════════════════════════════════
      //  DISCORD — BROADCAST
      // ══════════════════════════════════════════════
      if (route === "broadcast" && method === "POST") {
        const body = await readBody(req);
        const message = String(body.message || "").trim();
        const limit = Math.min(Math.max(parseInt(body.limit, 10) || 50, 1), 200);
        const onlyWeb = body.onlyWeb === true;
        if (!message) return json(res, 400, { error: "message khaali hai" });
        if (onlyWeb) {
          return json(res, 400, { error: "web-only broadcast abhi supported nahi hai" });
        }
        if (!client?.isReady?.()) return json(res, 400, { error: "bot online nahi" });

        const d = DATA();
        let ids = Object.keys(d.users || {}).filter((id) => /^\d{5,25}$/.test(id));
        ids = ids.slice(0, limit);

        let sent = 0;
        let failed = 0;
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
        return json(res, 200, { ok: true, sent, failed, total: ids.length });
      }

      // ══════════════════════════════════════════════
      //  WEBSITE — SESSIONS
      // ══════════════════════════════════════════════
      if (route === "websessions" && method === "GET") {
        let list = [];
        try {
          if (W && W.listSessions) list = W.listSessions();
        } catch (e) {
          console.warn("panel websessions:", e.message);
        }
        return json(res, 200, { sessions: list });
      }

      if (route === "websession" && method === "POST") {
        const body = await readBody(req);
        const sid = String(body.sid || "");
        if (!sid || !W || !W.getSession) return json(res, 400, { error: "sid nahi mila" });
        const s = W.getSession(sid);
        if (!s) return json(res, 404, { error: "session expired" });
        if (typeof body.real === "boolean") s.real = body.real;
        if (typeof body.nsfw === "boolean") s.nsfw = body.nsfw;
        return json(res, 200, { ok: true, session: { sid, real: !!s.real, nsfw: !!s.nsfw } });
      }

      // ══════════════════════════════════════════════
      //  RUNTIME SETTINGS
      // ══════════════════════════════════════════════
      if (route === "runtime" && method === "GET") {
        if (!runtime) return json(res, 500, { error: "runtime module missing" });
        return json(res, 200, { runtime: runtime.get(), schema: runtime.RUNTIME_SCHEMA });
      }

      if (route === "runtime" && method === "POST") {
        if (!runtime) return json(res, 500, { error: "runtime module missing" });
        const body = await readBody(req);
        const r = runtime.patch(body, "panel");
        console.log(`🎛️ panel runtime: ${r.changed.join(", ") || "none"}`);
        return json(res, 200, { ...r, runtime: runtime.get() });
      }

      if (route === "runtime/reset" && method === "POST") {
        if (!runtime) return json(res, 500, { error: "runtime module missing" });
        const r = runtime.reset("panel");
        return json(res, 200, r);
      }

      // ══════════════════════════════════════════════
      //  CACHE CLEAR
      // ══════════════════════════════════════════════
      if (route === "clearcache" && method === "POST") {
        let cleared = [];
        try {
          if (W && W.sessions && W.sessions.clear) { W.sessions.clear(); cleared.push("web sessions"); }
        } catch (_) {}
        try {
          if (deps.clearCaches) {
            const r = deps.clearCaches();
            if (Array.isArray(r)) cleared = cleared.concat(r);
          }
        } catch (e) {
          console.warn("clearCaches:", e.message);
        }
        return json(res, 200, { ok: true, cleared });
      }

      // ══════════════════════════════════════════════
      //  DATA EXPORT (JSON download)
      // ══════════════════════════════════════════════
      if (route === "export" && method === "GET") {
        const d = DATA();
        // Full-state backup: users, channels, guild settings, AFK and global runtime.
        // Treat this file as sensitive user data; panel auth protects the endpoint.
        const payload = {
          ...d,
          exportedAt: new Date().toISOString(),
          schemaVersion: 1,
        };
        res.writeHead(200, {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="mechan-dump-${Date.now()}.json"`,
          "Cache-Control": "no-store",
        });
        return res.end(JSON.stringify(payload, null, 2));
      }

      // ══════════════════════════════════════════════
      //  COMMANDS LIST (reference)
      // ══════════════════════════════════════════════
      // ══════════════════════════════════════════════
      //  📜 TRANSCRIPTS — user ne kya chat kiya
      // ══════════════════════════════════════════════
      if (route === "chats" && method === "GET") {
        if (!TX) return json(res, 500, { error: "transcript module missing" });
        const convs = TX.conversations();
        return json(res, 200, {
          conversations: convs,
          stats: TX.stats(),
        });
      }

      if (route === "chats/search" && method === "GET") {
        if (!TX) return json(res, 500, { error: "transcript module missing" });
        const q = url.searchParams;
        const out = TX.search({
          text: q.get("text") || "",
          sid: q.get("sid") || null,
          since: q.get("since") ? new Date(q.get("since")).getTime() : 0,
          until: q.get("until") ? new Date(q.get("until")).getTime() : 0,
          role: q.get("role") || null,
          real: q.get("real") === "1" ? true : q.get("real") === "0" ? false : undefined,
          nsfw: q.get("nsfw") === "1" ? true : q.get("nsfw") === "0" ? false : undefined,
          limit: q.get("limit") || 200,
          offset: q.get("offset") || 0,
        });
        return json(res, 200, out);
      }

      if (route === "chats/session" && method === "GET") {
        if (!TX) return json(res, 500, { error: "transcript module missing" });
        const sid = url.searchParams.get("sid") || "";
        if (!sid) return json(res, 400, { error: "sid chahiye" });
        const entries = TX.session(sid, 1000);
        if (!entries.length) return json(res, 404, { error: "is session ka koi chat nahi mila" });
        return json(res, 200, { sid, entries, count: entries.length });
      }

      if (route === "chats/delete" && method === "POST") {
        if (!TX) return json(res, 500, { error: "transcript module missing" });
        const body = await readBody(req);
        const sid = String(body.sid || "");
        if (!sid) return json(res, 400, { error: "sid chahiye" });
        const removed = TX.deleteSession(sid);

        // 🧹 MEMORY LEAK FIX: transcript delete karne par LLM context
        //    aur session bhi clear karo. Warna wo memory mein padi rehti
        //    thi jab tak session expire na ho (24h) — aur bot ko wahi
        //    purana context yaad rehta tha jo admin ne delete kiya.
        let killed = false;
        try {
          if (W && typeof W.dropSession === "function") {
            killed = W.dropSession(sid);
          }
        } catch (e) {
          console.warn("panel delete session:", e.message);
        }

        return json(res, 200, { ok: true, removed, sessionCleared: killed });
      }

      if (route === "chats/clear" && method === "POST") {
        if (!TX) return json(res, 500, { error: "transcript module missing" });
        const n = await TX.clearAll();
        return json(res, 200, { ok: true, cleared: n });
      }

      if (route === "chats/export" && method === "GET") {
        if (!TX) return json(res, 500, { error: "transcript module missing" });
        const sid = url.searchParams.get("sid") || null;
        const data = sid ? { sid, entries: TX.session(sid, 5000) } : TX.search({ limit: 2000, offset: 0 });
        res.writeHead(200, {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="mechan-chats-${sid ? sid.slice(0, 8) + "-" : ""}${Date.now()}.json"`,
          "Cache-Control": "no-store",
        });
        return res.end(JSON.stringify(data, null, 2));
      }

      if (route === "commands" && method === "GET") {
        const cmds = typeof deps.commands === "function" ? deps.commands() : [];
        return json(res, 200, { commands: cmds });
      }

      return json(res, 404, { error: "unknown api route", route });
    } catch (e) {
      console.error("panel api error:", e?.message);
      return json(res, 500, { error: String(e?.message || "panel crash") });
    }
  };
}

// ────────────────────────────────────────────────────────────
//  PAGE 404
// ────────────────────────────────────────────────────────────
const PAGE_404 = `<!doctype html><html><head><meta charset="utf-8">
<title>Mechan Panel — 404</title>
<style>body{background:#0f0a14;color:#f5e8f0;font-family:system-ui;display:grid;place-items:center;
min-height:100vh;text-align:center;padding:20px}a{color:#ff6b9d}</style></head>
<body><div><h1>404</h1><p>Aisa koi panel page nahi hai.</p>
<p><a href="/panel">← panel par wapas</a></p></div></body></html>`;

// ────────────────────────────────────────────────────────────
//  MAIN PAGE — imported from separate file for maintainability
// ────────────────────────────────────────────────────────────
const PANEL_HTML = require("./panel-html");

module.exports = { createPanelHandler, PAGE_404 };
