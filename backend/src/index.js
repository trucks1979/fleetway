import { ADMIN_HTML, ADMIN_JS, ADMIN_CSS, SETPW_HTML, SETPW_JS } from "./ui.js";

/* Sessions: "k" tokens last 7 days (Keep me signed in). "s" tokens end after IDLE without use, or HARD in total. */
const KEEP_MS = 7 * 86400000, IDLE_MS = 35 * 60000, STAFF_IDLE_MS = 2 * 3600000, HARD_MS = 12 * 3600000;
const INVITE_DAYS = 7, PBKDF2_ITER = 100000, MAX_FILE = 10 * 1024 * 1024;
const EXT = /\.(pdf|docx?|xlsx?|csv|txt|png|jpe?g|zip)$/i;
const enc = new TextEncoder();
const now = () => Date.now();

const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const unhex = (h) => new Uint8Array(h.match(/../g).map((x) => parseInt(x, 16)));
const rnd = (n = 32) => hex(crypto.getRandomValues(new Uint8Array(n)));
const sha = async (s) => hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));
function same(a, b) { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }
async function hashPw(pw, saltHex) {
  const key = await crypto.subtle.importKey("raw", enc.encode(pw), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: unhex(saltHex), iterations: PBKDF2_ITER }, key, 256));
}

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const bad = (m, s = 400) => { throw new HttpError(s, m); };

function allowed(env) { return (env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean); }
const staffPath = (req) => /^\/api\/(admin|setup)(\/|$)/.test(new URL(req.url).pathname);
function headers(req, env, extra = {}) {
  const h = new Headers({
    "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer",
    "Strict-Transport-Security": "max-age=31536000; includeSubDomains", ...extra,
  });
  const o = req.headers.get("Origin");
  if (o && allowed(env).includes(o) && !staffPath(req)) {
    h.set("Access-Control-Allow-Origin", o); h.set("Access-Control-Allow-Credentials", "true"); h.append("Vary", "Origin");
    h.set("Access-Control-Allow-Headers", "Content-Type,X-FP,X-Filename,X-File-Id"); h.set("Access-Control-Max-Age", "7200"); h.set("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
  }
  return h;
}
const json = (req, env, data, status = 200, extra = {}) => { const h = headers(req, env, { "Content-Type": "application/json", ...extra }); return new Response(JSON.stringify(data), { status, headers: h }); };
function page(req, env, body, type, csp) {
  return new Response(body, { headers: headers(req, env, { "Content-Type": type, "Content-Security-Policy": csp || "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; form-action 'none'; base-uri 'none'; frame-ancestors 'none'" }) });
}

const ip = (req) => req.headers.get("CF-Connecting-IP") || "";
async function log(env, req, actor, action, target = "", detail = "") {
  await env.DB.prepare("INSERT INTO audit_log(ts,actor,action,target,detail,ip) VALUES(?,?,?,?,?,?)").bind(now(), actor || "", action, String(target), String(detail).slice(0, 500), ip(req)).run();
}

function cookie(name, req) { const c = req.headers.get("Cookie") || ""; const m = c.split(/;\s*/).find((x) => x.startsWith(name + "=")); return m ? m.slice(name.length + 1) : ""; }
const sessCookie = (v, maxAge) => `fp_session=${v}; HttpOnly; Secure; SameSite=Lax; Path=/${maxAge === undefined ? "" : `; Max-Age=${maxAge}`}`;

async function auth(req, env) {
  const t = cookie("fp_session", req); if (!t) return null;
  const r = await env.DB.prepare("SELECT u.id,u.email,u.name,u.company,u.role,u.active,s.expires,s.created_at started,s.token_hash FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=?").bind(await sha(t)).first();
  if (!r || r.expires < now() || !r.active) return null;
  if (t[0] === "s") {
    const until = Math.min(now() + (r.role === "member" ? IDLE_MS : STAFF_IDLE_MS), r.started + HARD_MS);
    if (until - r.expires > 60000) await env.DB.prepare("UPDATE sessions SET expires=? WHERE token_hash=?").bind(until, r.token_hash).run();
  }
  return r;
}
function needStaff(u, roles) { if (!u) bad("Sign in required", 401); if (!roles.includes(u.role)) bad("Not allowed", 403); }
function csrf(req, env) {
  const from = req.headers.get("Origin");
  if (from && staffPath(req) && from !== new URL(req.url).origin) bad("Not allowed from this address", 403);
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return;
  if (req.headers.get("X-FP") !== "1") bad("Missing request header", 403);
  const o = req.headers.get("Origin");
  if (o && !allowed(env).includes(o) && o !== new URL(req.url).origin) bad("Origin not allowed", 403);
}
async function body(req, max = 600000) {
  const t = await req.text(); if (t.length > max) bad("Request too large", 413);
  try { return JSON.parse(t || "{}"); } catch { bad("Invalid JSON"); }
}
const decode = (s) => { try { return decodeURIComponent(s || ""); } catch { bad("Bad file name"); } };
const emailOk = (e) => typeof e === "string" && e.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
const pwOk = (p) => typeof p === "string" && p.length >= 12 && p.length <= 200;
const cleanText = (s, n) => String(s == null ? "" : s).replace(/[\u0000-\u0008\u000b-\u001f]/g, "").slice(0, n); /* keeps line breaks */
const clean = (s, n = 100) => String(s == null ? "" : s).replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, n);
const pub = (u) => ({ id: u.id, email: u.email, name: u.name, company: u.company, role: u.role, active: !!u.active, createdAt: u.created_at, lastLogin: u.last_login });

