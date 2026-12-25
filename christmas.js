// ============================================================================
// TEMPORARY CHRISTMAS SURPRISE OVERLAY — Clean Studio
// Delete christmas.js, christmas.css, and the 2 lines in index.html to remove.
// Strict DOM-only construction (zero innerHTML, zero external media, CSP safe).
// ============================================================================
(function () {
  if (window.__cleanStudioChristmasLoaded) return;
  window.__cleanStudioChristmasLoaded = true;

  // Skip auto-opening if user landed directly on a Parent Portal or Co-Parent Invite link
  const params = new URLSearchParams(window.location.search);
  const skipAutoShow = Boolean(params.get("portal") || params.get("invite"));

  const KIDS_NAMES = ["Parker", "Spencer", "Caden", "Rachel", "Austin"];
  const CONFETTI_COLORS = ["#ef4444", "#22c55e", "#facc15", "#60a5fa", "#c084fc", "#fb923c", "#ffffff"];

  let overlayEl = null;
  let giftStageEl = null;
  let giftBoxEl = null;
  let revealCardEl = null;
  let burstLayerEl = null;

  function triggerConfettiBurst() {
    if (!burstLayerEl) return;
    burstLayerEl.replaceChildren();
    const count = 42;
    for (let i = 0; i < count; i++) {
      const piece = document.createElement("span");
      piece.className = "xmas-confetti";
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
      const dist = 110 + Math.random() * 190;
      const tx = `${Math.round(Math.cos(angle) * dist)}px`;
      const ty = `${Math.round(Math.sin(angle) * dist - 40)}px`;
      const rot = `${Math.round((Math.random() - 0.5) * 720)}deg`;
      piece.style.setProperty("--tx", tx);
      piece.style.setProperty("--ty", ty);
      piece.style.setProperty("--rot", rot);
      piece.style.backgroundColor = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
      piece.style.width = `${7 + (i % 6)}px`;
      piece.style.height = `${7 + ((i + 3) % 7)}px`;
      burstLayerEl.appendChild(piece);
    }
  }

  function closeOverlay() {
    if (!overlayEl) return;
    overlayEl.classList.add("xmas-closing");
    setTimeout(() => {
      if (overlayEl) {
        overlayEl.classList.add("xmas-hidden");
        overlayEl.classList.remove("xmas-closing");
      }
    }, 520);
  }

  function unwrapPresent() {
    if (!giftBoxEl || !giftStageEl || !revealCardEl) return;
    if (giftBoxEl.classList.contains("xmas-opening")) return;
    giftBoxEl.classList.add("xmas-opening");
    triggerConfettiBurst();
    setTimeout(() => {
      giftStageEl.classList.add("xmas-hidden");
      revealCardEl.classList.remove("xmas-hidden");
    }, 340);
  }

  function resetToWrappedGift() {
    if (!overlayEl || !giftStageEl || !giftBoxEl || !revealCardEl) return;
    giftBoxEl.classList.remove("xmas-opening");
    revealCardEl.classList.add("xmas-hidden");
    giftStageEl.classList.remove("xmas-hidden");
    if (burstLayerEl) burstLayerEl.replaceChildren();
    overlayEl.classList.remove("xmas-closing", "xmas-hidden");
  }

  function buildOverlay() {
    if (overlayEl) return;

    overlayEl = document.createElement("div");
    overlayEl.className = "xmas-overlay";
    overlayEl.setAttribute("role", "dialog");
    overlayEl.setAttribute("aria-modal", "true");
    overlayEl.setAttribute("aria-label", "Christmas Surprise");

    // Falling snow & gold stars sky layer
    const sky = document.createElement("div");
    sky.className = "xmas-sky";
    sky.setAttribute("aria-hidden", "true");
    const symbols = ["❄", "✦", "·", "❄", "★", "·"];
    for (let i = 0; i < 32; i++) {
      const flake = document.createElement("span");
      flake.className = i % 4 === 1 ? "xmas-flake xmas-flake-gold" : "xmas-flake";
      flake.textContent = symbols[i % symbols.length];
      flake.style.left = `${(i * 3.15 + (i % 5) * 1.4) % 98}%`;
      flake.style.fontSize = `${11 + (i % 4) * 5}px`;
      flake.style.animationDuration = `${6.5 + (i % 7) * 1.3}s`;
      flake.style.animationDelay = `${-((i * 0.7) % 9)}s`;
      sky.appendChild(flake);
    }

    burstLayerEl = document.createElement("div");
    burstLayerEl.className = "xmas-burst";
    burstLayerEl.setAttribute("aria-hidden", "true");

    const skipBtn = document.createElement("button");
    skipBtn.type = "button";
    skipBtn.className = "xmas-skip-btn";
    skipBtn.textContent = "Skip";
    skipBtn.addEventListener("click", closeOverlay);

    const stage = document.createElement("div");
    stage.className = "xmas-stage";

    // --- Stage 1: Wrapped Christmas Present ---
    giftStageEl = document.createElement("div");
    giftStageEl.className = "xmas-gift-stage";

    const eyebrow = document.createElement("div");
    eyebrow.className = "xmas-eyebrow";
    eyebrow.textContent = "★ Christmas Day Surprise ★";

    const giftHeading = document.createElement("h1");
    giftHeading.className = "xmas-gift-heading";
    giftHeading.textContent = "Merry Christmas!";

    const giftSub = document.createElement("p");
    giftSub.className = "xmas-gift-sub";
    giftSub.textContent = "I made something special just for the five of you...";

    const giftBtn = document.createElement("button");
    giftBtn.type = "button";
    giftBtn.className = "xmas-gift-btn";
    giftBtn.setAttribute("aria-label", "Tap to unwrap your Christmas surprise");

    giftBoxEl = document.createElement("div");
    giftBoxEl.className = "xmas-gift-box";
    const bow = document.createElement("div");
    bow.className = "xmas-gift-bow";
    const lid = document.createElement("div");
    lid.className = "xmas-gift-lid";
    const body = document.createElement("div");
    body.className = "xmas-gift-body";
    giftBoxEl.append(bow, lid, body);

    const tapCta = document.createElement("span");
    tapCta.className = "xmas-tap-cta";
    tapCta.textContent = "Tap to Unwrap!";

    giftBtn.append(giftBoxEl, tapCta);
    giftBtn.addEventListener("click", unwrapPresent);

    giftStageEl.append(eyebrow, giftHeading, giftSub, giftBtn);

    // --- Stage 2: The Reveal Card ---
    revealCardEl = document.createElement("div");
    revealCardEl.className = "xmas-reveal-card xmas-hidden";

    const halo = document.createElement("div");
    halo.className = "xmas-logo-halo";
    const logo = document.createElement("img");
    logo.className = "brand-logo xmas-reveal-logo";
    logo.src = "/icons/logo-suite.png";
    logo.alt = "";
    logo.width = 64;
    logo.height = 64;
    halo.appendChild(logo);

    const revealTitle = document.createElement("h2");
    revealTitle.className = "xmas-reveal-title";
    revealTitle.textContent = "Merry Christmas!";

    const namesWrap = document.createElement("div");
    namesWrap.className = "xmas-names-wrap";
    KIDS_NAMES.forEach((name, idx) => {
      const pill = document.createElement("span");
      pill.className = `xmas-name-pill xmas-name-${idx}`;
      pill.textContent = `★ ${name}`;
      namesWrap.appendChild(pill);
    });

    const msg = document.createElement("p");
    msg.className = "xmas-message";
    msg.textContent =
      "Surprise! I created these Clean Studio apps especially for you this Christmas — your very own safe, fun space to learn, listen to music, explore, and watch together.";

    const appsLine = document.createElement("p");
    appsLine.className = "xmas-apps-line";
    appsLine.textContent = "Clean AI  ·  Clean Music  ·  Clean Browser  ·  Clean TV";

    const enterBtn = document.createElement("button");
    enterBtn.type = "button";
    enterBtn.className = "xmas-enter-btn";
    enterBtn.textContent = "Open Your Christmas Apps!";
    enterBtn.addEventListener("click", closeOverlay);

    revealCardEl.append(halo, revealTitle, namesWrap, msg, appsLine, enterBtn);

    stage.append(giftStageEl, revealCardEl);
    overlayEl.append(sky, burstLayerEl, skipBtn, stage);

    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && overlayEl && !overlayEl.classList.contains("xmas-hidden")) {
        closeOverlay();
      }
    });

    document.body.appendChild(overlayEl);
  }

  function addFooterReplayButton() {
    const footer = document.querySelector(".hub-footer");
    if (!footer || document.getElementById("xmasReplayBtn")) return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "xmasReplayBtn";
    btn.className = "xmas-replay-footer-btn";
    btn.textContent = "★ Replay Christmas Surprise";
    btn.addEventListener("click", () => {
      buildOverlay();
      resetToWrappedGift();
    });
    footer.appendChild(btn);
  }

  function start() {
    addFooterReplayButton();
    if (!skipAutoShow) {
      buildOverlay();
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
