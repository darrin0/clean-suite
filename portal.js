// ============================================================================
// Clean Studio — Parent Portal Frontend Controller (Zero innerHTML XSS-safe)
// ============================================================================

const SESSION_TOKEN_KEY = "clean_studio_parent_token_v1";

const portalState = {
  token: "",
  family: null,
  member: null,
  members: [],
  children: [],
  devices: [],
  selectedChildId: "",
  activeAuthTab: "login",
  activeTab: "children",
  unreadAlertCount: 0,
  pushSubscriptionCount: 0,
  myPushSubscriptionCount: 0,
  emailConfigured: false,
  vapidPublicKey: "",
  lastInviteLink: "",
  lastInviteCode: "",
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
  authTabJoin: document.getElementById("authTabJoin"),
  authHelpBtn: document.getElementById("authHelpBtn"),
  authHelpBox: document.getElementById("authHelpBox"),
  dashHelpBtn: document.getElementById("dashHelpBtn"),
  dashHelpBox: document.getElementById("dashHelpBox"),
  regChildAgeHelpBtn: document.getElementById("regChildAgeHelpBtn"),
  regChildAgeHelpBox: document.getElementById("regChildAgeHelpBox"),
  addChildAgeHelpBtn: document.getElementById("addChildAgeHelpBtn"),
  addChildAgeHelpBox: document.getElementById("addChildAgeHelpBox"),
  aiToneHelpBtn: document.getElementById("aiToneHelpBtn"),
  aiToneHelpBox: document.getElementById("aiToneHelpBox"),
  authError: document.getElementById("portalAuthError"),
  loginForm: document.getElementById("portalLoginForm"),
  registerForm: document.getElementById("portalRegisterForm"),
  joinForm: document.getElementById("portalJoinForm"),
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
  childRulesSaveNote: document.getElementById("childRulesSaveNote"),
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
  pushSetupBanner: document.getElementById("pushSetupBanner"),
  pushSetupBannerHint: document.getElementById("pushSetupBannerHint"),
  bannerEnablePushBtn: document.getElementById("bannerEnablePushBtn"),
  notifChildCard: document.getElementById("notifChildCard"),
  notifChildName: document.getElementById("notifChildName"),
  notifChildSelect: document.getElementById("notifChildSelect"),
  saveNotifBtn: document.getElementById("saveNotifBtn"),
  myNotifParentName: document.getElementById("myNotifParentName"),
  myNotifCustomToggle: document.getElementById("myNotifCustomToggle"),
  myNotifFields: document.getElementById("myNotifFields"),
  saveMyNotifBtn: document.getElementById("saveMyNotifBtn"),
  inviteCoParentBtn: document.getElementById("inviteCoParentBtn"),
  inviteResultBox: document.getElementById("inviteResultBox"),
  inviteCodeVal: document.getElementById("inviteCodeVal"),
  shareInviteLinkBtn: document.getElementById("shareInviteLinkBtn"),
  copyInviteLinkBtn: document.getElementById("copyInviteLinkBtn"),
  familyMembersList: document.getElementById("familyMembersList"),
  bugsFilterType: document.getElementById("bugsFilterType"),
  refreshBugsBtn: document.getElementById("refreshBugsBtn"),
  bugReportsList: document.getElementById("bugReportsList"),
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

async function runWithSaveFeedback(btn, noteEl, actionFn, toastSuccessMsg) {
  if (!btn) return actionFn();
  const originalText = btn.dataset.origText || btn.textContent;
  btn.dataset.origText = originalText;
  btn.disabled = true;
  btn.classList.remove("p-btn-saved");
  btn.textContent = "Saving...";
  if (noteEl) {
    noteEl.textContent = "Saving...";
    noteEl.classList.remove("hidden", "is-error");
  }
  try {
    const result = await actionFn();
    btn.classList.add("p-btn-saved");
    btn.textContent = "✓ Saved!";
    const stamp = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    if (noteEl) {
      noteEl.textContent = `Saved at ${stamp}`;
      noteEl.classList.remove("hidden", "is-error");
    }
    if (toastSuccessMsg) {
      showPortalToast(typeof toastSuccessMsg === "function" ? toastSuccessMsg(result) : toastSuccessMsg);
    }
    clearTimeout(btn._savedTimer);
    btn._savedTimer = setTimeout(() => {
      btn.classList.remove("p-btn-saved");
      btn.textContent = originalText;
    }, 2500);
  } catch (err) {
    btn.classList.remove("p-btn-saved");
    btn.textContent = originalText;
    const msg = err?.message || "Could not save changes.";
    if (noteEl) {
      noteEl.textContent = msg;
      noteEl.classList.remove("hidden");
      noteEl.classList.add("is-error");
    }
    showPortalToast(msg, true);
  } finally {
    btn.disabled = false;
  }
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
    const appName =
      dev.app === "all"
        ? "All Apps (AI · Music · Browser)"
        : dev.app === "ai"
          ? "Clean AI"
          : dev.app === "music"
            ? "Clean Music"
            : "Clean Browser";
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
  const ageLabel =
    child.ageBand === "teen_14_17"
      ? "Teens (14–17)"
      : child.ageBand === "tween_10_13"
        ? "Tweens (10–13)"
        : "Young Kids (<10)";
  pEls.selectedChildMeta.textContent = `${ageLabel} · ${child.deviceCount || 0} paired device(s)${child.paused ? " · PAUSED" : ""}`;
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
  document.getElementById("ruleMusicFilterLordsName").checked = p.music.filterLordsNameInVain !== false;
  document.getElementById("ruleMusicPodcasts").checked = p.music.podcastsAllowed !== false;
  document.getElementById("ruleMusicAutoScan").checked = Boolean(p.music.autoScanAllowed);
  document.getElementById("ruleMusicFlagThreshold").value = String(p.music.flagMuteThreshold ?? 5);
}

function populateChildDropdowns() {
  const prevEvt = pEls.evtFilterChild.value;
  const prevNotif = pEls.notifChildSelect.value;

  pEls.evtFilterChild.replaceChildren();
  const allOpt = document.createElement("option");
  allOpt.value = "";
  allOpt.textContent = "All Children";
  pEls.evtFilterChild.appendChild(allOpt);

  pEls.notifChildSelect.replaceChildren();
  if (portalState.children.length > 0) {
    const allNotifOpt = document.createElement("option");
    allNotifOpt.value = "__all__";
    allNotifOpt.textContent = `All Children (${portalState.children.length})`;
    pEls.notifChildSelect.appendChild(allNotifOpt);
  }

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
  if (prevNotif === "__all__" || portalState.children.some((c) => c.id === prevNotif)) {
    pEls.notifChildSelect.value = prevNotif;
  } else if (portalState.selectedChildId) {
    pEls.notifChildSelect.value = portalState.selectedChildId;
  }
}

let pushAutoSyncAttempted = false;

async function syncPushButtonState() {
  if (!pEls.enablePushBtn) return;
  let subscribedOnThisDevice = false;
  let existingSub = null;
  try {
    if ("serviceWorker" in navigator && "PushManager" in window && "Notification" in window && Notification.permission === "granted") {
      const reg = (await navigator.serviceWorker.getRegistration()) || (await navigator.serviceWorker.ready.catch(() => null));
      if (reg && reg.pushManager) {
        existingSub = await reg.pushManager.getSubscription();
        subscribedOnThisDevice = Boolean(existingSub);
      }
    }
  } catch {}

  // Self-heal: if this browser already granted permission & holds a subscription, but the server has 0 rows for this parent, re-sync automatically
  if (subscribedOnThisDevice && existingSub && portalState.myPushSubscriptionCount === 0 && portalState.member && !pushAutoSyncAttempted) {
    pushAutoSyncAttempted = true;
    try {
      await api("/api/push/subscribe", {
        method: "POST",
        body: {
          subscription: existingSub.toJSON(),
          deviceLabel: navigator.userAgent.includes("Android")
            ? "Android Parent Phone"
            : navigator.userAgent.includes("iPhone")
              ? "iPhone Parent Device"
              : "Parent Browser",
        },
      });
      portalState.myPushSubscriptionCount = 1;
      portalState.pushSubscriptionCount = Math.max(1, portalState.pushSubscriptionCount);
    } catch {}
  }

  const isActiveHere = subscribedOnThisDevice && portalState.myPushSubscriptionCount > 0;
  if (isActiveHere) {
    pEls.enablePushBtn.className = "p-btn p-btn-saved p-btn-sm";
    pEls.enablePushBtn.textContent = "✓ Push Alerts Enabled";
  } else {
    pEls.enablePushBtn.className = "p-btn p-btn-secondary p-btn-sm";
    pEls.enablePushBtn.textContent = "Enable Push Alerts";
  }

  if (pEls.pushSetupBanner) {
    const showBanner = Boolean(portalState.member) && !isActiveHere;
    pEls.pushSetupBanner.classList.toggle("hidden", !showBanner);
    if (showBanner && pEls.pushSetupBannerHint) {
      const isIos = /iPhone|iPad|iPod/i.test(navigator.userAgent || "");
      const isStandalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
      if (isIos && !isStandalone) {
        pEls.pushSetupBannerHint.textContent = "On iPhone, install Clean Studio to your Home Screen first (Share → Add to Home Screen), then open it and tap Enable Push Alerts.";
      } else if ("Notification" in window && Notification.permission === "denied") {
        pEls.pushSetupBannerHint.textContent = "Notifications are currently blocked for this site in your browser settings. Allow notifications in Site Settings, then tap Enable Push Alerts.";
      } else {
        pEls.pushSetupBannerHint.textContent = "Tap Enable Push Alerts so your phone notifies you immediately when a child triggers an alert.";
      }
    }
  }
}

function renderNotificationForm() {
  syncPushButtonState();
  // Render current parent's personal notification override controls
  if (portalState.member) {
    const mp = portalState.member.notifications || {};
    if (pEls.myNotifParentName) {
      pEls.myNotifParentName.textContent = portalState.member.displayName || "You";
    }
    const useCustom = mp.useChildRules === false;
    if (pEls.myNotifCustomToggle) pEls.myNotifCustomToggle.checked = useCustom;
    if (pEls.myNotifFields) pEls.myNotifFields.classList.toggle("hidden", !useCustom);
    document.getElementById("myNotifHighBlock").value = mp.highSeverityBlock || "instant";
    document.getElementById("myNotifStdBlock").value = mp.standardBlock || "instant";
    document.getElementById("myNotifQuestionable").value = mp.questionable || "instant";
    document.getElementById("myNotifLimitWarn").value = mp.dailyLimitWarning || "instant";
    document.getElementById("myNotifPushToggle").checked = mp.pushEnabled !== false;
  }

  pEls.pushStatusText.textContent =
    portalState.myPushSubscriptionCount > 0
      ? `You have ${portalState.myPushSubscriptionCount} device(s) subscribed for Push Alerts (${portalState.pushSubscriptionCount} total across all parents).`
      : "No device subscribed for your parent account yet. Tap Enable Push Alerts on this device to receive live alerts.";

  const isAllSelected = pEls.notifChildSelect.value === "__all__";
  const child = isAllSelected
    ? getSelectedChild()
    : portalState.children.find((c) => c.id === pEls.notifChildSelect.value) || getSelectedChild();
  if (!child) {
    pEls.notifChildCard.classList.add("hidden");
    return;
  }
  pEls.notifChildCard.classList.remove("hidden");
  pEls.notifChildName.textContent = isAllSelected
    ? `All Children (${portalState.children.length})`
    : child.name;
  pEls.notifChildSelect.value = isAllSelected ? "__all__" : child.id;
  if (pEls.saveNotifBtn && !pEls.saveNotifBtn.disabled) {
    const btnText = isAllSelected ? "Apply to All Children" : "Save Notification Rules";
    pEls.saveNotifBtn.textContent = btnText;
    pEls.saveNotifBtn.dataset.origText = btnText;
  }

  const n = child.notifications || {};
  document.getElementById("notifHighBlock").value = n.highSeverityBlock || "instant";
  document.getElementById("notifStdBlock").value = n.standardBlock || "instant";
  document.getElementById("notifQuestionable").value = n.questionable || "instant";
  document.getElementById("notifLimitWarn").value = n.dailyLimitWarning || "instant";
  document.getElementById("notifPushToggle").checked = n.pushEnabled !== false;
}

function renderAccountForm() {
  if (!portalState.family) return;
  document.getElementById("acctFamilyName").value = portalState.family.familyName || "";
  document.getElementById("acctDisplayName").value = portalState.member?.displayName || "Parent";
  document.getElementById("acctNewPin").value = "";

  // Only family owner sees permanent full-family delete form
  if (pEls.deleteFamilyForm) {
    const isOwner = !portalState.member || portalState.member.role === "owner";
    pEls.deleteFamilyForm.classList.toggle("hidden", !isOwner);
  }

  // Render Parents & Co-Parents list
  if (pEls.familyMembersList) {
    pEls.familyMembersList.replaceChildren();
    const list = portalState.members || [];
    for (const m of list) {
      const row = document.createElement("div");
      row.className = "device-row";

      const info = document.createElement("div");
      const title = document.createElement("strong");
      const isMe = portalState.member && m.id === portalState.member.id;
      const roleLabel = m.role === "owner" ? "Owner" : "Co-Parent";
      title.textContent = `${m.displayName}${isMe ? " (You)" : ""} · ${roleLabel}`;
      const sub = document.createElement("div");
      sub.className = "p-hint";
      sub.textContent = `${m.email} · ${m.pushCount || 0} push device(s)`;
      info.append(title, sub);
      row.appendChild(info);

      const canRemove =
        m.role !== "owner" &&
        (isMe || (portalState.member && portalState.member.role === "owner"));
      if (canRemove) {
        const rmBtn = document.createElement("button");
        rmBtn.type = "button";
        rmBtn.className = "p-btn p-btn-secondary p-btn-sm";
        rmBtn.textContent = isMe ? "Leave Family" : "Remove";
        rmBtn.addEventListener("click", async () => {
          const ok = window.confirm(
            isMe
              ? "Leave this family account? You will no longer manage these children or receive alerts."
              : `Remove ${m.displayName} (${m.email}) from your family account?`
          );
          if (!ok) return;
          try {
            const res = await api(`/api/family/members/${encodeURIComponent(m.id)}`, { method: "DELETE" });
            if (res.leftFamily) {
              saveToken("");
              await refreshPortalData({ silent: true });
              closePortal();
            } else {
              showPortalToast(`Removed ${m.displayName}.`);
              await refreshPortalData();
            }
          } catch (err) {
            showPortalToast(err.message, true);
          }
        });
        row.appendChild(rmBtn);
      }

      pEls.familyMembersList.appendChild(row);
    }
  }
}

function extractSafeEventUrl(ev) {
  let candidate = "";
  try {
    const meta = typeof ev.meta_json === "string" ? JSON.parse(ev.meta_json) : ev.meta;
    if (meta && typeof meta.url === "string") candidate = meta.url.trim();
  } catch {}
  if (!candidate && typeof ev.detail === "string") {
    const m = ev.detail.match(/URL:\s*(https?:\/\/[^\s]+)/i) || ev.detail.match(/(https?:\/\/[^\s]+)/i);
    if (m) candidate = m[1].trim();
  }
  if (!candidate) return "";
  try {
    const u = new URL(candidate);
    if (u.protocol === "https:" || u.protocol === "http:") return u.href;
  } catch {}
  return "";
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

      const eventUrl = extractSafeEventUrl(ev);

      if (ev.detail) {
        const detail = document.createElement("div");
        detail.className = "event-detail";
        detail.textContent = ev.detail;
        card.appendChild(detail);
      }

      const actions = document.createElement("div");
      actions.className = "event-actions";

      if (eventUrl) {
        const openSiteLink = document.createElement("a");
        openSiteLink.className = "p-btn p-btn-secondary p-btn-sm event-review-link";
        openSiteLink.href = eventUrl;
        openSiteLink.target = "_blank";
        openSiteLink.rel = "noopener noreferrer";
        openSiteLink.textContent = "Review Page ↗";
        actions.appendChild(openSiteLink);
      }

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

async function loadBugReportsList() {
  if (!pEls.bugReportsList) return;
  pEls.bugReportsList.replaceChildren();
  const loading = document.createElement("div");
  loading.className = "p-hint";
  loading.textContent = "Loading feedback...";
  pEls.bugReportsList.appendChild(loading);
  try {
    const data = await api("/api/family/bugs?limit=50");
    const allItems = Array.isArray(data.bugs) ? data.bugs : [];
    const filterVal = pEls.bugsFilterType ? pEls.bugsFilterType.value : "all";
    const bugs = allItems.filter((b) => {
      if (filterVal === "feature") return b.category === "feature";
      if (filterVal === "bugs") return b.category !== "feature";
      return true;
    });
    pEls.bugReportsList.replaceChildren();
    if (bugs.length === 0) {
      const empty = document.createElement("div");
      empty.className = "p-hint";
      empty.textContent = filterVal === "feature"
        ? "No feature requests submitted yet."
        : filterVal === "bugs"
          ? "No bug reports submitted yet."
          : "No bugs or feature requests submitted yet.";
      pEls.bugReportsList.appendChild(empty);
      return;
    }
    const appNames = { studio: "Clean Studio", ai: "Clean AI", music: "Clean Music", browser: "Clean Browser", tv: "Clean TV" };
    for (const b of bugs) {
      const isFeature = b.category === "feature";
      const row = document.createElement("div");
      row.className = "device-row";
      const info = document.createElement("div");
      const title = document.createElement("strong");
      const kindTag = isFeature ? "FEATURE" : "BUG";
      title.textContent = `[${kindTag} · ${String(b.status || "open").toUpperCase()}] ${appNames[b.app] || b.app}: ${b.summary}`;
      const sub = document.createElement("div");
      sub.className = "p-hint";
      const detailSnippet = b.steps ? ` — ${String(b.steps).slice(0, 120)}` : "";
      const note = b.resolution_note ? ` · Note: ${b.resolution_note}` : "";
      sub.textContent = `#${String(b.id || "").slice(0, 8)} · ${b.app_version || ""} · ${new Date(b.created_at).toLocaleString()}${detailSnippet}${note}`;
      info.append(title, sub);
      row.appendChild(info);

      if (b.status !== "fixed") {
        const fixBtn = document.createElement("button");
        fixBtn.type = "button";
        fixBtn.className = "p-btn p-btn-secondary p-btn-sm";
        fixBtn.textContent = isFeature ? "Mark Done" : "Mark Fixed";
        fixBtn.addEventListener("click", async () => {
          try {
            await api(`/api/family/bugs/${encodeURIComponent(b.id)}`, {
              method: "PUT",
              body: { status: "fixed" },
            });
            showPortalToast(isFeature ? "Marked feature request as done." : "Marked bug report as fixed.");
            await loadBugReportsList();
          } catch (err) {
            showPortalToast(err.message, true);
          }
        });
        row.appendChild(fixBtn);
      }
      pEls.bugReportsList.appendChild(row);
    }
  } catch (err) {
    pEls.bugReportsList.replaceChildren();
    const errDiv = document.createElement("div");
    errDiv.className = "p-hint";
    errDiv.textContent = err.message;
    pEls.bugReportsList.appendChild(errDiv);
  }
}

const AUTH_HELP_CONTENT = {
  login: {
    title: "Signing In to an Existing Family Account",
    bullets: [
      "Use your parent email and password — works for both the primary parent and any invited co-parent.",
      "First time setting up Clean Studio? Switch to Create Family (you don't need to sign in first).",
      "Joining a spouse or co-parent's existing family? Switch to Join with Invite and enter their invite code.",
    ],
  },
  register: {
    title: "Creating Your Family Account (First-Time Setup)",
    bullets: [
      "You don't need to sign in first — submitting this form creates your family account and signs you straight into the Parent Portal.",
      "If an account already exists with your email, nothing will be overwritten — it will ask you to sign in instead.",
      "Device Lock PIN: a 4–12 digit PIN required on your kids' devices before anyone can unlink an app from your family.",
      "Adding a second parent? Don't create a second family here. Once signed in, go to Family → + Invite Co-Parent so both parents manage the same kids.",
    ],
  },
  join: {
    title: "Joining an Existing Family as a Co-Parent",
    bullets: [
      "Have the first parent open Parent Portal → Family → + Invite Co-Parent to generate an 8-character invite code (or direct link).",
      "You'll create your own private email and password — no need to share logins.",
      "Both parents manage the exact same children, rules, and activity feed, and each parent can customize their own alert notifications.",
    ],
  },
};

const DASH_HELP_CONTENT = {
  children: {
    title: "Children & Cross-App Rules",
    bullets: [
      "Select a child at the top (or tap + Add Child) to edit rules that sync automatically across Clean AI, Clean Browser, and Clean Music.",
      "Tap Pair Child Device to get a 6-digit code (or direct link) to connect each app on your child's phone, tablet, or computer.",
      "Use Pause All Apps anytime for an instant timeout across all paired Clean Studio apps.",
    ],
  },
  alerts: {
    title: "Alerts & Cross-App Activity",
    bullets: [
      "Review blocked attempts, questionable (allowed but flagged) content, and daily limit warnings across all apps in one feed.",
      "Tap + Block Word / Site on any item to immediately add that topic or domain to the child's filters.",
    ],
  },
  notifications: {
    title: "Customizing Parent Notifications",
    bullets: [
      "Tap Enable Push Alerts on each parent's phone/computer to receive free instant alerts (on iPhone, install Clean Studio to your Home Screen first).",
      "Each parent can follow the shared child defaults or enable personal alert overrides so Mom and Dad can choose different thresholds.",
    ],
  },
  sites: {
    title: "Parent Setup: Sites to Approve",
    bullets: [
      "If your child's phone uses Google Family Link ('Only allow approved sites') or a DNS filter, approve each site on this list so Clean Studio, Clean AI, Clean Music, and Clean Browser work smoothly.",
      "Tap Copy next to any address to paste it one by one into Family Link, or tap Copy Full List for filters that accept a full list.",
      "Spotify requires google.com only while signing in — unblock google.com during Spotify login, then block or remove it right afterward.",
    ],
  },
  account: {
    title: "Family Settings, Co-Parents & Feedback",
    bullets: [
      "Tap + Invite Co-Parent to add a spouse or guardian with their own email, password, and personal notification preferences.",
      "Update your display name, alert email, or shared Device Lock PIN anytime. Only the primary family owner can permanently delete the entire family.",
    ],
  },
};

const FIELD_HELP_CONTENT = {
  ageSetupPreset: {
    title: "Starting Setup Presets (Simplifies Initial Setup)",
    bullets: [
      "Used only to pre-fill sensible starting rules when creating this profile — you can customize any individual setting afterward.",
      "Young Kids (<10): Clean AI simple G-rated tone & 40/day limit (all topic blocks ON); Clean Browser Approved-Sites-Only ON & flag at 3 redactions; Clean Music Lyric Mute locked & flag at 3 mutes.",
      "Tweens (10–13): Clean AI middle-school G/PG tone & 60/day limit (all topic blocks ON); Clean Browser full safe web & flag at 5 redactions; Clean Music Lyric Mute locked & flag at 5 mutes.",
      "Teens (14–17): Clean AI high-school/research tone & 100/day limit (all 8 core safety & zero-image blocks stay permanently locked ON; Politics/News & Mild Scary relaxed by default); Clean Browser full safe web & flag at 8 redactions; Clean Music Auto-Scan allowed & flag at 8 mutes.",
    ],
  },
  aiTonePreset: {
    title: "What Clean AI Age Tone Preset Controls",
    bullets: [
      "Adjusts Clean AI's reading level, vocabulary, and explanation style — not its core safety shield.",
      "Young Kids (<10): Short paragraphs, cheerful everyday examples, strictly G-rated elementary language.",
      "Tweens (10–13): Friendly, respectful middle-school G/PG educational explanations.",
      "Teens (14–17): Mature, direct high-school and research-level writing without talking down to them.",
      "All 8 core child-safety blocks (adult, self-harm, violence/weapons, drugs, hate speech, profanity, jailbreaks, and zero-image) stay permanently locked ON at every tone level.",
    ],
  },
};

function renderHelpCallout(boxEl, content) {
  if (!boxEl || !content) return;
  boxEl.replaceChildren();
  const title = document.createElement("div");
  title.className = "help-callout-title";
  title.textContent = content.title;
  const ul = document.createElement("ul");
  ul.className = "help-callout-list";
  for (const item of content.bullets) {
    const li = document.createElement("li");
    li.textContent = item;
    ul.appendChild(li);
  }
  boxEl.append(title, ul);
}

function toggleHelpBox(btnEl, boxEl, content) {
  if (!btnEl || !boxEl) return;
  const willOpen = boxEl.classList.contains("hidden");
  if (willOpen) {
    renderHelpCallout(boxEl, content);
    boxEl.classList.remove("hidden");
    btnEl.setAttribute("aria-expanded", "true");
  } else {
    boxEl.classList.add("hidden");
    btnEl.setAttribute("aria-expanded", "false");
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
  const panelSites = document.getElementById("panelSites");
  if (panelSites) panelSites.classList.toggle("hidden", tabName !== "sites");
  document.getElementById("panelAccount").classList.toggle("hidden", tabName !== "account");

  if (pEls.dashHelpBox && !pEls.dashHelpBox.classList.contains("hidden")) {
    renderHelpCallout(pEls.dashHelpBox, DASH_HELP_CONTENT[tabName] || DASH_HELP_CONTENT.children);
  }

  if (tabName === "alerts") loadEventsFeed();
  if (tabName === "notifications") renderNotificationForm();
  if (tabName === "sites") renderPortalSitesTab();
  if (tabName === "account") {
    renderAccountForm();
    loadBugReportsList();
  }
}

function renderPortalSitesTab() {
  const mount = document.getElementById("portalSitesMount");
  if (mount && window.CleanStudioAllowlist && typeof window.CleanStudioAllowlist.renderInto === "function") {
    window.CleanStudioAllowlist.renderInto(mount, { showSpotifyLoginTip: false });
  }
}

async function refreshPortalData({ silent = false } = {}) {
  try {
    const data = await api("/api/family/me");
    portalState.family = data.family;
    portalState.member = data.member || null;
    portalState.members = data.members || [];
    portalState.children = data.children || [];
    portalState.devices = data.devices || [];
    portalState.unreadAlertCount = data.unreadAlertCount || 0;
    portalState.pushSubscriptionCount = data.pushSubscriptionCount || 0;
    portalState.myPushSubscriptionCount = data.myPushSubscriptionCount || 0;
    portalState.emailConfigured = Boolean(data.emailConfigured);
    portalState.vapidPublicKey = data.vapidPublicKey || "";

    pEls.title.textContent = `${data.family.familyName} — Parent Portal`;
    pEls.sub.textContent = portalState.member
      ? `${portalState.member.displayName} (${portalState.member.email})`
      : data.family.email;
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
  const isIos = /iPhone|iPad|iPod/i.test(navigator.userAgent || "");
  const isStandalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    showPortalToast(
      isIos && !isStandalone
        ? "On iPhone, install Clean Studio to your Home Screen first (Share → Add to Home Screen), then reopen it to enable push alerts."
        : "Web Push isn't supported in this browser.",
      true
    );
    return;
  }
  if (Notification.permission === "denied") {
    showPortalToast("Notifications are blocked for this site in your phone/browser settings. Allow notifications in Site Settings, then try again.", true);
    return;
  }
  const perm = await Notification.requestPermission();
  if (perm !== "granted") {
    showPortalToast("Notification permission was not granted.", true);
    return;
  }

  // Ensure the service worker is actively registered so navigator.serviceWorker.ready never stalls
  let reg = await navigator.serviceWorker.getRegistration();
  if (!reg) {
    reg = await navigator.serviceWorker.register("/sw.js");
  }
  reg = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise((_, reject) => setTimeout(() => reject(new Error("Service worker took too long to activate — refresh the page and tap Enable Push Alerts again.")), 6000)),
  ]);

  let publicKey = portalState.vapidPublicKey;
  if (!publicKey) {
    const keyRes = await api("/api/push/public-key");
    publicKey = keyRes.publicKey;
  }
  const appServerKey = urlBase64ToUint8Array(publicKey);

  // Reuse matching subscription or clear a stale-key subscription to avoid InvalidStateError
  let sub = await reg.pushManager.getSubscription();
  if (sub) {
    try {
      const existingKeyBuf = sub.options && sub.options.applicationServerKey;
      let keyMatches = true;
      if (existingKeyBuf) {
        const existingBytes = new Uint8Array(existingKeyBuf);
        keyMatches =
          existingBytes.length === appServerKey.length &&
          existingBytes.every((b, i) => b === appServerKey[i]);
      }
      if (!keyMatches) {
        await sub.unsubscribe();
        sub = null;
      }
    } catch {
      try { await sub.unsubscribe(); } catch {}
      sub = null;
    }
  }
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: appServerKey,
    });
  }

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
  showPortalToast("Push alerts enabled on this device! Tap Send Test to verify.");
  await refreshPortalData();
  await syncPushButtonState();
}

