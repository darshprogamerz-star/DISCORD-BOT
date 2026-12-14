// ============================================================
//  tests/webpanel.js
//  🎛️ Admin panel — /panel (Basic auth)
//
//  Verify karta hai:
//    1. Page load — authenticated access only
//    2. Client JS parse hoti hai (vm.Script) + no ${ leaks
//    3. Saare API endpoints
//    4. Runtime settings — patch, validation, bounds, reset, persist
//    5. Runtime ka asar — bot/chat/nsfw/xp gates
//    6. Users CRUD
//    7. Web sessions list + control
//    8. Commands/export/clearcache
//    9. Panel se Discord + website dono control
//
//  Chalane ke liye:  node tests/webpanel.js
// ============================================================

process.env.PORT = "8969";
process.env.DATA_DIR = "/tmp/md-panel-test";
process.env.DISCORD_TOKEN = "x".repeat(80);
process.env.LLM_API_KEY = "fake";
process.env.STUB_MEDIA = "1";
process.env.PANEL_USERNAME = "test-admin";
process.env.PANEL_PASSWORD = "test-panel-password";
process.env.WEBCHAT_RATE_LIMIT = "999";
process.env.WEBCHAT_IP_RATE_LIMIT = "999";
process.env.WEBCHAT_CMD_RATE_LIMIT = "999";
process.env.WEBCHAT_CMD_IP_RATE_LIMIT = "999";

require(require("path").join(__dirname, "_stub-bot.js"));

const B = "http://127.0.0.1:8969";
const rawFetch = global.fetch.bind(global);
const panelAuth = "Basic " + Buffer.from("test-admin:test-panel-password").toString("base64");
global.fetch = (url, options = {}) => {
  const target = typeof url === "string" ? url : url.url;
  if (String(target).startsWith(B + "/panel")) {
    const headers = new Headers(options.headers || {});
    if (!headers.has("authorization")) headers.set("authorization", panelAuth);
    options = { ...options, headers };
  }
  return rawFetch(url, options);
};
let P = 0;
let F = 0;
const t = (n, c, x) => {
  if (c) {
    P++;
    console.log("  OK   " + n);
  } else {
    F++;
    console.log("  FAIL " + n + (x === undefined ? "" : "  → " + String(x).slice(0, 200)));
  }
};

const get = async (p) => {
  const r = await fetch(B + p);
  let j = null;
  try {
    j = await r.json();
  } catch (_) {}
  return { status: r.status, j, text: j ? null : "" };
};
const post = async (p, body) => {
  const r = await fetch(B + p, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body || {}),
  });
  let j = null;
  try {
    j = await r.json();
  } catch (_) {}
  return { status: r.status, j };
};
const del = async (p) => {
  const r = await fetch(B + p, { method: "DELETE" });
  let j = null;
  try {
    j = await r.json();
  } catch (_) {}
  return { status: r.status, j };
};

