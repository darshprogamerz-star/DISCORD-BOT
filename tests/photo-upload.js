#!/usr/bin/env node
// ============================================================
//  tests/photo-upload.js — 📷 photo upload (webchat + panel)
//
//  Verify:
//    • lib/upload.js — magic bytes, size limit, data URL parse
//    • webchat UI — 📷 button, preview strip, resize logic
//    • panel UI — dono upload widgets (DM + channel)
//    • backend routes — photo param accept karte hain
//    • 6MB limit enforce hoti hai
// ============================================================

process.env.PORT = process.env.PORT || "3987";
process.env.DISCORD_TOKEN = "x".repeat(80);
process.env.LLM_API_KEY = "fake";
process.env.DATA_DIR = "/tmp/md-photo-upload";
process.env.STUB_MEDIA = "1";
["WEBCHAT_RATE_LIMIT", "WEBCHAT_IP_RATE_LIMIT", "WEBCHAT_CMD_RATE_LIMIT", "WEBCHAT_CMD_IP_RATE_LIMIT"]
  .forEach((k) => (process.env[k] = "99999"));

const fs = require("fs");
const path = require("path");
const UPL = require("../lib/upload");

let pass = 0;
let fail = 0;
function t(name, ok, extra) {
  if (ok) { pass++; console.log(`  OK   ${name}`); }
  else { fail++; console.log(`  FAIL ${name}${extra ? " — " + extra : ""}`); }
}

// ── 1-byte test images banao (asli magic bytes ke saath) ──
function jpegBuf(extra = 200) {
  // FF D8 FF E0 ... JFIF
  const head = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00]);
  return Buffer.concat([head, Buffer.alloc(extra, 0x20), Buffer.from([0xff, 0xd9])]);
}
function pngBuf(extra = 200) {
  const head = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([head, Buffer.alloc(extra, 0x20)]);
}
function gifBuf() {
  return Buffer.concat([Buffer.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]), Buffer.alloc(100, 0x20)]);
}
function webpBuf() {
  const head = Buffer.from([
    0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00,
    0x57, 0x45, 0x42, 0x50,
  ]);
  return Buffer.concat([head, Buffer.alloc(100, 0x20)]);
}
function dataUrl(buf, mime) {
  return `data:${mime};base64,${buf.toString("base64")}`;
}

