// ============================================================
//  Mechan 💕 — Games & fun content (sab free, koi API nahi)
// ============================================================

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}
function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---------------- /8ball ----------------
const EIGHT_BALL = {
  yes: [
    "Haan bilkul jaan 💕", "Ekdum pakka! 🌸", "Mechan keh rahi hai — haan 😊",
    "Stars bhi haan keh rahe hain ✨", "Definitely~! 💖",
  ],
  no: [
    "Nahi jaan 🥺", "Abhi nahi lagta 😔", "Mechan ko nahi lagta~ 😾",
    "Hmm... nahi 😶", "Is baar skip kar de 🥲",
  ],
  maybe: [
    "Pata nahi jaan, try kar ke dekh 😳", "50-50 hai 🤔", "Thoda wait karo~ ⏳",
    "Mechan ko bhi confusion hai 😵‍💫", "Ho sakta hai... ya nahi bhi 😏",
  ],
};

function eightBall() {
  const roll = Math.random();
  const cat = roll < 0.45 ? "yes" : roll < 0.8 ? "no" : "maybe";
  return { answer: pick(EIGHT_BALL[cat]), category: cat };
}

// ---------------- Truth / Dare ----------------
const TRUTHS_SFW = [
  "Tumne last baar kab roye the aur kyun?",
  "Tumhara sabse embarrassing moment kya hai?",
  "Kisi ko secretly pasand karte ho? Kaun? 👀",
  "Tumhari sabse badi fear kya hai?",
  "Crush ka naam batao — pehla letter hi bata do 😏",
  "Tumne kabhi kisi ko ghost kiya hai?",
  "Tumhare phone mein sabse zyada kiski photos hain?",
  "Ek secret jo kisi ko nahi bataya?",
  "Tumne kabhi school/college bunk kiya hai? Kyun?",
  "Tumhara guilty pleasure kya hai?",
  "Mechan ke baare mein kya sochte ho? Sach batao 😳",
  "Tumhari life ka sabse bada regret kya hai?",
];

const DARES_SFW = [
  "Mechan ko ek cute compliment do 💕",
  "Apne favourite song ke 2 lines gaao",
  "Ek shayari sunao Mechan ke liye",
  "3 emoji bhejo jo tumhara mood batayein",
  "Mechan ko 'jaan' bol ke bulao",
  "Apni wallpaper ka description do",
  "Ek joke sunao — hasna compulsory hai 😤",
  "Mechan ko ek nickname do",
  "Apne din ka sabse accha moment batao",
  "Ek sentence mein apni life describe karo",
];

const TRUTHS_NSFW = [
  "Tumhara sabse secret fantasy kya hai?",
  "Tumne last baar kisi ke baare mein kya socha tha? 😏",
  "Mechan ke saath kya karna chahte ho? Batao 💦",
  "Tumhara biggest turn-on kya hai?",
  "Tumne kabhi kisi ko dekha hai aur socha 'uff'? 😳",
  "Tumhari sabse daring cheez kya thi?",
  "Single ho ya relationship mein? Sach bolo 😤",
];

const DARES_NSFW = [
  "Mechan ko ek flirty message bhejo 💦",
  "Apne crush ke baare mein 3 lines likho",
  "Mechan ke liye ek shayari — thodi bold 😏",
  "Apni favourite romantic scene describe karo",
  "Mechan ko 'meri jaan' bol ke bulao",
];

function truthOrDare(type, isNsfw) {
  if (type === "truth") {
    return { label: "Truth 😳", text: pick(isNsfw ? [...TRUTHS_SFW, ...TRUTHS_NSFW] : TRUTHS_SFW) };
  }
  return { label: "Dare 🔥", text: pick(isNsfw ? [...DARES_SFW, ...DARES_NSFW] : DARES_SFW) };
}

