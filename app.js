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

// Keep all individual app Install buttons pointing cleanly to each app's dedicated /install.html page
function wireAppInstallLinks() {
  document.querySelectorAll(".card-btn-install").forEach((link) => {
    const rawHref = link.getAttribute("href") || "";
    if (!rawHref.startsWith("https://")) return;
    link.setAttribute("target", "_blank");
    link.setAttribute("rel", "noopener");
  });
}

wireAppInstallLinks();
updateHubInstallUI();
initHubDevicePairing();
initParentPortal();

// ============================================================================
// Hub-Level Unified Child Device Pairing (Pairs ALL Clean Studio Apps Together)
// ============================================================================
function initHubDevicePairing() {
  const banner = document.getElementById("devicePairBanner");
  const bannerText = document.getElementById("devicePairBannerText");
  const openFromBannerBtn = document.getElementById("openHubPairFromBannerBtn");
  const openBtn = document.getElementById("openHubPairBtn");
  const backdrop = document.getElementById("hubPairBackdrop");
  const closeBtn = document.getElementById("closeHubPairBtn");
  const errBox = document.getElementById("hubPairError");
  const pairForm = document.getElementById("hubPairForm");
  const codeInput = document.getElementById("hubPairCodeInput");
  const labelInput = document.getElementById("hubPairLabelInput");
  const submitBtn = document.getElementById("hubPairSubmitBtn");
  const linkedView = document.getElementById("hubLinkedView");
  const linkedStatusText = document.getElementById("hubLinkedStatusText");
  const unlinkForm = document.getElementById("hubUnlinkForm");
  const unlinkPinInput = document.getElementById("hubUnlinkPinInput");

  const getStored = () =>
    window.CleanStudioSync && typeof window.CleanStudioSync.getStoredDevice === "function"
      ? window.CleanStudioSync.getStoredDevice()
      : null;

  const setErr = (msg) => {
    if (!errBox) return;
    if (!msg) {
      errBox.classList.add("hidden");
      errBox.textContent = "";
    } else {
      errBox.textContent = msg;
      errBox.classList.remove("hidden");
    }
  };

  const renderDeviceStatus = (statusOverride) => {
    const dev = getStored();
    if (dev && dev.token) {
      if (banner && bannerText) {
        bannerText.textContent =
          statusOverride ||
          `Linked to ${dev.childName || "Child Profile"} (${dev.familyName || "Clean Studio"}) · Controls active across Clean AI, Clean Music & Clean Browser.`;
        banner.classList.remove("hidden");
      }
      if (openBtn) openBtn.textContent = `Linked: ${dev.childName || "Child"}`;
      if (pairForm) pairForm.classList.add("hidden");
      if (linkedView) linkedView.classList.remove("hidden");
      if (linkedStatusText) {
        linkedStatusText.textContent = `This device is linked to ${dev.childName || "Child Profile"} (${dev.familyName || "Clean Studio Family"}). Parent controls, quiet hours, and alerts are active across Clean AI, Clean Music, and Clean Browser.`;
      }
    } else {
      if (banner) {
        if (statusOverride) {
          if (bannerText) bannerText.textContent = statusOverride;
          banner.classList.remove("hidden");
        } else {
          banner.classList.add("hidden");
        }
      }
      if (openBtn) openBtn.textContent = "Link Child Device";
      if (linkedView) linkedView.classList.add("hidden");
      if (pairForm) pairForm.classList.remove("hidden");
    }
  };

  const openModal = () => {
    setErr("");
    if (codeInput) codeInput.value = "";
    if (unlinkPinInput) unlinkPinInput.value = "";
    renderDeviceStatus();
    if (backdrop) backdrop.classList.remove("hidden");
  };

  const closeModal = () => {
    if (backdrop) backdrop.classList.add("hidden");
  };

  const claimCodeForAllApps = async (code, customLabel) => {
    const ua = navigator.userAgent || "";
    const defaultLabel = /Android/i.test(ua)
      ? "Android Device"
      : /iPhone/i.test(ua)
        ? "iPhone"
        : /iPad/i.test(ua)
          ? "iPad"
          : "Child Device";
    const res = await fetch("/api/studio/pair", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code: String(code || "").trim(),
        deviceLabel: (customLabel || "").trim() || defaultLabel,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.paired) {
      throw new Error(data.error || "Could not pair device.");
    }
    const payload = {
      token: data.deviceToken,
      childName: data.childName,
      familyName: data.familyName,
    };
    if (window.CleanStudioSync && window.CleanStudioSync.propagatePair(payload)) {
      return;
    }
    if (window.CleanStudioSync) window.CleanStudioSync.saveStoredDevice(payload);
    closeModal();
    renderDeviceStatus(
      `✓ Paired ${data.childName}'s device across Clean AI, Clean Music & Clean Browser!`
    );
  };

  if (openBtn) openBtn.addEventListener("click", openModal);
  if (openFromBannerBtn) openFromBannerBtn.addEventListener("click", openModal);
  if (closeBtn) closeBtn.addEventListener("click", closeModal);
  if (backdrop) {
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) closeModal();
    });
  }

  if (pairForm) {
    pairForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      setErr("");
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = "Pairing all apps...";
      }
      try {
        await claimCodeForAllApps(codeInput?.value, labelInput?.value);
      } catch (err) {
        setErr(err.message);
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = "Pair All Clean Studio Apps";
        }
      }
    });
  }

  if (unlinkForm) {
    unlinkForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      setErr("");
      const dev = getStored();
      try {
        const res = await fetch("/api/studio/unlink", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            deviceToken: dev?.token || "",
            pin: (unlinkPinInput?.value || "").trim(),
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Incorrect Family PIN.");
        if (window.CleanStudioSync && window.CleanStudioSync.propagateUnlink()) {
          return;
        }
        if (window.CleanStudioSync) window.CleanStudioSync.saveStoredDevice(null);
        closeModal();
        renderDeviceStatus("Device unlinked across all Clean Studio apps.");
      } catch (err) {
        setErr(err.message);
      }
    });
  }

  // Handle ?paired_all=1 or ?unlinked_all=1 after returning from cross-app sync relay
  const syncFlags =
    window.CleanStudioSync && typeof window.CleanStudioSync.consumeSyncResultFlags === "function"
      ? window.CleanStudioSync.consumeSyncResultFlags()
      : { pairedAll: false, unlinkedAll: false };

  if (syncFlags.pairedAll) {
    const dev = getStored();
    renderDeviceStatus(
      `✓ Paired ${dev?.childName || "this device"} across Clean AI, Clean Music & Clean Browser!`
    );
  } else if (syncFlags.unlinkedAll) {
    renderDeviceStatus("Device unlinked across all Clean Studio apps.");
  } else {
    renderDeviceStatus();
  }

  // Handle one-tap ?pair=123456 link directly on Clean Studio Hub
  const pairParam = new URLSearchParams(window.location.search).get("pair");
  if (pairParam && /^\d{6}$/.test(pairParam)) {
    try {
      const cleanUrl = new URL(window.location.href);
      cleanUrl.searchParams.delete("pair");
      window.history.replaceState({}, "", cleanUrl.toString());
    } catch {}
    renderDeviceStatus("Pairing Clean AI, Clean Music & Clean Browser...");
    claimCodeForAllApps(pairParam, "").catch((err) => {
      openModal();
      setErr(err.message);
    });
  } else {
    // Silently verify stored device hasn't been revoked by parent
    const dev = getStored();
    if (dev && dev.token) {
      fetch("/api/studio/policy", {
        headers: { "X-Studio-Device-Token": dev.token },
        cache: "no-store",
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data && data.revoked) {
            if (window.CleanStudioSync) window.CleanStudioSync.saveStoredDevice(null);
            renderDeviceStatus();
          } else if (data && data.paired) {
            if (window.CleanStudioSync) {
              window.CleanStudioSync.saveStoredDevice({
                token: dev.token,
                childName: data.childName || dev.childName || "",
                familyName: data.familyName || dev.familyName || "",
              });
            }
            if (!syncFlags.pairedAll) renderDeviceStatus();
          }
        })
        .catch(() => {});
    }
  }
}
