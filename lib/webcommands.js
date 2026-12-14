// ============================================================
//  lib/webcommands.js — Discord slash commands ka WEB bridge
//
//  Problem: saare 43+ commands `interaction` object par likhe hain
//  (interaction.options.getString, interaction.reply, etc).
//  Unhe dobara likhna = 40k lines duplicate = maintenance nightmare.
//
//  Solution: ek SHIM jo Discord interaction ko naqal karta hai.
//  handleCommand() ko asli interaction ki tarah lagta hai, par
//  saara output JSON mein convert ho jaata hai.
//
//  Isse:
//    • naya command Discord mein add karo → website par APNE AAP
//    • ek hi code, do jagah
//    • koi drift nahi
// ============================================================

const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require("discord.js");

// ============================================================
//  OPTION RESOLVER — slash command ke options
// ============================================================
function makeOptions(values = {}) {
  const v = (name) => {
    const x = values[name];
    return x === undefined || x === null || x === "" ? null : x;
  };
  return {
    getString: (name, required = false) => {
      const x = v(name);
      if (x === null && required) throw new Error(`option "${name}" missing`);
      return x === null ? null : String(x);
    },
    getInteger: (name) => {
      const x = v(name);
      return x === null ? null : Math.trunc(Number(x));
    },
    getNumber: (name) => {
      const x = v(name);
      return x === null ? null : Number(x);
    },
    getBoolean: (name) => {
      const x = v(name);
      if (x === null) return null;
      return x === true || x === "true";
    },
    getUser: (name) => {
      const x = v(name);
      if (!x) return null;
      return {
        id: x.id || x,
        username: x.username || x,
        displayName: x.displayName || x.username || x,
        bot: false,
        // Embed/avatar ke liye
        displayAvatarURL: () => "",
      };
    },
    getMember: (name) => {
      const x = v(name);
      if (!x) return null;
      return {
        id: x.id || x,
        displayName: x.displayName || x.username || x,
        user: { id: x.id || x, username: x.username || x },
      };
    },
    getChannel: (name) => v(name),
    getRole: (name) => v(name),
    getAttachment: (name) => v(name),
    getSubcommand: () => v("subcommand") || "default",
    getSubcommandGroup: () => v("subcommandGroup") || null,
    getFocused: () => "",
    data: Object.entries(values).map(([name, value]) => ({ name, value })),
  };
}

// ============================================================
//  EMBED → JSON
//  Discord ka EmbedBuilder.toJSON() mostly same shape deta hai,
//  bas kuch fields safe karni hain.
// ============================================================
function embedToJSON(embed) {
  if (!embed) return null;
  let j;
  try {
    j = typeof embed.toJSON === "function" ? embed.toJSON() : embed;
  } catch {
    return null;
  }
  if (!j || typeof j !== "object") return null;

  const out = {};
  if (j.title) out.title = String(j.title).slice(0, 256);
  if (j.description) out.description = String(j.description).slice(0, 4096);
  if (typeof j.color === "number") out.color = "#" + j.color.toString(16).padStart(6, "0");
  if (j.url) out.url = String(j.url);
  if (j.thumbnail?.url) out.thumbnail = String(j.thumbnail.url);
  if (j.image?.url) out.image = String(j.image.url);
  if (j.footer?.text) out.footer = String(j.footer.text).slice(0, 2048);
  if (j.author?.name) out.author = String(j.author.name);
  if (Array.isArray(j.fields)) {
    out.fields = j.fields
      .filter((f) => f && f.name)
      .slice(0, 25)
      .map((f) => ({
        name: String(f.name).slice(0, 256),
        value: String(f.value || "").slice(0, 1024),
        inline: !!f.inline,
      }));
  }
  if (j.timestamp) out.timestamp = String(j.timestamp);
  return Object.keys(out).length ? out : null;
}

// ============================================================
//  COMPONENTS → JSON (buttons)
//  Website inhe clickable buttons banata hai. Interaction se
//  handle nahi hote — bas dikhate hain (ya URL buttons).
// ============================================================
function componentsToJSON(components) {
  if (!Array.isArray(components) || !components.length) return null;
  const rows = [];
  for (const row of components.slice(0, 5)) {
    if (!row) continue;
    let j;
    try {
      j = typeof row.toJSON === "function" ? row.toJSON() : row;
    } catch {
      continue;
    }
    if (!j || !Array.isArray(j.components)) continue;
    const btns = [];
    for (const b of j.components.slice(0, 5)) {
      if (!b) continue;
      // ButtonStyle: 1=Primary 2=Secondary 3=Success 4=Danger 5=Link
      btns.push({
        label: String(b.label || "").slice(0, 80),
        emoji: b.emoji?.name ? String(b.emoji.name) : null,
        style: Number(b.style) || 2,
        url: b.url ? String(b.url) : null,
        customId: b.custom_id || b.customId || null,
        disabled: !!b.disabled,
      });
    }
    if (btns.length) rows.push(btns);
  }
  return rows.length ? rows : null;
}

