// ============================================================
//  tests/webchat-media.js — Media path ka test
//
//  Media sources ko fake URLs se stub karta hai (sandbox/net ke
//  bina bhi chalta hai), phir verify karta hai ki [IMG:] aur [GIF:]
//  tags sahi se URL mein badalte hain.
//
//  Chalane ke liye:  node tests/webchat-media.js
// ============================================================

const { spawn } = require("child_process");
const path = require("path");
const fs = require("fs");

const PORT = process.env.TEST_PORT2 || 8901;
const B = `http://127.0.0.1:${PORT}`;
const DATA_DIR = "/tmp/mechan-test-media";

let pass = 0;
let fail = 0;
const t = (n, c, x) => {
  if (c) { pass++; console.log("  OK   " + n); }
  else { fail++; console.log("  FAIL " + n + (x !== undefined ? "  " + x : "")); }
};

try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch {}

const child = spawn("node", [path.join(__dirname, "_stub-bot.js")], {
  stdio: ["ignore", "pipe", "pipe"],
  env: {
    ...process.env,
    PORT: String(PORT),
    DATA_DIR,
    DISCORD_TOKEN: "x".repeat(80),
    LLM_API_KEY: "fake-key-for-tests",
    STUB_MEDIA: "1",
  },
});

let logs = "";
child.stdout.on("data", (d) => { logs += d; });
child.stderr.on("data", (d) => { logs += d; });

(async () => {
  let up = false;
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(B + "/api/health"); if (r.ok) { up = true; break; } } catch {}
    await new Promise((r) => setTimeout(r, 400));
  }
  if (!up) {
    console.log("❌ Server up nahi hua:\n" + logs.slice(-1500));
    child.kill("SIGKILL");
    process.exit(1);
  }

  const chat = async (message, sid) => {
    const r = await fetch(B + "/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, sid }),
    });
    return { status: r.status, body: await r.json() };
  };

  // ── photo → IMG path ──
  console.log("── Photo → [IMG:] resolve ──");
  const a = await chat("ek photo bhejo");
  t("200", a.status === 200);
  t("media array mila", Array.isArray(a.body.media) && a.body.media.length > 0, JSON.stringify(a.body.media));
  t("https URL", /^https:\/\//.test(a.body.media?.[0] || ""), a.body.media?.[0]);
  t("[IMG:] tag text se gaya", !a.body.reply.includes("[IMG:"));
  t("reply text bacha", a.body.reply.length > 3, a.body.reply);
  const sid = a.body.sid;

  // ── gif → GIF path ──
  console.log("\n── GIF → [GIF:] resolve ──");
  const b = await chat("ek cute gif bhejo", sid);
  t("200", b.status === 200);
  t("gif media mila", Array.isArray(b.body.media) && b.body.media.length > 0, JSON.stringify(b.body.media));
  t("[GIF:] tag text se gaya", !b.body.reply.includes("[GIF:"));

  // ── selfie / tasveer (hindi word) ──
  console.log("\n── Hindi photo words ──");
  const c = await chat("ek selfie bhejo", sid);
  t("selfie → media", Array.isArray(c.body.media) && c.body.media.length > 0);
  const d = await chat("tasveer dikhao", sid);
  t("tasveer → media", Array.isArray(d.body.media) && d.body.media.length > 0);

  // ── normal message → no media ──
  console.log("\n── Normal message → no media ──");
  const e = await chat("kya kar rahi ho", sid);
  t("no media", e.body.media === null, JSON.stringify(e.body.media));

  // ── history persist ──
  console.log("\n── History persist ──");
  const h = await fetch(B + "/api/history?sid=" + encodeURIComponent(sid));
  const jh = await h.json();
  t("8+ messages", jh.messages.length >= 8, jh.messages.length);

  console.log("\n════════════════════════════════════════");
  console.log(`PASS: ${pass}   FAIL: ${fail}`);
  console.log("════════════════════════════════════════");

  child.kill("SIGKILL");
  try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch {}
  process.exit(fail ? 1 : 0);
})();

process.on("exit", () => { try { child.kill("SIGKILL"); } catch {} });
