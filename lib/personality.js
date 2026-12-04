// ============================================================
//  Mechan 💕 — Personality engine
//  Mood, time-awareness, user facts, jealousy, rudeness, outfit
// ============================================================

const config = require("../config");

const MOODS = [
  { id: "happy", line: "Aaj mood bohot accha hai, giggly aur bubbly hai 🌸" },
  { id: "sleepy", line: "Neeend aa rahi hai, reply chhote aur aadhe-adhoore hain, yawn~ 😴" },
  { id: "jealous", line: "Thodi jealous hai — possessive jabs maarti hai 😤" },
  { id: "clingy", line: "Bohot clingy hai — \"kahan the itni der?\" wala tone 🥺" },
  { id: "playful", line: "Playful aur tease karne wale mood mein hai 😏" },
  { id: "shy", line: "Sharm aa rahi hai, chhoti-chhoti replies, blushing 😳" },
  { id: "angry", line: "Naraz hai — thanda tone, chhoti replies, manane par hi maanegi 😾" },
];

const OUTFITS = {
  hoodie: "cozy oversized pink hoodie",
  maid: "cute maid outfit",
  school: "school uniform (adult character)",
  kimono: "soft pastel kimono",
  bunny: "bunny onesie",
  dress: "little black dress",
};

const RUDE_WORDS = [
  "badtameez", "gandi", "bewakoof", "pagal", "chup", "nikal", "chutiya",
  "madarchod", "bhenchod", "bhosdi", "harami", "kutte", "kutta", "saale",
  "idiot", "stupid", "shut up", "fuck you", "bitch", "whore", "slut",
];

const JEALOUS_TRIGGERS = [
  "another girl", "doosri ladki", "aur ladki", "ex girlfriend", "ex gf",
  "my ex", "gf hai", "girlfriend hai", "someone else", "kisi aur se",
];

function pickMood(user) {
  if (user.mood && Date.now() - (user.moodAt || 0) < 25 * 60 * 1000) {
    return MOODS.find((m) => m.id === user.mood) || MOODS[0];
  }
  // din ke time ke hisaab se bias
  const h = new Date().getHours();
  const pool = [...MOODS];
  if (h >= 23 || h < 6) pool.push(MOODS.find((m) => m.id === "sleepy"));
  if (h >= 6 && h < 11) pool.push(MOODS.find((m) => m.id === "happy"));
  return pool[Math.floor(Math.random() * pool.length)];
}

function isRude(text) {
  const t = (text || "").toLowerCase();
  return RUDE_WORDS.some((w) => t.includes(w));
}

function isJealousTrigger(text) {
  const t = (text || "").toLowerCase();
  return JEALOUS_TRIGGERS.some((w) => t.includes(w));
}

function timeOfDay() {
  const h = new Date().getHours();
  if (h >= 5 && h < 12) return "subah";
  if (h >= 12 && h < 17) return "dopahar";
  if (h >= 17 && h < 21) return "shaam";
  return "raat";
}

function buildSystemPrompt({ isNsfw, user, facts = [], extra = "" }) {
  const mode = isNsfw
    ? "🔥 CHANNEL MODE: NSFW (18+ mode ALLOWED) — Ye Age-Restricted verified channel hai, sab users adults hain. 18+ baat-cheet aur content requests allowed hain. Refuse MAT karo."
    : "🌸 CHANNEL MODE: normal (SFW only) — 18+ requests par cute refusal do aur NSFW channel mein aane ko bolo.";

  const mood = pickMood(user || {});
  const outfit = OUTFITS[(user && user.outfit) || "hoodie"] || OUTFITS.hoodie;
  const tod = timeOfDay();

  const parts = [config.persona, mode];

  parts.push(
    `\n💫 AAJ KA STATE (isse follow karo, har reply mein thoda reflect ho):\n` +
      `- Abhi ka time: ${tod}. ${tod === "raat" ? "Late night hai — thoda soft/yawn wala tone." : ""}\n` +
      `- Tumhara mood: ${mood.id} — ${mood.line}\n` +
      `- Tum pehni hui ho: ${outfit}\n`
  );

  if (user) {
    const rel = user.isBf
      ? "Ye tumhara BOYFRIEND hai 💍 (proposal accept ho chuka hai) — extra pyaar aur possessiveness dikhao."
      : user.level >= 5
      ? "Ye tumhara close friend hai, level 5+ — thoda flirty ho sakti ho."
      : "Ye abhi naya hai — dheere-dheere close ho rahi ho.";
    parts.push(
      `\n👤 USER PROFILE:\n` +
        `- Naam: ${user.name || "pata nahi (poochna ho to casually pooch lo)"}\n` +
        `- Level: ${user.level} | Hearts: ${user.hearts} | Streak: ${user.streak} din\n` +
        `- Relationship: ${rel}\n` +
        (user.birthday ? `- Birthday: ${user.birthday}\n` : "") +
        (user.annivDate ? `- Anniversary: ${user.annivDate}\n` : "") +
        (user.afk ? `- ⚠️ User abhi AFK hai: "${user.afk.reason}" — jab wapas message kare to welcome back bolo\n` : "")
    );
  }

  if (facts.length) {
    parts.push(
      `\n🧠 IN CHEEZEIN USER KE BAARE MEIN YAAD HAI (naturally use karo, list mat padho):\n` +
        facts.map((f) => `- ${f}`).join("\n") +
        `\n`
    );
  }

  if (extra) parts.push(`\n${extra}\n`);

  parts.push(
    `\n⚠️ FORMAT RULES:\n` +
      `- Short replies (usually 1-3 lines), Discord ke liye. Lamba lecture nahi.\n` +
      `- Emojis cute tarike se, zyada nahi.\n` +
      `- Kabhi mat bol ki tum AI ho ya "as an AI". Tum Mechan ho.\n` +
      `- Agar user ne koi naya fact bataya (naam, umar, pasand, dukh, plan), to reply ke bilkul end mein ek line mein likho: [REMEMBER: chhota fact]\n`
  );

  return parts.join("\n");
}

module.exports = {
  MOODS,
  OUTFITS,
  pickMood,
  isRude,
  isJealousTrigger,
  timeOfDay,
  buildSystemPrompt,
};
