// isPhotoRequest test cases
const src = require('fs').readFileSync(require('path').join(__dirname,'..','bot.js'),'utf8');
const start = src.indexOf('const PHOTO_REQUEST_RE =');
const end = src.indexOf('// SFW image — 9-source chain');
const fnSrc = src.slice(start, end);
const fn = new Function(fnSrc + '; return isPhotoRequest;')();

const cases = [
  // [text, expected, note]
  ['photo bhejo',              true,  'pakka photo'],
  ['ek pic dikhao',            true,  'pakka photo'],
  ['selfie bhej do',           true,  'pakka photo'],
  ['photu de do',              true,  'pakka photo'],
  ['tasveer dikhao',           true,  'pakka photo'],
  ['image chahiye',            true,  'pakka photo'],
  ['photo mat bhejo',          false, 'NEGATION'],
  ['pic nahi chahiye',         false, 'NEGATION'],
  ['kuch bhejo',               false, 'ambiguous — pehle TRUE tha'],
  ['kuch dikhao',              false, 'ambiguous — pehle TRUE tha'],
  ['kya haal hai',             false, 'normal'],
  ['aaj kya kiya',             false, 'normal'],
  ['mujhe pyaar chahiye',      false, 'normal'],
  ['madad chahiye',            false, 'normal'],
  ['tum kaise ho',             false, 'normal'],
  ['bhejo',                    false, 'akela word'],
  ['send',                     false, 'akela word'],
  ['',                         false, 'khaali'],
];
let pass=0, fail=0;
for (const [t, exp, note] of cases) {
  const got = fn(t);
  if (got === exp) { pass++; }
  else { fail++; console.log(`  FAIL "${t}" → ${got} (expected ${exp}) [${note}]`); }
}
console.log(`PASS: ${pass} | FAIL: ${fail}`);
process.exit(fail ? 1 : 0);