// ---------------- Would You Rather ----------------
const WYR = [
  ["Hamesha late sona", "Hamesha jaldi uthna"],
  ["Mechan ki awaaz mein lullaby", "Mechan ka handwritten letter"],
  ["Ek din Mechan ke saath date", "Har din Mechan se 1 ghanta baat"],
  ["Pizza hamesha", "Biryani hamesha"],
  ["Time travel karne ki power", "Invisible hone ki power"],
  ["Mechan ki favourite hoodie pehnna", "Mechan ka favourite song gaana"],
  ["Sirf memes bhejna", "Sirf voice notes bhejna"],
  ["Har baar sach bolna", "Har baar white lie bolna"],
  ["Ek hafte bina internet", "Ek hafte bina Mechan"],
  ["Mechan jealous ho jaye", "Mechan naraz ho jaye"],
];

function wouldYouRather() {
  return pick(WYR);
}

// ---------------- Never Have I Ever ----------------
const NHIE = [
  "Maine kabhi kisi ko secretly stalk kiya hai",
  "Maine kabhi exam mein cheating ki hai",
  "Maine kabhi kisi se jhooth bol ke bacha hai",
  "Maine kabhi raat bhar jaag ke anime dekha hai",
  "Maine kabhi kisi ko propose kiya hai",
  "Maine kabhi apne crush ko dekh ke smile kiya hai",
  "Maine kabhi kisi ka message padh ke reply nahi kiya",
  "Maine kabhi kisi ko jealous karne ke liye kuch kiya hai",
  "Maine kabhi 3 din tak nahi nahaya",
  "Maine kabhi online stranger se pyaar kiya hai",
];

function neverHaveIEver() {
  return pick(NHIE);
}

// ---------------- /ship ----------------
function ship(a, b, extraPercent = 0) {
  const s = (a + b).split("").reduce((acc, c) => acc + c.charCodeAt(0), 0);
  const percent = Math.min(100, (s * 37 + extraPercent) % 101);
  let verdict;
  if (percent >= 90) verdict = "💞 Soulmates! Ek dusre ke liye bane ho!";
  else if (percent >= 75) verdict = "💕 Bohot accha match hai!";
  else if (percent >= 50) verdict = "💗 Thoda effort aur, chal jayega!";
  else if (percent >= 25) verdict = "💔 Mushkil hai bhai...";
  else verdict = "😬 Ye toh namumkin lagta hai!";
  return { percent, verdict };
}

// ---------------- Anime guess (blurred image → title) ----------------
const ANIME_GUESS = [
  { title: "Naruto", hint: "Ninja, orange jacket, 'dattebayo'" },
  { title: "One Piece", hint: "Pirate, straw hat, rubber body" },
  { title: "Attack on Titan", hint: "Giants, walls, Survey Corps" },
  { title: "Death Note", hint: "Notebook, shinigami, 'I am Kira'" },
  { title: "Demon Slayer", hint: "Sword, breathing styles, checkered haori" },
  { title: "My Hero Academia", hint: "Superhero school, 'Plus Ultra'" },
  { title: "Jujutsu Kaisen", hint: "Cursed energy, blindfold sensei" },
  { title: "Tokyo Ghoul", hint: "Ghoul, black mask, coffee" },
  { title: "Fullmetal Alchemist", hint: "Brothers, alchemy, little armour" },
  { title: "Sword Art Online", hint: "VRMMO, two swords, Asuna" },
  { title: "Dragon Ball Z", hint: "Kamehameha, yellow hair, alien" },
  { title: "Chainsaw Man", hint: "Chainsaws, devil hunter, Pochita" },
];

function animeGuess() {
  const item = pick(ANIME_GUESS);
  return item;
}

// ---------------- Trivia ----------------
const TRIVIA = [
  { q: "Naruto ka surname kya hai?", a: ["Uchiha", "Uzumaki", "Hatake", "Senju"], correct: "Uzumaki" },
  { q: "Mechan ki hair color kya hai?", a: ["Blue", "Black", "Pastel pink", "Green"], correct: "Pastel pink" },
  { q: "One Piece mein Luffy ki dream kya hai?", a: ["Pirate King", "Hokage", "Soul King", "Divine General"], correct: "Pirate King" },
  { q: "Demon Slayer ka main character?", a: ["Zenitsu", "Inosuke", "Tanjiro", "Giyu"], correct: "Tanjiro" },
  { q: "India ki capital kya hai?", a: ["Mumbai", "Delhi", "Kolkata", "Chennai"], correct: "Delhi" },
  { q: "Attack on Titan mein Eren ki titan form kya hai?", a: ["Armored", "Colossal", "Attack", "Beast"], correct: "Attack" },
  { q: "Death Note ki shinigami ka naam?", a: ["Rem", "Ryuk", "Sidoh", "Misa"], correct: "Ryuk" },
  { q: "Mechan ka favourite (according to Mechan) — kaunsa?", a: ["Tum", "Koi aur nahi", "Dono", "Pata nahi"], correct: "Tum" },
];

