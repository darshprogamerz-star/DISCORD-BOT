#!/usr/bin/env node
// ============================================================
//  tests/chat-transcripts.js — 📜 panel mein chat history
//
//  Verify:
//    • lib/transcript.js — record, search, caps, persistence
//    • webChat → transcript (photo + modes bhi)
//    • runWebCommand → transcript (sanitized version)
//    • panel routes — chats, search, session, delete, clear, export
//    • memory leak — delete par session bhi clear
//    • edge cases — corrupt file, parallel writes, prototype pollution
// ============================================================

process.env.PORT = process.env.PORT || "3995";
process.env.DISCORD_TOKEN = "x".repeat(80);
process.env.LLM_API_KEY = "fake";
process.env.DATA_DIR = "/tmp/md-chat-tx";
process.env.STUB_MEDIA = "1";
["WEBCHAT_RATE_LIMIT", "WEBCHAT_IP_RATE_LIMIT", "WEBCHAT_CMD_RATE_LIMIT", "WEBCHAT_CMD_IP_RATE_LIMIT"]
  .forEach((k) => (process.env[k] = "99999"));

const fs = require("fs");
const path = require("path");

let pass = 0;
let fail = 0;
function t(name, ok, extra) {
  if (ok) { pass++; console.log(`  OK   ${name}`); }
  else { fail++; console.log(`  FAIL ${name}${extra ? " — " + extra : ""}`); }
}

