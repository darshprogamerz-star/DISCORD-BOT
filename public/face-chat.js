(function () {
  "use strict";

  var headerRow = document.querySelector(".hrow2");
  var chat = document.getElementById("chat");
  var box = document.getElementById("box");
  var send = document.getElementById("send");
  if (!headerRow || !chat || !box || !send || document.getElementById("faceBtn")) return;

  var rootStyle = getComputedStyle(document.documentElement);
  var artToken = rootStyle.getPropertyValue("--waifu-art").trim();
  var artMatch = artToken.match(/^url\((['"]?)(.*?)\1\)$/);
  var avatarUrl = artMatch && artMatch[2] ? artMatch[2] : "";
  if (!avatarUrl) {
    var avatarNode = document.querySelector(".av");
    if (avatarNode) {
      var bg = getComputedStyle(avatarNode).backgroundImage;
      var bgMatch = bg.match(/url\((['"]?)(.*?)\1\)/);
      if (bgMatch) avatarUrl = bgMatch[2];
    }
  }

  var style = document.createElement("style");
  style.textContent = [
    "#faceBtn{flex:0 0 auto}",
    "#faceLayer{position:fixed;inset:0;z-index:120;display:none;align-items:center;justify-content:center;padding:14px;background:rgba(5,4,12,.9);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px)}",
    "#faceLayer.on{display:flex}",
    ".face-card{width:min(100%,460px);max-height:94dvh;overflow:auto;border:1px solid rgba(255,145,200,.3);border-radius:26px;padding:16px;background:linear-gradient(145deg,#21172f,#100d1b);box-shadow:0 26px 90px rgba(0,0,0,.62),0 0 42px rgba(255,105,170,.13)}",
    ".face-top{display:flex;align-items:center;gap:10px;margin-bottom:12px}",
    ".face-top strong{font-size:16px;color:#ffe2f0;flex:1}",
    ".face-close{width:36px;height:36px;border:1px solid #51405f;border-radius:12px;background:#2b203a;color:#fff;font-size:20px}",
    ".face-stage{position:relative;display:grid;place-items:center;min-height:340px;border-radius:21px;overflow:hidden;isolation:isolate;background:radial-gradient(ellipse at 50% 42%,rgba(255,130,190,.26),transparent 57%),linear-gradient(160deg,#30203e,#171322);perspective:1000px;touch-action:pan-y}",
    ".face-stage:before,.face-stage:after{content:'';position:absolute;width:250px;height:250px;border:1px solid rgba(255,177,215,.22);border-radius:50%;animation:faceOrbit 10s linear infinite;pointer-events:none}",
    ".face-stage:after{width:290px;height:290px;animation-direction:reverse;animation-duration:16s}",
    ".face-model{position:relative;z-index:1;width:min(78%,290px);height:310px;transform-style:preserve-3d;transform:rotateX(var(--rx,0deg)) rotateY(var(--ry,0deg));transition:transform .18s ease-out;animation:faceHover 4s ease-in-out infinite;filter:drop-shadow(0 22px 20px rgba(0,0,0,.42))}",
    ".face-depth{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:center 24%;border-radius:48% 48% 30px 30px;pointer-events:none}",
    ".face-depth.back{transform:translateZ(-18px) scale(.985);filter:brightness(.48) saturate(.85);opacity:.8}",
    ".face-depth.mid{transform:translateZ(-8px) scale(.993);filter:brightness(.72);opacity:.8}",
    ".face-img{position:relative;z-index:3;display:block;width:100%;height:100%;object-fit:cover;object-position:center 24%;border-radius:48% 48% 30px 30px;border:2px solid rgba(255,220,239,.68);box-shadow:inset 0 0 0 1px rgba(255,255,255,.18),0 0 32px rgba(255,125,190,.22);transform:translateZ(18px);backface-visibility:hidden}",
    ".face-model:after{content:'';position:absolute;z-index:4;inset:0;border-radius:48% 48% 30px 30px;pointer-events:none;background:linear-gradient(115deg,rgba(255,255,255,.22),transparent 28%,transparent 68%,rgba(255,180,220,.1));transform:translateZ(22px)}",
    ".face-fallback{position:absolute;z-index:5;font-size:68px;display:none;top:40%;left:50%;transform:translate(-50%,-50%)}",
    ".face-stage.reply .face-model{animation:faceNod .65s ease-in-out 2,faceHover 4s ease-in-out infinite}",
    ".face-stage.talking .face-model{animation:faceTalk .2s ease-in-out infinite alternate,faceHover 4s ease-in-out infinite}",
    ".face-stage.smile .face-img{filter:brightness(1.08) saturate(1.15)}",
    ".face-stage.think .face-img{filter:contrast(1.04) hue-rotate(8deg)}",
    ".face-stage.spark .face-img{filter:brightness(1.12) saturate(1.2)}",
    ".face-stage.talking:before{border-color:rgba(255,145,205,.7);box-shadow:0 0 30px rgba(255,105,170,.25)}",
    ".face-status{text-align:center;color:#f5c9df;font-size:12px;margin:12px 0 10px;min-height:18px}",
    ".face-moods,.face-quick{display:flex;flex-wrap:wrap;gap:7px;justify-content:center}",
    ".face-moods button,.face-quick button{border:1px solid rgba(210,170,235,.2);border-radius:999px;padding:9px 12px;background:#2a2038;color:#f4eafa;font-size:12px}",
    ".face-moods button.active{background:linear-gradient(135deg,#d85f9d,#9168cf);border-color:transparent;color:white}",
    ".face-quick{margin-top:12px}",
    ".face-quick button{background:rgba(255,255,255,.04)}",
    "@keyframes faceHover{0%,100%{translate:0 0}50%{translate:0 -7px}}",
    "@keyframes faceNod{0%,100%{rotate:0deg}35%{rotate:2deg}70%{rotate:-1deg}}",
    "@keyframes faceTalk{from{scale:1 1}to{scale:1 .985}}",
    "@keyframes faceOrbit{to{transform:rotate(360deg)}}",
    "@media(prefers-reduced-motion:reduce){.face-model,.face-stage:before,.face-stage:after{animation:none!important;transition:none!important}}",
    "@media(max-width:420px){.face-stage{min-height:300px}.face-model{height:270px;width:min(78%,260px)}.face-card{padding:12px}}"
  ].join("\n");
  document.head.appendChild(style);

  var trigger = document.createElement("button");
  trigger.type = "button";
  trigger.id = "faceBtn";
  trigger.className = "seg";
  trigger.textContent = "👩🏻 Face";
  trigger.title = "Open 3D-style face chat";
  headerRow.appendChild(trigger);

  var layer = document.createElement("div");
  layer.id = "faceLayer";
  layer.innerHTML = '<section class="face-card" role="dialog" aria-modal="true" aria-label="Mechan face chat">' +
    '<div class="face-top"><strong>✨ Mechan · 3D Face Chat</strong><button class="face-close" type="button" aria-label="Close">×</button></div>' +
    '<div class="face-stage"><div class="face-model"><img class="face-depth back" alt=""><img class="face-depth mid" alt=""><img class="face-img" alt="Mechan profile avatar"><span class="face-fallback" aria-hidden="true">💕</span></div></div>' +
    '<div class="face-status" aria-live="polite">😊 Ready to chat</div>' +
    '<div class="face-moods" aria-label="Expressions"></div>' +
    '<div class="face-quick" aria-label="Quick chat"></div></section>';
  document.body.appendChild(layer);

  var stage = layer.querySelector(".face-stage");
  var status = layer.querySelector(".face-status");
  var model = layer.querySelector(".face-model");
  var img = layer.querySelector(".face-img");
  var fallback = layer.querySelector(".face-fallback");
  var depthImages = layer.querySelectorAll(".face-depth");
  if (avatarUrl) {
    img.src = avatarUrl;
    depthImages.forEach(function (node) { node.src = avatarUrl; });
    img.onload = function () { status.textContent = "😊 Profile picture loaded"; };
    img.onerror = function () {
      model.style.visibility = "hidden";
      fallback.style.display = "block";
      status.textContent = "⚠️ Profile picture could not load";
    };
  } else {
    model.style.visibility = "hidden";
    fallback.style.display = "block";
    status.textContent = "⚠️ Existing profile picture source not found";
  }

  var moods = [["😊","Smile","smile"],["🤔","Think","think"],["👋","Nod","nod"],["✨","Spark","spark"]];
  var moodButtons = [];
  function setMood(name, label) {
    stage.classList.remove("reply","talking","smile","think","nod","spark");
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
        window.setTimeout(function () { stage.classList.remove("reply"); }, 1300);
      }
    });
    moodButtons.push(b);
    moodWrap.appendChild(b);
  });

  [["👋 Say hi","Hi Mechan!"],["😂 Joke","Mujhe ek funny joke sunao"],["🧠 Quiz","Chalo ek quick quiz khelte hain"]].forEach(function (item) {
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

  function tilt(e) {
    var r = stage.getBoundingClientRect();
    var x = (e.clientX - r.left) / r.width;
    var y = (e.clientY - r.top) / r.height;
    model.style.setProperty("--ry", ((x - .5) * 18).toFixed(2) + "deg");
    model.style.setProperty("--rx", ((.5 - y) * 12).toFixed(2) + "deg");
  }
  function resetTilt() {
    model.style.setProperty("--rx","0deg");
    model.style.setProperty("--ry","0deg");
  }
  stage.addEventListener("pointermove", tilt);
  stage.addEventListener("pointerleave", resetTilt);
  stage.addEventListener("pointercancel", resetTilt);

  function openFace() {
    layer.classList.add("on");
    document.body.style.overflow = "hidden";
    setMood("", "😊 Ready to chat");
  }
  function closeFace() {
    layer.classList.remove("on");
    document.body.style.overflow = "";
    resetTilt();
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
      if (record.addedNodes) record.addedNodes.forEach(function (node) {
        if (node.nodeType !== 1) return;
        if (node.classList && node.classList.contains("her") && node.classList.contains("row") && node.id !== "typingRow" && layer.classList.contains("on")) {
          setMood("reply", "💬 Mechan replied");
          window.clearTimeout(replyTimer);
          replyTimer = window.setTimeout(function () { setMood("", "😊 Ready to chat"); }, 1700);
        }
      });
    });
  });
  observer.observe(chat, { childList: true, subtree: true, characterData: true });
})();