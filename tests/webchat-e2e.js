// ============================================================
//  tests/webchat-e2e.js — Web chat ka end-to-end test
//
//  bot.js ko stub harness se chalata hai, phir asli HTTP requests
//  bhejta hai. Discord/LLM/media ki zaroorat nahi.
//
//  Chalane ke liye:  node tests/webchat-e2e.js
// ============================================================

const { spawn } = require("child_process");
const path = require("path");
const fs = require("fs");

const PORT = process.env.TEST_PORT || 8899;
const B = `http://127.0.0.1:${PORT}`;
const DATA_DIR = "/tmp/mechan-test-e2e";

let pass = 0;
let fail = 0;
const t = (n, c, x) => {
  if (c) { pass++; console.log("  OK   " + n); }
  else { fail++; console.log("  FAIL " + n + (x !== undefined ? "  " + x : "")); }
};

// purana data hatao — test clean ho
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

async function waitUp(maxMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < maxMs) {
    try {
      const r = await fetch(B + "/api/health");
      if (r.ok) return true;
    } catch {}
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

(async () => {
  const up = await waitUp();
  if (!up) {
    console.log("❌ Server up nahi hua. Logs:\n" + logs.slice(-2000));
    child.kill("SIGKILL");
    process.exit(1);
  }
  console.log("✅ Server up — testing...\n");

  // ── 1. Chat page ──
  console.log("── GET / (chat page) ──");
  const r1 = await fetch(B + "/");
  const html = await r1.text();
  t("200 status", r1.status === 200, r1.status);
  t("html content-type", (r1.headers.get("content-type") || "").includes("text/html"));
  t("Mechan title", html.includes("<title>Mechan"));
  t("composer hai", html.includes('id="box"'));
  t("send button", html.includes('id="send"'));
  t("suggestion chips", html.includes('data-t="hi"'));
  t("welcome screen", html.includes("Koi login nahi"));
  t("NO password field", !html.toLowerCase().includes('type="password"'));
  t("NO login form", !/<form[^>]*login/i.test(html));
  t("fetch /api/chat", html.includes('"/api/chat"'));
  // ⚠️ favicon ka data: SVG xmlns="http://www.w3.org/2000/svg" bhi match ho
  // jaata hai — wo namespace hai, network request NAHI. src/href asli URL
  // chahiye, aur data: URIs allow hain.
  const extSrc = html.match(/<(?:script|img|iframe)[^>]+src=["']https?:\/\//gi) || [];
  const extCss = html.match(/<link[^>]+href=["']https?:\/\//gi) || [];
  t("NO external CDN", extSrc.length === 0 && extCss.length === 0, JSON.stringify([...extSrc, ...extCss]));
  t("viewport meta", html.includes('name="viewport"'));
  // UI assets have grown over time; keep a generous regression ceiling.
  t("under 70KB", html.length < 70000, html.length + " bytes");

  // ── Face chat asset — same-origin, first-party JS (no CDN) ──
  const faceAsset = await fetch(B + "/face-chat.js");
  const faceJs = await faceAsset.text();
  t("face chat asset → 200 JS", faceAsset.status === 200 && (faceAsset.headers.get("content-type") || "").includes("javascript"));
  t("face chat asset contains accessible dialog", faceJs.includes('aria-label="Mechan face chat"'));
  t("face chat reads the same profile art CSS variable", faceJs.includes('--waifu-art') && faceJs.includes('getComputedStyle(document.documentElement)'));
  t("face chat includes layered 3D depth", faceJs.includes('face-depth back') && faceJs.includes('perspective:1000px'));
  t("face chat supports pointer parallax", faceJs.includes('pointermove', faceJs.indexOf('function tilt')));
  t("face chat quick actions wired", faceJs.includes('send.click()'));

  // ── 2. Any path = same page ──
  console.log("\n── Any path → same chat page ──");
  for (const p of ["/ping", "/healthz", "/mem", "/random-thing"]) {
    const r = await fetch(B + p);
    const h = await r.text();
    t(`${p} → 200 chat page`, r.status === 200 && h.includes('id="box"'));
  }

  // ── 3. health ──
  console.log("\n── GET /api/health ──");
  const r3 = await fetch(B + "/api/health");
  const j3 = await r3.json();
  t("ok true", j3.ok === true);
  t("ready boolean", typeof j3.ready === "boolean");
  t("uptime number", typeof j3.uptime === "number");
  t("discord status", typeof j3.discord === "string");

  // ── 4. chat ──
  console.log("\n── POST /api/chat ──");
  const r4 = await fetch(B + "/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message: "hi" }),
  });
  const j4 = await r4.json();
  t("200", r4.status === 200, r4.status + " " + JSON.stringify(j4).slice(0, 80));
  t("sid mila", typeof j4.sid === "string" && j4.sid.length > 10);
  t("reply mila", typeof j4.reply === "string" && j4.reply.length > 3);
  t("[IMG:] stripped", !j4.reply.includes("[IMG:"));
  t("[GIF:] stripped", !j4.reply.includes("[GIF:"));
  t("[REMEMBER:] stripped", !j4.reply.includes("[REMEMBER:"));
  t("media null jab photo nahi", j4.media === null, JSON.stringify(j4.media));
  const sid = j4.sid;

  // ── Session isolation: same public IP must not merge visitors ──
  console.log("\n── Session isolation ──");
  const independentA = await fetch(B + "/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message: "visitor A" }),
  });
  const independentB = await fetch(B + "/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message: "visitor B" }),
  });
  const independentAj = await independentA.json();
  const independentBj = await independentB.json();
  t("missing sid creates a session", typeof independentAj.sid === "string" && independentAj.sid.length > 10);
  t("same IP gets independent sessions", independentAj.sid !== independentBj.sid,
    independentAj.sid === independentBj.sid ? "sessions were shared" : "isolated");

  // ── 5. photo ──
  console.log("\n── Photo request → media ──");
  const r5 = await fetch(B + "/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message: "ek photo bhejo", sid }),
  });
  const j5 = await r5.json();
  t("200", r5.status === 200);
  t("same sid", j5.sid === sid);
  t("media array", Array.isArray(j5.media) && j5.media.length > 0, JSON.stringify(j5.media));
  t("valid https URL", /^https:\/\//.test(j5.media?.[0] || ""));

  // ── 6. gif ──
  console.log("\n── GIF request → media ──");
  const r6 = await fetch(B + "/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message: "ek cute gif bhejo", sid }),
  });
  const j6 = await r6.json();
  t("200", r6.status === 200);
  t("gif media mila", Array.isArray(j6.media) && j6.media.length > 0, JSON.stringify(j6.media));

  // ── 7. history ──
  console.log("\n── GET /api/history ──");
  const r7 = await fetch(B + "/api/history?sid=" + encodeURIComponent(sid));
  const j7 = await r7.json();
  t("200", r7.status === 200);
  t("messages array", Array.isArray(j7.messages));
  t("6+ messages", j7.messages.length >= 6, j7.messages.length);
  t("user role present", j7.messages.some((m) => m.role === "user"));
  t("assistant role present", j7.messages.some((m) => m.role === "assistant"));

  console.log("\n── history invalid sid ──");
  const r7b = await fetch(B + "/api/history?sid=deadbeef");
  const j7b = await r7b.json();
  t("200 + empty", r7b.status === 200 && Array.isArray(j7b.messages) && j7b.messages.length === 0);

  // ── 8. validation ──
  console.log("\n── Input validation ──");
  const jpost = (body) =>
    fetch(B + "/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
    });

  const r8 = await jpost(JSON.stringify({ message: "   " }));
  t("khaali message → 400", r8.status === 400, r8.status);

  const r9 = await jpost(JSON.stringify({ message: "x".repeat(1000) }));
  t("1000 chars → 400", r9.status === 400, r9.status);

  const r10 = await jpost("{broken json");
  t("broken JSON → 400 (no crash)", r10.status === 400, r10.status);

  const r11 = await jpost(JSON.stringify({}));
  t("missing message → 400", r11.status === 400, r11.status);

  // ── 9. rate limit ──
  console.log("\n── Rate limit ──");
  let got429 = false;
  let lastErr = "";
  // Reuse one browser session to exercise the per-session rate limit.
  for (let i = 0; i < 80; i++) {
    const r = await jpost(JSON.stringify({ message: "spam " + i, sid }));
    if (r.status === 429) {
      got429 = true;
      const b = await r.json();
      lastErr = b.error || "";
      break;
    }
  }
  t("429 mila", got429);
  t("429 friendly message", /dheere|thoda|wait/i.test(lastErr), lastErr);

  // ── 10. favicon + misc ──
  console.log("\n── Misc ──");
  const rf = await fetch(B + "/favicon.ico");
  t("favicon → 204", rf.status === 204, rf.status);

  const ra = await fetch(B + "/api/reset", { method: "POST" });
  const ja = await ra.json();
  t("/api/reset → ok", ra.status === 200 && ja.ok === true);

  const rr = await fetch(B + "/api/health");
  t("server still alive", rr.ok);

  // ── result ──
  console.log("\n════════════════════════════════════════");
  console.log(`PASS: ${pass}   FAIL: ${fail}`);
  console.log("════════════════════════════════════════");

  child.kill("SIGKILL");
  try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch {}

  process.exit(fail ? 1 : 0);
})();

process.on("exit", () => { try { child.kill("SIGKILL"); } catch {} });