// ============================================================
//  INTERACTION SHIM
//
//  handleCommand() ko ye chahiye:
//    commandName, channelId, guild, channel, member, user,
//    options, replied, deferred, deferredReply
//    reply(), deferReply(), editReply(), followUp(), update()
// ============================================================
function makeInteraction({ commandName, options = {}, user, channelId, guildId, isNsfw, locale = "en" }) {
  const payload = {
    content: "",
    embeds: [],
    components: [],
    files: [],
    ephemeral: false,
  };
  let replied = false;
  let deferred = false;

  const capture = (opts) => {
    if (typeof opts === "string") {
      payload.content = opts;
      return;
    }
    if (!opts || typeof opts !== "object") return;
    if (opts.content) payload.content = String(opts.content);
    if (Array.isArray(opts.embeds)) {
      for (const e of opts.embeds) {
        const j = embedToJSON(e);
        if (j && payload.embeds.length < 10) payload.embeds.push(j);
      }
    } else if (opts.embeds) {
      const j = embedToJSON(opts.embeds);
      if (j) payload.embeds.push(j);
    }
    if (Array.isArray(opts.components)) {
      const c = componentsToJSON(opts.components);
      if (c) payload.components = c;
    } else if (opts.components) {
      const c = componentsToJSON(opts.components);
      if (c) payload.components = c;
    }
    if (Array.isArray(opts.files)) {
      for (const f of opts.files) {
        if (typeof f === "string") payload.files.push(f);
        else if (f?.url) payload.files.push(f.url);
        else if (f?.attachment) payload.files.push(String(f.attachment));
      }
    } else if (opts.files) {
      const f = opts.files;
      if (typeof f === "string") payload.files.push(f);
      else if (f?.url) payload.files.push(f.url);
    }
    if (opts.ephemeral) payload.ephemeral = true;
  };

  const fakeUser = {
    id: user.id,
    username: user.username || user.displayName || "you",
    displayName: user.displayName || user.username || "you",
    bot: false,
    displayAvatarURL: () => "",
    toString: () => `<@${user.id}>`,
  };

  const fakeMember = {
    id: user.id,
    displayName: fakeUser.displayName,
    user: fakeUser,
    permissions: { has: () => true },
  };

  const fakeChannel = {
    id: channelId || "web",
    name: "web",
    type: 0,
    isDMBased: () => true, // ⚠️ DM jaisa treat — NSFW allowed
    isTextBased: () => true,
    isThread: () => false,
    nsfw: !!isNsfw,
    send: async () => ({}),
    toString: () => "#web",
  };

  const fakeGuild = guildId
    ? {
        id: guildId,
        name: "Web",
        memberCount: 1,
        channels: { cache: new Map() },
        members: { cache: new Map() },
        roles: { cache: new Map() },
        iconURL: () => "",
      }
    : {
        id: "web-guild",
        name: "Web",
        memberCount: 1,
        channels: { cache: new Map() },
        members: { cache: new Map() },
        roles: { cache: new Map() },
        iconURL: () => "",
      };

  const interaction = {
    // ── basics ──
    commandName,
    channelId: channelId || "web",
    guildId: fakeGuild.id,
    guild: fakeGuild,
    channel: fakeChannel,
    member: fakeMember,
    user: fakeUser,
    locale,
    createdTimestamp: Date.now(),
    id: "web-" + Date.now().toString(36),

    // ── state ──
    get replied() { return replied; },
    get deferred() { return deferred; },
    get deferredReply() { return deferred ? {} : null; },

    // ── discord.js helpers jo commands use karte hain ──
    isChatInputCommand: () => true,
    isButton: () => false,
    isAutocomplete: () => false,
    isRepliable: () => true,

    // ── options ──
    options: makeOptions(options),

    // ── replies ──
    async reply(opts) {
      if (replied) throw new Error("Interaction has already been acknowledged.");
      replied = true;
      capture(opts);
      return interaction._snapshot();
    },
    async deferReply(opts = {}) {
      if (replied) throw new Error("Interaction has already been acknowledged.");
      deferred = true;
      if (opts?.ephemeral) payload.ephemeral = true;
      return interaction._snapshot();
    },
    async editReply(opts) {
      capture(opts);
      replied = true;
      deferred = false;
      return interaction._snapshot();
    },
    async followUp(opts) {
      // Followup alag message hota hai — website par usko "extra" rakho
      const extra = { content: "", embeds: [], components: [], files: [] };
      const saved = { ...payload };
      payload.content = "";
      payload.embeds = [];
      payload.components = [];
      payload.files = [];
      capture(opts);
      extra.content = payload.content;
      extra.embeds = [...payload.embeds];
      extra.components = [...payload.components];
      extra.files = [...payload.files];
      Object.assign(payload, saved);
      payload.followUps = payload.followUps || [];
      payload.followUps.push(extra);
      return interaction._snapshot();
    },
    async update(opts) {
      capture(opts);
      return interaction._snapshot();
    },
    async deleteReply() {
      payload.content = "";
      payload.embeds = [];
      payload.components = [];
      payload.files = [];
      return interaction._snapshot();
    },

    // ── internal ──
    _snapshot() {
      return {
        content: payload.content || "",
        embeds: payload.embeds || [],
        components: payload.components || [],
        files: payload.files || [],
        followUps: payload.followUps || [],
        ephemeral: !!payload.ephemeral,
      };
    },
    _payload: payload,
  };

  return interaction;
}

module.exports = {
  makeOptions,
  makeInteraction,
  embedToJSON,
  componentsToJSON,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
};
