// ============================================================
//  Mechan 💕 — Voice (FREE)
//  TTS: Google Translate TTS (unofficial, free, no key required)
//       → kaafi natural Hindi/Hinglish + English
//  STT: Groq Whisper (free tier) ya OpenAI Whisper compatible
// ============================================================

const fs = require("fs");
const os = require("os");
const path = require("path");
const config = require("../config");

// ---------- TTS (free, no API key) ----------
// Google Translate TTS ~200 char limit per request → chunks
async function googleTTS(text, lang = "hi") {
  const clean = (text || "")
    .replace(/\[[A-Z]+:[^\]]+\]/g, "")
    .replace(/[*_~`]/g, "")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return null;

  const chunks = [];
  let buf = "";
  for (const part of clean.match(/[^.!?।\n]+[.!?।\n]?/g) || [clean]) {
    if ((buf + part).length > 180) {
      if (buf) chunks.push(buf.trim());
      buf = part;
    } else {
      buf += part;
    }
  }
  if (buf.trim()) chunks.push(buf.trim());

  const buffers = [];
  for (const chunk of chunks.slice(0, 4)) {
    const url =
      "https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob" +
      `&tl=${encodeURIComponent(lang)}&q=${encodeURIComponent(chunk)}`;
    try {
      const res = await fetch(url, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36",
          Referer: "https://translate.google.com/",
        },
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      buffers.push(Buffer.from(await res.arrayBuffer()));
    } catch (e) {
      console.error("googleTTS:", e?.message);
    }
  }
  if (!buffers.length) return null;

  const out = path.join(os.tmpdir(), `mechan-tts-${Date.now()}.mp3`);
  fs.writeFileSync(out, Buffer.concat(buffers));
  return out;
}

// ---------- STT (Groq Whisper — free tier) ----------
async function whisperTranscribe(filePath, filename = "voice.ogg") {
  const key = config.llmApiKey;
  if (!key) return null;
  const base =
    process.env.WHISPER_BASE_URL ||
    (config.llmBaseUrl.includes("groq")
      ? "https://api.groq.com/openai/v1"
      : config.llmBaseUrl);
  try {
    const buf = fs.readFileSync(filePath);
    const form = new FormData();
    form.append("file", new Blob([buf]), filename);
    form.append("model", process.env.WHISPER_MODEL || "whisper-large-v3-turbo");
    form.append("language", "hi");
    form.append("response_format", "json");
    const res = await fetch(`${base}/audio/transcriptions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}` },
      body: form,
      signal: AbortSignal.timeout(60000),
    });
    if (!res.ok) {
      const t = await res.text();
      throw new Error(`HTTP ${res.status} ${t.slice(0, 200)}`);
    }
    const data = await res.json();
    return (data.text || "").trim() || null;
  } catch (e) {
    console.error("whisper STT:", e?.message);
    return null;
  }
}

// cleanup temp files
function cleanup(file) {
  try {
    if (file && file.startsWith(os.tmpdir())) fs.unlinkSync(file);
  } catch (_) {}
}

module.exports = { googleTTS, whisperTranscribe, cleanup };