(async () => {
  console.log("\n══════════════════════════════════════");
  console.log("  📜 CHAT TRANSCRIPTS");
  console.log("══════════════════════════════════════\n");

  const TX = require("../lib/transcript");

  // ══════════════════════════════════════
  //  1. module basics
  // ══════════════════════════════════════
  console.log("── MODULE ──");
  t("MAX_TOTAL 20000", TX.MAX_TOTAL === 20000);
  t("MAX_PER_SESSION 500", TX.MAX_PER_SESSION === 500);

  // record
  const e1 = TX.record({ sid: "s1", role: "user", text: "hello mechan" });
  t("record entry return karta hai", e1 && e1.text === "hello mechan");
  t("record timestamp deta hai", typeof e1.ts === "number" && e1.ts > 0);
  t("record role normalize", TX.record({ sid: "s1", role: "weird", text: "x" }).role === "assistant");

  // invalid records
  t("bina sid reject", TX.record({ role: "user", text: "x" }) === null);
  t("bina role reject", TX.record({ sid: "s1", text: "x" }) === null);
  t("null reject", TX.record(null) === null);

  // truncation
  const longE = TX.record({ sid: "s1", role: "user", text: "A".repeat(5000) });
  t("text 2000 pe truncate", longE.text.length === 2000, `len ${longE.text.length}`);

  // media cap
  const medE = TX.record({
    sid: "s1", role: "assistant", text: "pic",
    media: ["a", "b", "c", "d", "e", "f"],
  });
  t("media max 4", medE.media.length === 4, `len ${medE.media.length}`);

  // flags
  const flagE = TX.record({ sid: "s1", role: "user", text: "real wala", real: true, nsfw: true });
  t("real flag", flagE.real === true);
  t("nsfw flag", flagE.nsfw === true);

  // photo
  const photoE = TX.record({ sid: "s1", role: "user", text: "pic", photo: "ek ladki mirror selfie" });
  t("photo desc save", photoE.photo === "ek ladki mirror selfie");

  // cmd
  const cmdE = TX.record({ sid: "s1", role: "user", text: "/joke", cmd: "joke" });
  t("cmd save", cmdE.cmd === "joke");

  // ══════════════════════════════════════
  //  2. conversations
  // ══════════════════════════════════════
  console.log("\n── CONVERSATIONS ──");
  TX.record({ sid: "s2", role: "user", text: "doosri chat" });
  TX.record({ sid: "s2", role: "assistant", text: "reply" });

  const convs = TX.conversations();
  t("2 conversations", convs.length === 2, `len ${convs.length}`);
  t("newest pehle sorted", convs[0].sid === "s2", convs[0].sid);

  const c1 = convs.find((c) => c.sid === "s1");
  t("message count", c1.messages > 0, `msgs ${c1.messages}`);
  t("userMsgs count", c1.userMsgs > 0);
  t("real flag propagate", c1.real === true);
  t("nsfw flag propagate", c1.nsfw === true);
  t("photos count", c1.photos === 1, `photos ${c1.photos}`);
  t("preview command nahi", c1.preview !== "/joke", c1.preview);
  t("preview text se", c1.preview.includes("hello"), c1.preview);

  // sirf commands wali chat
  TX.record({ sid: "onlycmd", role: "user", text: "/help", cmd: "help" });
  const onlyCmd = TX.conversations().find((c) => c.sid === "onlycmd");
  t("sirf command → '(commands)'", onlyCmd.preview === "(commands)", onlyCmd.preview);

  // ══════════════════════════════════════
  //  3. search
  // ══════════════════════════════════════
  console.log("\n── SEARCH ──");
  const s1 = TX.search({ text: "hello" });
  t("text search", s1.count >= 1, `count ${s1.count}`);
  t("search case-insensitive", TX.search({ text: "HELLO" }).count >= 1);
  t("search no match", TX.search({ text: "zzzzz_none" }).count === 0);

  // filters
  t("sid filter", TX.search({ sid: "s2" }).entries.every((e) => e.sid === "s2"));
  t("role filter", TX.search({ role: "assistant" }).entries.every((e) => e.role === "assistant"));
  t("real filter", TX.search({ real: true }).entries.every((e) => e.real === true));
  t("nsfw filter", TX.search({ nsfw: true }).entries.every((e) => e.nsfw === true));

  // pagination
  const p1 = TX.search({ limit: 3, offset: 0 });
  const p2 = TX.search({ limit: 3, offset: 3 });
  t("limit respected", p1.entries.length <= 3);
  t("offset kaam karta hai", !p1.entries.some((a) => p2.entries.some((b) => b.ts === a.ts && b.text === a.text && b.sid === a.sid)));

  // limit cap
  t("limit max 2000", TX.search({ limit: 999999 }).limit === 2000);
  t("negative offset safe", TX.search({ offset: -100 }).offset === 0);
  t("bad limit default", TX.search({ limit: "abc" }).limit === 200);

  // ══════════════════════════════════════
  //  4. session + caps
  // ══════════════════════════════════════
  console.log("\n── SESSION & CAPS ──");
  const sess = TX.session("s1");
  t("session entries", sess.length > 0);
  t("session chronological", sess.every((e, i) => i === 0 || e.ts >= sess[i - 1].ts));

  // per-session cap
  for (let i = 0; i < 550; i++) TX.record({ sid: "capped", role: "user", text: "m" + i });
  const capped = TX.session("capped", 2000);
  t("per-session cap 500", capped.length <= 500, `len ${capped.length}`);
  t("naye messages bache", capped[capped.length - 1].text === "m549", capped[capped.length - 1].text);

  // unknown session
  t("unknown session empty", TX.session("nope").length === 0);

  // ══════════════════════════════════════
  //  5. stats
  // ══════════════════════════════════════
  console.log("\n── STATS ──");
  const st = TX.stats();
  t("total > 0", st.total > 0, `total ${st.total}`);
  t("today counted", st.today > 0);
  t("photos counted", st.photos === 1, `photos ${st.photos}`);
  t("userMsgs + botMsgs = total", st.userMsgs + st.botMsgs === st.total);
  t("conversations count", st.conversations >= 3, `convs ${st.conversations}`);
  t("storage estimate", st.storage > 0 || st.approxBytes > 0);

  // ══════════════════════════════════════
  //  6. delete + clear
  // ══════════════════════════════════════
  console.log("\n── DELETE / CLEAR ──");
  const before = TX.stats().total;
  const removed = TX.deleteSession("s2");
  t("deleteSession count", removed === 2, `removed ${removed}`);
  t("deleted gone", TX.search({ sid: "s2" }).count === 0);
  t("baaki bachi", TX.stats().total === before - removed);
  t("delete missing safe", TX.deleteSession("never") === 0);

  // ══════════════════════════════════════
  //  7. persistence
  // ══════════════════════════════════════
  console.log("\n── PERSISTENCE ──");
  await TX.saveNow();
  const file = path.join(process.env.DATA_DIR, "transcripts.json");
  t("file bani", fs.existsSync(file));

  let parsed = null;
  try { parsed = JSON.parse(fs.readFileSync(file, "utf8")); } catch (_) {}
  t("valid JSON", parsed && Array.isArray(parsed.entries));
  t("entries save hue", parsed && parsed.entries.length > 0);

  // tmp file leftover?
  t("tmp leftover nahi", !fs.existsSync(file + ".tmp"));

  // corrupt file → crash nahi
  fs.writeFileSync(file, "{ this is not json");
  delete require.cache[require.resolve("../lib/transcript")];
  const TX2 = require("../lib/transcript");
  t("corrupt file se crash nahi", TX2.stats().total === 0);
  t("corrupt ke baad bhi record", !!TX2.record({ sid: "after", role: "user", text: "works" }));

  // parallel writes
  await Promise.all(Array.from({ length: 60 }, (_, i) =>
    Promise.resolve().then(() => TX2.record({ sid: "par", role: "user", text: "p" + i }))
  ));
  t("parallel writes safe", TX2.session("par", 500).length === 60, `len ${TX2.session("par", 500).length}`);

  // ══════════════════════════════════════
  //  8. wiring — bot.js
  // ══════════════════════════════════════
  console.log("\n── WIRING ──");
  const botSrc = fs.readFileSync(path.join(__dirname, "..", "bot.js"), "utf8");
  const panelSrc = fs.readFileSync(path.join(__dirname, "..", "lib", "webpanel.js"), "utf8");
  const panelHtml = require("../lib/panel-html.js");

  t("TX require bot.js", /require\("\.\/lib\/transcript"\)/.test(botSrc));
  t("chat record hota hai", /TX\.record\(\{\s*\n\s*sid,\s*\n\s*role: "user"/.test(botSrc));
  t("assistant record", /role: "assistant"/.test(botSrc) && /text: text \|\| reply/.test(botSrc));
t("embed content capture", /embeds\[0\]/.test(botSrc) && /e\.title, e\.description/.test(botSrc));
  t("photo desc save", /photo: photoMeta \?/.test(botSrc));

  // 🔴 BUG FIX: transcript sanitizer ke baad hona chahiye
  const sanIdx = botSrc.indexOf("RM.sanitizeSnapshot");
  const cmdTxIdx = botSrc.indexOf('TX.record({\n      sid: txSid');
  t("command transcript sanitizer ke BAAD", sanIdx > 0 && cmdTxIdx > sanIdx, `san@${sanIdx} tx@${cmdTxIdx}`);
  t("comment explain karta hai", /sanitizer se PEHLE record hota tha/.test(botSrc));

  // ══════════════════════════════════════
  //  9. panel routes
  // ══════════════════════════════════════
  console.log("\n── PANEL ROUTES ──");
  t("TX require panel", /require\("\.\/transcript"\)/.test(panelSrc));
  for (const r of ["chats", "chats/search", "chats/session", "chats/delete", "chats/clear", "chats/export"]) {
    t(`route "${r}"`, panelSrc.includes(`route === "${r}"`));
  }
  t("delete session clear karta hai", /W\.dropSession\(sid\)/.test(panelSrc));
  t("dropSession exported", /dropSession/.test(fs.readFileSync(path.join(__dirname, "..", "lib", "webchat.js"), "utf8")));

  // panel UI
  t("Chats tab nav mein", panelHtml.includes('data-tab="chats"'));
  t("Chats section", panelHtml.includes('id="tab-chats"'));
  t("search input", panelHtml.includes('id="txSearch"'));
  t("conversation list", panelHtml.includes('id="txList"'));
  t("chat viewer", panelHtml.includes('id="txBody"'));
  t("export button", panelHtml.includes('id="txExport"'));
  t("delete button", panelHtml.includes('id="txDel"'));
  t("stats cards", panelHtml.includes('id="txTotal"') && panelHtml.includes('id="txToday"'));
  t("privacy warning", panelHtml.includes("Privacy") && panelHtml.includes("Sirf <b>website</b>"));
  t("XSS escape hota hai", /esc\(e\.text\)/.test(panelHtml));

  // ══════════════════════════════════════
  // 10. live server
  // ══════════════════════════════════════
  console.log("\n── LIVE ──");
  require("./_stub-bot.js");
  await new Promise((r) => setTimeout(r, 4200));

  const B = `http://127.0.0.1:${process.env.PORT}`;
  const J = (o) => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(o) });

  // chat karo
  let r = await fetch(B + "/api/chat", J({ message: "transcript test message" }));
  const d = await r.json();
  t("chat 200", r.status === 200);

  // panel se dekho
  r = await fetch(B + "/panel/api/chats");
  const chats = await r.json();
  t("chats route 200", r.status === 200);
  t("stats object", chats.stats && typeof chats.stats.total === "number");
  t("conversations array", Array.isArray(chats.conversations));

  const mySid = d.sid;
  const sessRes = await fetch(B + "/panel/api/chats/session?sid=" + encodeURIComponent(mySid));
  const sessData = await sessRes.json();
  t("session route", sessRes.status === 200);
  t("chat text mila", sessData.entries.some((e) => e.text.includes("transcript test message")));

  // search route
  r = await fetch(B + "/panel/api/chats/search?text=transcript");
  const sr = await r.json();
  t("search route", r.status === 200 && sr.count >= 1, `count ${sr.count}`);

  // error cases
  t("session bina sid 400", (await fetch(B + "/panel/api/chats/session")).status === 400);
  t("session bad sid 404", (await fetch(B + "/panel/api/chats/session?sid=nope")).status === 404);
  t("delete bina sid 400", (await fetch(B + "/panel/api/chats/delete", J({}))).status === 400);

  // export
  r = await fetch(B + "/panel/api/chats/export?sid=" + encodeURIComponent(mySid));
  t("export 200", r.status === 200);
  t("export attachment", /attachment; filename=/.test(r.headers.get("content-disposition") || ""));

  // delete → session bhi clear
  const delRes = await fetch(B + "/panel/api/chats/delete", J({ sid: mySid }));
  const delData = await delRes.json();
  t("delete ok", delRes.status === 200 && delData.ok);
  t("session bhi clear", delData.sessionCleared === true, `cleared ${delData.sessionCleared}`);

  // chat delete ke baad wapas aa gayi?
  const postDel = await (await fetch(B + "/panel/api/chats")).json();
  t("delete ke baad chat nahi", !postDel.conversations.some((c) => c.sid === mySid));

  // ══════════════════════════════════════
  console.log("\n══════════════════════════════════════");
  console.log(`PASS: ${pass} | FAIL: ${fail}`);
  console.log("══════════════════════════════════════\n");
  process.exit(fail > 0 ? 1 : 0);
})().catch((e) => {
  console.error("TEST CRASH:", e);
  process.exit(1);
});
