// ============================================================================
// Clean Studio — Central Family Account, Policy, Pairing & Notification Worker
// ============================================================================

import {
  defaultChildPolicy,
  defaultNotificationPrefs,
  getOrCreateVapidKeys,
  hashSecret,
  sanitizeChildPolicy,
  sanitizeNotificationPrefs,
  sendOptionalAlertEmail,
  sendWebPushToFamily,
  signStudioToken,
  verifyHashedSecret,
  verifyStudioToken,
} from "./studio-lib.js";

const SESSION_COOKIE = "cs_parent_session";
const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 days
const MAX_BODY_BYTES = 32768;

const STRICT_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self'",
  "manifest-src 'self'",
  "media-src 'none'",
  "frame-src 'none'",
  "object-src 'none'",
  "font-src 'self'",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const ALLOWED_ICONS = new Set([
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/logo-suite.png",
  "/icons/logo-ai.png",
  "/icons/logo-music.png",
  "/icons/logo-browser.png",
]);
const BLOCKED_MEDIA_EXTENSIONS =
  /\.(?:png|jpe?g|gif|webp|svg|ico|bmp|avif|tiff?|heic|mp4|webm|mov|m4v|mp3|wav|ogg|pdf)$/i;

function applyHeaders(headers) {
  headers.set("Content-Security-Policy", STRICT_CSP);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Referrer-Policy", "no-referrer");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  return headers;
}

function jsonResponse(payload, status = 200, extraHeaders = {}) {
  const headers = applyHeaders(
    new Headers({
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders,
    })
  );
  return new Response(JSON.stringify(payload), { status, headers });
}

async function readJson(request, maxBytes = MAX_BODY_BYTES) {
  const len = Number(request.headers.get("content-length") || "0");
  if (len > maxBytes) throw Object.assign(new Error("Payload too large"), { status: 413 });
  const buf = await request.arrayBuffer();
  if (buf.byteLength > maxBytes) throw Object.assign(new Error("Payload too large"), { status: 413 });
  const text = new TextDecoder().decode(buf);
  if (!text.trim()) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw Object.assign(new Error("Invalid JSON body"), { status: 400 });
  }
}

