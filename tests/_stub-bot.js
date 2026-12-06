// ============================================================
//  tests/_stub-bot.js — Test harness
//
//  bot.js ko chalata hai par Discord aur OpenAI ko stub karta hai.
//  Isse hum HTTP/API layer ko asli tarah test kar sakte hain bina
//  Discord token ya LLM key ke.
//
//  Env:
//    PORT, DATA_DIR, STUB_MEDIA=1 (media sources ko fake URLs banao)
// ============================================================

const path = require("path");
const ROOT = path.join(__dirname, "..");

// ── 1. OpenAI stub ──
const fakeCreate = async (params) => {
  const last = params.messages[params.messages.length - 1].content;
  let reply = "Haan jaan~ main yahan hoon 💕 ";
  if (/photo|pic|selfie|tasveer/i.test(last)) reply += "ye lo tumhare liye 🌸 [IMG:cute]";
  else if (/kya kar rahi/i.test(last)) reply += "bas tumhara wait kar rahi thi 🥺";
  else if (/love|pyar|pyaar/i.test(last)) reply += "aww 😳 sharm aa jaati hai";
  else if (/gif/i.test(last)) reply += "ye lo cute sa 🎀 [GIF:happy]";
  else if (/naam/i.test(last)) reply += "tumhara naam Rahul hai na? 😌";
  else reply += "bolo na, kya baat karni hai? 🌸";
  return {
    choices: [{ message: { content: reply }, finish_reason: "stop" }],
    usage: { completion_tokens: 20 },
  };
};

const openaiPath = require.resolve("openai");
require.cache[openaiPath] = {
  id: openaiPath,
  filename: openaiPath,
  loaded: true,
  exports: class OpenAI {
    constructor() {
      this.chat = { completions: { create: fakeCreate } };
    }
  },
};

// ── 2. media stub (optional) ──
if (process.env.STUB_MEDIA === "1") {
  const mediaPath = require.resolve(path.join(ROOT, "lib", "media.js"));
  const real = require(mediaPath);
  require.cache[mediaPath] = {
    id: mediaPath,
    filename: mediaPath,
    loaded: true,
    exports: Object.assign({}, real, {
      sfwImage: async (t) => `https://cdn.example.com/${t || "anime"}.jpg`,
      sfwGif: async (k) => `https://cdn.example.com/gif-${String(k).replace(/\W/g, "")}.gif`,
      emotionGif: async (e) => `https://cdn.example.com/gif-${e}.gif`,
    }),
  };
}

// ── 3. discord.js stub ──
const fakeDiscord = {
  Client: class {
    constructor() {
      this.ws = { ping: -1 };
      this.user = null;
      this.guilds = { cache: new Map() };
      this.channels = { cache: new Map() };
      this.users = { cache: new Map() };
    }
    on() { return this; }
    once() { return this; }
    emit() { return true; }
    async login() { throw new Error("discord disabled in test harness"); }
    async destroy() {}
  },
  GatewayIntentBits: new Proxy({}, { get: () => 1 }),
  Partials: new Proxy({}, { get: () => 1 }),
  Events: new Proxy({}, { get: () => "x" }),
  Routes: { applicationGuildCommands: () => "/x" },
  SlashCommandBuilder: class {
    setName() { return this; } setDescription() { return this; }
    addStringOption() { return this; } addIntegerOption() { return this; }
    addUserOption() { return this; } addBooleanOption() { return this; }
    addSubcommand() { return this; } toJSON() { return {}; }
  },
  ActionRowBuilder: class { addComponents() { return this; } },
  ButtonBuilder: class {
    setCustomId() { return this; } setLabel() { return this; }
    setStyle() { return this; } setURL() { return this; } setEmoji() { return this; }
  },
  ButtonStyle: { Primary: 1, Secondary: 2, Success: 3, Danger: 4, Link: 5 },
  EmbedBuilder: class {
    setColor() { return this; } setTitle() { return this; }
    setDescription() { return this; } addFields() { return this; }
    setFooter() { return this; } setImage() { return this; } setThumbnail() { return this; }
  },
  ActivityType: { Playing: 0, Watching: 3 },
  AttachmentBuilder: class {},
};
const discordPath = require.resolve("discord.js");
require.cache[discordPath] = {
  id: discordPath,
  filename: discordPath,
  loaded: true,
  exports: fakeDiscord,
};

// ── 4. bot chalao ──
require(path.join(ROOT, "bot.js"));
