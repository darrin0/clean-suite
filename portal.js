// ============================================================================
// Clean Studio — Parent Portal Frontend Controller (Zero innerHTML XSS-safe)
// ============================================================================

const SESSION_TOKEN_KEY = "clean_studio_parent_token_v1";

const portalState = {
  token: "",
  family: null,
  children: [],
  devices: [],
  selectedChildId: "",
  activeTab: "children",
  unreadAlertCount: 0,
  pushSubscriptionCount: 0,
  emailConfigured: false,
  vapidPublicKey: "",
};

const pEls = {
  openBtn: document.getElementById("openPortalBtn"),
  headerAlertBadge: document.getElementById("headerAlertBadge"),
  backdrop: document.getElementById("portalBackdrop"),
  closeBtn: document.getElementById("closePortalBtn"),
  title: document.getElementById("portalTitle"),
  sub: document.getElementById("portalSub"),
  authView: document.getElementById("portalAuthView"),
  dashView: document.getElementById("portalDashView"),
  authTabLogin: document.getElementById("authTabLogin"),
  authTabRegister: document.getElementById("authTabRegister"),
  authError: document.getElementById("portalAuthError"),
  loginForm: document.getElementById("portalLoginForm"),
  registerForm: document.getElementById("portalRegisterForm"),
  toast: document.getElementById("portalToast"),
  tabAlertBadge: document.getElementById("tabAlertBadge"),
  childPills: document.getElementById("childPills"),
  addChildToggleBtn: document.getElementById("addChildToggleBtn"),
  addChildForm: document.getElementById("addChildForm"),
  cancelAddChildBtn: document.getElementById("cancelAddChildBtn"),
  noChildrenBox: document.getElementById("noChildrenBox"),
  childEditor: document.getElementById("childEditor"),
  selectedChildHeading: document.getElementById("selectedChildHeading"),
  selectedChildMeta: document.getElementById("selectedChildMeta"),
  pauseChildBtn: document.getElementById("pauseChildBtn"),
  generatePairBtn: document.getElementById("generatePairBtn"),
  pairResultBox: document.getElementById("pairResultBox"),
  pairCodeVal: document.getElementById("pairCodeVal"),
  pairLinksRow: document.getElementById("pairLinksRow"),
  childDeviceList: document.getElementById("childDeviceList"),
  saveChildRulesBtn: document.getElementById("saveChildRulesBtn"),
  deleteChildBtn: document.getElementById("deleteChildBtn"),
  evtFilterChild: document.getElementById("evtFilterChild"),
  evtFilterApp: document.getElementById("evtFilterApp"),
  evtFilterSev: document.getElementById("evtFilterSev"),
  refreshEventsBtn: document.getElementById("refreshEventsBtn"),
  reviewAllEventsBtn: document.getElementById("reviewAllEventsBtn"),
  eventsList: document.getElementById("eventsList"),
  pushStatusText: document.getElementById("pushStatusText"),
  enablePushBtn: document.getElementById("enablePushBtn"),
  testPushBtn: document.getElementById("testPushBtn"),
  notifChildCard: document.getElementById("notifChildCard"),
  notifChildName: document.getElementById("notifChildName"),
  notifChildSelect: document.getElementById("notifChildSelect"),
  saveNotifBtn: document.getElementById("saveNotifBtn"),
  familySettingsForm: document.getElementById("familySettingsForm"),
  portalSignOutBtn: document.getElementById("portalSignOutBtn"),
  deleteFamilyForm: document.getElementById("deleteFamilyForm"),
};

let toastTimer = null;
function showPortalToast(msg, isError = false) {
  if (!pEls.toast) return;
  pEls.toast.textContent = msg;
  pEls.toast.style.background = isError ? "#fee2e2" : "#dcfce7";
  pEls.toast.style.borderColor = isError ? "#fca5a5" : "#86efac";
  pEls.toast.style.color = isError ? "#991b1b" : "#166534";
  pEls.toast.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => pEls.toast.classList.add("hidden"), 4500);
}

function showAuthError(msg) {
  if (!pEls.authError) return;
  if (!msg) {
    pEls.authError.classList.add("hidden");
    return;
  }
  pEls.authError.textContent = msg;
  pEls.authError.classList.remove("hidden");
}

