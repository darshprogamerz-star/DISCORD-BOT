// Poora sweep: har command ke options check karo, koi bhi
// Discord-specific (user/channel/role/attachment) ya "ID" wording na ho
process.env.PORT = '8931';
process.env.DATA_DIR = '/tmp/md-sweep';
process.env.DISCORD_TOKEN = 'x'.repeat(80);
process.env.LLM_API_KEY = 'fake';
require(require('path').join(__dirname, '_stub-bot.js'));
setTimeout(async () => {
  const r = await fetch('http://127.0.0.1:8931/api/commands');
  const j = await r.json();

  console.log('TOTAL:', j.commands.length);
  console.log();

  // 1. Discord-specific types
  const TYPES = { 3:'string', 4:'integer', 5:'boolean', 10:'number' };
  const BAD = { 6:'USER', 7:'CHANNEL', 8:'ROLE', 11:'ATTACHMENT' };
  let bad = [];
  j.commands.forEach(c => {
    (c.options||[]).forEach(o => {
      if (BAD[o.type]) bad.push(`/${c.name} → ${o.name} = ${BAD[o.type]}`);
    });
  });
  console.log('DISCORD-SPECIFIC OPTIONS:', bad.length);
  bad.forEach(b => console.log('  ', b));

  // 2. "ID" ya "user" wording check — description mein Discord-sounding
  console.log();
  console.log('SUSPICIOUS WORDING:');
  const suspicious = ['discord', 'mention', ' id', 'ID ', '@', 'ping user', 'user id'];
  let sus = [];
  j.commands.forEach(c => {
    (c.options||[]).forEach(o => {
      const d = (o.description||'').toLowerCase();
      const n = (o.name||'').toLowerCase();
      if (n === 'user' || n === 'user1' || n === 'user2' || n === 'channel' || n === 'role') {
        sus.push(`/${c.name} → ${o.name} (name)`);
      }
      suspicious.forEach(w => {
        if (d.includes(w)) sus.push(`/${c.name}.${o.name} desc: "${o.description}"`);
      });
    });
  });
  console.log(' ', sus.length ? '' : '(none)');
  sus.forEach(s => console.log('  ', s));

  // 3. Option types summary
  console.log();
  const tc = {};
  j.commands.forEach(c => (c.options||[]).forEach(o => { tc[o.type] = (tc[o.type]||0)+1; }));
  console.log('OPTION TYPES USED:');
  Object.entries(tc).forEach(([t,n]) => console.log(`  type ${t} (${TYPES[t]||BAD[t]||'?'}): ${n}`));

  // 4. Commands WITH options
  console.log();
  console.log('COMMANDS WITH OPTIONS:');
  j.commands.filter(c => (c.options||[]).length).forEach(c => {
    console.log(`  /${c.name}: ` + c.options.map(o => `${o.name}(${TYPES[o.type]||o.type}${o.required?',req':''})`).join(', '));
  });

  process.exit(0);
}, 3500);
