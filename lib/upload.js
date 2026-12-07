// ============================================================
//  lib/upload.js — Photo upload (webchat + admin panel)
//
//  User apni photo bhej sakta hai — Mechan usse dekhti hai (vision)
//  aur reply karti hai. Panel se bhi photo Discord par bhej sakte ho.
//
//  Design:
//    • Koi file system nahi — memory mein buffer (512MB Render safe)
//    • Max 6MB (Groq vision limit ~8MB, base64 overhead ke baad)
//    • Sirf raster images (jpeg/png/webp/gif) — SVG reject (XSS)
//    • Magic bytes check — content-type par bharosa nahi
// ============================================================

const MAX_BYTES = 6 * 1024 * 1024;

// Magic bytes — asli file type detect karo, header par bharosa nahi
const MAGIC = [
  { mime: "image/jpeg", test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: "image/png", test: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  { mime: "image/gif", test: (b) => b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 },
  {
    mime: "image/webp",
    test: (b) =>
      b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
      b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50,
  },
];

function sniffMime(buf) {
  if (!buf || buf.length < 12) return null;
  for (const m of MAGIC) {
    try {
      if (m.test(buf)) return m.mime;
    } catch (_) {}
  }
  return null;
}

/**
 * base64 data URL → { buf, mime, size }
 * Throws with a Hinglish message (UI mein seedha dikhane layak).
 */
function parseDataUrl(dataUrl) {
  const s = String(dataUrl || "");
  const m = /^data:([a-z0-9.+/-]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(s);
  if (!m) throw new Error("photo ka format samajh nahi aaya — dobara try karo");

  // base64 length → approx bytes (padding hata ke)
  const b64 = m[2].replace(/\s+/g, "");
  const approx = Math.floor((b64.replace(/=+$/, "").length * 3) / 4);
  if (approx > MAX_BYTES) {
    throw new Error(`photo bahut badi hai (${(approx / 1048576).toFixed(1)}MB) — 6MB se kam bhejo`);
  }

  const buf = Buffer.from(b64, "base64");
  if (!buf.length) throw new Error("photo khaali hai");
  if (buf.length > MAX_BYTES) throw new Error("photo bahut badi hai — 6MB se kam bhejo");

  // Magic bytes — header par bharosa mat karo
  const real = sniffMime(buf);
  if (!real) throw new Error("ye image file nahi lagti — JPG / PNG / WEBP bhejo");

  return { buf, mime: real, size: buf.length };
}

/**
 * Buffer → data URL (vision API ke liye).
 */
function toDataUrl(buf, mime) {
  return `data:${mime};base64,${buf.toString("base64")}`;
}

/**
 * Panel se Discord par bhejne ke liye — attachment object.
 */
function toAttachment(buf, mime) {
  const ext = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" }[mime] || "jpg";
  return {
    attachment: buf,
    name: `mechan-${Date.now().toString(36)}.${ext}`,
    contentType: mime,
  };
}

/**
 * Description pretty karo (vision se aayi text ko trim).
 */
function cleanDescription(txt, max = 220) {
  return String(txt || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

module.exports = {
  MAX_BYTES,
  parseDataUrl,
  sniffMime,
  toDataUrl,
  toAttachment,
  cleanDescription,
};
