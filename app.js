import { initParentPortal } from "./portal.js";

let deferredPrompt = null;

// Capture beforeinstallprompt immediately at top-level so it is never missed
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  deferredPrompt = event;
  updateHubInstallUI();
});

if ("serviceWorker" in navigator) {
  let swReloading = false;
  const hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (hadController && !swReloading) {
      swReloading = true;
      window.location.reload();
    }
  });
  navigator.serviceWorker.register("/sw.js").catch(() => {});
}

const installBtn = document.getElementById("installHubBtn");
const guideBanner = document.getElementById("installGuideBanner");
const guideText = document.getElementById("installGuideText");
const guideCloseBtn = document.getElementById("installGuideCloseBtn");

const isStandalone =
  window.matchMedia("(display-mode: standalone)").matches ||
  window.navigator.standalone === true;

function getInstallHint(appName) {
  const ua = navigator.userAgent || "";
  const isIos = /iPhone|iPad|iPod/i.test(ua);
  const isAndroid = /Android/i.test(ua);
  if (isIos) {
    return `To install ${appName} on iPhone/iPad: tap Share (↑) in Safari, then tap "Add to Home Screen".`;
  }
  if (isAndroid) {
    return `To install ${appName} on Android: tap the Chrome menu (⋮) → "Install app" (or "Add to Home screen").`;
  }
  return `To install ${appName}: click the Install icon in your browser's address bar, or open the browser menu (⋮) → "Install ${appName}".`;
}

function showInstallGuide(message) {
  if (!guideBanner || !guideText) return;
  guideText.textContent = message;
  guideBanner.classList.remove("hidden");
}

function updateHubInstallUI() {
  if (!installBtn) return;
  if (isStandalone) {
    installBtn.classList.add("hidden");
    return;
  }
  installBtn.classList.remove("hidden");
  installBtn.textContent = deferredPrompt ? "Install Hub" : "Install Hub";
}

window.addEventListener("appinstalled", () => {
  deferredPrompt = null;
  if (installBtn) installBtn.classList.add("hidden");
  if (guideBanner) guideBanner.classList.add("hidden");
});

if (guideCloseBtn && guideBanner) {
  guideCloseBtn.addEventListener("click", () => {
    guideBanner.classList.add("hidden");
  });
}

if (installBtn) {
  installBtn.addEventListener("click", async () => {
    if (deferredPrompt) {
      const promptEvent = deferredPrompt;
      deferredPrompt = null;
      promptEvent.prompt();
      try {
        const choice = await promptEvent.userChoice;
        if (choice?.outcome === "accepted") {
          installBtn.classList.add("hidden");
          if (guideBanner) guideBanner.classList.add("hidden");
          return;
        }
      } catch {
        // ignore cancellation
      }
      showInstallGuide(getInstallHint("Clean Studio"));
      return;
    }
    showInstallGuide(getInstallHint("Clean Studio"));
  });
}

// Keep all individual app Install buttons as standard HTTPS links opening in a new window.
// (Android Chrome blocks self-targeting intent:// links with package=com.android.chrome from WebAPKs.)
function wireAppInstallLinks() {
  const isAndroid = /Android/i.test(navigator.userAgent || "");
  document.querySelectorAll(".card-btn-install").forEach((link) => {
    const rawHref = link.getAttribute("href") || "";
    if (!rawHref.startsWith("https://")) return;
    link.setAttribute("target", "_blank");
    link.setAttribute("rel", "noopener");
    if (isStandalone && isAndroid) {
      link.addEventListener("click", () => {
        showInstallGuide(
          'Android opens links from the installed Clean Studio app in a preview tab. When the app opens, tap ⋮ (top-right) → "Open in Chrome", then tap "Install Now" (or ⋮ → "Install app").'
        );
      });
    }
  });
}

wireAppInstallLinks();
updateHubInstallUI();
initParentPortal();
