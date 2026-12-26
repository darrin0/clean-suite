// ============================================================================
// Clean Studio — Central Family Account, Policy, Pairing & Notification Worker
// ============================================================================

import {
  claimPairingCode,
  defaultChildPolicy,
  defaultMemberNotificationPrefs,
  defaultNotificationPrefs,
  getOrCreateVapidKeys,
  hashSecret,
  resolvePairedDevice,
  resolveStudioAccess,
  sanitizeChildPolicy,
  sanitizeNotificationPrefs,
  sendOptionalAlertEmail,
  sendWebPushToFamily,
  signStudioToken,
  submitStudioBugReport,
  unlinkDeviceWithPin,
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
  "/icons/badge-96.png",
  "/icons/logo-suite.png",
  "/icons/logo-ai.png",
  "/icons/logo-music.png",
  "/icons/logo-browser.png",
  "/icons/logo-code.png",
  "/icons/logo-tv.png",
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

function formatMemberRow(row) {
  let notifications;
  try {
    notifications = sanitizeNotificationPrefs(JSON.parse(row.notifications_json), true);
  } catch {
    notifications = defaultMemberNotificationPrefs();
  }
  return {
    id: row.id,
    familyId: row.family_id,
    email: row.email,
    displayName: row.display_name || "Parent",
    role: row.role === "owner" ? "owner" : "co_parent",
    alertEmail: row.alert_email || row.email,
    notifications,
    createdAt: row.created_at,
  };
}

function generateInviteCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // avoids 0/O/1/I confusion
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  let code = "";
  for (let i = 0; i < 8; i++) {
    code += alphabet[bytes[i] % alphabet.length];
  }
  return code;
}