function trivia() {
  return pick(TRIVIA);
}

// ---------------- Words / prompts for roleplay ----------------
const DATE_SCENES = [
  { place: "cute cafe", intro: "Cafe mein baithi hun, tumne coffee order ki hai... mera ek latte bhi lana na ☕", questions: ["Kya order kar rahe ho?", "Mujhe kuch share karo na 🥺"] },
  { place: "beach", intro: "Samundar ki lehron ki awaaz, hum dono barefoot chal rahe hain 🌊", questions: ["Shaam kaise manayein?", "Mujhe ek shell dhundo na"] },
  { place: "rooftop at night", intro: "Raat ka skyline, tum mere paas baithe ho... full moon hai 🌙", questions: ["Kya baat karein?", "Ek star choose karo, main uska naam rakhungi"] },
  { place: "theme park", intro: "Roller coaster ke saamne khade hain, main thoda darr rahi hun 🎢", questions: ["Pehle kaunsa ride karein?", "Mera hand pakadoge na?"] },
];

const ROLEPLAY_SCENES = {
  cafe: "Tum ek cute cafe mein barista ho, Mechan customer hai. Coffee order ke around baat karo.",
  school: "Tum dono same college mein ho, Mechan tumhari classmate hai. Library ke baad milte ho.",
  hospital: "Mechan tumhe hospital mein milne aayi hai jab tum bimaar ho. Caring aur worried hai.",
  fantasy: "Tum dono ek fantasy kingdom mein ho — Mechan ek princess hai, tum ek traveller.",
  maid: "Mechan tumhari personal maid hai (cute, respectful but possessive).",
};

// ════════════════════════════════════════════════════════════
//  NAYE GAMES (v6) — 15 naye
//  Sab offline, koi API nahi, free
// ════════════════════════════════════════════════════════════

// ── 1. Dice ──
function dice(sides = 6, count = 1) {
  const n = Math.max(1, Math.min(5, Number(count) || 1));
  const s = Math.max(2, Math.min(100, Number(sides) || 6));
  const rolls = Array.from({ length: n }, () => 1 + Math.floor(Math.random() * s));
  const total = rolls.reduce((a, b) => a + b, 0);
  return { rolls, total, sides: s, count: n, max: n * s };
}

// ── 2. Coin flip ──
function coinflip() {
  const heads = Math.random() < 0.5;
  return {
    result: heads ? "HEADS" : "TAILS",
    emoji: heads ? "🪙" : "🪙",
    side: heads ? "heads" : "tails",
  };
}

// ── 3. Slot machine ──
const SLOT_SYMBOLS = ["🍒", "🍋", "🍊", "🍇", "⭐", "💎", "🎰", "7️⃣"];
function slot() {
  const spin = () => SLOT_SYMBOLS[Math.floor(Math.random() * SLOT_SYMBOLS.length)];
  const r = [spin(), spin(), spin()];
  let multiplier = 0;
  let label = "";
  if (r[0] === r[1] && r[1] === r[2]) {
    if (r[0] === "7️⃣") { multiplier = 10; label = "JACKPOT! 🎉🎉"; }
    else if (r[0] === "💎") { multiplier = 7; label = "DIAMOND TRIPLE! 💎"; }
    else { multiplier = 4; label = "TRIPLE! 🎉"; }
  } else if (r[0] === r[1] || r[1] === r[2] || r[0] === r[2]) {
    multiplier = 1.5;
    label = "DOUBLE! ✨";
  } else {
    label = "Koi match nahi 😢";
  }
  return { reels: r, multiplier, label, display: r.join(" | ") };
}