async function throttle(env, key, max = 8) {
  const since = now() - 15 * 60000;
  const r = await env.DB.prepare("SELECT COUNT(*) c FROM login_attempts WHERE key=? AND ts>?").bind(key, since).first();
  if (r.c >= max) bad("Too many attempts. Try again in 15 minutes.", 429);
}
const fail = (env, key) => env.DB.prepare("INSERT INTO login_attempts(key,ts) VALUES(?,?)").bind(key, now()).run();

async function makeInvite(env, userId, kind) {
  const tok = rnd(24);
  await env.DB.prepare("DELETE FROM invites WHERE user_id=?").bind(userId).run();
  await env.DB.prepare("INSERT INTO invites(token_hash,user_id,expires,kind) VALUES(?,?,?,?)").bind(await sha(tok), userId, now() + INVITE_DAYS * 86400000, kind).run();
  return tok;
}
async function sendMail(env, to, subject, text) {
  if (!env.RESEND_API_KEY) return false;
  try {
    const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: "Bearer " + env.RESEND_API_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject, text }) });
    return r.ok;
  } catch { return false; }
}

/* ---------- handlers ---------- */
const H = {};

H["POST /api/setup"] = async ({ req, env }) => {
  const n = await env.DB.prepare("SELECT COUNT(*) c FROM users").first();
  if (n.c > 0) bad("Setup is already complete", 403);
  const b = await body(req);
  if (!env.SETUP_TOKEN || !same(String(b.token || ""), env.SETUP_TOKEN)) bad("Invalid setup token", 403);
  if (!emailOk(b.email) || !pwOk(b.password)) bad("Enter a valid email and a password of at least 12 characters");
  const salt = rnd(16);
  await env.DB.prepare("INSERT INTO users(email,name,company,role,pw_hash,pw_salt,created_at) VALUES(?,?,?,?,?,?,?)").bind(b.email.toLowerCase(), clean(b.name) || "Administrator", "Fleetpride", "admin", await hashPw(b.password, salt), salt, now()).run();
  await log(env, req, b.email, "setup.admin_created", b.email);
  return { ok: true };
};

H["POST /api/login"] = async ({ req, env }) => {
  const b = await body(req, 2000);
  const email = clean(b.email, 120).toLowerCase(), key = email + "|" + ip(req);
  await throttle(env, key); await throttle(env, "ip|" + ip(req), 20); await throttle(env, "email|" + email, 30);
  const u = await env.DB.prepare("SELECT * FROM users WHERE email=?").bind(email).first();
  let ok = false;
  if (u && u.pw_hash && u.active && typeof b.password === "string") ok = same(await hashPw(b.password, u.pw_salt), u.pw_hash);
  else await hashPw(String(b.password || ""), rnd(16)); /* keep timing similar */
  if (!ok) { await fail(env, key); await fail(env, "ip|" + ip(req)); await fail(env, "email|" + email); await log(env, req, email, "login.failed"); bad("Email or password not recognised", 401); }
  const o = req.headers.get("Origin");
  if (u.role !== "member" && o && o !== new URL(req.url).origin) bad(`Staff accounts sign in at ${new URL(req.url).origin}/admin`, 403);
  const keep = b.keep === true && u.role === "member", tok = (keep ? "k" : "s") + rnd(32);
  await env.DB.prepare("INSERT INTO sessions(token_hash,user_id,expires,created_at,ip) VALUES(?,?,?,?,?)").bind(await sha(tok), u.id, now() + (keep ? KEEP_MS : u.role === "member" ? IDLE_MS : STAFF_IDLE_MS), now(), ip(req)).run();
  await env.DB.prepare("UPDATE users SET last_login=? WHERE id=?").bind(now(), u.id).run();
  await env.DB.prepare("DELETE FROM sessions WHERE expires<?").bind(now()).run();
  await env.DB.prepare("DELETE FROM login_attempts WHERE ts<?").bind(now() - 86400000).run();
  await log(env, req, email, "login.ok");
  return { user: pub(u), _cookie: sessCookie(tok, keep ? KEEP_MS / 1000 : undefined) };
};

