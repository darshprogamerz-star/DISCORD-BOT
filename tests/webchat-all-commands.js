// ============================================================
//  tests/webchat-all-commands.js — saare 171 commands live test
//
//  Har command ko required options ke saath call karta hai aur
//  check karta hai ki 200 + kuch output aaya.
//
//  Chalane ke liye:  node tests/webchat-all-commands.js
// ============================================================

process.env.PORT = "8960";
process.env.DATA_DIR = "/tmp/md-allcmds-test";
process.env.DISCORD_TOKEN = "x".repeat(80);
process.env.LLM_API_KEY = "fake";
process.env.STUB_MEDIA = "1";
// test mein saare commands ek saath — rate limit hata do
process.env.WEBCHAT_RATE_LIMIT = "999";
process.env.WEBCHAT_IP_RATE_LIMIT = "999";
process.env.WEBCHAT_CMD_RATE_LIMIT = "999";
process.env.WEBCHAT_CMD_IP_RATE_LIMIT = "999";

require(require("path").join(__dirname, "_stub-bot.js"));

const B = "http://127.0.0.1:8960";

const ANSWERS = {
  date: "2000-01-01", time: "10m", question: "kya haal hai", message: "hello",
  scene: "coffee shop", kya: "a cute cat", item: "rose", query: "hug",
  naam1: "Rahul", type: "waifu", source: "gelbooru", text: "padhai karo",
};

function dummyOpts(c) {
  const o = {};
  for (const opt of c.options || []) {
    if (!opt.required) continue;
    if (opt.choices && opt.choices.length) o[opt.name] = opt.choices[0].value;
    else if (opt.type === 4 || opt.type === 10) o[opt.name] = 5;
    else if (opt.type === 5) o[opt.name] = true;
    else o[opt.name] = ANSWERS[opt.name] || "test";
  }
  return o;
}

setTimeout(async () => {
  let p = 0;
  let f = 0;
  const t = (n, c, x) => {
    if (c) p++;
    else {
      f++;
      console.log("  FAIL " + n + (x === undefined ? "" : "  " + x));
    }
  };

  const j = await (await fetch(B + "/api/commands")).json();
  const cmds = j.commands || [];
  console.log("── " + cmds.length + " commands ──");
  t("171 commands", cmds.length === 171, cmds.length);

  const fails = [];
  const empties = [];
  let withMedia = 0;
  const mediaUrls = [];

  for (const c of cmds) {
    try {
      const r = await fetch(B + "/api/command", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ command: c.name, options: dummyOpts(c), sid: "alltest" }),
        signal: AbortSignal.timeout(20000),
      });
      const d = await r.json();
      const hasOut = d.content || (d.embeds && d.embeds.length) || (d.files && d.files.length);
      if (r.status !== 200) fails.push(c.name + " → " + r.status);
      else if (!hasOut) empties.push(c.name);
      else {
        if (d.files && d.files.length) {
          withMedia++;
          mediaUrls.push(...d.files);
        }
      }
    } catch (e) {
      fails.push(c.name + " → " + e.name);
    }
  }

  t("sab 200", fails.length === 0, fails.join(", "));
  t("sab ke paas output", empties.length === 0, empties.join(", "));
  t("media commands ne image di", withMedia > 0, withMedia);

  // photo repeat — same image dobara nahi
  const uniq = new Set(mediaUrls);
  t("media repeat nahi", uniq.size === mediaUrls.length,
    mediaUrls.length + " urls, " + uniq.size + " unique");

  console.log("\nPASS: " + p + " | FAIL: " + f);
  process.exit(f ? 1 : 0);
}, 3500);
