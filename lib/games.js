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

module.exports = {
  pick, shuffle, eightBall, truthOrDare, wouldYouRather,
  neverHaveIEver, ship, animeGuess, trivia,
  DATE_SCENES, ROLEPLAY_SCENES, ANIME_GUESS,
};