async function ensureOwnerMemberExists(db, famRow) {
  const existing = await db
    .prepare("SELECT * FROM family_members WHERE family_id = ? AND email = ?")
    .bind(famRow.id, famRow.email)
    .first();
  if (existing) return existing;

  const memberId = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  const displayName = (famRow.email || "Parent").split("@")[0].slice(0, 30) || "Parent";
  await db
    .prepare(
      `INSERT OR IGNORE INTO family_members
       (id, family_id, email, display_name, password_hash, role, alert_email, notifications_json, created_at)
       VALUES (?, ?, ?, ?, ?, 'owner', ?, ?, ?)`
    )
    .bind(
      memberId,
      famRow.id,
      famRow.email,
      displayName,
      famRow.password_hash || "",
      famRow.alert_email || famRow.email,
      JSON.stringify(defaultMemberNotificationPrefs()),
      famRow.created_at || nowIso
    )
    .run();
  return await db
    .prepare("SELECT * FROM family_members WHERE family_id = ? AND email = ?")
    .bind(famRow.id, famRow.email)
    .first();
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
    "SELECT id, family_name, email, password_hash, alert_email, created_at FROM families WHERE id = ?"
  )
    .bind(session.familyId)
    .first();
  if (!fam) {
    return { ok: false, response: jsonResponse({ error: "Family account not found." }, 401) };
  }

  let member = null;
  if (session.memberId) {
    member = await env.STUDIO_DB.prepare(
      "SELECT * FROM family_members WHERE id = ? AND family_id = ?"
    )
      .bind(session.memberId, fam.id)
      .first();
    if (!member) {
      return { ok: false, response: jsonResponse({ error: "Your parent access was removed. Please sign in again." }, 401) };
    }
  } else {
    member = await ensureOwnerMemberExists(env.STUDIO_DB, fam);
  }
  return { ok: true, family: fam, member };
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
  const displayName = String(body.displayName || "").trim().slice(0, 40) || "Parent";
  const email = String(body.email || "").trim().toLowerCase().slice(0, 120);
  const password = String(body.password || "");
  const pin = String(body.pin || "").trim();
  const firstChildName = String(body.firstChildName || "").trim().slice(0, 40);
  const firstChildAge =
    body.firstChildAge === "teen_14_17"
      ? "teen_14_17"
      : body.firstChildAge === "tween_10_13"
        ? "tween_10_13"
        : "under_10";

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

  const [existingFam, existingMember] = await Promise.all([
    env.STUDIO_DB.prepare("SELECT id FROM families WHERE email = ?").bind(email).first(),
    env.STUDIO_DB.prepare("SELECT id FROM family_members WHERE email = ?").bind(email).first(),
  ]);
  if (existingFam || existingMember) {
    return jsonResponse({ error: "An account with that email already exists. Please sign in instead." }, 409);
  }

  const familyId = crypto.randomUUID();
  const memberId = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  const [passwordHash, pinHash] = await Promise.all([hashSecret(password), hashSecret(pin)]);

  const stmts = [
    env.STUDIO_DB.prepare(
      `INSERT INTO families (id, family_name, email, password_hash, pin_hash, alert_email, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(familyId, familyName, email, passwordHash, pinHash, email, nowIso, nowIso),
    env.STUDIO_DB.prepare(
      `INSERT INTO family_members (id, family_id, email, display_name, password_hash, role, alert_email, notifications_json, created_at)
       VALUES (?, ?, ?, ?, ?, 'owner', ?, ?, ?)`
    ).bind(
      memberId,
      familyId,
      email,
      displayName,
      passwordHash,
      email,
      JSON.stringify(defaultMemberNotificationPrefs()),
      nowIso
    ),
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
    memberId,
    memberRole: "owner",
    jti: crypto.randomUUID(),
    exp: Date.now() + SESSION_TTL_MS,
  });

  return jsonResponse(
    {
      ok: true,
      token,
      family: { id: familyId, familyName, email, alertEmail: email },
      member: { id: memberId, displayName, email, role: "owner", alertEmail: email },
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

  let member = await env.STUDIO_DB.prepare("SELECT * FROM family_members WHERE email = ?")
    .bind(email)
    .first();
  let fam = null;

  if (member) {
    if (!(await verifyHashedSecret(password, member.password_hash))) {
      return jsonResponse({ error: "Incorrect email or password." }, 401);
    }
    fam = await env.STUDIO_DB.prepare(
      "SELECT id, family_name, email, alert_email FROM families WHERE id = ?"
    )
      .bind(member.family_id)
      .first();
    if (!fam) {
      return jsonResponse({ error: "Family account not found." }, 404);
    }
  } else {
    // Legacy family login fallback — auto-creates primary owner row in family_members
    fam = await env.STUDIO_DB.prepare(
      "SELECT id, family_name, email, password_hash, alert_email, created_at FROM families WHERE email = ?"
    )
      .bind(email)
      .first();
    if (!fam || !(await verifyHashedSecret(password, fam.password_hash))) {
      return jsonResponse({ error: "Incorrect email or password." }, 401);
    }
    member = await ensureOwnerMemberExists(env.STUDIO_DB, fam);
  }

  const token = await signStudioToken(env, {
    role: "parent",
    familyId: fam.id,
    memberId: member.id,
    memberRole: member.role === "owner" ? "owner" : "co_parent",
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
      member: formatMemberRow(member),
    },
    200,
    { "Set-Cookie": makeSessionCookie(token, Math.floor(SESSION_TTL_MS / 1000)) }
  );
}

async function handleCreateCoParentInvite(request, env) {
  const auth = await requireParentSession(request, env);
  if (!auth.ok) return auth.response;

  const memberCountRow = await env.STUDIO_DB.prepare(
    "SELECT COUNT(*) AS cnt FROM family_members WHERE family_id = ?"
  )
    .bind(auth.family.id)
    .first();
  if (Number(memberCountRow?.cnt || 0) >= 6) {
    return jsonResponse({ error: "Maximum of 6 parents/guardians per family." }, 400);
  }

  const now = Date.now();
  const expiresAt = now + 48 * 60 * 60 * 1000; // 48 hours
  const code = generateInviteCode();

  await env.STUDIO_DB.batch([
    env.STUDIO_DB.prepare("DELETE FROM family_invites WHERE expires_at < ?").bind(now),
    env.STUDIO_DB.prepare(
      `INSERT INTO family_invites (code, family_id, created_by_member_id, expires_at, used, created_at)
       VALUES (?, ?, ?, ?, 0, ?)`
    ).bind(code, auth.family.id, auth.member.id, expiresAt, new Date(now).toISOString()),
  ]);

  const formattedCode = `${code.slice(0, 4)}-${code.slice(4)}`;
  return jsonResponse({
    ok: true,
    code,
    formattedCode,
    expiresAt,
    inviteLink: `https://clean-studio.tvstandselect.workers.dev/?invite=${code}`,
  });
}

