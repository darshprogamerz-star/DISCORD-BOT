// ============================================================
//  tests/webchat-voice.js — voice chat (TTS + mic UI) test
//
//  Sandbox mein net nahi, isliye V.googleTTS stub karte hain.
//  Asli Google TTS Render par chalta hai (free, no key).
//
//  Chalane ke liye:  node tests/webchat-voice.js
// ============================================================

const path = require("path");
const fs = require("fs");
const os = require("os");

process.env.PORT = "8961";
process.env.DATA_DIR = "/tmp/md-voice-test";
process.env.DISCORD_TOKEN = "x".repeat(80);
process.env.LLM_API_KEY = "fake";

const ROOT = path.join(__dirname, "..");
require(path.join(__dirname, "_stub-bot.js"));

// media stub
const mp = require.resolve(path.join(ROOT, "lib", "media.js"));
const realMedia = require(mp);
let n = 0;
realMedia.sfwImage = async () => `https://cdn.example.com/a-${++n}.jpg`;
realMedia.nsfwImage = async () => `https://cdn.example.com/n-${++n}.jpg`;
realMedia.sfwGif = async () => null;
realMedia.emotionGif = async () => null;
realMedia.detectEmotion = () => null;

// ⚠️ V.googleTTS stub — V ek object reference hai, mutate karo
const V = require(path.join(ROOT, "lib", "voice.js"));
V.googleTTS = async (text) => {
  if (!text || !String(text).trim()) return null;
  const f = path.join(os.tmpdir(), `mechan-tts-test-${Date.now()}.mp3`);
  fs.writeFileSync(f, Buffer.concat([
    Buffer.from("ID3\x03\x00\x00\x00\x00\x00\x00", "binary"),
    Buffer.from(String(text).slice(0, 200)),
  ]));
  return f;
};

require(path.join(ROOT, "bot.js"));

const B = "http://127.0.0.1:8961";

setTimeout(async () => {
  let p = 0;
  let f = 0;
  const t = (nm, c, x) => {
    if (c) p++;
    else {
      f++;
      console.log("  FAIL " + nm + (x === undefined ? "" : "  " + x));
    }
  };

  console.log("── /api/tts ──");
  const r = await fetch(B + "/api/tts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: "Namaste, main Mechan hoon", lang: "hi", sid: "t1" }),
  });
  t("200", r.status === 200, r.status);
  t("content-type audio/mpeg", (r.headers.get("content-type") || "").includes("audio/mpeg"));
  const buf = Buffer.from(await r.arrayBuffer());
  t("audio bytes", buf.length > 5, buf.length);
  t("ID3 header", buf.slice(0, 3).toString() === "ID3", buf.slice(0, 3).toString());
  t("cache-control no-store", (r.headers.get("cache-control") || "").includes("no-store"));

  console.log("── validation ──");
  const r2 = await fetch(B + "/api/tts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: "" }),
  });
  t("empty text → 400", r2.status === 400, r2.status);

  const r3 = await fetch(B + "/api/tts", { method: "POST" });
  t("no body → 400", r3.status === 400, r3.status);

  // bahut lamba text — 700 par cut hona chahiye
  const r4 = await fetch(B + "/api/tts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: "a".repeat(2000), sid: "long" }),
  });
  t("lamba text handle", r4.status === 200 || r4.status === 429, r4.status);

  console.log("── page mein voice UI ──");
  const html = await (await fetch(B + "/")).text();
  t("mic button", html.includes('id="mic"'));
  t("voice toggle", html.includes('id="vBtn"'));
  t("hear bar", html.includes('id="hear"'));
  t("speak()", html.includes("function speak"));
  t("SpeechRecognition", html.includes("webkitSpeechRecognition"));
  t("startSR()", html.includes("function startSR"));
  t("stopSR()", html.includes("function stopSR"));
  t("/api/tts call", html.includes("/api/tts"));
  t("speak button span", html.includes('"spk'));
  t("mic CSS pulse", html.includes("mpulse"));
  t("voice localStorage", html.includes("mechan_voice"));
  t("LANG hi-IN", html.includes('"hi-IN"'));

  console.log("── mic unsupported fallback ──");
  t("micOk guard", html.includes("if (!micOk())"));

  console.log("── chat still works ──");
  const rc = await fetch(B + "/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message: "hi", sid: "chatv" }),
  });
  const jc = await rc.json();
  t("chat 200", rc.status === 200, rc.status);
  t("reply hai", !!jc.reply);

  console.log("\nPASS: " + p + " | FAIL: " + f);
  process.exit(f ? 1 : 0);
}, 3500);