function loadSavedToken() {
  try {
    return localStorage.getItem(SESSION_TOKEN_KEY) || "";
  } catch {
    return "";
  }
}

function saveToken(tok) {
  portalState.token = tok || "";
  try {
    if (tok) localStorage.setItem(SESSION_TOKEN_KEY, tok);
    else localStorage.removeItem(SESSION_TOKEN_KEY);
  } catch {}
}

async function api(path, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  if (opts.body && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }
  if (portalState.token) {
    headers.Authorization = `Bearer ${portalState.token}`;
  }
  const res = await fetch(path, {
    method: opts.method || "GET",
    headers,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    credentials: "same-origin",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw Object.assign(new Error(data.error || `Request failed (${res.status})`), { status: res.status });
  }
  return data;
}

function parseCsv(val) {
  return String(val || "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);
}

function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function updateUnreadBadges() {
  const n = portalState.unreadAlertCount || 0;
  [pEls.headerAlertBadge, pEls.tabAlertBadge].forEach((el) => {
    if (!el) return;
    if (n > 0) {
      el.textContent = n > 99 ? "99+" : String(n);
      el.classList.remove("hidden");
    } else {
      el.classList.add("hidden");
    }
  });
}

function getSelectedChild() {
  return portalState.children.find((c) => c.id === portalState.selectedChildId) || portalState.children[0] || null;
}

function renderChildPills() {
  pEls.childPills.replaceChildren();
  for (const child of portalState.children) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "child-pill" + (child.id === portalState.selectedChildId ? " active" : "") + (child.paused ? " is-paused" : "");
    btn.textContent = child.paused ? `${child.name} (Paused)` : child.name;
    btn.addEventListener("click", () => {
      portalState.selectedChildId = child.id;
      pEls.pairResultBox.classList.add("hidden");
      renderChildrenSection();
      renderNotificationForm();
    });
    pEls.childPills.appendChild(btn);
  }
}

function renderChildDevices(childId) {
  pEls.childDeviceList.replaceChildren();
  const list = portalState.devices.filter((d) => d.child_id === childId);
  if (list.length === 0) {
    const empty = document.createElement("div");
    empty.className = "p-hint";
    empty.textContent = "No devices paired to this child yet. Tap Pair Child Device above.";
    pEls.childDeviceList.appendChild(empty);
    return;
  }

  for (const dev of list) {
    const row = document.createElement("div");
    row.className = "device-row";

    const info = document.createElement("div");
    const appName = dev.app === "ai" ? "Clean AI" : dev.app === "music" ? "Clean Music" : "Clean Browser";
    const title = document.createElement("strong");
    title.textContent = `${appName} — ${dev.device_label || "Child Device"}`;
    const sub = document.createElement("div");
    sub.className = "p-hint";
    sub.textContent = `Last active: ${new Date(dev.last_seen_at || dev.created_at).toLocaleString()}`;
    info.append(title, sub);

    const revokeBtn = document.createElement("button");
    revokeBtn.type = "button";
    revokeBtn.className = "p-btn p-btn-secondary p-btn-sm";
    revokeBtn.textContent = "Unlink";
    revokeBtn.addEventListener("click", async () => {
      try {
        await api(`/api/family/devices/${encodeURIComponent(dev.id)}`, { method: "DELETE" });
        showPortalToast("Device unlinked.");
        await refreshPortalData();
      } catch (err) {
        showPortalToast(err.message, true);
      }
    });

    row.append(info, revokeBtn);
    pEls.childDeviceList.appendChild(row);
  }
}

function renderChildrenSection() {
  if (portalState.children.length === 0) {
    pEls.noChildrenBox.classList.remove("hidden");
    pEls.childEditor.classList.add("hidden");
    renderChildPills();
    return;
  }

  if (!portalState.selectedChildId || !portalState.children.some((c) => c.id === portalState.selectedChildId)) {
    portalState.selectedChildId = portalState.children[0].id;
  }

  pEls.noChildrenBox.classList.add("hidden");
  pEls.childEditor.classList.remove("hidden");
  renderChildPills();

  const child = getSelectedChild();
  if (!child) return;

  pEls.selectedChildHeading.textContent = child.name;
  pEls.selectedChildMeta.textContent = `${child.ageBand === "tween_10_13" ? "Tweens (10–13)" : "Young Kids (<10)"} · ${child.deviceCount || 0} paired device(s)${child.paused ? " · PAUSED" : ""}`;
  pEls.pauseChildBtn.textContent = child.paused ? "Resume All Apps" : "Pause All Apps";

  renderChildDevices(child.id);

  const p = child.policy;
  document.getElementById("ruleQuietEnabled").checked = Boolean(p.quietHoursEnabled);
  document.getElementById("ruleQuietStart").value = p.quietStart || "20:30";
  document.getElementById("ruleQuietEnd").value = p.quietEnd || "07:00";
  document.getElementById("ruleCustomWords").value = (p.customBlockedWords || []).join(", ");

  document.getElementById("ruleAiEnabled").checked = p.ai.enabled !== false;
  document.getElementById("ruleAiAge").value = p.ai.agePreset || "strict_under_10";
  document.getElementById("ruleAiLimit").value = String(p.ai.dailyMessageLimit ?? 40);
  document.getElementById("ruleAiHomework").checked = p.ai.homeworkHelperMode !== false;
  document.getElementById("catPersonalInfo").checked = p.ai.categories?.personal_info !== false;
  document.getElementById("catScaryHorror").checked = p.ai.categories?.scary_horror !== false;
  document.getElementById("catDatingRomance").checked = p.ai.categories?.dating_romance !== false;
  document.getElementById("catGamblingScams").checked = p.ai.categories?.gambling_scams !== false;
  document.getElementById("catPoliticsNews").checked = p.ai.categories?.politics_mature_news !== false;

  document.getElementById("ruleBrowserEnabled").checked = p.browser.enabled !== false;
  document.getElementById("ruleBrowserAllowlist").checked = Boolean(p.browser.allowlistMode);
  document.getElementById("ruleBrowserAllowed").value = (p.browser.allowedDomains || []).join(", ");
  document.getElementById("ruleBrowserBlocked").value = (p.browser.blockedDomains || []).join(", ");
  document.getElementById("ruleBrowserFlagThreshold").value = String(p.browser.flagRedactionThreshold ?? 5);

  document.getElementById("ruleMusicEnabled").checked = p.music.enabled !== false;
  document.getElementById("ruleMusicLockMute").checked = p.music.strictLyricMuteLocked !== false;
  document.getElementById("ruleMusicPodcasts").checked = p.music.podcastsAllowed !== false;
  document.getElementById("ruleMusicAutoScan").checked = Boolean(p.music.autoScanAllowed);
  document.getElementById("ruleMusicFlagThreshold").value = String(p.music.flagMuteThreshold ?? 5);
}

function populateChildDropdowns() {
  const prevEvt = pEls.evtFilterChild.value;
  pEls.evtFilterChild.replaceChildren();
  const allOpt = document.createElement("option");
  allOpt.value = "";
  allOpt.textContent = "All Children";
  pEls.evtFilterChild.appendChild(allOpt);

  pEls.notifChildSelect.replaceChildren();

  for (const child of portalState.children) {
    const o1 = document.createElement("option");
    o1.value = child.id;
    o1.textContent = child.name;
    pEls.evtFilterChild.appendChild(o1);

    const o2 = document.createElement("option");
    o2.value = child.id;
    o2.textContent = child.name;
    pEls.notifChildSelect.appendChild(o2);
  }
  pEls.evtFilterChild.value = prevEvt;
  if (portalState.selectedChildId) {
    pEls.notifChildSelect.value = portalState.selectedChildId;
  }
}

function renderNotificationForm() {
  const child = portalState.children.find((c) => c.id === pEls.notifChildSelect.value) || getSelectedChild();
  if (!child) {
    pEls.notifChildCard.classList.add("hidden");
    return;
  }
  pEls.notifChildCard.classList.remove("hidden");
  pEls.notifChildName.textContent = child.name;
  pEls.notifChildSelect.value = child.id;

  const n = child.notifications || {};
  document.getElementById("notifHighBlock").value = n.highSeverityBlock || "instant";
  document.getElementById("notifStdBlock").value = n.standardBlock || "instant";
  document.getElementById("notifQuestionable").value = n.questionable || "instant";
  document.getElementById("notifLimitWarn").value = n.dailyLimitWarning || "instant";
  document.getElementById("notifPushToggle").checked = n.pushEnabled !== false;
  document.getElementById("notifEmailToggle").checked = Boolean(n.emailEnabled);

  const emailLabel = document.getElementById("notifEmailLabel");
  if (emailLabel) {
    emailLabel.textContent = portalState.emailConfigured
      ? `Send Instant Email Alerts (to ${portalState.family?.alertEmail || "parent email"})`
      : "Send Instant Email Alerts (add RESEND_API_KEY secret in Cloudflare to enable email delivery)";
  }

  pEls.pushStatusText.textContent =
    portalState.pushSubscriptionCount > 0
      ? `${portalState.pushSubscriptionCount} parent device(s) subscribed for free Web Push alerts.`
      : "No parent device subscribed yet. Tap Enable Push Alerts on this device to receive live alerts.";
}

function renderAccountForm() {
  if (!portalState.family) return;
  document.getElementById("acctFamilyName").value = portalState.family.familyName || "";
  document.getElementById("acctAlertEmail").value = portalState.family.alertEmail || "";
  document.getElementById("acctNewPin").value = "";
}

async function loadEventsFeed() {
  pEls.eventsList.replaceChildren();
  const loading = document.createElement("div");
  loading.className = "p-empty";
  loading.textContent = "Loading cross-app activity...";
  pEls.eventsList.appendChild(loading);

  try {
    const qs = new URLSearchParams();
    if (pEls.evtFilterChild.value) qs.set("childId", pEls.evtFilterChild.value);
    if (pEls.evtFilterApp.value) qs.set("app", pEls.evtFilterApp.value);
    if (pEls.evtFilterSev.value) qs.set("severity", pEls.evtFilterSev.value);
    const data = await api(`/api/family/events?${qs.toString()}`);
    const events = Array.isArray(data.events) ? data.events : [];

    pEls.eventsList.replaceChildren();
    if (events.length === 0) {
      const empty = document.createElement("div");
      empty.className = "p-empty";
      empty.textContent = "No matching activity events yet. Events appear automatically once a child's device is paired.";
      pEls.eventsList.appendChild(empty);
      return;
    }

    for (const ev of events) {
      const card = document.createElement("div");
      card.className = `event-card sev-${ev.severity || "normal"}`;

      const top = document.createElement("div");
      top.className = "event-top";

      const badges = document.createElement("div");
      badges.className = "event-badges";

      const sevPill = document.createElement("span");
      sevPill.className = `ev-pill ev-pill-${ev.severity || "normal"}`;
      sevPill.textContent =
        ev.severity === "block_high"
          ? "Urgent Block"
          : ev.severity === "block"
            ? "Blocked"
            : ev.severity === "questionable"
              ? "Questionable"
              : ev.severity === "limit_warning"
                ? "Limit Notice"
                : "Activity";

      const appPill = document.createElement("span");
      appPill.className = "ev-pill ev-pill-app";
      appPill.textContent = ev.app === "ai" ? "Clean AI" : ev.app === "music" ? "Clean Music" : "Clean Browser";

      const who = document.createElement("strong");
      who.textContent = ev.child_name || "Child";

      badges.append(sevPill, appPill, who);

      const when = document.createElement("span");
      when.className = "p-hint";
      when.textContent = new Date(ev.created_at).toLocaleString();

      top.append(badges, when);

      const summary = document.createElement("div");
      summary.className = "event-summary";
      summary.textContent = ev.summary || ev.category || "Event";

      card.append(top, summary);

      if (ev.detail) {
        const detail = document.createElement("div");
        detail.className = "event-detail";
        detail.textContent = ev.detail;
        card.appendChild(detail);
      }

      const actions = document.createElement("div");
      actions.className = "event-actions";

      if (!ev.reviewed) {
        const revBtn = document.createElement("button");
        revBtn.type = "button";
        revBtn.className = "p-btn p-btn-secondary p-btn-sm";
        revBtn.textContent = "Mark Reviewed";
        revBtn.addEventListener("click", async () => {
          try {
            await api(`/api/family/events/${encodeURIComponent(ev.id)}/review`, { method: "POST" });
            await refreshPortalData();
            await loadEventsFeed();
          } catch (err) {
            showPortalToast(err.message, true);
          }
        });
        actions.appendChild(revBtn);
      }

      const blockBtn = document.createElement("button");
      blockBtn.type = "button";
      blockBtn.className = "p-btn p-btn-secondary p-btn-sm";
      blockBtn.textContent = ev.app === "browser" ? "+ Block Site/Word" : "+ Block Word";
      blockBtn.addEventListener("click", async () => {
        const input = window.prompt(
          ev.app === "browser"
            ? "Enter a domain (e.g. example.com) or word to block for this child:"
            : "Enter a word or topic to block across all apps for this child:"
        );
        if (!input || !input.trim()) return;
        const cleaned = input.trim();
        const isDomain = /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(cleaned);
        try {
          await api(`/api/family/events/${encodeURIComponent(ev.id)}/quick-block`, {
            method: "POST",
            body: isDomain ? { domain: cleaned } : { word: cleaned },
          });
          showPortalToast(`Blocked "${cleaned}" for ${ev.child_name || "child"}.`);
          await refreshPortalData();
          await loadEventsFeed();
        } catch (err) {
          showPortalToast(err.message, true);
        }
      });
      actions.appendChild(blockBtn);

      card.appendChild(actions);
      pEls.eventsList.appendChild(card);
    }
  } catch (err) {
    pEls.eventsList.replaceChildren();
    const errDiv = document.createElement("div");
    errDiv.className = "portal-error";
    errDiv.textContent = err.message;
    pEls.eventsList.appendChild(errDiv);
  }
}

function switchPortalTab(tabName) {
  portalState.activeTab = tabName;
  document.querySelectorAll(".p-tab").forEach((btn) => {
    btn.classList.toggle("active", btn.getAttribute("data-ptab") === tabName);
  });
  document.getElementById("panelChildren").classList.toggle("hidden", tabName !== "children");
  document.getElementById("panelAlerts").classList.toggle("hidden", tabName !== "alerts");
  document.getElementById("panelNotifications").classList.toggle("hidden", tabName !== "notifications");
  document.getElementById("panelAccount").classList.toggle("hidden", tabName !== "account");

  if (tabName === "alerts") loadEventsFeed();
  if (tabName === "notifications") renderNotificationForm();
  if (tabName === "account") renderAccountForm();
}

async function refreshPortalData({ silent = false } = {}) {
  try {
    const data = await api("/api/family/me");
    portalState.family = data.family;
    portalState.children = data.children || [];
    portalState.devices = data.devices || [];
    portalState.unreadAlertCount = data.unreadAlertCount || 0;
    portalState.pushSubscriptionCount = data.pushSubscriptionCount || 0;
    portalState.emailConfigured = Boolean(data.emailConfigured);
    portalState.vapidPublicKey = data.vapidPublicKey || "";

    pEls.title.textContent = `${data.family.familyName} — Parent Portal`;
    pEls.sub.textContent = data.family.email;
    pEls.authView.classList.add("hidden");
    pEls.dashView.classList.remove("hidden");

    updateUnreadBadges();
    populateChildDropdowns();
    renderChildrenSection();
    renderNotificationForm();
    renderAccountForm();
    return true;
  } catch (err) {
    if (err.status === 401) {
      saveToken("");
      portalState.family = null;
      portalState.unreadAlertCount = 0;
      updateUnreadBadges();
      pEls.title.textContent = "Clean Studio Parent Portal";
      pEls.sub.textContent = "Manage child accounts, cross-app filters, and real-time alerts.";
      pEls.dashView.classList.add("hidden");
      pEls.authView.classList.remove("hidden");
    } else if (!silent) {
      showPortalToast(err.message, true);
    }
    return false;
  }
}

function openPortal(initialTab = "children") {
  pEls.backdrop.classList.remove("hidden");
  showAuthError("");
  refreshPortalData().then((signedIn) => {
    if (signedIn) switchPortalTab(initialTab);
  });
}

function closePortal() {
  pEls.backdrop.classList.add("hidden");
}

async function enableWebPushOnThisDevice() {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    showPortalToast("Web Push isn't supported in this browser. On iPhone, install Clean Studio to your Home Screen first.", true);
    return;
  }
  const perm = await Notification.requestPermission();
  if (perm !== "granted") {
    showPortalToast("Notification permission was not granted.", true);
    return;
  }
  const reg = await navigator.serviceWorker.ready;
  let publicKey = portalState.vapidPublicKey;
  if (!publicKey) {
    const keyRes = await api("/api/push/public-key");
    publicKey = keyRes.publicKey;
  }
  const sub = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(publicKey),
  });
  const subJson = sub.toJSON();
  await api("/api/push/subscribe", {
    method: "POST",
    body: {
      subscription: subJson,
      deviceLabel: navigator.userAgent.includes("Android")
        ? "Android Parent Phone"
        : navigator.userAgent.includes("iPhone")
          ? "iPhone Parent Device"
          : "Parent Browser",
    },
  });
  showPortalToast("Push alerts enabled on this device!");
  await refreshPortalData();
}