function readCookie(request, name) {
  const raw = request.headers.get("Cookie") || "";
  for (const part of raw.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return "";
}

function makeSessionCookie(token, maxAgeSec) {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAgeSec}`;
}

async function requireParentSession(request, env) {
  const auth = request.headers.get("Authorization") || "";
  let token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token) token = readCookie(request, SESSION_COOKIE);
  if (!token) {
    return { ok: false, response: jsonResponse({ error: "Parent sign-in required." }, 401) };
  }
  const session = await verifyStudioToken(env, token);
  if (!session || session.role !== "parent" || !session.familyId) {
    return { ok: false, response: jsonResponse({ error: "Session expired. Please sign in again." }, 401) };
  }
  const fam = await env.STUDIO_DB.prepare(
    "SELECT id, family_name, email, alert_email, created_at FROM families WHERE id = ?"
  )
    .bind(session.familyId)
    .first();
  if (!fam) {
    return { ok: false, response: jsonResponse({ error: "Family account not found." }, 401) };
  }
  return { ok: true, family: fam };
}

function formatChildRow(row) {
  let policy;
  let notifications;
  try {
    policy = sanitizeChildPolicy(JSON.parse(row.policy_json), row.age_band);
  } catch {
    policy = defaultChildPolicy(row.age_band);
  }
  try {
    notifications = sanitizeNotificationPrefs(JSON.parse(row.notifications_json));
  } catch {
    notifications = defaultNotificationPrefs();
  }
  return {
    id: row.id,
    name: row.name,
    ageBand: row.age_band,
    paused: Boolean(row.paused),
    policy,
    notifications,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function generateSixDigitCode() {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return String(100000 + (arr[0] % 900000));
}

// ============================================================================
// Family Account & Parent Portal API Handlers
// ============================================================================

async function handleRegister(request, env) {
  const body = await readJson(request);
  const familyName = String(body.familyName || "").trim().slice(0, 60);
  const email = String(body.email || "").trim().toLowerCase().slice(0, 120);
  const password = String(body.password || "");
  const pin = String(body.pin || "").trim();
  const firstChildName = String(body.firstChildName || "").trim().slice(0, 40);
  const firstChildAge = body.firstChildAge === "tween_10_13" ? "tween_10_13" : "under_10";

  if (!familyName || familyName.length < 2) {
    return jsonResponse({ error: "Please enter a Family Name (at least 2 characters)." }, 400);
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return jsonResponse({ error: "Please enter a valid parent email address." }, 400);
  }
  if (password.length < 8) {
    return jsonResponse({ error: "Password must be at least 8 characters." }, 400);
  }
  if (!/^\d{4,12}$/.test(pin)) {
    return jsonResponse({ error: "Parent PIN must be 4 to 12 digits (used to lock child devices)." }, 400);
  }

  const existing = await env.STUDIO_DB.prepare("SELECT id FROM families WHERE email = ?")
    .bind(email)
    .first();
  if (existing) {
    return jsonResponse({ error: "An account with that email already exists. Please sign in instead." }, 409);
  }

  const familyId = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  const [passwordHash, pinHash] = await Promise.all([hashSecret(password), hashSecret(pin)]);

  const stmts = [
    env.STUDIO_DB.prepare(
      `INSERT INTO families (id, family_name, email, password_hash, pin_hash, alert_email, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(familyId, familyName, email, passwordHash, pinHash, email, nowIso, nowIso),
  ];

  if (firstChildName) {
    const childId = crypto.randomUUID();
    stmts.push(
      env.STUDIO_DB.prepare(
        `INSERT INTO children (id, family_id, name, age_band, policy_json, notifications_json, paused, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`
      ).bind(
        childId,
        familyId,
        firstChildName,
        firstChildAge,
        JSON.stringify(defaultChildPolicy(firstChildAge)),
        JSON.stringify(defaultNotificationPrefs()),
        nowIso,
        nowIso
      )
    );
  }

  await env.STUDIO_DB.batch(stmts);

  const token = await signStudioToken(env, {
    role: "parent",
    familyId,
    jti: crypto.randomUUID(),
    exp: Date.now() + SESSION_TTL_MS,
  });

  return jsonResponse(
    {
      ok: true,
      token,
      family: { id: familyId, familyName, email, alertEmail: email },
    },
    201,
    { "Set-Cookie": makeSessionCookie(token, Math.floor(SESSION_TTL_MS / 1000)) }
  );
}

async function handleLogin(request, env) {
  const body = await readJson(request);
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  if (!email || !password) {
    return jsonResponse({ error: "Please enter your email and password." }, 400);
  }

  const fam = await env.STUDIO_DB.prepare(
    "SELECT id, family_name, email, password_hash, alert_email FROM families WHERE email = ?"
  )
    .bind(email)
    .first();

  if (!fam || !(await verifyHashedSecret(password, fam.password_hash))) {
    return jsonResponse({ error: "Incorrect email or password." }, 401);
  }

  const token = await signStudioToken(env, {
    role: "parent",
    familyId: fam.id,
    jti: crypto.randomUUID(),
    exp: Date.now() + SESSION_TTL_MS,
  });

  return jsonResponse(
    {
      ok: true,
      token,
      family: {
        id: fam.id,
        familyName: fam.family_name,
        email: fam.email,
        alertEmail: fam.alert_email || fam.email,
      },
    },
    200,
    { "Set-Cookie": makeSessionCookie(token, Math.floor(SESSION_TTL_MS / 1000)) }
  );
}

async function handleLogout() {
  return jsonResponse(
    { ok: true },
    200,
    { "Set-Cookie": makeSessionCookie("", 0) }
  );
}

