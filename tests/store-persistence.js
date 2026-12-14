"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mechan-store-"));
  process.env.DATA_DIR = dir;
  const store = require("../lib/store");
  try {
    await store.init();
    const u = store.user("store-test-user", "Storage Test");
    u.hearts = 17;
    await Promise.all([store.saveNow(), store.saveNow(), store.flush()]);
    const file = store.DATA_FILE;
    const first = JSON.parse(fs.readFileSync(file, "utf8"));
    assert.equal(first.users["store-test-user"].hearts, 17);

    u.hearts = 23;
    await store.saveNow();
    assert.ok(fs.existsSync(file + ".bak"), "previous snapshot should exist");
    fs.writeFileSync(file, "{damaged-json");
    const restored = await store.init();
    assert.equal(restored.users["store-test-user"].hearts, 17, "corrupt primary should restore previous snapshot");
    await store.flush();
    const recovered = JSON.parse(fs.readFileSync(file, "utf8"));
    assert.equal(recovered.users["store-test-user"].hearts, 17);
    console.log("PASS: storage writes serialize, backup is kept, corrupt primary recovers");
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
