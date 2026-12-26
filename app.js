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
initAppShareAndCopyButtons();
updateHubInstallUI();
initSkinsMenu();
initHubDevicePairing();
initParentPortal();

function initSkinsMenu() {
  const wrap = document.getElementById("skinsMenuWrap");
  const btn = document.getElementById("skinsMenuBtn");
  const pop = document.getElementById("skinsPopover");
  const defBtn = document.getElementById("skinDefaultBtn");
  const custBtn = document.getElementById("skinCustomBtn");
  const colorRow = document.getElementById("skinsColorRow");
  const colorInput = document.getElementById("skinsColorInput");
  const syncBtn = document.getElementById("skinsSyncAppsBtn");
  if (!wrap || !btn || !pop || !window.CleanStudioCustomSkin) return;

  const refreshUI = () => {
    const st = window.CleanStudioCustomSkin.getState();
    if (colorInput && st.color) colorInput.value = st.color;
    if (defBtn) defBtn.classList.toggle("active", !st.active);
    if (custBtn) custBtn.classList.toggle("active", st.active);
    if (colorRow) colorRow.classList.toggle("hidden", !st.active);
  };

  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    const isOpen = !pop.classList.contains("hidden");
    pop.classList.toggle("hidden", isOpen);
    btn.setAttribute("aria-expanded", String(!isOpen));
    if (!isOpen) refreshUI();
  });

  document.addEventListener("click", (e) => {
    if (!pop.classList.contains("hidden") && !wrap.contains(e.target)) {
      pop.classList.add("hidden");
      btn.setAttribute("aria-expanded", "false");
    }
  });

  if (defBtn) {
    defBtn.addEventListener("click", () => {
      window.CleanStudioCustomSkin.clear();
      const metaTheme = document.querySelector('meta[name="theme-color"]');
      if (metaTheme) metaTheme.setAttribute("content", "#0f172a");
      refreshUI();
    });
  }

  if (custBtn) {
    custBtn.addEventListener("click", () => {
      const color = (colorInput && colorInput.value) || window.CleanStudioCustomSkin.getState().color;
      window.CleanStudioCustomSkin.apply(color);
      refreshUI();
    });
  }

  if (colorInput) {
    colorInput.addEventListener("input", (e) => {
      window.CleanStudioCustomSkin.apply(e.target.value);
      refreshUI();
    });
  }

  if (syncBtn) {
    syncBtn.addEventListener("click", () => {
      const st = window.CleanStudioCustomSkin.getState();
      const color = (colorInput && colorInput.value) || st.color;
      window.CleanStudioCustomSkin.apply(color);
      if (window.CleanStudioSync && window.CleanStudioSync.propagateSkin({ active: true, color })) {
        return;
      }
      const orig = syncBtn.textContent;
      syncBtn.textContent = "✓ Saved on Device";
      setTimeout(() => { syncBtn.textContent = orig; }, 2000);
    });
  }

  window.addEventListener("clean-custom-skin-change", refreshUI);
  refreshUI();
}

function initAppShareAndCopyButtons() {
  const KIDS_APPS_TEXT = [
    "Clean Studio Kids' Apps (open each link on your child's phone to install):",
    "• Clean AI: https://clean-ai.tvstandselect.workers.dev/install.html",
    "• Clean Music: https://clean-music.tvstandselect.workers.dev/install.html",
    "• Clean Browser: https://clean-browser.tvstandselect.workers.dev/install.html",
    "• Clean Code: https://clean-code.tvstandselect.workers.dev/install.html",
  ].join("\n");

  const copyText = async (text, btn, doneLabel) => {
    const orig = btn.dataset.origLabel || btn.textContent;
    btn.dataset.origLabel = orig;
    let ok = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch {}
    if (!ok) {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.className = "cs-allow-copy-ta";
        ta.setAttribute("readonly", "readonly");
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand("copy");
        document.body.removeChild(ta);
      } catch {}
    }
    btn.textContent = ok ? (doneLabel || "✓ Copied!") : "Copy failed";
    if (ok) btn.classList.add("is-copied");
    clearTimeout(btn._copyTimer);
    btn._copyTimer = setTimeout(() => {
      btn.textContent = orig;
      btn.classList.remove("is-copied");
    }, 2000);
  };

  const shareOrCopy = async ({ title, text, url }, btn, fallbackLabel) => {
    if (navigator.share && typeof navigator.share === "function") {
      try {
        const shareData = { title, text };
        if (url) shareData.url = url;
        await navigator.share(shareData);
        return;
      } catch (err) {
        if (err && err.name === "AbortError") return;
      }
    }
    const copyPayload = url ? `${text}\n${url}` : text;
    await copyText(copyPayload, btn, fallbackLabel || "✓ Copied!");
  };

  const shareAllBtn = document.getElementById("shareAllKidsBtn");
  const copyAllBtn = document.getElementById("copyAllKidsBtn");
  if (shareAllBtn) {
    shareAllBtn.addEventListener("click", () =>
      shareOrCopy(
        { title: "Clean Studio Kids' Apps", text: KIDS_APPS_TEXT },
        shareAllBtn,
        "✓ Copied All 3!"
      )
    );
  }
  if (copyAllBtn) {
    copyAllBtn.addEventListener("click", () =>
      copyText(KIDS_APPS_TEXT, copyAllBtn, "✓ Copied All 3!")
    );
  }

  document.querySelectorAll("[data-share-url]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const appName = btn.getAttribute("data-share-app") || "Clean Studio App";
      const url = btn.getAttribute("data-share-url") || "";
      shareOrCopy(
        {
          title: `Install ${appName}`,
          text: `Open this link on your child's phone to install ${appName}:`,
          url,
        },
        btn,
        "✓ Copied!"
      );
    });
  });

  document.querySelectorAll("[data-copy-url]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const url = btn.getAttribute("data-copy-url") || "";
      copyText(url, btn, "✓ Copied!");
    });
  });
}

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
      `✓ Paired ${dev?.childName || "this device"} across all Clean Studio kid apps!`
    );
  } else if (syncFlags.unlinkedAll) {
    renderDeviceStatus("Device unlinked across all Clean Studio apps.");
  } else if (syncFlags.skinSynced) {
    renderDeviceStatus("✓ Custom skin color applied across Clean Studio apps!");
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