async function handleGetMe(request, env) {
  const auth = await requireParentSession(request, env);
  if (!auth.ok) return auth.response;
  const fam = auth.family;

  const [childrenRes, devicesRes, unreadRow, pushCountRow, vapid] = await Promise.all([
    env.STUDIO_DB.prepare("SELECT * FROM children WHERE family_id = ? ORDER BY created_at ASC")
      .bind(fam.id)
      .all(),
    env.STUDIO_DB.prepare(
      `SELECT id, child_id, app, device_label, created_at, last_seen_at
       FROM device_links WHERE family_id = ? AND revoked = 0 ORDER BY created_at DESC`
    )
      .bind(fam.id)
      .all(),
    env.STUDIO_DB.prepare(
      `SELECT COUNT(*) AS cnt FROM activity_events
       WHERE family_id = ? AND reviewed = 0 AND severity IN ('block_high', 'block', 'questionable', 'limit_warning')`
    )
      .bind(fam.id)
      .first(),
    env.STUDIO_DB.prepare("SELECT COUNT(*) AS cnt FROM push_subscriptions WHERE family_id = ?")
      .bind(fam.id)
      .first(),
    getOrCreateVapidKeys(env.STUDIO_DB),
  ]);

  const devices = Array.isArray(devicesRes?.results) ? devicesRes.results : [];
  const children = (Array.isArray(childrenRes?.results) ? childrenRes.results : []).map((row) => ({
    ...formatChildRow(row),
    deviceCount: devices.filter((d) => d.child_id === row.id).length,
  }));

  return jsonResponse({
    family: {
      id: fam.id,
      familyName: fam.family_name,
      email: fam.email,
      alertEmail: fam.alert_email || fam.email,
      createdAt: fam.created_at,
    },
    children,
    devices,
    unreadAlertCount: Number(unreadRow?.cnt || 0),
    pushSubscriptionCount: Number(pushCountRow?.cnt || 0),
    emailConfigured: Boolean(env.RESEND_API_KEY),
    vapidPublicKey: vapid.publicKey,
  });
}

async function handleUpdateFamilySettings(request, env) {
  const auth = await requireParentSession(request, env);
  if (!auth.ok) return auth.response;
  const body = await readJson(request);

  const familyName = String(body.familyName || auth.family.family_name).trim().slice(0, 60);
  const alertEmail = String(body.alertEmail ?? auth.family.alert_email ?? "").trim().toLowerCase().slice(0, 120);
  const newPin = String(body.newPin || "").trim();
  const nowIso = new Date().toISOString();

  if (alertEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(alertEmail)) {
    return jsonResponse({ error: "Please enter a valid alert email address." }, 400);
  }
  if (newPin && !/^\d{4,12}$/.test(newPin)) {
    return jsonResponse({ error: "Parent PIN must be 4 to 12 digits." }, 400);
  }

  if (newPin) {
    const pinHash = await hashSecret(newPin);
    await env.STUDIO_DB.prepare(
      "UPDATE families SET family_name = ?, alert_email = ?, pin_hash = ?, updated_at = ? WHERE id = ?"
    )
      .bind(familyName, alertEmail, pinHash, nowIso, auth.family.id)
      .run();
  } else {
    await env.STUDIO_DB.prepare(
      "UPDATE families SET family_name = ?, alert_email = ?, updated_at = ? WHERE id = ?"
    )
      .bind(familyName, alertEmail, nowIso, auth.family.id)
      .run();
  }

  return jsonResponse({ ok: true, familyName, alertEmail, pinUpdated: Boolean(newPin) });
}

