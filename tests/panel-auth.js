"use strict";

const assert = require("node:assert/strict");
const { authorize } = require("../lib/panel-auth");

const env = { PANEL_USERNAME: "admin", PANEL_PASSWORD: "long-test-password" };
const req = (authorization) => ({ headers: authorization ? { authorization } : {} });
const good = "Basic " + Buffer.from("admin:long-test-password").toString("base64");
const bad = "Basic " + Buffer.from("admin:wrong-password").toString("base64");

assert.deepEqual(authorize(req(good), env), { ok: true });
assert.equal(authorize(req(), env).status, 401);
assert.equal(authorize(req(bad), env).status, 401);
assert.equal(authorize(req(good), {}).status, 503);
assert.equal(authorize(req("Bearer token"), env).status, 401);
console.log("panel-auth: all tests passed");