async function handleJoinWithInvite(request, env) {
  const body = await readJson(request);
  const rawCode = String(body.inviteCode || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const displayName = String(body.displayName || "").trim().slice(0, 40);
  const email = String(body.email || "").trim().toLowerCase().slice(0, 120);
  const password = String(body.password || "");

  if (rawCode.length !== 8) {
    return jsonResponse({ error: "Please enter the 8-character Co-Parent Invite Code." }, 400);
  }
  if (!displayName || displayName.length < 2) {
    return jsonResponse({ error: "Please enter your name (e.g., Dad, Mom, Sarah)." }, 400);
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return jsonResponse({ error: "Please enter a valid email address." }, 400);
  }
  if (password.length < 8) {
    return jsonResponse({ error: "Password must be at least 8 characters." }, 400);
  }

  const invite = await env.STUDIO_DB.prepare(
    `SELECT i.code, i.family_id, i.expires_at, i.used, f.family_name, f.email AS owner_email
     FROM family_invites i
     JOIN families f ON f.id = i.family_id
     WHERE i.code = ?`
  )
    .bind(rawCode)
    .first();

  if (!invite) {
    return jsonResponse({ error: "Invite code not found. Ask the other parent for a fresh invite." }, 404);
  }
  if (invite.used) {
    return jsonResponse({ error: "That invite code was already used. Ask for a new invite code." }, 410);
  }
  if (Date.now() > Number(invite.expires_at)) {
    return jsonResponse({ error: "That invite code has expired. Ask for a new invite code." }, 410);
  }

  const [existingFam, existingMember] = await Promise.all([
    env.STUDIO_DB.prepare("SELECT id FROM families WHERE email = ?").bind(email).first(),
    env.STUDIO_DB.prepare("SELECT id FROM family_members WHERE email = ?").bind(email).first(),
  ]);
  if (existingFam || existingMember) {
    return jsonResponse({ error: "An account with that email already exists. Use a different email or sign in." }, 409);
  }

  const memberId = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  const passwordHash = await hashSecret(password);
  const prefs = defaultMemberNotificationPrefs();

  await env.STUDIO_DB.batch([
    env.STUDIO_DB.prepare("UPDATE family_invites SET used = 1 WHERE code = ?").bind(rawCode),
    env.STUDIO_DB.prepare(
      `INSERT INTO family_members (id, family_id, email, display_name, password_hash, role, alert_email, notifications_json, created_at)
       VALUES (?, ?, ?, ?, ?, 'co_parent', ?, ?, ?)`
    ).bind(memberId, invite.family_id, email, displayName, passwordHash, email, JSON.stringify(prefs), nowIso),
  ]);

  const token = await signStudioToken(env, {
    role: "parent",
    familyId: invite.family_id,
    memberId,
    memberRole: "co_parent",
    jti: crypto.randomUUID(),
    exp: Date.now() + SESSION_TTL_MS,
  });

  return jsonResponse(
    {
      ok: true,
      token,
      family: { id: invite.family_id, familyName: invite.family_name },
      member: { id: memberId, displayName, email, role: "co_parent", alertEmail: email, notifications: prefs },
    },
    201,
    { "Set-Cookie": makeSessionCookie(token, Math.floor(SESSION_TTL_MS / 1000)) }
  );
}

async function handleRemoveCoParent(request, env, targetMemberId) {
  const auth = await requireParentSession(request, env);
  if (!auth.ok) return auth.response;

  const target = await env.STUDIO_DB.prepare(
    "SELECT id, role FROM family_members WHERE id = ? AND family_id = ?"
  )
    .bind(targetMemberId, auth.family.id)
    .first();
  if (!target) {
    return jsonResponse({ error: "Parent member not found." }, 404);
  }
  if (target.role === "owner") {
    return jsonResponse({ error: "The primary family owner cannot be removed here. Use Delete Family Account instead." }, 400);
  }
  const isSelf = target.id === auth.member.id;
  if (!isSelf && auth.member.role !== "owner") {
    return jsonResponse({ error: "Only the family owner can remove another co-parent." }, 403);
  }

  await env.STUDIO_DB.batch([
    env.STUDIO_DB.prepare("DELETE FROM push_subscriptions WHERE family_id = ? AND member_id = ?").bind(
      auth.family.id,
      target.id
    ),
    env.STUDIO_DB.prepare("DELETE FROM family_members WHERE id = ? AND family_id = ?").bind(
      target.id,
      auth.family.id
    ),
  ]);

  const extraHeaders = isSelf ? { "Set-Cookie": makeSessionCookie("", 0) } : {};
  return jsonResponse({ ok: true, removed: true, leftFamily: isSelf }, 200, extraHeaders);
}

async function handleUpdateMemberPreferences(request, env) {
  const auth = await requireParentSession(request, env);
  if (!auth.ok) return auth.response;
  const body = await readJson(request);

  const displayName = String(body.displayName || auth.member.display_name || "Parent").trim().slice(0, 40) || "Parent";
  const alertEmail = String(body.alertEmail ?? auth.member.alert_email ?? auth.member.email ?? "")
    .trim()
    .toLowerCase()
    .slice(0, 120);
  if (alertEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(alertEmail)) {
    return jsonResponse({ error: "Please enter a valid alert email address." }, 400);
  }

  let currentPrefs;
  try {
    currentPrefs = sanitizeNotificationPrefs(JSON.parse(auth.member.notifications_json), true);
  } catch {
    currentPrefs = defaultMemberNotificationPrefs();
  }
  const nextPrefs = body.notifications
    ? sanitizeNotificationPrefs(body.notifications, true)
    : currentPrefs;

  await env.STUDIO_DB.prepare(
    `UPDATE family_members SET display_name = ?, alert_email = ?, notifications_json = ? WHERE id = ? AND family_id = ?`
  )
    .bind(displayName, alertEmail, JSON.stringify(nextPrefs), auth.member.id, auth.family.id)
    .run();

  return jsonResponse({
    ok: true,
    member: {
      id: auth.member.id,
      displayName,
      email: auth.member.email,
      role: auth.member.role,
      alertEmail: alertEmail || auth.member.email,
      notifications: nextPrefs,
    },
  });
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
  const currentMember = formatMemberRow(auth.member);

  const [childrenRes, devicesRes, membersRes, pushSubsRes, unreadRow, vapid] = await Promise.all([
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
      "SELECT id, family_id, email, display_name, role, alert_email, notifications_json, created_at FROM family_members WHERE family_id = ? ORDER BY created_at ASC"
    )
      .bind(fam.id)
      .all(),
    env.STUDIO_DB.prepare("SELECT id, member_id FROM push_subscriptions WHERE family_id = ?")
      .bind(fam.id)
      .all(),
    env.STUDIO_DB.prepare(
      `SELECT COUNT(*) AS cnt FROM activity_events
       WHERE family_id = ? AND reviewed = 0 AND severity IN ('block_high', 'block', 'questionable', 'limit_warning')`
    )
      .bind(fam.id)
      .first(),
    getOrCreateVapidKeys(env.STUDIO_DB),
  ]);

  const devices = Array.isArray(devicesRes?.results) ? devicesRes.results : [];
  const pushSubs = Array.isArray(pushSubsRes?.results) ? pushSubsRes.results : [];
  const children = (Array.isArray(childrenRes?.results) ? childrenRes.results : []).map((row) => ({
    ...formatChildRow(row),
    deviceCount: devices.filter((d) => d.child_id === row.id).length,
  }));
  const members = (Array.isArray(membersRes?.results) ? membersRes.results : []).map((m) => ({
    id: m.id,
    displayName: m.display_name || "Parent",
    email: m.email,
    role: m.role === "owner" ? "owner" : "co_parent",
    pushCount: pushSubs.filter((s) => s.member_id === m.id).length,
    createdAt: m.created_at,
  }));
  const myPushSubscriptionCount = pushSubs.filter((s) => s.member_id === currentMember.id).length;

  return jsonResponse({
    family: {
      id: fam.id,
      familyName: fam.family_name,
      email: fam.email,
      alertEmail: fam.alert_email || fam.email,
      createdAt: fam.created_at,
    },
    member: currentMember,
    members,
    children,
    devices,
    unreadAlertCount: Number(unreadRow?.cnt || 0),
    pushSubscriptionCount: pushSubs.length,
    myPushSubscriptionCount,
    emailConfigured: Boolean(env.RESEND_API_KEY),
    vapidPublicKey: vapid.publicKey,
  });
}