H["POST /api/logout"] = async ({ req, env }) => {
  const t = cookie("fp_session", req); if (t) await env.DB.prepare("DELETE FROM sessions WHERE token_hash=?").bind(await sha(t)).run();
  return { ok: true, _cookie: sessCookie("", 0) };
};
H["GET /api/me"] = async ({ user }) => { if (!user) bad("Not signed in", 401); return { user: pub(user) }; };

H["POST /api/set-password"] = async ({ req, env }) => {
  const b = await body(req, 2000);
  if (!pwOk(b.password)) bad("Password must be at least 12 characters");
  const inv = await env.DB.prepare("SELECT * FROM invites WHERE token_hash=?").bind(await sha(String(b.token || ""))).first();
  if (!inv || inv.expires < now()) bad("This link has expired. Ask Fleetpride for a new one.", 410);
  const salt = rnd(16);
  await env.DB.prepare("UPDATE users SET pw_hash=?,pw_salt=? WHERE id=?").bind(await hashPw(b.password, salt), salt, inv.user_id).run();
  await env.DB.prepare("DELETE FROM invites WHERE user_id=?").bind(inv.user_id).run();
  await env.DB.prepare("DELETE FROM sessions WHERE user_id=?").bind(inv.user_id).run();
  const u = await env.DB.prepare("SELECT email FROM users WHERE id=?").bind(inv.user_id).first();
  await log(env, req, u.email, "password.set", u.email, inv.kind);
  return { ok: true };
};

H["POST /api/password"] = async ({ req, env, user }) => {
  needStaff(user, ["member", "auditor", "admin"]);
  const b = await body(req, 2000);
  if (!pwOk(b.password)) bad("Password must be at least 12 characters");
  const u = await env.DB.prepare("SELECT * FROM users WHERE id=?").bind(user.id).first();
  if (!same(await hashPw(String(b.current || ""), u.pw_salt), u.pw_hash)) bad("Current password is wrong", 403);
  const salt = rnd(16);
  await env.DB.prepare("UPDATE users SET pw_hash=?,pw_salt=? WHERE id=?").bind(await hashPw(b.password, salt), salt, user.id).run();
  await env.DB.prepare("DELETE FROM sessions WHERE user_id=? AND token_hash<>?").bind(user.id, user.token_hash).run();
  await log(env, req, user.email, "password.changed");
  return { ok: true };
};

