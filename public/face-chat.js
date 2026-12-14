(function () {
  "use strict";

  var headerRow = document.querySelector(".hrow2");
  var chat = document.getElementById("chat");
  var box = document.getElementById("box");
  var send = document.getElementById("send");
  if (!headerRow || !chat || !box || !send || document.getElementById("faceBtn")) return;

  var style = document.createElement("style");
  style.textContent = [
    "#faceBtn{flex:0 0 auto}",
    "#faceLayer{position:fixed;inset:0;z-index:120;display:none;align-items:center;justify-content:center;padding:18px;background:rgba(5,4,12,.86);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px)}",
    "#faceLayer.on{display:flex}",
    ".face-card{width:min(100%,430px);max-height:90dvh;overflow:auto;border:1px solid rgba(255,145,200,.28);border-radius:24px;padding:17px;background:linear-gradient(145deg,#21172f,#100d1b);box-shadow:0 24px 80px rgba(0,0,0,.55),0 0 40px rgba(255,105,170,.12)}",
    ".face-top{display:flex;align-items:center;gap:10px;margin-bottom:13px}",
    ".face-top strong{font-size:16px;color:#ffe2f0;flex:1}",
    ".face-close{width:34px;height:34px;border:1px solid #51405f;border-radius:11px;background:#2b203a;color:#fff;font-size:18px}",
    ".face-stage{position:relative;display:grid;place-items:center;min-height:310px;border-radius:20px;overflow:hidden;background:radial-gradient(ellipse at 50% 40%,rgba(255,130,190,.23),transparent 56%),linear-gradient(160deg,#30203e,#171322)}",
    ".face-stage:before,.face-stage:after{content:'';position:absolute;width:230px;height:230px;border:1px solid rgba(255,177,215,.18);border-radius:50%;animation:faceOrbit 8s linear infinite}",
    ".face-stage:after{width:270px;height:270px;animation-direction:reverse;animation-duration:13s}",
    ".face-img{position:relative;z-index:1;width:min(76%,270px);height:290px;object-fit:cover;object-position:center 22%;border-radius:48% 48% 28px 28px;border:2px solid rgba(255,220,239,.55);box-shadow:0 12px 40px rgba(0,0,0,.45),0 0 30px rgba(255,125,190,.2);animation:faceFloat 3.4s ease-in-out infinite}",
    ".face-fallback{position:absolute;z-index:2;font-size:68px;display:none}",
    ".face-stage.reply .face-img{animation:faceNod .55s ease-in-out 2,faceFloat 3.4s ease-in-out infinite}",
    ".face-stage.talking .face-img{filter:brightness(1.08);transform-origin:50% 60%}",
    ".face-stage.talking:before{border-color:rgba(255,145,205,.55);box-shadow:0 0 28px rgba(255,105,170,.2)}",
    ".face-stage.smile .face-img{filter:brightness(1.08) saturate(1.12)}",
    ".face-stage.think .face-img{filter:contrast(1.04) hue-rotate(8deg)}",
    ".face-stage.spark .face-img{filter:brightness(1.12) saturate(1.2)}",
    ".face-status{text-align:center;color:#f5c9df;font-size:12px;margin:12px 0 10px;min-height:18px}",
    ".face-moods,.face-quick{display:flex;flex-wrap:wrap;gap:7px;justify-content:center}",
    ".face-moods button,.face-quick button{border:1px solid rgba(210,170,235,.2);border-radius:999px;padding:8px 11px;background:#2a2038;color:#f4eafa;font-size:12px}",
    ".face-moods button.active{background:linear-gradient(135deg,#d85f9d,#9168cf);border-color:transparent;color:white}",
    ".face-quick{margin-top:12px}",
    ".face-quick button{background:rgba(255,255,255,.04)}",
    "@keyframes faceFloat{0%,100%{transform:translateY(0) rotate(-.5deg)}50%{transform:translateY(-7px) rotate(.5deg)}}",
    "@keyframes faceNod{0%,100%{translate:0 0}35%{translate:0 7px}70%{translate:0 -2px}}",
    "@keyframes faceOrbit{to{transform:rotate(360deg)}}",
    "@media(prefers-reduced-motion:reduce){.face-img,.face-stage:before,.face-stage:after{animation:none!important}}",
    "@media(max-width:420px){.face-stage{min-height:270px}.face-img{height:250px}}"
  ].join("\n");
  document.head.appendChild(style);

  var trigger = document.createElement("button");
  trigger.type = "button";
  trigger.id = "faceBtn";
  trigger.className = "seg";
  trigger.textContent = "👩🏻 Face";
  trigger.title = "Open animated face chat";
  headerRow.appendChild(trigger);

  var layer = document.createElement("div");
  layer.id = "faceLayer";
  layer.innerHTML = '<section class="face-card" role="dialog" aria-modal="true" aria-label="Mechan face chat">' +
    '<div class="face-top"><strong>✨ Mechan · Face Chat</strong><button class="face-close" type="button" aria-label="Close">×</button></div>' +
    '<div class="face-stage"><img class="face-img" alt="Mechan avatar"><span class="face-fallback" aria-hidden="true">💕</span></div>' +
    '<div class="face-status" aria-live="polite">😊 Ready to chat</div>' +
    '<div class="face-moods" aria-label="Expressions"></div>' +
    '<div class="face-quick" aria-label="Quick chat"></div></section>';
  document.body.appendChild(layer);

  var stage = layer.querySelector(".face-stage");
  var status = layer.querySelector(".face-status");
  var img = layer.querySelector(".face-img");
  var fallback = layer.querySelector(".face-fallback");
  img.src = "https://raw.githubusercontent.com/darshprogamerz-star/DISCORD-BOT/mechan/ultimate-upgrade/mechan-waifu.png";
  img.onerror = function () { img.style.display = "none"; fallback.style.display = "block"; };

  var moods = [
    ["😊", "Smile", "smile"],
    ["🤔", "Think", "think"],
    ["👋", "Nod", "nod"],
    ["✨", "Spark", "spark"]
  ];
  var moodButtons = [];
  function setMood(name, label) {
    stage.classList.remove("reply", "talking", "smile", "think", "nod", "spark");
    if (name) stage.classList.add(name);
    status.textContent = label || "😊 Ready to chat";
    moodButtons.forEach(function (b) { b.classList.toggle("active", b.dataset.mood === name); });
  }
  var moodWrap = layer.querySelector(".face-moods");
  moods.forEach(function (m) {
    var b = document.createElement("button");
    b.type = "button";
    b.textContent = m[0] + " " + m[1];
    b.dataset.mood = m[2];
    b.addEventListener("click", function () {
      setMood(m[2], m[0] + " " + m[1] + " mode");
      if (m[2] === "nod") {
        stage.classList.add("reply");
        window.setTimeout(function () { stage.classList.remove("reply"); }, 1100);
      }
    });
    moodButtons.push(b);
    moodWrap.appendChild(b);
  });

  [
    ["👋 Say hi", "Hi Mechan!"],
    ["😂 Joke", "Mujhe ek funny joke sunao"],
    ["🧠 Quiz", "Chalo ek quick quiz khelte hain"]
  ].forEach(function (item) {
    var b = document.createElement("button");
    b.type = "button";
    b.textContent = item[0];
    b.addEventListener("click", function () {
      box.value = item[1];
      box.focus();
      send.click();
      closeFace();
    });
    layer.querySelector(".face-quick").appendChild(b);
  });

  function openFace() {
    layer.classList.add("on");
    document.body.style.overflow = "hidden";
    setMood("", "😊 Ready to chat");
  }
  function closeFace() {
    layer.classList.remove("on");
    document.body.style.overflow = "";
    trigger.focus();
  }
  trigger.addEventListener("click", openFace);
  layer.querySelector(".face-close").addEventListener("click", closeFace);
  layer.addEventListener("click", function (e) { if (e.target === layer) closeFace(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && layer.classList.contains("on")) closeFace(); });

  var replyTimer = 0;
  var observer = new MutationObserver(function (records) {
    records.forEach(function (record) {
      if (record.type === "characterData" || record.type === "childList") {
        var speaking = Array.prototype.some.call(chat.querySelectorAll(".spk"), function (b) {
          return /bol rahi/i.test(b.textContent);
        });
        if (speaking && layer.classList.contains("on")) setMood("talking", "🗣️ Mechan is speaking");
      }
      record.addedNodes && record.addedNodes.forEach(function (node) {
        if (node.nodeType !== 1) return;
        var isReply = node.classList && node.classList.contains("her") && node.classList.contains("row");
        if (!isReply || node.id === "typingRow") return;
        if (layer.classList.contains("on")) {
          setMood("reply", "💬 Mechan replied");
          window.clearTimeout(replyTimer);
          replyTimer = window.setTimeout(function () { setMood("", "😊 Ready to chat"); }, 1700);
        }
      });
    });
  });
  observer.observe(chat, { childList: true, subtree: true, characterData: true });
})();