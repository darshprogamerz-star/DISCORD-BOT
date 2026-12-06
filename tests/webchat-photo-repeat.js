// Photo repeat bug — fix verify
process.env.PORT = '8952';
process.env.DATA_DIR = '/tmp/md-photo';
process.env.DISCORD_TOKEN = 'x'.repeat(80);
process.env.LLM_API_KEY = 'fake';
process.env.WEBCHAT_RATE_LIMIT = '200';

// media stub: har call par NAYA url
const mp = require.resolve(require('path').join(__dirname,'..','lib','media.js'));
let n = 0;
const realMedia = require(require('path').join(__dirname,'..','lib','media.js'));
require.cache[mp] = {
  id: mp, filename: mp, loaded: true,
  exports: new Proxy({}, {
    get: (t, k) => {
      if (k === 'sfwImage') return async (p) => `https://img.example/${p}-${++n}.jpg`;
      if (k === 'nsfwImage') return async () => `https://img.example/nsfw-${++n}.jpg`;
      if (k === 'detectEmotion') return () => null;
      if (k === 'getLastError') return () => null;
      if (k === 'noteError') return () => {};
      if (k === 'sfwGif') return async () => null;
      if (k === 'emotionGif') return async () => null;
      if (k === 'keyTest') return async () => ({ok:false});
      if (k === 'booruKeyStatus') return () => ({});
      if (k === 'NSFW_SOURCE_STATUS') return {};
      return realMedia[k] !== undefined ? realMedia[k] : async () => null;
    },
  }),
};

require(require('path').join(__dirname,'_stub-bot.js'));

setTimeout(async () => {
  const B = 'http://127.0.0.1:8952';
  let p = 0, f = 0;
  const t = (n, c, x) => { if (c) { p++; console.log('  ✓ '+n); } else { f++; console.log('  ✗ '+n+'  '+(x||'')); } };

  console.log('═══ TEST 1: "photo bhejo" 5 baar — har baar NAYI image? ═══');
  const sid = 'photo-sess';
  const seen = [];
  for (let i = 0; i < 5; i++) {
    const r = await fetch(B + '/api/chat', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({ message: 'photo bhejo', sid }),
    });
    const j = await r.json();
    if (j.media && j.media.length) seen.push(...j.media);
    console.log(`  ${i+1}. ${j.media ? j.media[0] : '(koi image nahi)'}`);
    await new Promise(x => setTimeout(x, 150));
  }
  const uniq = new Set(seen);
  t('5 images mile', seen.length === 5, seen.length);
  t('sab alag hain', uniq.size === 5, `sirf ${uniq.size} unique`);

  console.log();
  console.log('═══ TEST 2: "photo mat bhejo" — image NAHI aani chahiye ═══');
  const r2 = await fetch(B + '/api/chat', {
    method:'POST', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({ message: 'photo mat bhejo', sid: 'sess2' }),
  });
  const j2 = await r2.json();
  t('negation par image nahi', !j2.media, JSON.stringify(j2.media));
  console.log('   reply:', (j2.reply||'').slice(0,60));

  console.log();
  console.log('═══ TEST 3: "kuch bhejo" — ambiguous, image optional ═══');
  const r3 = await fetch(B + '/api/chat', {
    method:'POST', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({ message: 'kuch bhejo', sid: 'sess3' }),
  });
  const j3 = await r3.json();
  console.log('   media:', j3.media || '(nahi — sahi hai)');

  console.log();
  console.log('═══ TEST 4: "tum kaise ho" — normal baat, image nahi ═══');
  const r4 = await fetch(B + '/api/chat', {
    method:'POST', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({ message: 'tum kaise ho', sid: 'sess4' }),
  });
  const j4 = await r4.json();
  t('normal baat par image nahi', !j4.media, JSON.stringify(j4.media));

  console.log();
  console.log('═══ TEST 5: /img command 3 baar — alag images? ═══');
  const imgs = [];
  for (let i = 0; i < 3; i++) {
    const r = await fetch(B + '/api/command', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({ command: 'img', options: { theme: 'anime' }, sid: 'img-sess' }),
    });
    const j = await r.json();
    if (j.files && j.files.length) imgs.push(...j.files);
    console.log(`  ${i+1}. ${j.files ? j.files[0] : '(koi file nahi)'}`);
  }
  t('3 img commands', imgs.length === 3, imgs.length);
  t('/img sab alag', new Set(imgs).size === 3, `${new Set(imgs).size} unique`);

  console.log();
  console.log('════════════════════════════════');
  console.log(`PASS: ${p}  FAIL: ${f}`);
  console.log('════════════════════════════════');
  process.exit(f ? 1 : 0);
}, 3500);
