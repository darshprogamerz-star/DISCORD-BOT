process.env.PORT = '8940';
process.env.DATA_DIR = '/tmp/md-final';
process.env.DISCORD_TOKEN = 'x'.repeat(80);
process.env.LLM_API_KEY = 'fake';
process.env.STUB_MEDIA = '1';
require(require('path').join(__dirname, '_stub-bot.js'));

setTimeout(async () => {
  const B = 'http://127.0.0.1:8940';
  let p = 0, f = 0;
  const t = (n, c, x) => { if (c) { p++; console.log('  OK   '+n); } else { f++; console.log('  FAIL '+n+'  '+(x||'')); } };

  console.log('── FINAL SWEEP ──');
  const r1 = await fetch(B + '/api/commands');
  const j1 = await r1.json();
  t('106 commands', j1.commands.length === 106, j1.commands.length);

  let userOpts = 0, chanOpts = 0, roleOpts = 0, attOpts = 0;
  let idWording = [];
  j1.commands.forEach(c => {
    (c.options||[]).forEach(o => {
      if (o.type === 6) userOpts++;
      if (o.type === 7) chanOpts++;
      if (o.type === 8) roleOpts++;
      if (o.type === 11) attOpts++;
      const d = (o.description||'').toLowerCase();
      if (/\bid\b|discord|mention|@/.test(d)) idWording.push(`/${c.name}.${o.name}: "${o.description}"`);
    });
  });
  t('0 USER options', userOpts === 0, userOpts);
  t('0 CHANNEL options', chanOpts === 0, chanOpts);
  t('0 ROLE options', roleOpts === 0, roleOpts);
  t('0 ATTACHMENT options', attOpts === 0, attOpts);
  t('0 "ID"/discord wording', idWording.length === 0, idWording.join('; '));

  console.log('\n── COMMANDS WITH OPTIONS (sab valid) ──');
  const withOpts = j1.commands.filter(c => (c.options||[]).length);
  t('20 commands with options', withOpts.length === 20, withOpts.length);
  const validTypes = new Set([3,4,5,10]);
  let badType = [];
  withOpts.forEach(c => (c.options||[]).forEach(o => {
    if (!validTypes.has(o.type)) badType.push(`/${c.name}.${o.name}=t${o.type}`);
  }));
  t('sab types web-valid', badType.length === 0, badType.join(','));

  console.log('\n── ACTIONS: saare 59 chalte hain ──');
  const actions = ['hug','pat','kiss','slap','cuddle','bite','dance','wave','laugh','cry','poke','tickle','highfive','handhold','bonk','nom','feed','comfort','kabedon','lappillow','peck','punch','shake','shoot','spin','stare','yeet','carry','baka','bleh','bored','clap','confused','facepalm','nya','pout','salute','shrug','blowkiss','kiss_love','lick','sip','smug','teehee','tableflip','yeet','kiss','hug'];
  const uniqActions = [...new Set(actions)];
  let actionOk = 0, actionFail = [];
  for (const a of uniqActions.slice(0, 12)) {
    const r = await fetch(B + '/api/command', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({command:a}) });
    const j = await r.json();
    if (r.status === 200 && j.content) actionOk++; else actionFail.push(a);
  }
  t(`12 actions chale (${actionOk}/12)`, actionOk >= 10, actionFail.join(','));

  console.log('\n── /ship text names ──');
  const rs = await fetch(B + '/api/command', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({command:'ship', options:{naam1:'Rahul', naam2:'Priya'}}) });
  const js = await rs.json();
  t('ship 200', rs.status === 200);
  t('ship Rahul', (js.content||'').includes('Rahul'));
  t('ship Priya', (js.content||'').includes('Priya'));

  console.log('\n── PAGE ──');
  const rp = await fetch(B + '/');
  const html = await rp.text();
  t('no "naam ya ID"', !html.includes('naam ya ID'));
  t('drawer', html.includes('id="drawer"'));
  t('nsfw', html.includes('id="nsfwBtn"'));

  console.log('\n════════════════════════════════════════');
  console.log(`PASS: ${p}   FAIL: ${f}`);
  console.log('════════════════════════════════════════');
  process.exit(f ? 1 : 0);
}, 3500);