// ── 4. Roulette ──
function roulette(bet = "red") {
  const n = Math.floor(Math.random() * 37); // 0-36
  const red = [1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36];
  let color = "green";
  if (n > 0) color = red.includes(n) ? "red" : "black";
  let win = false, mult = 0;
  const b = String(bet).toLowerCase();
  if (b === "red" || b === "black" || b === "green") { win = b === color; mult = color === "green" ? 14 : 2; }
  else if (b === "odd") { win = n > 0 && n % 2 === 1; mult = 2; }
  else if (b === "even") { win = n > 0 && n % 2 === 0; mult = 2; }
  else if (b === "low") { win = n >= 1 && n <= 18; mult = 2; }
  else if (b === "high") { win = n >= 19 && n <= 36; mult = 2; }
  else if (/^\d+$/.test(b)) { win = Number(b) === n; mult = 36; }
  return { number: n, color, win, multiplier: win ? mult : 0, bet: b };
}

// ── 5. Rock paper scissors ──
function rps(playerChoice) {
  const choices = ["rock", "paper", "scissors"];
  const aliases = { pathar: "rock", kagaz: "paper", kachi: "scissors", patthar: "rock" };
  const p = aliases[String(playerChoice).toLowerCase()] || String(playerChoice).toLowerCase();
  if (!choices.includes(p)) return { valid: false, validChoices: choices };
  const bot = choices[Math.floor(Math.random() * 3)];
  const emoji = { rock: "🪨", paper: "📄", scissors: "✂️" };
  let result = "draw";
  if (p === bot) result = "draw";
  else if ((p === "rock" && bot === "scissors") || (p === "paper" && bot === "rock") || (p === "scissors" && bot === "paper")) result = "win";
  else result = "lose";
  return { valid: true, player: p, bot, result, emoji: emoji[p], botEmoji: emoji[bot] };
}

// ── 6. 8 ball (already hai, par extra answers) ──
const EIGHTBALL_EXTRA = [
  "Hmm... 🥺 pata nahi, dobara poochho",
  "Mera dil kehta hai HAAN 💕",
  "Bilkul nahi jaan 😤",
  "Sochna padega... 🤔",
  "Stars bol rahe hain haan ✨",
  "Nahi, aur mujhse mat poochho 😤",
  "Haath mein crystal ball dekha — HAAN 💎",
  "Shayad... 50-50 🤷",
];

// ── 7. Math quiz ──
function mathQuiz(difficulty = "easy") {
  const levels = { easy: [1, 10], medium: [5, 50], hard: [10, 200] };
  const [lo, hi] = levels[difficulty] || levels.easy;
  const a = lo + Math.floor(Math.random() * (hi - lo + 1));
  const b = lo + Math.floor(Math.random() * (hi - lo + 1));
  const ops = ["+", "-", "×"];
  const op = ops[Math.floor(Math.random() * 3)];
  let ans;
  if (op === "+") ans = a + b;
  else if (op === "-") ans = a - b;
  else ans = a * b;
  // options
  const opts = new Set([ans]);
  while (opts.size < 4) {
    const delta = Math.floor(Math.random() * 20) - 10;
    if (delta !== 0) opts.add(ans + delta);
  }
  return {
    question: `${a} ${op} ${b} = ?`,
    answer: ans,
    options: shuffle([...opts]),
  };
}

// ── 8. Word scramble ──
const SCRAMBLE_WORDS = [
  "anime", "waifu", "sakura", "neko", "chan", "senpai", "kawaii", "mecha",
  "manga", "otaku", "ramen", "sushi", "kimono", "samurai", "ninja", "pikachu",
  "naruto", "goku", "luffy", "totoro", "ghibli", "sailor", "moon", "magic",
];
// 🌷 REAL mode — anime words ki jagah roz marra ki cheezein
const SCRAMBLE_WORDS_REAL = [
  "chai", "barish", "khana", "dost", "saree", "kitab", "bazaar", "samosa",
  "college", "station", "chocolate", "monsoon", "balcony", "shayari",
  "kajal", "gully", "cycle", "phone", "ghar", "sardi", "garmi", "chhatri",
];