/* admin: users */
H["GET /api/admin/users"] = async ({ env, user }) => {
  needStaff(user, ["admin"]);
  const r = await env.DB.prepare("SELECT u.*,(SELECT status FROM assessments a WHERE a.user_id=u.id) astatus FROM users u ORDER BY u.created_at DESC LIMIT 1000").all();
  return { users: r.results.map((u) => ({ ...pub(u), hasPassword: !!u.pw_hash, assessment: u.astatus || null })) };
};
H["POST /api/admin/users"] = async ({ req, env, user }) => {
  needStaff(user, ["admin"]);
  const b = await body(req, 4000), email = clean(b.email, 120).toLowerCase();
  if (!emailOk(email)) bad("Enter a valid email address");
  const role = ["member", "auditor", "admin"].includes(b.role) ? b.role : "member";
  const name = clean(b.name); if (!name) bad("Enter a name");
  try {
    await env.DB.prepare("INSERT INTO users(email,name,company,role,created_at) VALUES(?,?,?,?,?)").bind(email, name, clean(b.company), role, now()).run();
  } catch { bad("An account with that email already exists", 409); }
  const u = await env.DB.prepare("SELECT * FROM users WHERE email=?").bind(email).first();
  const tok = await makeInvite(env, u.id, "invite");
  const link = `${new URL(req.url).origin}/set-password?t=${tok}`;
  const sent = b.sendEmail === false ? false : await sendMail(env, email, "Your Fleetpride account", `Hello ${name},\n\nAn account has been created for you on the Fleetpride members site.\nChoose your password here (link valid for ${INVITE_DAYS} days):\n${link}\n\nFleetpride\nhello@fleetpride.co.uk`);
  await log(env, req, user.email, "user.created", email, role);
  return { user: pub(u), inviteLink: link, emailed: sent };
};
H["PATCH /api/admin/users/:id"] = async ({ req, env, user, p }) => {
  needStaff(user, ["admin"]);
  const id = +p.id, b = await body(req, 4000);
  const u = await env.DB.prepare("SELECT * FROM users WHERE id=?").bind(id).first(); if (!u) bad("No such user", 404);
  if (id === user.id && (b.active === false || (b.role && b.role !== "admin"))) bad("You cannot disable or demote your own account", 400);
  const f = [], v = [];
  if (b.name !== undefined) { f.push("name=?"); v.push(clean(b.name)); }
  if (b.company !== undefined) { f.push("company=?"); v.push(clean(b.company)); }
  if (b.role !== undefined) { if (!["member", "auditor", "admin"].includes(b.role)) bad("Bad role"); f.push("role=?"); v.push(b.role); }
  if (b.active !== undefined) { f.push("active=?"); v.push(b.active ? 1 : 0); }
  if (!f.length) bad("Nothing to change");
  await env.DB.prepare(`UPDATE users SET ${f.join(",")} WHERE id=?`).bind(...v, id).run();
  if (b.active === false || b.role !== undefined) await env.DB.prepare("DELETE FROM sessions WHERE user_id=?").bind(id).run();
  await log(env, req, user.email, "user.updated", u.email, JSON.stringify(b));
  return { ok: true };
};
H["POST /api/admin/users/:id/reset"] = async ({ req, env, user, p }) => {
  needStaff(user, ["admin"]);
  const u = await env.DB.prepare("SELECT * FROM users WHERE id=?").bind(+p.id).first(); if (!u) bad("No such user", 404);
  const tok = await makeInvite(env, u.id, "reset");
  await env.DB.prepare("DELETE FROM sessions WHERE user_id=?").bind(u.id).run();
  const link = `${new URL(req.url).origin}/set-password?t=${tok}`;
  const sent = await sendMail(env, u.email, "Reset your Fleetpride password", `Hello ${u.name},\n\nChoose a new password here (link valid for ${INVITE_DAYS} days):\n${link}\n\nIf you did not expect this, contact hello@fleetpride.co.uk.`);
  await log(env, req, user.email, "user.reset", u.email);
  return { inviteLink: link, emailed: sent };
};
H["DELETE /api/admin/users/:id"] = async ({ req, env, user, p }) => {
  needStaff(user, ["admin"]);
  const id = +p.id; if (id === user.id) bad("You cannot delete your own account");
  const u = await env.DB.prepare("SELECT * FROM users WHERE id=?").bind(id).first(); if (!u) bad("No such user", 404);
  for (const prefix of [`${id}/`, `m/${id}/`]) {
    let page;
    do { page = await env.EVIDENCE.list({ prefix }); if (page.objects.length) await env.EVIDENCE.delete(page.objects.map((x) => x.key)); } while (page.truncated);
  }
  await env.DB.prepare("DELETE FROM users WHERE id=?").bind(id).run();
  await log(env, req, user.email, "user.deleted", u.email);
  return { ok: true };
};
H["GET /api/admin/log"] = async ({ env, user, url }) => {
  needStaff(user, ["admin"]);
  const lim = Math.min(+url.searchParams.get("limit") || 200, 1000);
  const r = await env.DB.prepare("SELECT * FROM audit_log ORDER BY id DESC LIMIT ?").bind(lim).all();
  return { log: r.results };
};