async function handleDeleteFamilyAccount(request, env) {
  const auth = await requireParentSession(request, env);
  if (!auth.ok) return auth.response;
  const body = await readJson(request);
  const password = String(body.password || "");

  const fam = await env.STUDIO_DB.prepare("SELECT password_hash FROM families WHERE id = ?")
    .bind(auth.family.id)
    .first();
  if (!fam || !(await verifyHashedSecret(password, fam.password_hash))) {
    return jsonResponse({ error: "Please confirm your current password to delete the family account." }, 401);
  }

  await env.STUDIO_DB.batch([
    env.STUDIO_DB.prepare("DELETE FROM push_subscriptions WHERE family_id = ?").bind(auth.family.id),
    env.STUDIO_DB.prepare("DELETE FROM activity_events WHERE family_id = ?").bind(auth.family.id),
    env.STUDIO_DB.prepare("DELETE FROM device_links WHERE family_id = ?").bind(auth.family.id),
    env.STUDIO_DB.prepare("DELETE FROM pairing_codes WHERE family_id = ?").bind(auth.family.id),
    env.STUDIO_DB.prepare("DELETE FROM children WHERE family_id = ?").bind(auth.family.id),
    env.STUDIO_DB.prepare("DELETE FROM families WHERE id = ?").bind(auth.family.id),
  ]);

  return jsonResponse({ ok: true, deleted: true }, 200, {
    "Set-Cookie": makeSessionCookie("", 0),
  });
}