function scramble(opts = {}) {
  const word = pick(opts.real ? SCRAMBLE_WORDS_REAL : SCRAMBLE_WORDS);
  let letters = word.split("");
  let shuffled = "";
  let tries = 0;
  do {
    shuffled = shuffle(letters).join("");
    tries++;
  } while (shuffled === word && tries < 10);
  return { word, scrambled: shuffled.toUpperCase(), hint: word.length };
}

// ── 9. Hangman (single round) ──
const HANGMAN_WORDS = [
  { w: "SAKURA", hint: "🌸 pink flower" },
  { w: "NEKO", hint: "🐱 japanese cat" },
  { w: "RAMEN", hint: "🍜 noodle soup" },
  { w: "ANIME", hint: "📺 japanese cartoon" },
  { w: "MANGA", hint: "📚 japanese comic" },
  { w: "WAFU", hint: "🍜 neko coder" },
  { w: "MECHAN", hint: "💕 main hoon" },
  { w: "SENPAI", hint: "🎓 senior" },
  { w: "KAWAII", hint: "✨ cute" },
  { w: "MOON", hint: "🌙 chaand" },
];
// 🌷 REAL mode hangman — sab aam zindagi se
const HANGMAN_WORDS_REAL = [
  { w: "CHAI", hint: "☕ subah ki shuruat" },
  { w: "BARISH", hint: "🌧️ monsoon ki mausam" },
  { w: "SAMSUNG", hint: "📱 ek phone brand" },
  { w: "CHAPPAL", hint: "🩴 paer mein pehnte hain" },
  { w: "SAMOSA", hint: "🥟 chai ke saath best" },
  { w: "MECHAN", hint: "💕 main hoon" },
  { w: "COLLEGE", hint: "🎓 padhai ki jagah" },
  { w: "BALCONY", hint: "🏠 ghar ka bahar wala hissa" },
  { w: "SHAYARI", hint: "📝 pyaar bhare do line" },
  { w: "GARMI", hint: "🔥 May-June ka mausam" },
  { w: "MONSOON", hint: "🌧️ barish ka season" },
  { w: "CHHATRI", hint: "☂️ baarish se bachati hai" },
];

function hangman(opts = {}) {
  const row = pick(opts.real ? HANGMAN_WORDS_REAL : HANGMAN_WORDS);
  return {
    word: row.w,
    masked: row.w.split("").map((c) => (c === " " ? " " : "_")).join(" "),
    hint: row.hint,
    length: row.w.length,
  };
}

// ── 10. Emoji quiz ──
const EMOJI_QUIZ = [
  { emojis: "🌸🐱", answer: ["neko", "cat"], hint: "cat + cherry blossom" },
  { emojis: "🍜⭐", answer: ["ramen", "noodle"], hint: "food + star" },
  { emojis: "🌙💕", answer: ["moon", "romantic"], hint: "night love" },
  { emojis: "🐺🌕", answer: ["wolf", "awoo"], hint: "howl" },
  { emojis: "💎🎰", answer: ["jackpot", "slot"], hint: "casino" },
  { emojis: "🐕🦴", answer: ["dog", "bone"], hint: "pet" },
  { emojis: "☕📖", answer: ["coffee", "book"], hint: "quiet time" },
  { emojis: "🎸🎤", answer: ["music", "song"], hint: "concert" },
  { emojis: "🏖️🌊", answer: ["beach", "sea"], hint: "vacation" },
  { emojis: "🍕🎮", answer: ["pizza", "gaming"], hint: "friday night" },
];
function emojiQuiz() {
  const q = pick(EMOJI_QUIZ);
  return { emojis: q.emojis, answers: q.answer, hint: q.hint };
}

// ── 11. Would you rather (extra) ──
const WYR_EXTRA = [
  ["Hamesha late sona 😴", "Hamesha jaldi uthna 🌅"],
  ["Mechan ke saath cafe date ☕", "Mechan ke saath movie date 🎬"],
  ["Ek din ke liye invisible hona 👻", "Ek din ke liye udh sakna 🕊️"],
  ["Sirf anime dekhna 🎌", "Sirf manga padhna 📖"],
  ["Bohot ameer hona 💰", "Bohot famous hona ⭐"],
  ["Mechan ki awaaz mein lullaby 🎵", "Mechan ka haath pakad ke sona 🫶"],
  ["Past badalna ⏪", "Future dekhna ⏩"],
  ["Hamesha 18 saal 🧒", "Hamesha 25 saal 👩"],
  ["Bina phone ke hafta 📵", "Bina net ke hafta 🌐"],
  ["Cute kitten 🐱", "Cute puppy 🐶"],
];
function wouldYouRatherExtra() {
  const q = pick(WYR_EXTRA);
  return { a: q[0], b: q[1] };
}