export function initParentPortal() {
  if (!pEls.openBtn || !pEls.backdrop) return;
  portalState.token = loadSavedToken();

  pEls.openBtn.addEventListener("click", () => openPortal("children"));
  pEls.closeBtn.addEventListener("click", closePortal);
  pEls.backdrop.addEventListener("click", (e) => {
    if (e.target === pEls.backdrop) closePortal();
  });

  // Auth switcher
  pEls.authTabLogin.addEventListener("click", () => {
    pEls.authTabLogin.classList.add("active");
    pEls.authTabRegister.classList.remove("active");
    pEls.loginForm.classList.remove("hidden");
    pEls.registerForm.classList.add("hidden");
    showAuthError("");
  });

  pEls.authTabRegister.addEventListener("click", () => {
    pEls.authTabRegister.classList.add("active");
    pEls.authTabLogin.classList.remove("active");
    pEls.registerForm.classList.remove("hidden");
    pEls.loginForm.classList.add("hidden");
    showAuthError("");
  });

  pEls.loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    showAuthError("");
    try {
      const data = await api("/api/family/login", {
        method: "POST",
        body: {
          email: document.getElementById("loginEmail").value,
          password: document.getElementById("loginPassword").value,
        },
      });
      saveToken(data.token);
      await refreshPortalData();
      switchPortalTab("children");
    } catch (err) {
      showAuthError(err.message);
    }
  });

  pEls.registerForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    showAuthError("");
    try {
      const data = await api("/api/family/register", {
        method: "POST",
        body: {
          familyName: document.getElementById("regFamilyName").value,
          email: document.getElementById("regEmail").value,
          password: document.getElementById("regPassword").value,
          pin: document.getElementById("regPin").value,
          firstChildName: document.getElementById("regChildName").value,
          firstChildAge: document.getElementById("regChildAge").value,
        },
      });
      saveToken(data.token);
      await refreshPortalData();
      switchPortalTab("children");
      showPortalToast("Family account created! Pair your child's devices below.");
    } catch (err) {
      showAuthError(err.message);
    }
  });

  // Dashboard Tabs
  document.querySelectorAll(".p-tab").forEach((btn) => {
    btn.addEventListener("click", () => switchPortalTab(btn.getAttribute("data-ptab")));
  });

  // Add Child
  pEls.addChildToggleBtn.addEventListener("click", () => pEls.addChildForm.classList.toggle("hidden"));
  pEls.cancelAddChildBtn.addEventListener("click", () => pEls.addChildForm.classList.add("hidden"));
  pEls.addChildForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const res = await api("/api/family/children", {
        method: "POST",
        body: {
          name: document.getElementById("newChildName").value,
          ageBand: document.getElementById("newChildAge").value,
        },
      });
      document.getElementById("newChildName").value = "";
      pEls.addChildForm.classList.add("hidden");
      portalState.selectedChildId = res.child.id;
      await refreshPortalData();
      showPortalToast(`Added child profile "${res.child.name}".`);
    } catch (err) {
      showPortalToast(err.message, true);
    }
  });

  // Pause Child
  pEls.pauseChildBtn.addEventListener("click", async () => {
    const child = getSelectedChild();
    if (!child) return;
    try {
      await api(`/api/family/children/${encodeURIComponent(child.id)}`, {
        method: "PUT",
        body: { paused: !child.paused },
      });
      await refreshPortalData();
      showPortalToast(child.paused ? `Resumed all apps for ${child.name}.` : `Paused all apps for ${child.name}.`);
    } catch (err) {
      showPortalToast(err.message, true);
    }
  });

  // Generate 6-digit Pairing Code
  pEls.generatePairBtn.addEventListener("click", async () => {
    const child = getSelectedChild();
    if (!child) return;
    try {
      const res = await api(`/api/family/children/${encodeURIComponent(child.id)}/pair`, { method: "POST" });
      pEls.pairCodeVal.textContent = res.code;
      pEls.pairLinksRow.replaceChildren();
      const entries = [
        ["Pair Clean AI", res.links.ai],
        ["Pair Clean Music", res.links.music],
        ["Pair Clean Browser", res.links.browser],
      ];
      for (const [label, href] of entries) {
        const a = document.createElement("a");
        a.className = "pair-link-btn";
        a.href = href;
        a.target = "_blank";
        a.rel = "noopener";
        a.textContent = label;
        pEls.pairLinksRow.appendChild(a);
      }
      pEls.pairResultBox.classList.remove("hidden");
    } catch (err) {
      showPortalToast(err.message, true);
    }
  });

  // Save Child Rules
  pEls.saveChildRulesBtn.addEventListener("click", async () => {
    const child = getSelectedChild();
    if (!child) return;
    const policy = {
      quietHoursEnabled: document.getElementById("ruleQuietEnabled").checked,
      quietStart: document.getElementById("ruleQuietStart").value,
      quietEnd: document.getElementById("ruleQuietEnd").value,
      customBlockedWords: parseCsv(document.getElementById("ruleCustomWords").value),
      ai: {
        enabled: document.getElementById("ruleAiEnabled").checked,
        agePreset: document.getElementById("ruleAiAge").value,
        dailyMessageLimit: Number(document.getElementById("ruleAiLimit").value || 0),
        homeworkHelperMode: document.getElementById("ruleAiHomework").checked,
        categories: {
          personal_info: document.getElementById("catPersonalInfo").checked,
          scary_horror: document.getElementById("catScaryHorror").checked,
          dating_romance: document.getElementById("catDatingRomance").checked,
          gambling_scams: document.getElementById("catGamblingScams").checked,
          politics_mature_news: document.getElementById("catPoliticsNews").checked,
        },
      },
      browser: {
        enabled: document.getElementById("ruleBrowserEnabled").checked,
        allowlistMode: document.getElementById("ruleBrowserAllowlist").checked,
        allowedDomains: parseCsv(document.getElementById("ruleBrowserAllowed").value),
        blockedDomains: parseCsv(document.getElementById("ruleBrowserBlocked").value),
        flagRedactionThreshold: Number(document.getElementById("ruleBrowserFlagThreshold").value || 5),
      },
      music: {
        enabled: document.getElementById("ruleMusicEnabled").checked,
        strictLyricMuteLocked: document.getElementById("ruleMusicLockMute").checked,
        podcastsAllowed: document.getElementById("ruleMusicPodcasts").checked,
        autoScanAllowed: document.getElementById("ruleMusicAutoScan").checked,
        flagMuteThreshold: Number(document.getElementById("ruleMusicFlagThreshold").value || 5),
      },
    };
    try {
      await api(`/api/family/children/${encodeURIComponent(child.id)}`, {
        method: "PUT",
        body: { policy },
      });
      await refreshPortalData();
      showPortalToast(`Saved cross-app rules for ${child.name}.`);
    } catch (err) {
      showPortalToast(err.message, true);
    }
  });

  // Delete Child
  pEls.deleteChildBtn.addEventListener("click", async () => {
    const child = getSelectedChild();
    if (!child) return;
    if (!window.confirm(`Delete child profile "${child.name}" and unlink all their devices?`)) return;
    try {
      await api(`/api/family/children/${encodeURIComponent(child.id)}`, { method: "DELETE" });
      portalState.selectedChildId = "";
      await refreshPortalData();
      showPortalToast(`Deleted "${child.name}".`);
    } catch (err) {
      showPortalToast(err.message, true);
    }
  });

  // Events Feed Filters
  [pEls.evtFilterChild, pEls.evtFilterApp, pEls.evtFilterSev].forEach((el) =>
    el.addEventListener("change", loadEventsFeed)
  );
  pEls.refreshEventsBtn.addEventListener("click", loadEventsFeed);
  pEls.reviewAllEventsBtn.addEventListener("click", async () => {
    try {
      await api("/api/family/events/review-all", { method: "POST" });
      await refreshPortalData();
      await loadEventsFeed();
      showPortalToast("All alerts marked as reviewed.");
    } catch (err) {
      showPortalToast(err.message, true);
    }
  });

  // Notifications Tab
  pEls.notifChildSelect.addEventListener("change", renderNotificationForm);
  pEls.enablePushBtn.addEventListener("click", () => {
    enableWebPushOnThisDevice().catch((err) => showPortalToast(err.message, true));
  });
  pEls.testPushBtn.addEventListener("click", async () => {
    try {
      const res = await api("/api/push/test", { method: "POST" });
      showPortalToast(`Test sent! Push delivered: ${res.pushSent}${res.emailSent ? " · Email sent!" : ""}`);
    } catch (err) {
      showPortalToast(err.message, true);
    }
  });
  pEls.saveNotifBtn.addEventListener("click", async () => {
    const childId = pEls.notifChildSelect.value;
    if (!childId) return;
    const notifications = {
      highSeverityBlock: document.getElementById("notifHighBlock").value,
      standardBlock: document.getElementById("notifStdBlock").value,
      questionable: document.getElementById("notifQuestionable").value,
      dailyLimitWarning: document.getElementById("notifLimitWarn").value,
      pushEnabled: document.getElementById("notifPushToggle").checked,
      emailEnabled: document.getElementById("notifEmailToggle").checked,
    };
    try {
      await api(`/api/family/children/${encodeURIComponent(childId)}`, {
        method: "PUT",
        body: { notifications },
      });
      await refreshPortalData();
      showPortalToast("Saved notification preferences.");
    } catch (err) {
      showPortalToast(err.message, true);
    }
  });

  // Family Account Settings
  pEls.familySettingsForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await api("/api/family/settings", {
        method: "PUT",
        body: {
          familyName: document.getElementById("acctFamilyName").value,
          alertEmail: document.getElementById("acctAlertEmail").value,
          newPin: document.getElementById("acctNewPin").value,
        },
      });
      await refreshPortalData();
      showPortalToast("Account settings updated.");
    } catch (err) {
      showPortalToast(err.message, true);
    }
  });

  pEls.portalSignOutBtn.addEventListener("click", async () => {
    try {
      await api("/api/family/logout", { method: "POST" });
    } catch {}
    saveToken("");
    await refreshPortalData({ silent: true });
  });

  pEls.deleteFamilyForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!window.confirm("Permanently delete your entire family account and all data? This cannot be undone.")) return;
    try {
      await api("/api/family/account", {
        method: "DELETE",
        body: { password: document.getElementById("deleteFamilyPassword").value },
      });
      saveToken("");
      document.getElementById("deleteFamilyPassword").value = "";
      await refreshPortalData({ silent: true });
      closePortal();
    } catch (err) {
      showPortalToast(err.message, true);
    }
  });

  // Silent boot check for unread alert badge & ?portal=alerts deep-link
  refreshPortalData({ silent: true }).then((signedIn) => {
    const portalParam = new URLSearchParams(window.location.search).get("portal");
    if (portalParam) {
      openPortal(portalParam === "alerts" ? "alerts" : "children");
    } else if (signedIn) {
      updateUnreadBadges();
    }
  });
}