export function initParentPortal() {
  if (!pEls.openBtn || !pEls.backdrop) return;
  portalState.token = loadSavedToken();

  pEls.openBtn.addEventListener("click", () => openPortal("children"));
  pEls.closeBtn.addEventListener("click", closePortal);
  pEls.backdrop.addEventListener("click", (e) => {
    if (e.target === pEls.backdrop) closePortal();
  });

  // Auth switcher (Sign In / Create Family / Join with Invite)
  const setAuthTab = (mode) => {
    portalState.activeAuthTab = mode;
    pEls.authTabLogin.classList.toggle("active", mode === "login");
    pEls.authTabRegister.classList.toggle("active", mode === "register");
    if (pEls.authTabJoin) pEls.authTabJoin.classList.toggle("active", mode === "join");
    pEls.loginForm.classList.toggle("hidden", mode !== "login");
    pEls.registerForm.classList.toggle("hidden", mode !== "register");
    if (pEls.joinForm) pEls.joinForm.classList.toggle("hidden", mode !== "join");
    if (pEls.authHelpBox && !pEls.authHelpBox.classList.contains("hidden")) {
      renderHelpCallout(pEls.authHelpBox, AUTH_HELP_CONTENT[mode] || AUTH_HELP_CONTENT.login);
    }
    showAuthError("");
  };

  pEls.authTabLogin.addEventListener("click", () => setAuthTab("login"));
  pEls.authTabRegister.addEventListener("click", () => setAuthTab("register"));
  if (pEls.authTabJoin) pEls.authTabJoin.addEventListener("click", () => setAuthTab("join"));
  if (pEls.authHelpBtn) {
    pEls.authHelpBtn.addEventListener("click", () => {
      toggleHelpBox(
        pEls.authHelpBtn,
        pEls.authHelpBox,
        AUTH_HELP_CONTENT[portalState.activeAuthTab] || AUTH_HELP_CONTENT.login
      );
    });
  }
  if (pEls.dashHelpBtn) {
    pEls.dashHelpBtn.addEventListener("click", () => {
      toggleHelpBox(
        pEls.dashHelpBtn,
        pEls.dashHelpBox,
        DASH_HELP_CONTENT[portalState.activeTab] || DASH_HELP_CONTENT.children
      );
    });
  }
  if (pEls.regChildAgeHelpBtn) {
    pEls.regChildAgeHelpBtn.addEventListener("click", (e) => {
      e.preventDefault();
      toggleHelpBox(pEls.regChildAgeHelpBtn, pEls.regChildAgeHelpBox, FIELD_HELP_CONTENT.ageSetupPreset);
    });
  }
  if (pEls.addChildAgeHelpBtn) {
    pEls.addChildAgeHelpBtn.addEventListener("click", (e) => {
      e.preventDefault();
      toggleHelpBox(pEls.addChildAgeHelpBtn, pEls.addChildAgeHelpBox, FIELD_HELP_CONTENT.ageSetupPreset);
    });
  }
  if (pEls.aiToneHelpBtn) {
    pEls.aiToneHelpBtn.addEventListener("click", (e) => {
      e.preventDefault();
      toggleHelpBox(pEls.aiToneHelpBtn, pEls.aiToneHelpBox, FIELD_HELP_CONTENT.aiTonePreset);
    });
  }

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
          displayName: document.getElementById("regDisplayName").value,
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
      showPortalToast("Family account created! Pair your child's devices or invite a co-parent in the Family tab.");
    } catch (err) {
      showAuthError(err.message);
    }
  });

  if (pEls.joinForm) {
    pEls.joinForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      showAuthError("");
      try {
        const data = await api("/api/family/join", {
          method: "POST",
          body: {
            inviteCode: document.getElementById("joinInviteCode").value,
            displayName: document.getElementById("joinDisplayName").value,
            email: document.getElementById("joinEmail").value,
            password: document.getElementById("joinPassword").value,
          },
        });
        saveToken(data.token);
        await refreshPortalData();
        switchPortalTab("children");
        showPortalToast(`Welcome! You joined ${data.family?.familyName || "the family"} as a Co-Parent.`);
      } catch (err) {
        showAuthError(err.message);
      }
    });
  }

  // Dashboard Tabs
  document.querySelectorAll(".p-tab").forEach((btn) => {
    btn.addEventListener("click", () => switchPortalTab(btn.getAttribute("data-ptab")));
  });

  // Parent Setup: Approved Sites inline list (both in auth setup view and in pair-device box)
  const toggleAuthSitesBtn = document.getElementById("toggleAuthSitesBtn");
  const authSitesMount = document.getElementById("authSitesMount");
  if (toggleAuthSitesBtn && authSitesMount) {
    toggleAuthSitesBtn.addEventListener("click", () => {
      const willOpen = authSitesMount.classList.contains("hidden");
      if (willOpen && !authSitesMount.hasChildNodes() && window.CleanStudioAllowlist) {
        window.CleanStudioAllowlist.renderInto(authSitesMount, { showSpotifyLoginTip: false });
      }
      authSitesMount.classList.toggle("hidden", !willOpen);
      toggleAuthSitesBtn.setAttribute("aria-expanded", willOpen ? "true" : "false");
      toggleAuthSitesBtn.textContent = willOpen ? "Hide List" : "Show List";
    });
  }
  const pairOpenSitesBtn = document.getElementById("pairOpenSitesBtn");
  if (pairOpenSitesBtn) {
    pairOpenSitesBtn.addEventListener("click", () => switchPortalTab("sites"));
  }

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

  // Generate 6-digit Pairing Code (unified across ALL Clean Studio apps)
  pEls.generatePairBtn.addEventListener("click", async () => {
    const child = getSelectedChild();
    if (!child) return;
    try {
      const res = await api(`/api/family/children/${encodeURIComponent(child.id)}/pair`, { method: "POST" });
      const unifiedUrl = res.pairUrl || (res.links && res.links.all) || `https://clean-ai.tvstandselect.workers.dev/?pair=${res.code}`;
      pEls.pairCodeVal.textContent = res.code;
      pEls.pairLinksRow.replaceChildren();

      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "pair-link-btn pair-link-primary";
      copyBtn.textContent = "Copy One-Tap Pair Link (All Apps)";
      copyBtn.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(unifiedUrl);
          copyBtn.textContent = "✓ Pair Link Copied!";
          showPortalToast("One-tap all-apps pair link copied! Open it on your child's device.");
          setTimeout(() => { copyBtn.textContent = "Copy One-Tap Pair Link (All Apps)"; }, 2200);
        } catch {
          showPortalToast("Copy the 6-digit code above and enter it in any Clean Studio app.", true);
        }
      });

      const openLink = document.createElement("a");
      openLink.className = "pair-link-btn";
      openLink.href = unifiedUrl;
      openLink.target = "_blank";
      openLink.rel = "noopener";
      openLink.textContent = "Pair This Device (All Apps)";

      pEls.pairLinksRow.append(copyBtn, openLink);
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
        filterLordsNameInVain: document.getElementById("ruleMusicFilterLordsName").checked,
        podcastsAllowed: document.getElementById("ruleMusicPodcasts").checked,
        autoScanAllowed: document.getElementById("ruleMusicAutoScan").checked,
        flagMuteThreshold: Number(document.getElementById("ruleMusicFlagThreshold").value || 5),
      },
    };
    await runWithSaveFeedback(
      pEls.saveChildRulesBtn,
      pEls.childRulesSaveNote,
      async () => {
        await api(`/api/family/children/${encodeURIComponent(child.id)}`, {
          method: "PUT",
          body: { policy },
        });
        await refreshPortalData();
      },
      `Saved cross-app rules for ${child.name}.`
    );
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

  // Notifications Tab (Personal Parent Overrides + Shared Child Defaults)
  if (pEls.myNotifCustomToggle && pEls.myNotifFields) {
    pEls.myNotifCustomToggle.addEventListener("change", () => {
      pEls.myNotifFields.classList.toggle("hidden", !pEls.myNotifCustomToggle.checked);
    });
  }
  if (pEls.saveMyNotifBtn) {
    pEls.saveMyNotifBtn.addEventListener("click", async () => {
      const useChildRules = !(pEls.myNotifCustomToggle && pEls.myNotifCustomToggle.checked);
      const notifications = {
        useChildRules,
        highSeverityBlock: document.getElementById("myNotifHighBlock").value,
        standardBlock: document.getElementById("myNotifStdBlock").value,
        questionable: document.getElementById("myNotifQuestionable").value,
        dailyLimitWarning: document.getElementById("myNotifLimitWarn").value,
        pushEnabled: document.getElementById("myNotifPushToggle").checked,
        emailEnabled: false,
      };
      await runWithSaveFeedback(
        pEls.saveMyNotifBtn,
        null,
        async () => {
          await api("/api/family/member/preferences", {
            method: "PUT",
            body: { notifications },
          });
          await refreshPortalData();
        },
        useChildRules
          ? "Updated: you'll follow the shared child notification rules."
          : "Saved your personal notification preferences!"
      );
    });
  }

  pEls.notifChildSelect.addEventListener("change", renderNotificationForm);
  pEls.enablePushBtn.addEventListener("click", () => {
    enableWebPushOnThisDevice().catch((err) => showPortalToast(err.message, true));
  });
  if (pEls.bannerEnablePushBtn) {
    pEls.bannerEnablePushBtn.addEventListener("click", () => {
      enableWebPushOnThisDevice().catch((err) => showPortalToast(err.message, true));
    });
  }
  pEls.testPushBtn.addEventListener("click", async () => {
    try {
      const res = await api("/api/push/test", { method: "POST" });
      if (res.pushAttempted === 0) {
        showPortalToast("No parent devices are subscribed yet. Tap Enable Push Alerts on this device first!", true);
      } else if (res.pushSent === 0 && res.pushError) {
        showPortalToast(`Push failed: ${res.pushError}`, true);
      } else {
        showPortalToast(`Test sent! Push delivered to ${res.pushSent}/${res.pushAttempted} device(s)${res.emailSent ? " · Email sent!" : ""}`);
      }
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
      emailEnabled: false,
    };
    const isAll = childId === "__all__";
    await runWithSaveFeedback(
      pEls.saveNotifBtn,
      null,
      async () => {
        if (isAll) {
          await api("/api/family/children/all/notifications", {
            method: "PUT",
            body: { notifications },
          });
        } else {
          await api(`/api/family/children/${encodeURIComponent(childId)}`, {
            method: "PUT",
            body: { notifications },
          });
        }
        await refreshPortalData();
      },
      isAll
        ? `Applied notification rules to all ${portalState.children.length} children.`
        : "Saved notification preferences."
    );
  });

  if (pEls.bugsFilterType) {
    pEls.bugsFilterType.addEventListener("change", loadBugReportsList);
  }
  if (pEls.refreshBugsBtn) {
    pEls.refreshBugsBtn.addEventListener("click", loadBugReportsList);
  }

  // Co-Parent Invite Generator
  if (pEls.inviteCoParentBtn) {
    pEls.inviteCoParentBtn.addEventListener("click", async () => {
      try {
        const res = await api("/api/family/invites", { method: "POST" });
        portalState.lastInviteLink = res.inviteLink || "";
        portalState.lastInviteCode = res.formattedCode || res.code || "";
        if (pEls.inviteCodeVal) pEls.inviteCodeVal.textContent = portalState.lastInviteCode;
        if (pEls.inviteResultBox) pEls.inviteResultBox.classList.remove("hidden");
        showPortalToast("Co-Parent invite code generated (valid 48 hours).");
      } catch (err) {
        showPortalToast(err.message, true);
      }
    });
  }

  if (pEls.shareInviteLinkBtn) {
    pEls.shareInviteLinkBtn.addEventListener("click", async () => {
      if (!portalState.lastInviteLink) return;
      const famName = portalState.family?.familyName || "Clean Studio";
      const shareText = `Join ${famName} on Clean Studio as a Co-Parent (invite code: ${portalState.lastInviteCode}):`;
      if (navigator.share && typeof navigator.share === "function") {
        try {
          await navigator.share({
            title: `Join ${famName} on Clean Studio`,
            text: shareText,
            url: portalState.lastInviteLink,
          });
          return;
        } catch (err) {
          if (err && err.name === "AbortError") return;
        }
      }
      try {
        await navigator.clipboard.writeText(`${shareText}\n${portalState.lastInviteLink}`);
        showPortalToast("Co-Parent invite copied! Paste it into a text or email.");
      } catch {
        window.prompt("Copy this Co-Parent invite link:", portalState.lastInviteLink);
      }
    });
  }

  if (pEls.copyInviteLinkBtn) {
    pEls.copyInviteLinkBtn.addEventListener("click", async () => {
      if (!portalState.lastInviteLink) return;
      try {
        await navigator.clipboard.writeText(portalState.lastInviteLink);
        showPortalToast("Invite link copied! Text or email it to your co-parent.");
      } catch {
        window.prompt("Copy this Co-Parent invite link:", portalState.lastInviteLink);
      }
    });
  }

  // Family Account Settings
  pEls.familySettingsForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const submitBtn = pEls.familySettingsForm.querySelector('button[type="submit"]');
    await runWithSaveFeedback(
      submitBtn,
      null,
      async () => {
        await api("/api/family/settings", {
          method: "PUT",
          body: {
            displayName: document.getElementById("acctDisplayName").value,
            familyName: document.getElementById("acctFamilyName").value,
            newPin: document.getElementById("acctNewPin").value,
          },
        });
        await refreshPortalData();
      },
      "Account settings updated."
    );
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

  // Silent boot check for unread alert badge, ?invite= co-parent join link, & ?portal=alerts deep-link
  refreshPortalData({ silent: true }).then((signedIn) => {
    const params = new URLSearchParams(window.location.search);
    const inviteParam = params.get("invite");
    const portalParam = params.get("portal");
    if (inviteParam && !signedIn) {
      const codeInput = document.getElementById("joinInviteCode");
      if (codeInput) codeInput.value = inviteParam.trim().toUpperCase();
      pEls.backdrop.classList.remove("hidden");
      setAuthTab("join");
      try {
        const cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.delete("invite");
        window.history.replaceState({}, "", cleanUrl.toString());
      } catch {}
    } else if (portalParam) {
      openPortal(portalParam === "alerts" ? "alerts" : "children");
    } else if (signedIn) {
      updateUnreadBadges();
    }
  });
}