/* settings: the audit assessment is Open or Closed */
async function assessmentOpen(env) { const r = await env.DB.prepare("SELECT value FROM settings WHERE key='assessment_open'").first(); return !!r && r.value === "1"; }
async function needOpen(env) { if (!(await assessmentOpen(env))) bad("Assessment Not Yet Ready", 403); }
H["GET /api/public/settings"] = async ({ env }) => ({ assessmentOpen: await assessmentOpen(env), label: (await assessmentOpen(env)) ? "Assessment Now Open" : "Assessment Not Yet Ready" });
H["GET /api/admin/settings"] = async ({ env, user }) => { needStaff(user, ["admin", "auditor"]); return { assessmentOpen: await assessmentOpen(env) }; };
H["PUT /api/admin/settings"] = async ({ req, env, user }) => {
  needStaff(user, ["admin"]);
  const b = await body(req, 500); if (typeof b.assessmentOpen !== "boolean") bad("assessmentOpen must be true or false");
  await env.DB.prepare("INSERT INTO settings(key,value) VALUES('assessment_open',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(b.assessmentOpen ? "1" : "0").run();
  await log(env, req, user.email, b.assessmentOpen ? "assessment.opened" : "assessment.closed");
  return { assessmentOpen: b.assessmentOpen };
};

/* assessments */
const A_MAX = 450000;
function cleanAnswers(a) {
  const out = {}; if (!a || typeof a !== "object") return out;
  for (const k of Object.keys(a).slice(0, 200)) {
    if (!/^[A-Z]{1,2}\d{1,2}\.\d{1,2}$/.test(k)) continue;
    const x = a[k] || {};
    out[k] = { t: cleanText(x.t, 4000), ok: !!x.ok };
  }
  return out;
}
async function loadAssessment(env, uid) {
  const a = await env.DB.prepare("SELECT * FROM assessments WHERE user_id=?").bind(uid).first();
  const rv = await env.DB.prepare("SELECT clause,rating,comment,reviewer,ts FROM reviews WHERE user_id=?").bind(uid).all();
  const fl = await env.DB.prepare("SELECT id,clause,name,type,size FROM files WHERE user_id=?").bind(uid).all();
  const ans = a ? JSON.parse(a.answers) : {};
  const out = {};
  for (const k of Object.keys(ans)) out[k] = { ...ans[k], f: [], r: "", c: "", by: "", at: 0 };
  for (const f of fl.results) { (out[f.clause] = out[f.clause] || { t: "", ok: false, f: [], r: "", c: "", by: "", at: 0 }).f.push({ id: f.id, name: f.name, type: f.type, size: f.size }); }
  for (const r of rv.results) { const o = (out[r.clause] = out[r.clause] || { t: "", ok: false, f: [], r: "", c: "", by: "", at: 0 }); o.r = r.rating || ""; o.c = r.comment; o.by = r.reviewer || ""; o.at = r.ts; }
  return { v: 1, level: a ? a.level : "fleetpride", d: a ? JSON.parse(a.details) : {}, status: a ? a.status : "draft", savedAt: a ? a.updated_at : null, submittedAt: a && a.submitted_at, auditedAt: a && a.audited_at, a: out };
}
H["GET /api/assessment"] = async ({ env, user }) => { needStaff(user, ["member", "admin", "auditor"]); return await loadAssessment(env, user.id); };
H["PUT /api/assessment"] = async ({ req, env, user }) => {
  needStaff(user, ["member"]); await needOpen(env);
  const b = await body(req, A_MAX);
  const cur = await env.DB.prepare("SELECT status FROM assessments WHERE user_id=?").bind(user.id).first();
  if (cur && cur.status !== "draft") bad("This assessment has been submitted and is locked", 409);
  const level = b.level === "plus" ? "plus" : "fleetpride";
  const d = {}; for (const k of ["company", "depot", "person", "date"]) d[k] = clean(b.d && b.d[k], 120);
  await env.DB.prepare("INSERT INTO assessments(user_id,level,details,answers,status,updated_at) VALUES(?,?,?,?, 'draft',?) ON CONFLICT(user_id) DO UPDATE SET level=excluded.level,details=excluded.details,answers=excluded.answers,updated_at=excluded.updated_at")
    .bind(user.id, level, JSON.stringify(d), JSON.stringify(cleanAnswers(b.a)), now()).run();
  return { ok: true, savedAt: now() };
};
H["POST /api/assessment/submit"] = async ({ req, env, user }) => {
  needStaff(user, ["member"]); await needOpen(env);
  const a = await env.DB.prepare("SELECT * FROM assessments WHERE user_id=?").bind(user.id).first();
  if (!a) bad("Save your answers first");
  if (a.status !== "draft") bad("Already submitted", 409);
  const ans = JSON.parse(a.answers), n = Object.values(ans).filter((x) => x.ok && x.t.trim()).length;
  if (n < (a.level === "plus" ? 164 : 140)) bad(`Only ${n} sub-clauses are confirmed. Answer and tick every one first.`);
  await env.DB.prepare("UPDATE assessments SET status='submitted',submitted_at=?,updated_at=? WHERE user_id=?").bind(now(), now(), user.id).run();
  await log(env, req, user.email, "assessment.submitted", user.email);
  return { ok: true };
};
H["PUT /api/files/:clause"] = async ({ req, env, user, p }) => {
  needStaff(user, ["member"]); await needOpen(env);
  if (!/^[A-Z]{1,2}\d{1,2}\.\d{1,2}$/.test(p.clause)) bad("Bad clause");
  const a = await env.DB.prepare("SELECT status FROM assessments WHERE user_id=?").bind(user.id).first();
  if (a && a.status !== "draft") bad("Assessment is locked", 409);
  const name = clean(decode(req.headers.get("X-Filename")), 120).replace(/[\\/]/g, "_");
  if (!name || !EXT.test(name)) bad("That file type is not allowed");
  const len = +req.headers.get("Content-Length") || 0; if (len > MAX_FILE) bad("File is over 10 MB", 413);
  const cnt = await env.DB.prepare("SELECT COUNT(*) c FROM files WHERE user_id=?").bind(user.id).first();
  if (cnt.c >= 300) bad("File limit reached", 409);
  const buf = await req.arrayBuffer(); if (buf.byteLength > MAX_FILE || !buf.byteLength) bad("File is empty or over 10 MB", 413);
  const want = req.headers.get("X-File-Id") || "", id = /^f[a-z0-9]{10,30}$/.test(want) ? want : rnd(12), type = clean(req.headers.get("Content-Type") || "application/octet-stream", 80);
  if (await env.DB.prepare("SELECT 1 FROM files WHERE id=?").bind(id).first()) bad("That file is already stored", 409);
  await env.EVIDENCE.put(`${user.id}/${id}`, buf, { httpMetadata: { contentType: type } });
  await env.DB.prepare("INSERT INTO files(id,user_id,clause,name,type,size,ts) VALUES(?,?,?,?,?,?,?)").bind(id, user.id, p.clause, name, type, buf.byteLength, now()).run();
  return { file: { id, name, type, size: buf.byteLength } };
};
async function fileRow(env, user, id) {
  const f = await env.DB.prepare("SELECT * FROM files WHERE id=?").bind(id).first(); if (!f) bad("Not found", 404);
  if (f.user_id !== user.id && !["admin", "auditor"].includes(user.role)) bad("Not found", 404);
  return f;
}
H["GET /api/files/:id"] = async ({ req, env, user, p }) => {
  needStaff(user, ["member", "admin", "auditor"]);
  const f = await fileRow(env, user, p.id), o = await env.EVIDENCE.get(`${f.user_id}/${f.id}`); if (!o) bad("Not found", 404);
  return new Response(o.body, { headers: headers(req, env, { "Content-Type": "application/octet-stream", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`, "Content-Security-Policy": "sandbox" }) });
};
H["DELETE /api/files/:id"] = async ({ req, env, user, p }) => {
  needStaff(user, ["member"]);
  const f = await fileRow(env, user, p.id), a = await env.DB.prepare("SELECT status FROM assessments WHERE user_id=?").bind(user.id).first();
  if (a && a.status !== "draft") bad("Assessment is locked", 409);
  await env.EVIDENCE.delete(`${f.user_id}/${f.id}`); await env.DB.prepare("DELETE FROM files WHERE id=?").bind(f.id).run();
  return { ok: true };
};

/* staff: assessments */
H["GET /api/admin/assessments"] = async ({ env, user }) => {
  needStaff(user, ["admin", "auditor"]);
  const r = await env.DB.prepare("SELECT a.user_id,a.level,a.status,a.submitted_at,a.audited_at,a.updated_at,u.email,u.name,u.company,(SELECT COUNT(*) FROM reviews r WHERE r.user_id=a.user_id AND r.rating IS NOT NULL) rated FROM assessments a JOIN users u ON u.id=a.user_id ORDER BY a.updated_at DESC").all();
  return { assessments: r.results };
};
H["GET /api/admin/assessments/:uid"] = async ({ env, user, p }) => {
  needStaff(user, ["admin", "auditor"]);
  const u = await env.DB.prepare("SELECT id,email,name,company FROM users WHERE id=?").bind(+p.uid).first(); if (!u) bad("No such user", 404);
  return { user: u, assessment: await loadAssessment(env, u.id) };
};
H["PUT /api/admin/assessments/:uid/review"] = async ({ req, env, user, p }) => {
  needStaff(user, ["admin", "auditor"]);
  const b = await body(req, 8000), uid = +p.uid;
  if (!/^[A-Z]{1,2}\d{1,2}\.\d{1,2}$/.test(String(b.clause))) bad("Bad clause");
  const rating = b.rating === "" || b.rating == null ? null : b.rating;
  if (rating !== null && !["c", "o", "m", "x"].includes(rating)) bad("Bad rating");
  const a = await env.DB.prepare("SELECT status FROM assessments WHERE user_id=?").bind(uid).first();
  if (!a || a.status === "draft") bad("The member has not submitted this assessment", 409);
  await env.DB.prepare("INSERT INTO reviews(user_id,clause,rating,comment,reviewer,ts) VALUES(?,?,?,?,?,?) ON CONFLICT(user_id,clause) DO UPDATE SET rating=excluded.rating,comment=excluded.comment,reviewer=excluded.reviewer,ts=excluded.ts")
    .bind(uid, b.clause, rating, cleanText(b.comment, 2000), user.name, now()).run();
  await log(env, req, user.email, "review.saved", `${uid}:${b.clause}`, rating || "");
  return { ok: true };
};
H["POST /api/admin/assessments/:uid/complete"] = async ({ req, env, user, p }) => {
  needStaff(user, ["admin", "auditor"]);
  const uid = +p.uid, a = await env.DB.prepare("SELECT answers,level,status FROM assessments WHERE user_id=?").bind(uid).first();
  if (!a || a.status !== "submitted") bad("Not awaiting audit", 409);
  const n = Object.keys(JSON.parse(a.answers)).length, r = await env.DB.prepare("SELECT COUNT(*) c FROM reviews WHERE user_id=? AND rating IS NOT NULL").bind(uid).first();
  const need = a.level === "plus" ? 164 : 140;
  if (r.c < need) bad(`${need - r.c} sub-clauses still need a finding`, 409);
  await env.DB.prepare("UPDATE assessments SET status='audited',audited_at=?,updated_at=? WHERE user_id=?").bind(now(), now(), uid).run();
  await log(env, req, user.email, "assessment.audited", String(uid));
  return { ok: true };
};
H["POST /api/admin/assessments/:uid/return"] = async ({ req, env, user, p }) => {
  needStaff(user, ["admin", "auditor"]);
  await env.DB.prepare("UPDATE assessments SET status='draft',updated_at=? WHERE user_id=?").bind(now(), +p.uid).run();
  await log(env, req, user.email, "assessment.returned", p.uid);
  return { ok: true };
};

/* ---------- member records ----------
   Each fleet or driver page keeps its list under one name (such as fm_pmi). The value is the page's own text,
   stored in parts because a database row has a size limit. Everything is filtered by the signed-in member's id. */
const PART = 400000, REC_MAX = 4000000, REC_TOTAL = 12000000, REC_KEYS = 250;
const recKey = (k) => { if (!/^fm_[A-Za-z0-9_.@+-]{1,130}$/.test(k)) bad("Bad record name"); return k; };
H["GET /api/member/state"] = async ({ env, user }) => {
  needStaff(user, ["member"]);
  const [meta, parts] = await env.DB.batch([
    env.DB.prepare("SELECT name,rev FROM member_records WHERE user_id=?").bind(user.id),
    env.DB.prepare("SELECT name,value FROM member_record_parts WHERE user_id=? ORDER BY name,part").bind(user.id),
  ]);
  const records = {};
  for (const m of meta.results) records[m.name] = [m.rev, null];
  for (const x of parts.results) if (records[x.name]) records[x.name][1] = (records[x.name][1] || "") + x.value;
  return { user: pub(user), records, assessment: await loadAssessment(env, user.id), assessmentOpen: await assessmentOpen(env) };
};
H["PUT /api/member/records/:name"] = async ({ req, env, user, p }) => {
  needStaff(user, ["member"]);
  const name = recKey(p.name), b = await body(req, REC_MAX * 2), base = Number.isInteger(b.rev) ? b.rev : 0;
  if (b.value !== null && typeof b.value !== "string") bad("Bad value");
  const value = b.value, size = value === null ? 0 : value.length;
  if (size > REC_MAX) bad("This list is too large to save", 413);
  const use = await env.DB.prepare("SELECT COUNT(*) n,COALESCE(SUM(size),0) s FROM member_records WHERE user_id=? AND name<>?").bind(user.id, name).first();
  if (use.n >= REC_KEYS || use.s + size > REC_TOTAL) bad("Your record storage is full", 413);
  /* The write only happens if nobody else has saved this list since it was read. */
  const tok = rnd(8), mine = "EXISTS(SELECT 1 FROM member_records WHERE user_id=?1 AND name=?2 AND tok=?3)";
  const q = [
    env.DB.prepare("INSERT INTO member_records(user_id,name,rev,size,tok,ts) SELECT ?1,?2,?4+1,?5,?3,?6 WHERE ?4=0 OR EXISTS(SELECT 1 FROM member_records WHERE user_id=?1 AND name=?2) ON CONFLICT(user_id,name) DO UPDATE SET rev=rev+1,size=excluded.size,tok=excluded.tok,ts=excluded.ts WHERE rev=?4").bind(user.id, name, tok, base, size, now()),
    env.DB.prepare("DELETE FROM member_record_parts WHERE user_id=?1 AND name=?2 AND " + mine).bind(user.id, name, tok),
  ];
  for (let i = 0; value !== null && i * PART < Math.max(size, 1); i++)
    q.push(env.DB.prepare("INSERT INTO member_record_parts(user_id,name,part,value) SELECT ?1,?2,?4,?5 WHERE " + mine).bind(user.id, name, tok, i, value.slice(i * PART, (i + 1) * PART)));
  const done = await env.DB.batch(q);
  if (!done[0].meta.changes) bad("These records were changed in another tab or on another device", 409);
  return { rev: base + 1 };
};

/* ---------- member files ----------
   The file goes to private storage first, then its details are recorded, which is what makes it appear. */
const MFILE_MAX = 64 * 1024 * 1024, MFILE_TOTAL = 500 * 1024 * 1024, MFILE_COUNT = 1000;
const fileRef = (user, p) => {
  if (!/^fm_[a-z0-9_]{1,30}$/.test(p.store) || !/^[A-Za-z0-9_.:-]{1,100}$/.test(p.id || "x")) bad("Bad file name");
  return `m/${user.id}/${p.store}/${p.id}`;
};
async function fileRoom(env, user, p, size) {
  const u = await env.DB.prepare("SELECT COUNT(*) n,COALESCE(SUM(size),0) s FROM member_files WHERE user_id=? AND NOT(store=? AND id=?)").bind(user.id, p.store, p.id).first();
  if (u.n >= MFILE_COUNT || u.s + size > MFILE_TOTAL) bad("Your file storage is full", 413);
}
H["PUT /api/member/files/:store/:id/data"] = async ({ req, env, user, p }) => {
  needStaff(user, ["member"]);
  const key = fileRef(user, p), len = +req.headers.get("Content-Length");
  if (!(len > 0)) bad("File is empty", 411);
  if (len > MFILE_MAX) bad("File is too large", 413);
  await fileRoom(env, user, p, len);
  await env.EVIDENCE.put(key, req.body, { httpMetadata: { contentType: "application/octet-stream" } });
  return { ok: true };
};
H["PUT /api/member/files/:store/:id"] = async ({ req, env, user, p }) => {
  needStaff(user, ["member"]);
  const key = fileRef(user, p), meta = await req.text();
  if (meta.length > 400000) bad("File details are too large", 413);
  try { JSON.parse(meta); } catch { bad("Invalid JSON"); }
  const o = await env.EVIDENCE.head(key);
  await fileRoom(env, user, p, o ? o.size : 0);
  await env.DB.prepare("INSERT INTO member_files(user_id,store,id,meta,size,ts) VALUES(?,?,?,?,?,?) ON CONFLICT(user_id,store,id) DO UPDATE SET meta=excluded.meta,size=excluded.size,ts=excluded.ts").bind(user.id, p.store, p.id, meta, o ? o.size : 0, now()).run();
  return { ok: true };
};
H["GET /api/member/files/:store"] = async ({ env, user, p }) => {
  needStaff(user, ["member"]); fileRef(user, { store: p.store, id: "x" });
  const r = await env.DB.prepare("SELECT id,meta FROM member_files WHERE user_id=? AND store=? ORDER BY id").bind(user.id, p.store).all();
  return { files: r.results.map((f) => ({ id: f.id, meta: JSON.parse(f.meta) })) };
};
H["GET /api/member/files/:store/:id/data"] = async ({ req, env, user, p }) => {
  needStaff(user, ["member"]);
  const o = await env.EVIDENCE.get(fileRef(user, p)); if (!o) bad("Not found", 404);
  return new Response(o.body, { headers: headers(req, env, { "Content-Type": "application/octet-stream", "Content-Disposition": "attachment", "Content-Security-Policy": "sandbox" }) });
};
H["DELETE /api/member/files/:store/:id"] = async ({ env, user, p }) => {
  needStaff(user, ["member"]);
  const key = fileRef(user, p);
  await env.DB.prepare("DELETE FROM member_files WHERE user_id=? AND store=? AND id=?").bind(user.id, p.store, p.id).run();
  await env.EVIDENCE.delete(key);
  return { ok: true };
};

/* ---------- router ---------- */
function match(method, path) {
  for (const key of Object.keys(H)) {
    const [m, pat] = key.split(" "); if (m !== method) continue;
    const a = pat.split("/"), b = path.split("/"); if (a.length !== b.length) continue;
    const p = {}; let ok = true;
    for (let i = 0; i < a.length; i++) { if (a[i][0] === ":") p[a[i].slice(1)] = decode(b[i]); else if (a[i] !== b[i]) { ok = false; break; } }
    if (ok) return [H[key], p];
  }
  return null;
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url), path = url.pathname.replace(/\/+$/, "") || "/";
    try {
      if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: headers(req, env) });
      if (req.method === "GET") {
        if (path === "/admin" || path === "/") return page(req, env, ADMIN_HTML, "text/html; charset=utf-8");
        if (path === "/admin.js") return page(req, env, ADMIN_JS, "text/javascript; charset=utf-8");
        if (path === "/admin.css") return page(req, env, ADMIN_CSS, "text/css; charset=utf-8");
        if (path === "/set-password") return page(req, env, SETPW_HTML, "text/html; charset=utf-8");
        if (path === "/set-password.js") return page(req, env, SETPW_JS, "text/javascript; charset=utf-8");
        if (path === "/robots.txt") return new Response("User-agent: *\nDisallow: /\n", { headers: headers(req, env, { "Content-Type": "text/plain" }) });
      }
      if (!path.startsWith("/api/")) return new Response("Not found", { status: 404, headers: headers(req, env) });
      csrf(req, env);
      const m = match(req.method, path); if (!m) bad("Not found", 404);
      const user = await auth(req, env);
      const out = await m[0]({ req, env, user, url, p: m[1] });
      if (out instanceof Response) return out;
      const c = out._cookie; if (c) delete out._cookie;
      return json(req, env, out, 200, c ? { "Set-Cookie": c } : {});
    } catch (e) {
      if (e instanceof HttpError) return json(req, env, { error: e.message }, e.status);
      console.error(e && e.stack || e);
      return json(req, env, { error: "Something went wrong" }, 500);
    }
  },
};