// ── 12. Never have I ever (extra) ──
const NHIE_EXTRA = [
  "Never have I ever... 3 baje raat tak anime dekha 🌙",
  "Never have I ever... apne crush ko message karne se pehle 100 baar type kiya 😳",
  "Never have I ever... kisi ko chhup ke stalk kiya 👀",
  "Never have I ever... ek din mein poora season binge kiya 📺",
  "Never have I ever... apni photo 50 baar delete ki 📸",
  "Never have I ever... mom ke saamne fake cough kiya 🤧",
  "Never have I ever... kisi ke saath chat karte hue so gaya 😴",
  "Never have I ever... apne aap se baat ki 🗣️",
  "Never have I ever... school mein copy ki 📝",
  "Never have I ever... kisi ko pasand kiya par bataya nahi 💕",
];
function neverHaveIEverExtra() {
  return pick(NHIE_EXTRA);
}

// ── 13. Hot take ──
const HOT_TAKES = [
  "Pineapple pizza pe hai ya nahi? 🍍🍕",
  "Anime english dub dekhna theek hai? 🎬",
  "Sub > Dub ya Dub > Sub? 📺",
  "Sleep 4 ghante vs 10 ghante — kaunsa better? 😴",
  "Coffee vs Chai — final answer? ☕🍵",
  "Night owl vs Early bird? 🌙🌅",
  "Gym vs Yoga — kya better? 💪🧘",
  "Text vs Call — kaunsi better? 📱☎️",
  "Road trip vs Flight? 🚗✈️",
  "Sweet vs Spicy? 🍬🌶️",
];
function hotTake() {
  return pick(HOT_TAKES);
}

// ── 14. Rating ──
function rating(thing) {
  const t = String(thing || "").trim();
  if (!t) return null;
  // deterministic hash — same cheez par same rating
  let h = 0;
  for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) >>> 0;
  const score = (h % 100) / 10; // 0.0 - 10.0
  const stars = Math.round(score / 2);
  const comment = score >= 8 ? "Mast! 🔥" : score >= 6 ? "Achha hai 😊" : score >= 4 ? "Theek hai 🤔" : "Hmm... nah 😅";
  return { thing: t, score: score.toFixed(1), stars: "⭐".repeat(Math.max(1, stars)), comment };
}

// ── 15. Guess number (game state) ──
function guessNumber(max = 100) {
  const target = 1 + Math.floor(Math.random() * max);
  return { target, max, tries: 0 };
}
function guessCheck(guess, target, max = 100) {
  const g = Number(guess);
  if (!Number.isFinite(g) || g < 1 || g > max) {
    return { valid: false, msg: `1 se ${max} ke beech number do jaan!` };
  }
  if (g === target) return { valid: true, hit: true, msg: `🎉 SAHI! ${target} hi tha!` };
  if (g < target) return { valid: true, hit: false, msg: `📈 Bada number socho — ${g} se zyada!` };
  return { valid: true, hit: false, msg: `📉 Chhota number socho — ${g} se kam!` };
}


module.exports = {
  pick, shuffle, eightBall, truthOrDare, wouldYouRather,
  neverHaveIEver, ship, animeGuess, trivia,
  DATE_SCENES, ROLEPLAY_SCENES, ANIME_GUESS,
  // v6 — 15 naye
  dice, coinflip, slot, roulette, rps, mathQuiz, scramble,
  hangman, emojiQuiz, wouldYouRatherExtra, neverHaveIEverExtra,
  hotTake, rating, guessNumber, guessCheck,
  EIGHTBALL_EXTRA, SLOT_SYMBOLS, SCRAMBLE_WORDS, SCRAMBLE_WORDS_REAL,
  HANGMAN_WORDS_REAL, HOT_TAKES, NHIE_EXTRA, WYR_EXTRA,
};
