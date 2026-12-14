const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

const PORT = 8910;
const B = `http://127.0.0.1:${PORT}`;
const DATA = '/tmp/md-cmd';
try { fs.rmSync(DATA, { recursive: true, force: true }); } catch {}

const child = spawn('node', [path.join(require('path').join(__dirname, '..'), 'tests', '_stub-bot.js')], {
  stdio: ['ignore','pipe','pipe'],
  env: { ...process.env, PORT: String(PORT), DATA_DIR: DATA,
    DISCORD_TOKEN: 'x'.repeat(80), LLM_API_KEY: 'fake', STUB_MEDIA: '1' },
});
let logs = '';
child.stdout.on('data', d => logs += d);
child.stderr.on('data', d => logs += d);

let p = 0, f = 0;
const t = (n, c, x) => { if (c) { p++; console.log('  OK   '+n); } else { f++; console.log('  FAIL '+n+'  '+(x===undefined?'':x)); } };

(async () => {
  let up = false;
  for (let i=0;i<70;i++){ try { const r = await fetch(B+'/api/health'); if (r.ok) { up=true; break; } } catch(e){} await new Promise(r=>setTimeout(r,400)); }
  if (!up) { console.log('❌ up nahi\n'+logs.slice(-2000)); child.kill('SIGKILL'); return; }

  console.log('── GET /api/commands ──');
  const r1 = await fetch(B+'/api/commands');
  const j1 = await r1.json();
  t('200', r1.status === 200);
  t('commands array', Array.isArray(j1.commands));
  t('40+ commands', j1.commands.length >= 40, j1.commands.length + ' commands');
  t('nsfwAllowed true', j1.nsfwAllowed === true);
  const names = j1.commands.map(c=>c.name);
  console.log('   sample:', names.slice(0,8).join(', '));
  t('has help', names.includes('help'));
  t('has waifu', names.includes('waifu'));
  t('has hug (action)', names.includes('hug'));
  t('has 8ball', names.includes('8ball'));
  t('has daily', names.includes('daily'));
  t('has keytest', names.includes('keytest'));

  console.log('\n── metadata shape ──');
  const waifu = j1.commands.find(c=>c.name==='waifu');
  t('waifu has options', Array.isArray(waifu.options) && waifu.options.length > 0, JSON.stringify(waifu.options).slice(0,120));
  const wopt = waifu.options[0];
  t('option has name', !!wopt.name);
  t('option has type', typeof wopt.type === 'number');
  t('option has choices', Array.isArray(wopt.choices) && wopt.choices.length > 0, (wopt.choices||[]).length + ' choices');
  console.log('   waifu option:', JSON.stringify(wopt).slice(0, 200));

  console.log('\n── categories ──');
  const cats = [...new Set(j1.commands.map(c=>c.category))];
  console.log('   ', cats.join(' | '));
  t('multiple categories', cats.length >= 6, cats.length);

  console.log('\n── POST /api/command — /help ──');
  const r2 = await fetch(B+'/api/command', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ command:'help' }) });
  const j2 = await r2.json();
  t('200', r2.status === 200, r2.status + ' ' + JSON.stringify(j2).slice(0,100));
  t('sid mila', !!j2.sid);
  t('embed mila', Array.isArray(j2.embeds) && j2.embeds.length > 0, JSON.stringify(j2.embeds).slice(0,150));
  const emb = j2.embeds && j2.embeds[0];
  t('embed title', emb && emb.title && emb.title.includes('Mechan'));
  t('embed fields', emb && Array.isArray(emb.fields) && emb.fields.length > 5, emb && emb.fields && emb.fields.length);
  const sid = j2.sid;

  console.log('\n── /8ball (option ke saath) ──');
  const r3 = await fetch(B+'/api/command', { method:'POST', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({ command:'8ball', options:{ question:'kya main lucky hoon?' }, sid }) });
  const j3 = await r3.json();
  t('200', r3.status === 200, r3.status);
  t('content mila', typeof j3.content === 'string' && j3.content.length > 3, j3.content);
  console.log('   reply:', (j3.content||'').slice(0, 100));

  console.log('\n── /hug (action) ──');
  const r4 = await fetch(B+'/api/command', { method:'POST', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({ command:'hug', sid }) });
  const j4 = await r4.json();
  t('200', r4.status === 200);
  t('content', typeof j4.content === 'string' && j4.content.length > 3, j4.content);
  t('files (gif)', Array.isArray(j4.files) && j4.files.length > 0, JSON.stringify(j4.files));

  console.log('\n── /daily (economy) ──');
  const r5 = await fetch(B+'/api/command', { method:'POST', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({ command:'daily', sid }) });
  const j5 = await r5.json();
  t('200', j5 && j5.content !== undefined, r5.status);
  console.log('   reply:', (j5.content||'').slice(0, 80));

  console.log('\n── /profile ──');
  const r6 = await fetch(B+'/api/command', { method:'POST', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({ command:'profile', sid }) });
  const j6 = await r6.json();
  t('200', r6.status === 200);
  t('embed ya content', (j6.embeds && j6.embeds.length) || (j6.content && j6.content.length), JSON.stringify(j6).slice(0,100));

  console.log('\n── NSFW: OFF (default) ──');
  const r7 = await fetch(B+'/api/command', { method:'POST', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({ command:'waifu', options:{ type:'nsfw_pic' }, sid, nsfw:false }) });
  const j7 = await r7.json();
  t('200', r7.status === 200);
  t('kuch na kuch reply', !!j7.content || (j7.embeds && j7.embeds.length) || (j7.files && j7.files.length), JSON.stringify(j7).slice(0,120));
  console.log('   off reply:', (j7.content||'').slice(0, 110));

  console.log('\n── NSFW: ON ──');
  const r8 = await fetch(B+'/api/command', { method:'POST', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({ command:'waifu', options:{ type:'nsfw_pic' }, sid, nsfw:true }) });
  const j8 = await r8.json();
  t('200', r8.status === 200);
  t('NSFW ON: media mila', Array.isArray(j8.files) && j8.files.length > 0, JSON.stringify(j8.files).slice(0,120));
  console.log('   on files:', JSON.stringify(j8.files));

  console.log('\n── NSFW chat mode ──');
  const r9 = await fetch(B+'/api/chat', { method:'POST', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({ message:'kuch nsfw dikhao', sid, nsfw:true }) });
  const j9 = await r9.json();
  t('200', r9.status === 200);
  t('nsfw field in response', j9.nsfw === true, j9.nsfw);

  console.log('\n── unknown command ──');
  const r10 = await fetch(B+'/api/command', { method:'POST', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({ command:'notrealcmd' }) });
  t('404', r10.status === 404, r10.status);

  console.log('\n── empty command ──');
  const r11 = await fetch(B+'/api/command', { method:'POST', headers:{'Content-Type':'application/json'}, body: '{}' });
  t('400', r11.status === 400, r11.status);

  console.log('\n── page has drawer + nsfw ──');
  const rp = await fetch(B+'/');
  const html = await rp.text();
  t('drawer', html.includes('id="drawer"'));
  t('cmdBtn', html.includes('id="cmdBtn"'));
  t('nsfwBtn', html.includes('id="nsfwBtn"'));
  t('nsfwModal', html.includes('id="nsfwModal"'));
  t('modal', html.includes('id="modal"'));
  t('18+ warning', html.includes('Sirf 18+ ke liye'));

  console.log('\n════════════════════════════════════════');
  console.log(`PASS: ${p}   FAIL: ${f}`);
  console.log('════════════════════════════════════════');
  child.kill('SIGKILL');
  try { fs.rmSync(DATA, { recursive: true, force: true }); } catch {}
  process.exit(f ? 1 : 0);
})();
process.on('exit', () => { try { child.kill('SIGKILL'); } catch {} });