async function handleUpdateFamilySettings(request, env) {
  const auth = await requireParentSession(request, env);
  if (!auth.ok) return auth.response;
  const body = await readJson(request);

  const familyName = String(body.familyName || auth.family.family_name).trim().slice(0, 60);
  const displayName = String(body.displayName || auth.member.display_name || "Parent").trim().slice(0, 40) || "Parent";
  const alertEmail = String(body.alertEmail ?? auth.member.alert_email ?? auth.member.email ?? "").trim().toLowerCase().slice(0, 120);
  const newPin = String(body.newPin || "").trim();
  const nowIso = new Date().toISOString();

  if (alertEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(alertEmail)) {
    return jsonResponse({ error: "Please enter a valid alert email address." }, 400);
  }
  if (newPin && !/^\d{4,12}$/.test(newPin)) {
    return jsonResponse({ error: "Parent PIN must be 4 to 12 digits." }, 400);
  }

  const stmts = [
    env.STUDIO_DB.prepare(
      "UPDATE family_members SET display_name = ?, alert_email = ? WHERE id = ? AND family_id = ?"
    ).bind(displayName, alertEmail, auth.member.id, auth.family.id),
  ];

  if (newPin) {
    const pinHash = await hashSecret(newPin);
    stmts.push(
      env.STUDIO_DB.prepare(
        "UPDATE families SET family_name = ?, alert_email = ?, pin_hash = ?, updated_at = ? WHERE id = ?"
      ).bind(familyName, auth.member.role === "owner" ? alertEmail : auth.family.alert_email, pinHash, nowIso, auth.family.id)
    );
  } else {
    stmts.push(
      env.STUDIO_DB.prepare(
        "UPDATE families SET family_name = ?, alert_email = ?, updated_at = ? WHERE id = ?"
      ).bind(familyName, auth.member.role === "owner" ? alertEmail : auth.family.alert_email, nowIso, auth.family.id)
    );
  }

  await env.STUDIO_DB.batch(stmts);

  return jsonResponse({ ok: true, familyName, displayName, alertEmail, pinUpdated: Boolean(newPin) });
}

