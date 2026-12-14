"use strict";

// Protect the entire admin panel with HTTP Basic authentication.
// Fail closed: a missing password disables the panel instead of exposing it.
const crypto = require("crypto");

function safeEqual(left, right) {
  const a = Buffer.from(String(left), "utf8");
  const b = Buffer.from(String(right), "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function authorize(req, env = process.env) {
  const expectedPassword = String(env.PANEL_PASSWORD || "");
  if (!expectedPassword) return { ok: false, status: 503, error: "Panel locked: set PANEL_PASSWORD in the hosting environment." };

  const expectedUser = String(env.PANEL_USERNAME || "admin");
  const header = String(req.headers && req.headers.authorization || "");
  const match = header.match(/^Basic\s+([A-Za-z0-9+/=]+)$/i);
  if (!match) return { ok: false, status: 401, error: "Authentication required." };

  let decoded;
  try { decoded = Buffer.from(match[1], "base64").toString("utf8"); }
  catch { return { ok: false, status: 401, error: "Invalid credentials." }; }
  const split = decoded.indexOf(":");
  if (split < 0) return { ok: false, status: 401, error: "Invalid credentials." };

  const username = decoded.slice(0, split);
  const password = decoded.slice(split + 1);
  if (!safeEqual(username, expectedUser) || !safeEqual(password, expectedPassword)) {
    return { ok: false, status: 401, error: "Invalid credentials." };
  }
  return { ok: true };
}

module.exports = { authorize };