async function handleCreateChild(request, env) {
  const auth = await requireParentSession(request, env);
  if (!auth.ok) return auth.response;
  const body = await readJson(request);

  const name = String(body.name || "").trim().slice(0, 40);
  const ageBand = body.ageBand === "tween_10_13" ? "tween_10_13" : "under_10";
  if (!name) return jsonResponse({ error: "Please enter a child's name." }, 400);

  const countRow = await env.STUDIO_DB.prepare("SELECT COUNT(*) AS cnt FROM children WHERE family_id = ?")
    .bind(auth.family.id)
    .first();
  if (Number(countRow?.cnt || 0) >= 12) {
    return jsonResponse({ error: "Maximum of 12 child profiles per family." }, 400);
  }

  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  const policy = sanitizeChildPolicy(body.policy || defaultChildPolicy(ageBand), ageBand);
  const notifications = sanitizeNotificationPrefs(body.notifications || defaultNotificationPrefs());

  await env.STUDIO_DB.prepare(
    `INSERT INTO children (id, family_id, name, age_band, policy_json, notifications_json, paused, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`
  )
    .bind(id, auth.family.id, name, ageBand, JSON.stringify(policy), JSON.stringify(notifications), nowIso, nowIso)
    .run();

  return jsonResponse(
    {
      ok: true,
      child: {
        id,
        name,
        ageBand,
        paused: false,
        policy,
        notifications,
        deviceCount: 0,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    },
    201
  );
}

async function handleUpdateChild(request, env, childId) {
  const auth = await requireParentSession(request, env);
  if (!auth.ok) return auth.response;

  const existing = await env.STUDIO_DB.prepare("SELECT * FROM children WHERE id = ? AND family_id = ?")
    .bind(childId, auth.family.id)
    .first();
  if (!existing) return jsonResponse({ error: "Child profile not found." }, 404);

  const body = await readJson(request);
  const name = String(body.name || existing.name).trim().slice(0, 40);
  const ageBand =
    body.ageBand === "tween_10_13"
      ? "tween_10_13"
      : body.ageBand === "under_10"
        ? "under_10"
        : existing.age_band;
  const paused = typeof body.paused === "boolean" ? body.paused : Boolean(existing.paused);
  const policy = body.policy
    ? sanitizeChildPolicy(body.policy, ageBand)
    : sanitizeChildPolicy(JSON.parse(existing.policy_json), ageBand);
  const notifications = body.notifications
    ? sanitizeNotificationPrefs(body.notifications)
    : sanitizeNotificationPrefs(JSON.parse(existing.notifications_json));
  const nowIso = new Date().toISOString();

  await env.STUDIO_DB.prepare(
    `UPDATE children
     SET name = ?, age_band = ?, paused = ?, policy_json = ?, notifications_json = ?, updated_at = ?
     WHERE id = ? AND family_id = ?`
  )
    .bind(
      name,
      ageBand,
      paused ? 1 : 0,
      JSON.stringify(policy),
      JSON.stringify(notifications),
      nowIso,
      childId,
      auth.family.id
    )
    .run();

  return jsonResponse({
    ok: true,
    child: { id: childId, name, ageBand, paused, policy, notifications, updatedAt: nowIso },
  });
}

async function handleDeleteChild(request, env, childId) {
  const auth = await requireParentSession(request, env);
  if (!auth.ok) return auth.response;

  await env.STUDIO_DB.batch([
    env.STUDIO_DB.prepare("DELETE FROM pairing_codes WHERE child_id = ? AND family_id = ?").bind(
      childId,
      auth.family.id
    ),
    env.STUDIO_DB.prepare("DELETE FROM device_links WHERE child_id = ? AND family_id = ?").bind(
      childId,
      auth.family.id
    ),
    env.STUDIO_DB.prepare("DELETE FROM activity_events WHERE child_id = ? AND family_id = ?").bind(
      childId,
      auth.family.id
    ),
    env.STUDIO_DB.prepare("DELETE FROM children WHERE id = ? AND family_id = ?").bind(
      childId,
      auth.family.id
    ),
  ]);

  return jsonResponse({ ok: true, deleted: true });
}

async function handleCreatePairingCode(request, env, childId) {
  const auth = await requireParentSession(request, env);
  if (!auth.ok) return auth.response;

  const child = await env.STUDIO_DB.prepare("SELECT id, name FROM children WHERE id = ? AND family_id = ?")
    .bind(childId, auth.family.id)
    .first();
  if (!child) return jsonResponse({ error: "Child profile not found." }, 404);

  const now = Date.now();
  const expiresAt = now + 15 * 60 * 1000; // 15 minutes
  const code = generateSixDigitCode();

  await env.STUDIO_DB.batch([
    env.STUDIO_DB.prepare("DELETE FROM pairing_codes WHERE expires_at < ?").bind(now),
    env.STUDIO_DB.prepare(
      `INSERT OR REPLACE INTO pairing_codes (code, family_id, child_id, expires_at, used, created_at)
       VALUES (?, ?, ?, ?, 0, ?)`
    ).bind(code, auth.family.id, childId, expiresAt, new Date(now).toISOString()),
  ]);

  return jsonResponse({
    ok: true,
    code,
    childId,
    childName: child.name,
    expiresAt,
    links: {
      ai: `https://clean-gemini.tvstandselect.workers.dev/?pair=${code}`,
      music: `https://clean-player.tvstandselect.workers.dev/?pair=${code}`,
      browser: `https://cleanbrowse.tvstandselect.workers.dev/?pair=${code}`,
    },
  });
}

async function handleRevokeDevice(request, env, deviceId) {
  const auth = await requireParentSession(request, env);
  if (!auth.ok) return auth.response;

  await env.STUDIO_DB.prepare("UPDATE device_links SET revoked = 1 WHERE id = ? AND family_id = ?")
    .bind(deviceId, auth.family.id)
    .run();

  return jsonResponse({ ok: true, revoked: true });
}

async function handleGetEvents(request, env) {
  const auth = await requireParentSession(request, env);
  if (!auth.ok) return auth.response;

  const url = new URL(request.url);
  const childId = (url.searchParams.get("childId") || "").trim();
  const app = (url.searchParams.get("app") || "").trim();
  const severity = (url.searchParams.get("severity") || "").trim();
  const unreadOnly = url.searchParams.get("unreadOnly") === "1";
  const limit = Math.min(Math.max(Number(url.searchParams.get("limit") || "100"), 1), 250);

  const clauses = ["e.family_id = ?"];
  const binds = [auth.family.id];

  if (childId) {
    clauses.push("e.child_id = ?");
    binds.push(childId);
  }
  if (["ai", "music", "browser"].includes(app)) {
    clauses.push("e.app = ?");
    binds.push(app);
  }
  if (severity === "alerts") {
    clauses.push("e.severity IN ('block_high', 'block', 'questionable', 'limit_warning')");
  } else if (severity === "blocks") {
    clauses.push("e.severity IN ('block_high', 'block')");
  } else if (["block_high", "block", "questionable", "limit_warning", "normal"].includes(severity)) {
    clauses.push("e.severity = ?");
    binds.push(severity);
  }
  if (unreadOnly) {
    clauses.push("e.reviewed = 0");
  }

  binds.push(limit);
  const res = await env.STUDIO_DB.prepare(
    `SELECT e.*, c.name AS child_name
     FROM activity_events e
     LEFT JOIN children c ON c.id = e.child_id
     WHERE ${clauses.join(" AND ")}
     ORDER BY e.created_at DESC
     LIMIT ?`
  )
    .bind(...binds)
    .all();

  return jsonResponse({
    events: Array.isArray(res?.results) ? res.results : [],
  });
}

async function handleReviewEvent(request, env, eventId) {
  const auth = await requireParentSession(request, env);
  if (!auth.ok) return auth.response;

  if (eventId === "review-all") {
    await env.STUDIO_DB.prepare("UPDATE activity_events SET reviewed = 1 WHERE family_id = ?")
      .bind(auth.family.id)
      .run();
    return jsonResponse({ ok: true });
  }

  await env.STUDIO_DB.prepare(
    "UPDATE activity_events SET reviewed = 1 WHERE id = ? AND family_id = ?"
  )
    .bind(eventId, auth.family.id)
    .run();
  return jsonResponse({ ok: true });
}

async function handleQuickBlockFromEvent(request, env, eventId) {
  const auth = await requireParentSession(request, env);
  if (!auth.ok) return auth.response;
  const body = await readJson(request);

  const evt = await env.STUDIO_DB.prepare(
    "SELECT id, child_id FROM activity_events WHERE id = ? AND family_id = ?"
  )
    .bind(eventId, auth.family.id)
    .first();
  if (!evt) return jsonResponse({ error: "Event not found." }, 404);

  const child = await env.STUDIO_DB.prepare(
    "SELECT id, age_band, policy_json FROM children WHERE id = ? AND family_id = ?"
  )
    .bind(evt.child_id, auth.family.id)
    .first();
  if (!child) return jsonResponse({ error: "Child profile not found." }, 404);

  const policy = sanitizeChildPolicy(JSON.parse(child.policy_json), child.age_band);
  const blockWord = String(body.word || "").trim().slice(0, 60);
  const blockDomain = String(body.domain || "").trim().toLowerCase().replace(/^www\./, "").slice(0, 100);

  if (blockWord.length >= 2) {
    policy.customBlockedWords.push(blockWord);
  }
  if (blockDomain.length >= 3) {
    policy.browser.blockedDomains.push(blockDomain);
  }
  const cleanPolicy = sanitizeChildPolicy(policy, child.age_band);

  await env.STUDIO_DB.batch([
    env.STUDIO_DB.prepare("UPDATE children SET policy_json = ?, updated_at = ? WHERE id = ? AND family_id = ?").bind(
      JSON.stringify(cleanPolicy),
      new Date().toISOString(),
      child.id,
      auth.family.id
    ),
    env.STUDIO_DB.prepare("UPDATE activity_events SET reviewed = 1 WHERE id = ? AND family_id = ?").bind(
      eventId,
      auth.family.id
    ),
  ]);

  return jsonResponse({ ok: true, policy: cleanPolicy });
}

async function handleClearEvents(request, env) {
  const auth = await requireParentSession(request, env);
  if (!auth.ok) return auth.response;
  const url = new URL(request.url);
  const childId = (url.searchParams.get("childId") || "").trim();

  if (childId) {
    await env.STUDIO_DB.prepare("DELETE FROM activity_events WHERE family_id = ? AND child_id = ?")
      .bind(auth.family.id, childId)
      .run();
  } else {
    await env.STUDIO_DB.prepare("DELETE FROM activity_events WHERE family_id = ?")
      .bind(auth.family.id)
      .run();
  }
  return jsonResponse({ ok: true, cleared: true });
}

async function handlePushSubscribe(request, env) {
  const auth = await requireParentSession(request, env);
  if (!auth.ok) return auth.response;
  const body = await readJson(request);

  const sub = body.subscription || body;
  const endpoint = String(sub?.endpoint || "").trim();
  const p256dh = String(sub?.keys?.p256dh || "").trim();
  const authKey = String(sub?.keys?.auth || "").trim();
  const deviceLabel = String(body.deviceLabel || "Parent Device").trim().slice(0, 60);

  if (!endpoint.startsWith("https://") || !p256dh || !authKey) {
    return jsonResponse({ error: "Invalid push subscription payload." }, 400);
  }

  await env.STUDIO_DB.prepare(
    `INSERT INTO push_subscriptions (id, family_id, endpoint, p256dh, auth, device_label, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(endpoint) DO UPDATE SET family_id = excluded.family_id, p256dh = excluded.p256dh, auth = excluded.auth, device_label = excluded.device_label`
  )
    .bind(crypto.randomUUID(), auth.family.id, endpoint, p256dh, authKey, deviceLabel, new Date().toISOString())
    .run();

  return jsonResponse({ ok: true, subscribed: true });
}

async function handlePushUnsubscribe(request, env) {
  const auth = await requireParentSession(request, env);
  if (!auth.ok) return auth.response;
  const body = await readJson(request);
  const endpoint = String(body.endpoint || "").trim();
  if (endpoint) {
    await env.STUDIO_DB.prepare(
      "DELETE FROM push_subscriptions WHERE family_id = ? AND endpoint = ?"
    )
      .bind(auth.family.id, endpoint)
      .run();
  }
  return jsonResponse({ ok: true, unsubscribed: true });
}

async function handlePushTest(request, env) {
  const auth = await requireParentSession(request, env);
  if (!auth.ok) return auth.response;

  const pushRes = await sendWebPushToFamily(env.STUDIO_DB, auth.family.id, {
    title: "Clean Studio Test Alert",
    body: "Push notifications are active! You'll be notified here when a child hits a block or questionable content.",
    tag: "clean-studio-test",
    url: "/?portal=alerts",
  });

  let emailSent = false;
  if (env.RESEND_API_KEY && (auth.family.alert_email || auth.family.email)) {
    emailSent = await sendOptionalAlertEmail(
      env,
      auth.family.alert_email || auth.family.email,
      "Clean Studio Test Alert",
      "Email alerts are working for your Clean Studio family account!"
    );
  }

  return jsonResponse({ ok: true, pushSent: pushRes.sent, emailSent });
}

// ============================================================================
// Main Worker Router
// ============================================================================

export default {
  async fetch(request, env) {
    try {
      const url = new URL(request.url);
      const pathname = url.pathname;

      if (pathname === "/favicon.ico") {
        return new Response(null, { status: 204, headers: applyHeaders(new Headers()) });
      }

      // API Routes
      if (pathname.startsWith("/api/")) {
        if (!env.STUDIO_DB) {
          return jsonResponse({ error: "Clean Studio database is not bound yet." }, 503);
        }

        if (pathname === "/api/family/register" && request.method === "POST") {
          return await handleRegister(request, env);
        }
        if (pathname === "/api/family/login" && request.method === "POST") {
          return await handleLogin(request, env);
        }
        if (pathname === "/api/family/logout" && request.method === "POST") {
          return await handleLogout();
        }
        if (pathname === "/api/family/me" && request.method === "GET") {
          return await handleGetMe(request, env);
        }
        if (pathname === "/api/family/settings" && request.method === "PUT") {
          return await handleUpdateFamilySettings(request, env);
        }
        if (pathname === "/api/family/account" && request.method === "DELETE") {
          return await handleDeleteFamilyAccount(request, env);
        }
        if (pathname === "/api/family/children" && request.method === "POST") {
          return await handleCreateChild(request, env);
        }

        const childPairMatch = pathname.match(/^\/api\/family\/children\/([^/]+)\/pair$/);
        if (childPairMatch && request.method === "POST") {
          return await handleCreatePairingCode(request, env, childPairMatch[1]);
        }

        const childMatch = pathname.match(/^\/api\/family\/children\/([^/]+)$/);
        if (childMatch) {
          if (request.method === "PUT") return await handleUpdateChild(request, env, childMatch[1]);
          if (request.method === "DELETE") return await handleDeleteChild(request, env, childMatch[1]);
        }

        const deviceMatch = pathname.match(/^\/api\/family\/devices\/([^/]+)$/);
        if (deviceMatch && request.method === "DELETE") {
          return await handleRevokeDevice(request, env, deviceMatch[1]);
        }

        if (pathname === "/api/family/events" && request.method === "GET") {
          return await handleGetEvents(request, env);
        }
        if (pathname === "/api/family/events" && request.method === "DELETE") {
          return await handleClearEvents(request, env);
        }
        if (pathname === "/api/family/events/review-all" && request.method === "POST") {
          return await handleReviewEvent(request, env, "review-all");
        }

        const evtReviewMatch = pathname.match(/^\/api\/family\/events\/([^/]+)\/review$/);
        if (evtReviewMatch && request.method === "POST") {
          return await handleReviewEvent(request, env, evtReviewMatch[1]);
        }
        const evtQuickBlockMatch = pathname.match(/^\/api\/family\/events\/([^/]+)\/quick-block$/);
        if (evtQuickBlockMatch && request.method === "POST") {
          return await handleQuickBlockFromEvent(request, env, evtQuickBlockMatch[1]);
        }

        if (pathname === "/api/push/public-key" && request.method === "GET") {
          const vapid = await getOrCreateVapidKeys(env.STUDIO_DB);
          return jsonResponse({ publicKey: vapid.publicKey });
        }
        if (pathname === "/api/push/subscribe" && request.method === "POST") {
          return await handlePushSubscribe(request, env);
        }
        if (pathname === "/api/push/unsubscribe" && request.method === "POST") {
          return await handlePushUnsubscribe(request, env);
        }
        if (pathname === "/api/push/test" && request.method === "POST") {
          return await handlePushTest(request, env);
        }

        return jsonResponse({ error: "Not found" }, 404);
      }

      // Static Zero-Media Assets
      const isAllowedIcon = ALLOWED_ICONS.has(pathname);
      if (BLOCKED_MEDIA_EXTENSIONS.test(pathname) && !isAllowedIcon) {
        return new Response("Images and media are blocked in Clean Studio.", {
          status: 403,
          headers: applyHeaders(new Headers({ "Content-Type": "text/plain; charset=utf-8" })),
        });
      }

      const assetRes = await env.ASSETS.fetch(request);
      const headers = applyHeaders(new Headers(assetRes.headers));
      const ct = (headers.get("Content-Type") || "").toLowerCase();
      if ((ct.startsWith("image/") && !isAllowedIcon) || ct.startsWith("video/") || ct.startsWith("audio/")) {
        return new Response("Images and media are blocked in Clean Studio.", {
          status: 403,
          headers: applyHeaders(new Headers({ "Content-Type": "text/plain; charset=utf-8" })),
        });
      }

      return new Response(assetRes.body, {
        status: assetRes.status,
        statusText: assetRes.statusText,
        headers,
      });
    } catch (error) {
      const status = typeof error?.status === "number" ? error.status : 500;
      const message = status < 500 && error instanceof Error ? error.message : "Internal server error";
      console.error(
        JSON.stringify({
          message: "clean-studio worker error",
          status,
          error: error instanceof Error ? error.message : String(error),
        })
      );
      return jsonResponse({ error: message }, status);
    }
  },
};