(async () => {
  console.log("\n══════════════════════════════════════");
  console.log("  📷 PHOTO UPLOAD");
  console.log("══════════════════════════════════════\n");

  // ══════════════════════════════════════
  //  1. lib/upload.js — magic bytes
  // ══════════════════════════════════════
  console.log("── MAGIC BYTES ──");
  t("JPEG detect", UPL.sniffMime(jpegBuf()) === "image/jpeg");
  t("PNG detect", UPL.sniffMime(pngBuf()) === "image/png");
  t("GIF detect", UPL.sniffMime(gifBuf()) === "image/gif");
  t("WEBP detect", UPL.sniffMime(webpBuf()) === "image/webp");
  t("random bytes reject", UPL.sniffMime(Buffer.from("not an image at all!!")) === null);
  t("SVG reject (XSS)", UPL.sniffMime(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg">')) === null);
  t("HTML reject", UPL.sniffMime(Buffer.from("<html><script>alert(1)</script></html>")) === null);

  // ══════════════════════════════════════
  //  2. parseDataUrl
  // ══════════════════════════════════════
  console.log("\n── DATA URL PARSE ──");
  {
    const r = UPL.parseDataUrl(dataUrl(jpegBuf(), "image/jpeg"));
    t("jpeg parse", r.mime === "image/jpeg" && r.buf.length > 100);
    t("size reported", r.size === r.buf.length);
  }
  {
    // content-type jhoot bol raha hai → magic bytes sach
    const r = UPL.parseDataUrl(dataUrl(pngBuf(), "image/jpeg"));
    t("content-type par bharosa nahi", r.mime === "image/png");
  }
  // invalid base64
  let threw = false;
  try { UPL.parseDataUrl("data:image/jpeg;base64,!!!!"); } catch (e) { threw = true; }
  t("invalid data URL reject", threw);

  // SVG data URL — reject
  threw = false;
  try {
    const svg = `data:image/svg+xml;base64,${Buffer.from("<svg/>").toString("base64")}`;
    UPL.parseDataUrl(svg);
  } catch (e) { threw = true; }
  t("SVG data URL reject", threw);

  // text file jisko jpeg bola gaya
  threw = false;
  try {
    UPL.parseDataUrl(dataUrl(Buffer.from("hello world, not a photo"), "image/jpeg"));
  } catch (e) { threw = true; }
  t("text file as image reject", threw);

  // ══════════════════════════════════════
  //  3. size limit
  // ══════════════════════════════════════
  console.log("\n── SIZE LIMIT ──");
  t("limit 6MB", UPL.MAX_BYTES === 6 * 1024 * 1024);
  {
    // 7MB fake jpeg
    const big = jpegBuf(7 * 1024 * 1024);
    threw = false;
    try { UPL.parseDataUrl(dataUrl(big, "image/jpeg")); } catch (e) {
      threw = /bahut badi/.test(e.message);
    }
    t("7MB reject hoti hai", threw);
  }

  // ══════════════════════════════════════
  //  4. toAttachment
  // ══════════════════════════════════════
  console.log("\n── ATTACHMENT ──");
  {
    const a = UPL.toAttachment(jpegBuf(), "image/jpeg");
    t("attachment name .jpg", /\.jpg$/.test(a.name));
    t("attachment contentType", a.contentType === "image/jpeg");
    t("attachment buffer", Buffer.isBuffer(a.attachment));
    const w = UPL.toAttachment(webpBuf(), "image/webp");
    t("webp → .webp", /\.webp$/.test(w.name));
  }

  // ══════════════════════════════════════
  //  5. webchat UI
  // ══════════════════════════════════════
  console.log("\n── WEBCHAT UI ──");
  const W = require("../lib/webchat");
  const html = W.page();

  t("📷 button hai", /id="picBtn"/.test(html));
  t("file input hai", /id="picFile"[^>]*type="file"|type="file"[^>]*id="picFile"/.test(html));
  t("accept images", /accept="image\/(jpeg|\\\\?)/.test(html) || /accept="image\/jpeg,image\/png/.test(html));
  t("preview strip", /id="picPrev"/.test(html));
  t("preview close btn", /id="picPrevX"/.test(html));
  t("panel link HATA diya", !html.includes('href="/panel"'));
  t("mineImg CSS (apni photo)", /\.mineImg\{/.test(html));
  t("picBtn CSS", /#picBtn\{/.test(html));

  // JS behaviour
  t("resize 1080px", /PIC_MAX\s*=\s*1080/.test(html));
  t("canvas resize", /drawImage/.test(html));
  t("JPEG quality 0.85", /toDataURL\("image\/jpeg",\s*0\.85\)/.test(html));
  t("GIF as-is rakhta hai", /isGif/.test(html));
  t("pause/paste support", /"paste"/.test(html));
  t("payload mein photo jaata hai", /payload\.photo\s*=\s*photo/.test(html));
  t("photo akeli bhi bhej sakte", /\(!text && !photo\)/.test(html));

  // welcome mein 📷 ka zikr
  t("welcome mein 📷 mention", /📷<\/b> se photo bhejo/.test(html));

  // ══════════════════════════════════════
  //  6. panel UI
  // ══════════════════════════════════════
  console.log("\n── PANEL UI ──");
  const panel = require("../lib/panel-html.js");
  const PH = panel.PANEL_HTML || panel;

  t("DM photo input", /id="dmPic"/.test(PH));
  t("DM photo button", /id="dmPicBtn"/.test(PH));
  t("DM preview", /id="dmPicPrev"/.test(PH));
  t("channel photo input", /id="chanPic"/.test(PH));
  t("channel photo button", /id="chanPicBtn"/.test(PH));
  t("channel preview", /id="chanPicPrev"/.test(PH));
  t(".upl CSS", /\.upl\{/.test(PH));
  t("bindPic helper", /function bindPic/.test(PH));
  t("picResize 1280", /UPL_MAX\s*=\s*1280/.test(PH));
  t("DM photo API body", /photo:\s*pic\s*\|\|\s*null/.test(PH));
  t("channel photo API body", /photo:\s*pic\s*\|\|\s*null/.test(PH));
  t("photo akeli bhi chalegi", /!msg\s*&&\s*!pic/.test(PH));
  t("image URL field bacha (backward compat)", /id="dmImg"/.test(PH));

  // ══════════════════════════════════════
  //  7. backend wiring
  // ══════════════════════════════════════
  console.log("\n── BACKEND ──");
  const botSrc = fs.readFileSync(path.join(__dirname, "..", "bot.js"), "utf8");
  const panelSrc = fs.readFileSync(path.join(__dirname, "..", "lib", "webpanel.js"), "utf8");

  t("UPL require bot.js", /require\("\.\/lib\/upload"\)/.test(botSrc));
  t("describeImage buffer leta hai", /Buffer\.isBuffer\(input\)/.test(botSrc));
  t("api/chat photo parse", /UPL\.parseDataUrl\(body\.photo\)/.test(botSrc));
  t("api/chat body limit 9MB", /readJsonBody\(req,\s*9\s*\*\s*1024\s*\*\s*1024\)/.test(botSrc));
  t("photoMeta response mein", /photo:\s*photoMeta\s*\?/.test(botSrc));
  t("discord format match karta", /\[user ne photo bheji:/.test(botSrc));

  t("panel UPL require", /require\("\.\/upload"\)/.test(panelSrc));
  t("dm route photo", /const photo = body\.photo \|\| null/.test(panelSrc));
  t("dm route attachment", /UPL\.toAttachment\(buf, mime\)/.test(panelSrc));
  t("channel route attachment", /payload\.files = \[att\]/.test(panelSrc));
  t("panel body limit 9MB", /readBody\(req,\s*9\s*\*\s*1024\s*\*\s*1024\)/.test(panelSrc));

  // ══════════════════════════════════════
  //  8. live server — photo reject test
  // ══════════════════════════════════════
  console.log("\n── LIVE ENDPOINT ──");
  require("./_stub-bot.js");
  await new Promise((r) => setTimeout(r, 4200));

  const B = `http://127.0.0.1:${process.env.PORT}`;

  // bogus photo
  {
    const r = await fetch(B + "/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "hi", photo: "data:image/jpeg;base64,AAAA", sid: "" }),
    });
    const d = await r.json();
    t("bogus photo → 400", r.status === 400, JSON.stringify(d).slice(0, 80));
    t("error Hinglish mein", /image|photo|format|file/i.test(d.error || ""));
  }

  // SVG
  {
    const r = await fetch(B + "/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        message: "hi",
        photo: `data:image/svg+xml;base64,${Buffer.from("<svg/>").toString("base64")}`,
        sid: "",
      }),
    });
    t("SVG upload → 400", r.status === 400);
  }

  // valid photo → 200 (LLM fake hai to reply fail ho sakti hai, par
  // upload accept hua ye check karo — error message different hoga)
  {
    const r = await fetch(B + "/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        message: "ye dekho meri photo",
        photo: dataUrl(jpegBuf(5000), "image/jpeg"),
        sid: "",
      }),
    });
    const d = await r.json().catch(() => ({}));
    // LLM stub hai → 503 aa sakta hai. Par 400 (bad photo) NAHI aana chahiye.
    t("valid photo accept hui (400 nahi)", r.status !== 400, `status ${r.status}`);
  }

  // ══════════════════════════════════════
  console.log("\n══════════════════════════════════════");
  console.log(`PASS: ${pass} | FAIL: ${fail}`);
  console.log("══════════════════════════════════════\n");
  if (fail > 0) process.exitCode = 1;
  process.exit(fail > 0 ? 1 : 0);
})().catch((e) => {
  console.error("TEST CRASH:", e);
  process.exit(1);
});
