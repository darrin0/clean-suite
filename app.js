const installBtn = document.getElementById("installHubBtn");
let deferredPrompt = null;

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

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  deferredPrompt = event;
  if (installBtn) installBtn.classList.remove("hidden");
});

window.addEventListener("appinstalled", () => {
  deferredPrompt = null;
  if (installBtn) installBtn.classList.add("hidden");
});

if (installBtn) {
  installBtn.addEventListener("click", async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    try {
      const choice = await deferredPrompt.userChoice;
      if (choice?.outcome === "accepted") installBtn.classList.add("hidden");
    } catch {
      // ignore
    }
    deferredPrompt = null;
  });
}