async function handleDeleteFamilyAccount(request, env) {
  const auth = await requireParentSession(request, env);
  if (!auth.ok) return auth.response;
  if (auth.member.role !== "owner") {
    return jsonResponse({ error: "Only the primary family owner can permanently delete the entire family account." }, 403);
  }
  const body = await readJson(request);
  const password = String(body.password || "");

  if (!(await verifyHashedSecret(password, auth.member.password_hash))) {
    return jsonResponse({ error: "Please confirm your current password to delete the family account." }, 401);
  }

  await env.STUDIO_DB.batch([
    env.STUDIO_DB.prepare("DELETE FROM push_subscriptions WHERE family_id = ?").bind(auth.family.id),
    env.STUDIO_DB.prepare("DELETE FROM activity_events WHERE family_id = ?").bind(auth.family.id),
    env.STUDIO_DB.prepare("DELETE FROM device_links WHERE family_id = ?").bind(auth.family.id),
    env.STUDIO_DB.prepare("DELETE FROM pairing_codes WHERE family_id = ?").bind(auth.family.id),
    env.STUDIO_DB.prepare("DELETE FROM children WHERE family_id = ?").bind(auth.family.id),
    env.STUDIO_DB.prepare("DELETE FROM family_invites WHERE family_id = ?").bind(auth.family.id),
    env.STUDIO_DB.prepare("DELETE FROM family_members WHERE family_id = ?").bind(auth.family.id),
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
  const ageBand =
    body.ageBand === "teen_14_17"
      ? "teen_14_17"
      : body.ageBand === "tween_10_13"
        ? "tween_10_13"
        : "under_10";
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
    body.ageBand === "teen_14_17"
      ? "teen_14_17"
      : body.ageBand === "tween_10_13"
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

async function handleUpdateAllChildrenNotifications(request, env) {
  const auth = await requireParentSession(request, env);
  if (!auth.ok) return auth.response;

  const body = await readJson(request);
  const notifications = sanitizeNotificationPrefs(body.notifications || body);
  const nowIso = new Date().toISOString();

  const res = await env.STUDIO_DB.prepare(
    `UPDATE children SET notifications_json = ?, updated_at = ? WHERE family_id = ?`
  )
    .bind(JSON.stringify(notifications), nowIso, auth.family.id)
    .run();

  return jsonResponse({
    ok: true,
    updatedCount: Number(res?.meta?.changes || 0),
    notifications,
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
    pairUrl: `https://clean-ai.tvstandselect.workers.dev/?pair=${code}`,
    links: {
      all: `https://clean-ai.tvstandselect.workers.dev/?pair=${code}`,
      ai: `https://clean-ai.tvstandselect.workers.dev/?pair=${code}`,
      music: `https://clean-music.tvstandselect.workers.dev/?pair=${code}`,
      browser: `https://clean-browser.tvstandselect.workers.dev/?pair=${code}`,
    },
  });
}

async function handleStudioPair(request, env) {
  const body = await readJson(request, 2048);
  const result = await claimPairingCode(
    env.STUDIO_DB,
    body.code,
    "all",
    body.deviceLabel || "Child Device"
  );
  if (!result.ok) {
    return jsonResponse({ ok: false, error: result.error }, result.status || 400);
  }
  return jsonResponse({
    ok: true,
    paired: true,
    deviceToken: result.deviceToken,
    deviceId: result.deviceId,
    familyName: result.familyName,
    childId: result.childId,
    childName: result.childName,
    paused: result.paused,
    policy: result.policy,
  });
}

async function handleStudioUnlink(request, env) {
  const body = await readJson(request, 2048);
  const token = body.deviceToken || request.headers.get("X-Studio-Device-Token") || "";
  const result = await unlinkDeviceWithPin(env.STUDIO_DB, token, String(body.pin || "").trim());
  if (!result.ok) {
    return jsonResponse({ ok: false, error: result.error }, result.status || 401);
  }
  return jsonResponse({ ok: true, unlinked: true });
}

async function handleStudioPolicy(request, env) {
  const token = request.headers.get("X-Studio-Device-Token") || "";
  if (!token) return jsonResponse({ ok: true, paired: false });
  const paired = await resolveStudioAccess(env, token);
  if (!paired) return jsonResponse({ ok: true, paired: false, revoked: true });
  return jsonResponse({
    ok: true,
    paired: true,
    isParent: Boolean(paired.isParent),
    familyName: paired.familyName,
    childId: paired.childId,
    childName: paired.childName,
    paused: paired.paused,
    policy: paired.policy,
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

async function handleSubmitBugReport(request, env) {
  const body = await readJson(request, 16384);
  // Optionally attach familyId if a parent is signed in
  let extra = { reporterRole: "user", familyId: "" };
  try {
    const auth = await requireParentSession(request, env);
    if (auth.ok) extra = { reporterRole: "parent", familyId: auth.family.id };
  } catch {}
  const result = await submitStudioBugReport(request, env, body, "studio", extra);
  if (!result.ok) {
    return jsonResponse({ error: result.error }, result.status || 400);
  }
  return jsonResponse(result, 201);
}

async function handleListBugReports(request, env) {
  const auth = await requireParentSession(request, env);
  if (!auth.ok) return auth.response;

  const url = new URL(request.url);
  const status = (url.searchParams.get("status") || "").trim();
  const limit = Math.min(Math.max(Number(url.searchParams.get("limit") || "50"), 1), 100);

  let query;
  let binds;
  if (["open", "in_progress", "fixed", "wontfix"].includes(status)) {
    query = `SELECT id, app, status, category, summary, steps, expected, app_version, page_path, display_mode, resolution_note, created_at, updated_at
             FROM bug_reports WHERE status = ? ORDER BY created_at DESC LIMIT ?`;
    binds = [status, limit];
  } else {
    query = `SELECT id, app, status, category, summary, steps, expected, app_version, page_path, display_mode, resolution_note, created_at, updated_at
             FROM bug_reports ORDER BY created_at DESC LIMIT ?`;
    binds = [limit];
  }
  const res = await env.STUDIO_DB.prepare(query).bind(...binds).all();
  return jsonResponse({ bugs: Array.isArray(res?.results) ? res.results : [] });
}

async function handleUpdateBugReport(request, env, bugId) {
  const auth = await requireParentSession(request, env);
  if (!auth.ok) return auth.response;
  const body = await readJson(request, 4096);
  const status = ["open", "in_progress", "fixed", "wontfix"].includes(body.status) ? body.status : null;
  const resolutionNote = typeof body.resolutionNote === "string" ? body.resolutionNote.trim().slice(0, 600) : null;
  if (!status && resolutionNote === null) {
    return jsonResponse({ error: "Provide status or resolutionNote to update." }, 400);
  }
  const existing = await env.STUDIO_DB.prepare("SELECT status, resolution_note FROM bug_reports WHERE id = ?")
    .bind(bugId)
    .first();
  if (!existing) return jsonResponse({ error: "Bug report not found." }, 404);

  await env.STUDIO_DB.prepare(
    "UPDATE bug_reports SET status = ?, resolution_note = ?, updated_at = ? WHERE id = ?"
  )
    .bind(
      status || existing.status,
      resolutionNote !== null ? resolutionNote : existing.resolution_note,
      new Date().toISOString(),
      bugId
    )
    .run();
  return jsonResponse({ ok: true });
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
    `INSERT INTO push_subscriptions (id, family_id, member_id, endpoint, p256dh, auth, device_label, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(endpoint) DO UPDATE SET family_id = excluded.family_id, member_id = excluded.member_id, p256dh = excluded.p256dh, auth = excluded.auth, device_label = excluded.device_label`
  )
    .bind(crypto.randomUUID(), auth.family.id, auth.member.id, endpoint, p256dh, authKey, deviceLabel, new Date().toISOString())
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

  const pushRes = await sendWebPushToFamily(
    env.STUDIO_DB,
    auth.family.id,
    {
      title: `Clean Studio Test Alert (${auth.member.display_name || "Parent"})`,
      body: "Push notifications are active for your parent account! You'll be notified based on your alert settings.",
      tag: "clean-studio-test",
      url: "/?portal=alerts",
    },
    auth.member.id
  );

  let emailSent = false;
  const targetEmail = auth.member.alert_email || auth.member.email;
  if (env.RESEND_API_KEY && targetEmail) {
    emailSent = await sendOptionalAlertEmail(
      env,
      targetEmail,
      "Clean Studio Test Alert",
      `Hi ${auth.member.display_name || "Parent"},\n\nEmail alerts are working for your Clean Studio parent account!`
    );
  }

  return jsonResponse({
    ok: true,
    pushSent: pushRes.sent,
    pushAttempted: pushRes.attempted || 0,
    pushFailed: pushRes.failed || 0,
    pushError: pushRes.lastError || "",
    emailSent,
  });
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

        if (pathname === "/api/bug-report" && request.method === "POST") {
          return await handleSubmitBugReport(request, env);
        }
        if (pathname === "/api/studio/pair" && request.method === "POST") {
          return await handleStudioPair(request, env);
        }
        if (pathname === "/api/studio/unlink" && request.method === "POST") {
          return await handleStudioUnlink(request, env);
        }
        if (pathname === "/api/studio/policy" && request.method === "GET") {
          return await handleStudioPolicy(request, env);
        }
        if (pathname === "/api/family/bugs" && request.method === "GET") {
          return await handleListBugReports(request, env);
        }
        const bugMatch = pathname.match(/^\/api\/family\/bugs\/([^/]+)$/);
        if (bugMatch && request.method === "PUT") {
          return await handleUpdateBugReport(request, env, bugMatch[1]);
        }

        if (pathname === "/api/family/register" && request.method === "POST") {
          return await handleRegister(request, env);
        }
        if (pathname === "/api/family/login" && request.method === "POST") {
          return await handleLogin(request, env);
        }
        if (pathname === "/api/family/join" && request.method === "POST") {
          return await handleJoinWithInvite(request, env);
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
        if (pathname === "/api/family/member/preferences" && request.method === "PUT") {
          return await handleUpdateMemberPreferences(request, env);
        }
        if (pathname === "/api/family/invites" && request.method === "POST") {
          return await handleCreateCoParentInvite(request, env);
        }
        const memberMatch = pathname.match(/^\/api\/family\/members\/([^/]+)$/);
        if (memberMatch && request.method === "DELETE") {
          return await handleRemoveCoParent(request, env, memberMatch[1]);
        }
        if (pathname === "/api/family/account" && request.method === "DELETE") {
          return await handleDeleteFamilyAccount(request, env);
        }
        if (pathname === "/api/family/children" && request.method === "POST") {
          return await handleCreateChild(request, env);
        }

        if (pathname === "/api/family/children/all/notifications" && request.method === "PUT") {
          return await handleUpdateAllChildrenNotifications(request, env);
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
