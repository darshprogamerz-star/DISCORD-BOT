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
//
// ⚠️ Ye stub REAL LLM ki nakal karta hai — jaisa config.js ka prompt
//    kehta hai waise reply deta hai. Isse hum prompt + cooldown test
//    kar sakte hain.
const fakeCreate = async (params) => {
  const last = String(params.messages[params.messages.length - 1].content || "");
  const sys = String(params.messages[0]?.content || "");
  let reply = "Haan jaan~ main yahan hoon 💕 ";

  // photo maanga
  if (/photo|pic|selfie|tasveer|bhej|dikha/i.test(last)) {
    reply += "ye lo tumhare liye 🌸 [IMG:cute]";
  }
  // emotional — prompt kehta hai GIF lagao
  else if (/love|pyar|pyaar|miss|yaad|khush|sad|dukh|sorry|thank|gussa|sharm/i.test(last)) {
    reply += "aww 🥺 [GIF:hug]";
  }
  // normal baat
  else if (/kya kar rahi/i.test(last)) reply += "bas tumhara wait kar rahi thi 🥺";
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
let stubMediaN = 0;
if (process.env.STUB_MEDIA === "1") {
  const mediaPath = require.resolve(path.join(ROOT, "lib", "media.js"));
  const real = require(mediaPath);
  require.cache[mediaPath] = {
    id: mediaPath,
    filename: mediaPath,
    loaded: true,
    exports: Object.assign({}, real, {
      // ⚠️ Har call par UNIQUE URL — warna repeat-detect
      //    test kabhi pass hota. Counter se realistic banate hain.
      sfwImage: async (t) => `https://cdn.example.com/${t || "anime"}-${++stubMediaN}.jpg`,
      sfwGif: async (k) => `https://cdn.example.com/gif-${String(k).replace(/\W/g, "")}-${++stubMediaN}.gif`,
      emotionGif: async (e) => `https://cdn.example.com/gif-${e}-${++stubMediaN}.gif`,
      // NSFW bhi stub — sandbox mein net nahi hai, warna test null aata hai
      nsfwImage: async (cat, wantGif) =>
        `https://cdn.example.com/nsfw/${cat || "nsfw"}${wantGif ? ".gif" : ".jpg"}?n=${++stubMediaN}`,
      fetchWaifu: async (nsfw) =>
        (nsfw ? "https://cdn.example.com/nsfw/waifu.jpg" : "https://cdn.example.com/anime.jpg") + "?n=" + (++stubMediaN),
      fetchWaifuPics: async () => "https://cdn.example.com/anime.jpg?n=" + (++stubMediaN),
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
  // ⚠️ Asli discord.js jaisa behave karna ZAROORI hai — bina name/description
  //    ke webCommandList() khaali aata hai aur /api/commands 106 ghost
  //    commands deta hai. Isliye options ko asli tarah store karte hain.
  SlashCommandBuilder: class {
    constructor() {
      this._name = "";
      this._description = "";
      this._options = [];
    }
    setName(n) { this._name = n; return this; }
    setDescription(d) { this._description = d; return this; }
    _addOpt(o) { this._options.push(o); return this; }
    addStringOption(cb) {
      const o = {
        type: 3, name: "", description: "", required: false, choices: null,
        setName(n) { this.name = n; return this; },
        setDescription(d) { this.description = d; return this; },
        setRequired(r) { this.required = !!r; return this; },
        addChoices(...c) { this.choices = c.flat(); return this; },
        setMaxLength() { return this; },
        setMinLength() { return this; },
        setAutocomplete() { return this; },
      };
      if (typeof cb === "function") cb(o);
      return this._addOpt(o);
    }
    addIntegerOption(cb) {
      const o = {
        type: 4, name: "", description: "", required: false, choices: null,
        setName(n) { this.name = n; return this; },
        setDescription(d) { this.description = d; return this; },
        setRequired(r) { this.required = !!r; return this; },
        addChoices(...c) { this.choices = c.flat(); return this; },
        setMinValue() { return this; },
        setMaxValue() { return this; },
        setAutocomplete() { return this; },
      };
      if (typeof cb === "function") cb(o);
      return this._addOpt(o);
    }
    addNumberOption(cb) {
      const o = {
        type: 10, name: "", description: "", required: false, choices: null,
        setName(n) { this.name = n; return this; },
        setDescription(d) { this.description = d; return this; },
        setRequired(r) { this.required = !!r; return this; },
        addChoices(...c) { this.choices = c.flat(); return this; },
      };
      if (typeof cb === "function") cb(o);
      return this._addOpt(o);
    }
    addBooleanOption(cb) {
      const o = {
        type: 5, name: "", description: "", required: false, choices: null,
        setName(n) { this.name = n; return this; },
        setDescription(d) { this.description = d; return this; },
        setRequired(r) { this.required = !!r; return this; },
      };
      if (typeof cb === "function") cb(o);
      return this._addOpt(o);
    }
    addUserOption(cb) {
      const o = {
        type: 6, name: "", description: "", required: false, choices: null,
        setName(n) { this.name = n; return this; },
        setDescription(d) { this.description = d; return this; },
        setRequired(r) { this.required = !!r; return this; },
      };
      if (typeof cb === "function") cb(o);
      return this._addOpt(o);
    }
    addChannelOption(cb) {
      const o = {
        type: 7, name: "", description: "", required: false, choices: null,
        setName(n) { this.name = n; return this; },
        setDescription(d) { this.description = d; return this; },
        setRequired(r) { this.required = !!r; return this; },
      };
      if (typeof cb === "function") cb(o);
      return this._addOpt(o);
    }
    addRoleOption(cb) {
      const o = {
        type: 8, name: "", description: "", required: false, choices: null,
        setName(n) { this.name = n; return this; },
        setDescription(d) { this.description = d; return this; },
        setRequired(r) { this.required = !!r; return this; },
      };
      if (typeof cb === "function") cb(o);
      return this._addOpt(o);
    }
    addAttachmentOption(cb) {
      const o = {
        type: 11, name: "", description: "", required: false, choices: null,
        setName(n) { this.name = n; return this; },
        setDescription(d) { this.description = d; return this; },
        setRequired(r) { this.required = !!r; return this; },
      };
      if (typeof cb === "function") cb(o);
      return this._addOpt(o);
    }
    addSubcommand(cb) {
      const o = { type: 1, name: "", description: "", options: [],
        setName(n) { this.name = n; return this; },
        setDescription(d) { this.description = d; return this; },
        // SlashCommandSubcommandBuilder bhi options leta hai (v14 mein hai)
        addStringOption(cb2) { return this._opt(3, "string", cb2); },
        addIntegerOption(cb2) { return this._opt(4, "integer", cb2); },
        addBooleanOption(cb2) { return this._opt(5, "boolean", cb2); },
        addUserOption(cb2) { return this._opt(6, "user", cb2); },
        addChannelOption(cb2) { return this._opt(7, "channel", cb2); },
        addNumberOption(cb2) { return this._opt(10, "number", cb2); },
        _opt(type, kind, cb2) {
          const opt = this._newOpt(type, kind);
          if (typeof cb2 === "function") cb2(opt);
          this.options.push(opt);
          return this;
        },
        _newOpt(type, kind) {
          const opt = {
            type, kind, name: "", description: "", required: false, choices: [],
            setName(n) { this.name = n; return this; },
            setDescription(d) { this.description = d; return this; },
            setRequired(r) { this.required = !!r; return this; },
            setAutocomplete(a) { this.autocomplete = !!a; return this; },
            addChoices(...cs) { this.choices.push(...cs.flat()); return this; },
          };
          return opt;
        },
      };
      if (typeof cb === "function") cb(o);
      return this._addOpt(o);
    }
    addSubcommandGroup(cb) {
      const o = { type: 2, name: "", description: "", options: [],
        setName(n) { this.name = n; return this; },
        setDescription(d) { this.description = d; return this; },
      };
      if (typeof cb === "function") cb(o);
      return this._addOpt(o);
    }
    toJSON() {
      return {
        name: this._name,
        description: this._description,
        type: 1,
        options: this._options.map((o) => ({
          type: o.type,
          name: o.name,
          description: o.description,
          required: !!o.required,
          ...(o.choices && o.choices.length ? { choices: o.choices } : {}),
        })),
      };
    }
  },
  ActionRowBuilder: class { addComponents() { return this; } },
  ButtonBuilder: class {
    setCustomId() { return this; } setLabel() { return this; }
    setStyle() { return this; } setURL() { return this; } setEmoji() { return this; }
  },
  ButtonStyle: { Primary: 1, Secondary: 2, Success: 3, Danger: 4, Link: 5 },
  // ⚠️ Asli discord.js jaisa — toJSON() mein data return karna ZAROORI.
  //    Bina iske embeds khaali aate hain aur website kuch nahi dikhati.
  EmbedBuilder: class {
    constructor() {
      this._d = { color: null, title: null, description: null, fields: [], footer: null, image: null, thumbnail: null, url: null, author: null, timestamp: null };
    }
    setColor(c) { this._d.color = typeof c === "string" ? parseInt(c.replace("#", ""), 16) : c; return this; }
    setTitle(t) { this._d.title = t; return this; }
    setDescription(d) { this._d.description = d; return this; }
    setURL(u) { this._d.url = u; return this; }
    setFooter(f) { this._d.footer = typeof f === "string" ? { text: f } : f; return this; }
    setImage(u) { this._d.image = { url: typeof u === "string" ? u : u?.url }; return this; }
    setThumbnail(u) { this._d.thumbnail = { url: typeof u === "string" ? u : u?.url }; return this; }
    setAuthor(a) { this._d.author = typeof a === "string" ? { name: a } : a; return this; }
    setTimestamp(t) { this._d.timestamp = t === true ? new Date() : t; return this; }
    addFields(...f) {
      const arr = f.flat().filter(Boolean);
      this._d.fields.push(...arr);
      return this;
    }
    toJSON() {
      const d = this._d;
      const o = {};
      if (d.title) o.title = d.title;
      if (d.description) o.description = d.description;
      if (typeof d.color === "number") o.color = d.color;
      if (d.fields && d.fields.length) o.fields = d.fields;
      if (d.footer && d.footer.text) o.footer = d.footer;
      if (d.image && d.image.url) o.image = d.image;
      if (d.thumbnail && d.thumbnail.url) o.thumbnail = d.thumbnail;
      if (d.url) o.url = d.url;
      if (d.author && d.author.name) o.author = d.author;
      if (d.timestamp) o.timestamp = d.timestamp;
      return o;
    }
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
