"use strict";
const assert = require("assert");
const W = require("../lib/webchat");
const page = W.page();
for (const marker of [
  'id="studioBtn"',
  'id="studio"',
  'id="studioStyles"',
  'id="studioMoods"',
  'id="studioNote"',
  'data-command="date"',
  'data-command="diary"',
  'data-command="daily"',
  'companionStyle: studioPrefs.style',
  'companionMood: studioPrefs.mood',
]) assert(page.includes(marker), "missing companion UI marker: " + marker);
const bot = require("fs").readFileSync(require("path").join(__dirname,"..","bot.js"),"utf8");
assert(bot.includes("WEBSITE COMPANION PRESENTATION"), "server companion tone layer missing");
assert(bot.includes("Object.prototype.hasOwnProperty.call(companionStyles"), "style allowlist missing");
assert(bot.includes("Object.prototype.hasOwnProperty.call(companionMoods"), "mood allowlist missing");
console.log("webchat-companion: ok");