(async () => {
  await new Promise((r) => setTimeout(r, 4500));

  // ══════════════════════════════════════════════
  //  1. PAGE
  // ══════════════════════════════════════════════
  console.log("\n── PAGE ──");
  const denied = await rawFetch(B + "/panel");
  const deniedApi = await rawFetch(B + "/panel/api/stats");
  t("panel API without credentials → 401", deniedApi.status === 401, deniedApi.status);
  t("panel without credentials → 401", denied.status === 401, denied.status);
  t("basic auth challenge present", /Basic/.test(denied.headers.get("www-authenticate") || ""));

  const foreignOrigin = await rawFetch(B + "/panel/api/runtime", {
    method: "POST",
    headers: { authorization: panelAuth, "content-type": "application/json", origin: "https://evil.example" },
    body: "{}",
  });
  t("cross-origin panel mutation → 403", foreignOrigin.status === 403, foreignOrigin.status);

  const sameOrigin = await rawFetch(B + "/panel/api/runtime", {
    method: "POST",
    headers: { authorization: panelAuth, "content-type": "application/json", origin: B },
    body: "{}",
  });
  t("same-origin panel mutation allowed", sameOrigin.status === 200, sameOrigin.status);

  const foreignReferer = await rawFetch(B + "/panel/api/runtime", {
    method: "POST",
    headers: { authorization: panelAuth, "content-type": "application/json", referer: "https://evil.example/attack" },
    body: "{}",
  });
  t("foreign Referer panel mutation → 403", foreignReferer.status === 403, foreignReferer.status);

  const webOnlyBroadcast = await rawFetch(B + "/panel/api/broadcast", {
    method: "POST",
    headers: { authorization: panelAuth, "content-type": "application/json", origin: B },
    body: JSON.stringify({ message: "test notice", onlyWeb: true }),
  });
  t("unsupported web-only broadcast clearly rejected", webOnlyBroadcast.status === 400, webOnlyBroadcast.status);

  const pageRes = await fetch(B + "/panel");
  const html = await pageRes.text();

  t("GET /panel → 200", pageRes.status === 200, pageRes.status);
  t("page bada hai", html.length > 20000, html.length);
  t("koi password field nahi", !/type="password"/i.test(html));
  t("koi login form nahi", !/login/i.test(html.replace(/<script>[\s\S]*?<\/script>/g, "")));
  t("title Mechan Panel", /Mechan Panel/.test(html));
  t("noindex (search se chhupa)", /noindex/.test(html));

  // tabs
  for (const tab of ["dash", "discord", "users", "web", "bot", "tools"]) {
    t(`tab ${tab}`, html.includes(`data-tab="${tab}"`) && html.includes(`id="tab-${tab}"`));
  }

  // ══════════════════════════════════════════════
  //  2. CLIENT JS VALIDITY
  // ══════════════════════════════════════════════
  console.log("\n── CLIENT JS ──");
  const vm = require("vm");
  const script = html.split("<script>")[1]?.split("</script>")[0] || "";
  t("script hai", script.length > 5000, script.length);
  t("no ${ leak", !/\$\{/.test(script));
  try {
    new vm.Script(script);
    t("client JS parse hoti hai", true);
  } catch (e) {
    t("client JS parse hoti hai", false, e.message);
  }

  const ids = [...html.matchAll(/id="([a-zA-Z][\w-]*)"/g)].map((m) => m[1]);
  const dupes = ids.filter((x, i) => ids.indexOf(x) !== i);
  t("koi duplicate id nahi", dupes.length === 0, dupes.join(","));

  const refs = [...new Set([...script.matchAll(/el\("([\w-]+)"\)/g)].map((m) => m[1]))];
  const missing = refs.filter((r) => !ids.includes(r));
  t("saare el() refs exist", missing.length === 0, missing.join(","));

  // runtime inputs
  const rts = [...new Set([...html.matchAll(/data-rt="([a-zA-Z]+)"/g)].map((m) => m[1]))];
  t("runtime inputs hain", rts.length >= 15, rts.length);

  // ══════════════════════════════════════════════
  //  3. STATS
  // ══════════════════════════════════════════════
  console.log("\n── STATS ──");
  const s = await get("/panel/api/stats");
  t("stats 200", s.status === 200);
  t("bot block", !!s.j.bot && typeof s.j.bot.ready === "boolean");
  t("data block", !!s.j.data && typeof s.j.data.totalUsers === "number");
  t("mem block", !!s.j.mem && s.j.mem.rss > 0);
  t("runtime block", !!s.j.runtime && typeof s.j.runtime.botEnabled === "boolean");
  t("node version", /^v\d/.test(s.j.node || ""), s.j.node);
  t("uptime string", typeof s.j.bot.uptime === "string", s.j.bot.uptime);

  // ══════════════════════════════════════════════
  //  4. RUNTIME
  // ══════════════════════════════════════════════
  console.log("\n── RUNTIME ──");
  const rt0 = await get("/panel/api/runtime");
  t("runtime 200", rt0.status === 200);
  t("17 settings + 2 meta", Object.keys(rt0.j.runtime).length === 19, Object.keys(rt0.j.runtime).length);
  t("schema 17", Object.keys(rt0.j.schema).length === 17);
  t("defaults: botEnabled true", rt0.j.runtime.botEnabled === true);
  t("defaults: xp 12", rt0.j.runtime.xpPerMessage === 12);
  t("defaults: gif 3min", rt0.j.runtime.gifCooldownMin === 3);

  // patch
  const p1 = await post("/panel/api/runtime", { chatEnabled: false, xpPerMessage: 30 });
  t("patch ok", p1.j.ok === true, JSON.stringify(p1.j.errors));
  t("patch changed 2", p1.j.changed.length === 2, p1.j.changed);
  t("chat off hua", p1.j.runtime.chatEnabled === false);
  t("xp 30 hua", p1.j.runtime.xpPerMessage === 30);
  t("updatedAt set", p1.j.runtime.updatedAt > 0);
  t("updatedBy panel", p1.j.runtime.updatedBy === "panel", p1.j.runtime.updatedBy);

  // validation
  const p2 = await post("/panel/api/runtime", { bogusKey: 1 });
  t("unknown key reject", p2.j.ok === false && /unknown key/.test(p2.j.errors[0]), p2.j.errors);
  const p3 = await post("/panel/api/runtime", { xpPerMessage: "abc" });
  t("non-number reject", p3.j.ok === false);
  const p4 = await post("/panel/api/runtime", { xpPerMessage: 99999 });
  t("bounds clamp (200)", p4.j.runtime.xpPerMessage === 200, p4.j.runtime.xpPerMessage);
  const p5 = await post("/panel/api/runtime", { replyChance: -50 });
  t("bounds clamp lower (0)", p5.j.runtime.replyChance === 0, p5.j.runtime.replyChance);
  const p6 = await post("/panel/api/runtime", { temperature: 5 });
  t("temperature max 2", p6.j.runtime.temperature === 2, p6.j.runtime.temperature);
  const p7 = await post("/panel/api/runtime", { maxTokens: null });
  t("maxTokens null allowed", p7.j.runtime.maxTokens === null);
  const p8 = await post("/panel/api/runtime", { botEnabled: "true" });
  t("string 'true' → bool", p8.j.runtime.botEnabled === true);

  // persist
  const rt1 = await get("/panel/api/runtime");
  t("persist hua", rt1.j.runtime.xpPerMessage === 200);

  // reset
  const rs = await post("/panel/api/runtime/reset");
  t("reset ok", rs.j.ok === true);
  t("reset defaults", rs.j.runtime.xpPerMessage === 12 && rs.j.runtime.chatEnabled === true);

  // ══════════════════════════════════════════════
  //  5. RUNTIME GATES (real behaviour)
  // ══════════════════════════════════════════════
  console.log("\n── RUNTIME EFFECT ──");

  // web chat off → /api/chat 503
  await post("/panel/api/runtime", { webChatEnabled: false });
  const wc = await post("/api/chat", { message: "hi", sid: "gate-test" });
  t("webChat off → 503", wc.status === 503, wc.status);
  t("maintenance message", /rest|maintenance|band/i.test(wc.j.error || ""), wc.j.error);
  await post("/panel/api/runtime", { webChatEnabled: true });

  const wc2 = await post("/api/chat", { message: "hi", sid: "gate-test-2" });
  t("webChat on → 200", wc2.status === 200, wc2.status);

  // real mode gate
  await post("/panel/api/runtime", { webRealEnabled: false });
  const rOff = await post("/api/real", { sid: wc2.j.sid, real: true });
  t("real off → false", rOff.j.real === false, JSON.stringify(rOff.j));
  await post("/panel/api/runtime", { webRealEnabled: true });
  const rOn = await post("/api/real", { sid: wc2.j.sid, real: true });
  t("real on → true", rOn.j.real === true, JSON.stringify(rOn.j));

  // XP runtime value
  await post("/panel/api/runtime", { xpPerMessage: 50 });
  const xp1 = await post("/api/chat", { message: "hello xp", sid: "xp-test-" + Date.now() });
  t("xp field response", typeof xp1.j.xp === "number", xp1.j.xp);
  await post("/panel/api/runtime/reset");

  // ══════════════════════════════════════════════
  //  6. USERS CRUD
  // ══════════════════════════════════════════════
  console.log("\n── USERS ──");
  // ek user banao (web chat se)
  const chat = await post("/api/chat", { message: "mera naam rahul hai", sid: "user-crud-sid" });
  const webUid = "web_" + chat.j.sid;

  const ul = await get("/panel/api/users");
  t("users list 200", ul.status === 200);
  t("user mila", ul.j.users.some((u) => u.id === webUid), ul.j.users.length);
  t("total count", typeof ul.j.total === "number");

  const u1 = await get("/panel/api/user/" + encodeURIComponent(webUid));
  t("user detail 200", u1.status === 200);
  t("user fields", !!u1.j.user && "level" in u1.j.user && "hearts" in u1.j.user);

  const u2 = await post("/panel/api/user/" + encodeURIComponent(webUid), {
    name: "Rahul (panel edit)",
    hearts: 777,
    level: 9,
    xp: 500,
    streak: 5,
    outfit: "kimono",
    isBf: true,
    facts: ["test fact 1", "test fact 2"],
  });
  t("user edit ok", u2.j.ok === true, JSON.stringify(u2.j).slice(0, 100));
  t("name changed", u2.j.user.name === "Rahul (panel edit)");
  t("hearts 777", u2.j.user.hearts === 777, u2.j.user.hearts);
  t("level 9", u2.j.user.level === 9);
  t("outfit kimono", u2.j.user.outfit === "kimono");
  t("isBf true", u2.j.user.isBf === true);
  t("facts 2", u2.j.user.facts.length === 2);

  const u3 = await post("/panel/api/user/" + encodeURIComponent(webUid), { level: 999 });
  t("level clamp 100", u3.j.user.level === 100, u3.j.user.level);

  const u404 = await get("/panel/api/user/999999999999999999");
  t("unknown user 404", u404.status === 404);

  const ud = await del("/panel/api/user/" + encodeURIComponent(webUid));
  t("user delete ok", ud.j.ok === true);
  const uGone = await get("/panel/api/user/" + encodeURIComponent(webUid));
  t("deleted → 404", uGone.status === 404);

  // ══════════════════════════════════════════════
  //  7. WEB SESSIONS
  // ══════════════════════════════════════════════
  console.log("\n── WEB SESSIONS ──");
  const ws = await get("/panel/api/websessions");
  t("websessions 200", ws.status === 200);
  t("sessions array", Array.isArray(ws.j.sessions));

  // naya session banao aur panel se real on karo
  const cs = await post("/api/chat", { message: "session test", sid: "sess-" + Date.now() });
  const sid2 = cs.j.sid;
  const wss = await get("/panel/api/websessions");
  const found = wss.j.sessions.find((x) => x.sid === sid2);
  t("naya session list mein", !!found, wss.j.sessions.length);
  t("session fields", !!found && "real" in found && "nsfw" in found && "messages" in found);

  const st = await post("/panel/api/websession", { sid: sid2, real: true, nsfw: true });
  t("session control ok", st.j.ok === true && st.j.session.real === true);
  t("session nsfw true", st.j.session.nsfw === true);

  const bad = await post("/panel/api/websession", { sid: "doesnotexist" });
  t("bad session 404", bad.status === 404);

  // ══════════════════════════════════════════════
  //  8. TOOLS
  // ══════════════════════════════════════════════
  console.log("\n── TOOLS ──");
  const cmds = await get("/panel/api/commands");
  t("commands 200", cmds.status === 200);
  t("171 commands", (cmds.j.commands || []).length === 171, (cmds.j.commands || []).length);

  const ex = await fetch(B + "/panel/api/export");
  t("export 200", ex.status === 200);
  t("export attachment", /attachment/.test(ex.headers.get("content-disposition") || ""));
  const dump = await ex.json();
  t("dump mein users", !!dump.users);
  t("dump mein global", !!dump.global);
  t("dump mein channels", !!dump.channels);
  t("dump schema version", dump.schemaVersion === 1);
  t("dump exportedAt", !!dump.exportedAt);

  const cc = await post("/panel/api/clearcache");
  t("clearcache ok", cc.j.ok === true);
  t("cleared list", Array.isArray(cc.j.cleared) && cc.j.cleared.length > 0, JSON.stringify(cc.j.cleared));

  // ══════════════════════════════════════════════
  //  9. 404s + INTEGRATION
  // ══════════════════════════════════════════════
  console.log("\n── EDGE CASES ──");
  const e404 = await get("/panel/api/nonexistent");
  t("unknown api 404", e404.status === 404);
  const e404b = await fetch(B + "/panel/something");
  t("unknown page 404", e404b.status === 404);
  const slash = await fetch(B + "/panel/");
  t("/panel/ trailing slash → 200", slash.status === 200);
  const fav = await fetch(B + "/panel/favicon.ico");
  t("favicon 204", fav.status === 204);

  // website se panel link — USER REQUEST: hata diya
  //
  //  Pehle header mein 🎛️ button tha. User ne kaha "website se panel ka
  //  option hta de" — normal users ko admin panel dikhna hi nahi chahiye.
  //  Panel sirf /panel URL se khulta hai.
  const site = await fetch(B + "/");
  const siteHtml = await site.text();
  t("website header se panel link HATA diya", !siteHtml.includes('href="/panel"'));
  t("header mein 🎛️ nahi", !siteHtml.includes("🎛️ Control Panel"));
  t("panel /panel par khulta hai", (await fetch(B + "/panel")).status === 200);

  // discord chats untouched?
  {
    const src = require("fs").readFileSync(require("path").join(__dirname, "..", "bot.js"), "utf8");
    t("panel route bot.js mein", /panelHandler && \(url === "\/panel"/.test(src));
    t("runtime attach hua", /RT\.attach\(store\)/.test(src));
    t("Discord chat gate", /RT\.flag\("chatEnabled"\)/.test(src));
    t("Discord bot gate", /RT\.flag\("botEnabled"\)/.test(src));
    t("NSFW global gate", /RT\.flag\("nsfwEnabled"\)/.test(src));
    t("XP runtime value", /RT\.flag\("xpPerMessage"\)/.test(src));
    t("hearts runtime value", /RT\.flag\("heartsPerMessage"\)/.test(src));
  }

  // ══════════════════════════════════════════════
  console.log("\n" + "═".repeat(46));
  console.log(`PASS: ${P}   FAIL: ${F}`);
  console.log("═".repeat(46));
  process.exit(F === 0 ? 0 : 1);
})().catch((e) => {
  console.error("TEST CRASH:", e);
  process.exit(1);
});
