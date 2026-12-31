/**
 * Wisla (وصلة) API — Cloudflare Workers + D1
 * نفس مسارات نسخة Node: حساب/دخول، بروفايل، اكتشاف، متابعة، محادثة، بلاغات، حظر، حذف حساب.
 */
const enc = new TextEncoder();
const dec = new TextDecoder();

const MAX_JSON = 256 * 1024;
const MAX_IMAGE = 900 * 1024;      // D1 row limit — images only, no video yet
const MAX_INTERESTS = 8;
const TOKEN_TTL = 60 * 60 * 24 * 30;

class HttpError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
const fail = (s, c, m) => { throw new HttpError(s, c, m); };
const nowIso = () => new Date().toISOString();
const uid = () => crypto.randomUUID();

const json = (obj, status = 200) => new Response(JSON.stringify(obj), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
});

/* ------------------------------------------------------------------ crypto */
function b64url(buf) {
  let s = '';
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64urlToBytes(str) {
  const s = atob(str.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
async function hmacKey(secret) {
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}
async function issueToken(secret, userId) {
  const payload = b64url(enc.encode(JSON.stringify({ uid: userId, exp: Math.floor(Date.now() / 1000) + TOKEN_TTL })));
  const key = await hmacKey(secret);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(payload));
  return payload + '.' + b64url(sig);
}
async function verifyToken(secret, token) {
  if (!token || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  const key = await hmacKey(secret);
  const ok = await crypto.subtle.verify('HMAC', key, b64urlToBytes(sig), enc.encode(payload));
  if (!ok) return null;
  let data;
  try { data = JSON.parse(dec.decode(b64urlToBytes(payload))); } catch { return null; }
  if (!data || typeof data.uid !== 'string') return null;
  if (typeof data.exp !== 'number' || data.exp * 1000 < Date.now()) return null;
  return data;
}
async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' }, key, 256);
  return { salt: Array.from(salt).map((b) => b.toString(16).padStart(2, '0')).join(''), hash: Array.from(new Uint8Array(bits)).map((b) => b.toString(16).padStart(2, '0')).join('') };
}
async function verifyPassword(password, saltHex, expectedHex) {
  const salt = new Uint8Array(saltHex.match(/.{2}/g).map((h) => parseInt(h, 16)));
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' }, key, 256);
  const actual = Array.from(new Uint8Array(bits)).map((b) => b.toString(16).padStart(2, '0')).join('');
  if (actual.length !== expectedHex.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) diff |= actual.charCodeAt(i) ^ expectedHex.charCodeAt(i);
  return diff === 0;
}

/* ------------------------------------------------------------------- utils */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
function cleanText(value, max, field) {
  if (typeof value !== 'string') fail(400, 'invalid', 'حقل غير صحيح: ' + field);
  const t = value.trim();
  if (t.length > max) fail(400, 'invalid', 'طويل أوي: ' + field);
  return t;
}
function normalizeInterests(list) {
  if (list === undefined) return undefined;
  if (!Array.isArray(list)) fail(400, 'invalid', 'الاهتمامات لازم تكون قائمة');
  const out = [];
  for (const item of list.slice(0, MAX_INTERESTS)) {
    if (typeof item !== 'string') continue;
    const v = item.trim().replace(/\s+/g, ' ');
    if (v.length >= 2 && v.length <= 30 && !out.includes(v)) out.push(v);
  }
  return out;
}
async function readJson(req) {
  const text = await req.text();
  if (!text) return {};
  if (text.length > MAX_JSON) fail(413, 'too_large', 'حجم البيانات أكبر من المسموح');
  try {
    const parsed = JSON.parse(text);
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) fail(400, 'bad_json', 'البيانات المرسلة غير صحيحة');
    return parsed;
  } catch { fail(400, 'bad_json', 'البيانات المرسلة غير صحيحة'); }
}

const buckets = new Map();
function rateLimit(key, max, windowMs) {
  const now = Date.now();
  const e = buckets.get(key);
  if (!e || e.resetAt < now) { buckets.set(key, { count: 1, resetAt: now + windowMs }); return; }
  e.count += 1;
  if (e.count > max) fail(429, 'rate_limited', 'محاولات كثيرة، جرّب بعد شوية');
}

/* -------------------------------------------------------------- db helpers */
async function interestsFor(env, ids) {
  const map = new Map();
  if (!ids.length) return map;
  const ph = ids.map(() => '?').join(',');
  const res = await env.DB.prepare('SELECT user_id, interest FROM interests WHERE user_id IN (' + ph + ') ORDER BY interest').bind(...ids).all();
  for (const row of res.results || []) {
    if (!map.has(row.user_id)) map.set(row.user_id, []);
    map.get(row.user_id).push(row.interest);
  }
  return map;
}
async function countFor(env, table, column, id) {
  const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM ' + table + ' WHERE ' + column + ' = ?').bind(id).first();
  return row ? Number(row.n) : 0;
}
async function publicUser(env, row, viewerId, interestMap) {
  const interests = interestMap ? interestMap.get(row.id) || [] : [];
  let isFollowing = false;
  if (viewerId) {
    const f = await env.DB.prepare('SELECT 1 AS x FROM follows WHERE follower_id = ? AND followee_id = ?').bind(viewerId, row.id).first();
    isFollowing = !!f;
  }
  return {
    id: row.id, name: row.name, bio: row.bio, language: row.language, verified: !!row.verified,
    gender: row.gender || '', country: row.country || '',
    photos: ((await env.DB.prepare('SELECT media_id FROM user_photos WHERE user_id = ? ORDER BY position').bind(row.id).all()).results || []).map(function (r) { return '/media/' + r.media_id; }),
    avatarUrl: row.avatar_media_id ? '/media/' + row.avatar_media_id : null,
    interests: row.show_interests ? interests : [],
    isFollowing,
    followers: await countFor(env, 'follows', 'followee_id', row.id),
    following: await countFor(env, 'follows', 'follower_id', row.id),
    createdAt: row.created_at,
  };
}
function messageJson(row) {
  return { id: row.id, conversationId: row.conversation_id, senderId: row.sender_id, text: row.body, mediaUrl: row.media_id ? '/media/' + row.media_id : null, createdAt: row.created_at };
}

/* -------------------------------------------------------------------- auth */
async function currentUser(req, env) {
  const header = req.headers.get('Authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const claims = await verifyToken(env.WISLA_JWT_SECRET, token);
  if (!claims) fail(401, 'unauthorized', 'لازم تسجّل دخول تاني');
  const row = await env.DB.prepare('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL').bind(claims.uid).first();
  if (!row) fail(401, 'unauthorized', 'الحساب مش موجود');
  if (row.blocked_admin) fail(403, 'banned', 'الحساب موقوف من الإشراف');
  try {
    if (!row.last_seen || Date.now() - Date.parse(row.last_seen) > 300000) {
      await env.DB.prepare('UPDATE users SET last_seen = ? WHERE id = ?').bind(nowIso(), row.id).run();
      row.last_seen = nowIso();
    }
  } catch (e) {}
  try {
    const st = await env.DB.prepare('SELECT banned_until FROM mod_state WHERE user_id = ?').bind(row.id).first();
    if (st && st.banned_until && Date.parse(st.banned_until) > Date.now()) fail(403, 'banned', 'الحساب موقوف مؤقتًا');
  } catch (e) {}
  return row;
}

/* ------------------------------------------------------------------- media */
function sniff(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: 'image/jpeg', kind: 'image' };
  if (buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return { mime: 'image/png', kind: 'image' };
  if (buf.length > 12 && dec.decode(buf.slice(0, 4)) === 'RIFF' && dec.decode(buf.slice(8, 12)) === 'WEBP') return { mime: 'image/webp', kind: 'image' };
  return null;
}

/* --------------------------------------------------------------------- push */
let fcmCache = { token: '', exp: 0 };
function pemToBytes(pem) {
  const b64 = String(pem).replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  return b64urlToBytes(b64.replace(/\+/g, '-').replace(/\//g, '_'));
}
async function fcmAccessToken(env) {
  const raw = env.FCM_SERVICE_ACCOUNT;
  if (!raw) return null;
  if (fcmCache.token && fcmCache.exp > Date.now() + 60000) return fcmCache.token;
  let sa;
  try { sa = JSON.parse(raw); } catch { return null; }
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(enc.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const claims = b64url(enc.encode(JSON.stringify({
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  })));
  const key = await crypto.subtle.importKey('pkcs8', pemToBytes(sa.private_key), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, enc.encode(header + '.' + claims));
  const assertion = header + '.' + claims + '.' + b64url(sig);
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=' + encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer') + '&assertion=' + encodeURIComponent(assertion),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) return null;
  fcmCache = { token: data.access_token, exp: Date.now() + (Number(data.expires_in) || 3600) * 1000 };
  return fcmCache.token;
}

/** يبعت إشعار FCM لكل أجهزة المستخدمين المذكورين. مايكسرش الطلب لو فشل. */
async function sendPush(env, userIds, msg) {
  try {
    const ids = [...new Set((userIds || []).filter(Boolean))];
    if (!ids.length || !env.FCM_SERVICE_ACCOUNT) return { sent: 0, reason: 'not_configured' };
    let project = '';
    try { project = JSON.parse(env.FCM_SERVICE_ACCOUNT).project_id || ''; } catch { return { sent: 0, reason: 'bad_config' }; }
    if (!project) return { sent: 0, reason: 'bad_config' };
    const token = await fcmAccessToken(env);
    if (!token) return { sent: 0, reason: 'no_access_token' };
    const marks = ids.map(() => '?').join(',');
    const rows = (await env.DB.prepare('SELECT token FROM push_tokens WHERE user_id IN (' + marks + ')').bind(...ids).all()).results || [];
    if (!rows.length) return { sent: 0, reason: 'no_devices' };
    const data = {};
    for (const [k, v] of Object.entries(msg.data || {})) data[k] = String(v);
    let sent = 0;
    await Promise.all(rows.map(async (r) => {
      try {
        const res = await fetch('https://fcm.googleapis.com/v1/projects/' + project + '/messages:send', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: { token: r.token, notification: { title: msg.title, body: msg.body }, data, android: { priority: 'high' } } }),
        });
        if (res.ok) { sent++; return; }
        const err = await res.text().catch(() => '');
        if (res.status === 404 || err.includes('UNREGISTERED') || err.includes('INVALID_ARGUMENT')) {
          await env.DB.prepare('DELETE FROM push_tokens WHERE token = ?').bind(r.token).run();
        }
      } catch { /* ignore single device */ }
    }));
    return { sent, devices: rows.length };
  } catch { return { sent: 0, reason: 'error' }; }
}

/* ------------------------------------------------------------------ router */
const routes = [];
const route = (method, pattern, handler) => routes.push({ method, parts: pattern.split('/').filter(Boolean), handler });
function matchRoute(method, pathname) {
  const parts = pathname.split('/').filter(Boolean);
  for (const r of routes) {
    if (r.method !== method || r.parts.length !== parts.length) continue;
    const params = {};
    let ok = true;
    for (let i = 0; i < parts.length; i++) {
      const spec = r.parts[i];
      if (spec.startsWith(':')) params[spec.slice(1)] = decodeURIComponent(parts[i]);
      else if (spec !== parts[i]) { ok = false; break; }
    }
    if (ok) return { handler: r.handler, params };
  }
  return null;
}

async function deleteAccount(env, userId) {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM media WHERE owner_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM messages WHERE sender_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM conversation_members WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM interests WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM follows WHERE follower_id = ? OR followee_id = ?').bind(userId, userId),
    env.DB.prepare('DELETE FROM blocks WHERE blocker_id = ? OR blocked_id = ?').bind(userId, userId),
    env.DB.prepare('DELETE FROM users WHERE id = ?').bind(userId),
  ]);
}

route('GET', '/healthz', async () => json({ ok: true, phase: 1, runtime: 'workers', time: nowIso() }));

route('POST', '/api/auth/register', async (req, env, params, ctx) => {
  rateLimit('register:' + (req.headers.get('CF-Connecting-IP') || 'x'), 8, 600000);
  const body = await readJson(req);
  const email = cleanText(body.email, 120, 'email').toLowerCase();
  if (!EMAIL_RE.test(email)) fail(400, 'invalid_email', 'اكتب إيميل صحيح');
  const name = cleanText(body.name, 40, 'name');
  if (name.length < 2) fail(400, 'invalid_name', 'الاسم قصير أوي');
  const password = typeof body.password === 'string' ? body.password : '';
  if (password.length < 8) fail(400, 'weak_password', 'الباسورد لازم ٨ حروف على الأقل');
  let birthYear = Number(body.birthYear);
  const thisYear = new Date().getFullYear();
  const exactAge = ageFromBirthDate(body.birthDate);
  if (exactAge !== null) {
    if (exactAge < 18) fail(403, 'underage', 'التطبيق لسن ١٨ سنة أو أكثر');
    birthYear = thisYear - exactAge;
  }
  if (!Number.isInteger(birthYear) || birthYear < thisYear - 100 || birthYear > thisYear) fail(400, 'invalid_birth_year', 'تاريخ الميلاد غير صحيح');
  if (thisYear - birthYear < 18) fail(403, 'underage', 'التطبيق لسن ١٨ سنة أو أكثر');
  const existing = await env.DB.prepare('SELECT 1 AS x FROM users WHERE email = ?').bind(email).first();
  if (existing) fail(409, 'email_taken', 'الإيميل ده مسجّل قبل كده');
  const id = uid();
  const { salt, hash } = await hashPassword(password);
  const interests = normalizeInterests(body.interests) || [];
  await env.DB.prepare('INSERT INTO users (id, email, name, bio, birth_year, language, password_salt, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(id, email, name, '', birthYear, body.language === 'en' ? 'en' : 'ar', salt, hash, nowIso()).run();
  for (const interest of interests) {
    await env.DB.prepare('INSERT OR IGNORE INTO interests (user_id, interest) VALUES (?, ?)').bind(id, interest).run();
  }
  const row = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(id).first();
  return json({ token: await issueToken(env.WISLA_JWT_SECRET, id), user: await publicUser(env, row, id, await interestsFor(env, [id])), consentAccepted: !!row.terms_accepted_at }, 201);
});

route('POST', '/api/auth/login', async (req, env) => {
  rateLimit('login:' + (req.headers.get('CF-Connecting-IP') || 'x'), 12, 600000);
  const body = await readJson(req);
  const email = cleanText(body.email, 120, 'email').toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';
  const row = await env.DB.prepare('SELECT * FROM users WHERE email = ? AND deleted_at IS NULL').bind(email).first();
  if (!row || !(await verifyPassword(password, row.password_salt, row.password_hash))) fail(401, 'bad_credentials', 'الإيميل أو الباسورد غلط');
  if (row.blocked_admin) fail(403, 'banned', 'الحساب موقوف من الإشراف');
  try {
    const st = await env.DB.prepare('SELECT banned_until FROM mod_state WHERE user_id = ?').bind(row.id).first();
    if (st && st.banned_until && Date.parse(st.banned_until) > Date.now()) fail(403, 'banned', 'الحساب موقوف مؤقتًا');
  } catch (e) {}
  return json({ token: await issueToken(env.WISLA_JWT_SECRET, row.id), user: await publicUser(env, row, row.id, await interestsFor(env, [row.id])), consentAccepted: !!row.terms_accepted_at });
});

route('POST', '/api/auth/google', async (req, env) => {
  rateLimit('google:' + (req.headers.get('CF-Connecting-IP') || 'x'), 20, 600000);
  const body = await readJson(req);
  const idToken = typeof body.idToken === 'string' ? body.idToken : '';
  if (!idToken) fail(400, 'invalid', 'التوكن مطلوب');
  const birthYear = Number(body.birthYear);
  const thisYear = new Date().getFullYear();
  const res = await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken));
  if (!res.ok) fail(401, 'bad_google_token', 'توكن جوجل غير صالح');
  const info = await res.json();
  const allowed = (env.GOOGLE_CLIENT_IDS || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!allowed.length) fail(500, 'misconfigured', 'إعداد جوجل مش مكتمل على السيرفر');
  if (!allowed.includes(info.aud)) fail(401, 'bad_audience', 'التوكن مش صادر للتطبيق ده');
  if (info.iss !== 'accounts.google.com' && info.iss !== 'https://accounts.google.com') fail(401, 'bad_issuer', 'مصدر التوكن غير صالح');
  if (String(info.email_verified) !== 'true') fail(403, 'email_unverified', 'إيميل جوجل غير موثّق');
  const email = String(info.email || '').toLowerCase();
  if (!EMAIL_RE.test(email)) fail(400, 'invalid_email', 'الإيميل غير صالح');
  let row = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();
  if (!row) {
    if (!Number.isInteger(birthYear) || birthYear < thisYear - 100 || birthYear > thisYear) fail(400, 'birth_year_required', 'اكتب سنة الميلاد الأول');
    if (thisYear - birthYear < 18) fail(403, 'underage', 'التطبيق لسن ١٨ سنة أو أكثر');
    const id = uid();
    const name = String(info.name || info.given_name || 'مستخدم').trim().slice(0, 40) || 'مستخدم';
    const fakePass = uid() + uid();
    const { salt, hash } = await hashPassword(fakePass);
    await env.DB.prepare('INSERT INTO users (id, email, name, bio, birth_year, language, password_salt, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(id, email, name, '', birthYear, 'ar', salt, hash, nowIso()).run();
    row = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(id).first();
  } else if (row.deleted_at) {
    fail(403, 'deleted', 'الحساب ده اتحذف');
  }
  return json({ token: await issueToken(env.WISLA_JWT_SECRET, row.id), user: await publicUser(env, row, row.id, await interestsFor(env, [row.id])), created: !row.birth_year, consentAccepted: !!row.terms_accepted_at });
});

route('POST', '/api/me/consent', async (req, env) => {
  const me = await currentUser(req, env);
  const now = nowIso();
  await env.DB.prepare('UPDATE users SET terms_accepted_at = ? WHERE id = ?').bind(now, me.id).run();
  return json({ consentAccepted: true, acceptedAt: now });
});

const VIP_TIERS_API = [0, 50, 200, 800, 3000];
function vipLevelOf(spent) {
  let lvl = 0;
  for (let i = 0; i < VIP_TIERS_API.length; i++) if (spent >= VIP_TIERS_API[i]) lvl = i;
  return lvl;
}

route('GET', '/api/me', async (req, env) => {
  const me = await currentUser(req, env);
  let spent = 0, coins = 0;
  try {
    const row = await env.DB.prepare('SELECT COALESCE(SUM(amount),0) AS s FROM coin_ledger WHERE from_owner = ?').bind(me.id).first();
    spent = (row && row.s) || 0;
    const w = await env.DB.prepare('SELECT coins FROM room_wallets WHERE owner = ?').bind(me.id).first();
    coins = (w && w.coins) || 0;
  } catch (e) {}
  const displayId = 1000000 + (parseInt(String(me.id).replace(/-/g, '').slice(0, 6), 16) % 8999999);
  return json({
    user: await publicUser(env, me, me.id, await interestsFor(env, [me.id])),
    privacy: { showInterests: !!me.show_interests, allowMessagesFrom: me.allow_messages_from },
    email: me.email,
    consentAccepted: !!me.terms_accepted_at,
    displayId: displayId,
    vip: vipLevelOf(spent),
    spent: spent,
    coins: coins,
  });
});

route('PATCH', '/api/me', async (req, env) => {
  const me = await currentUser(req, env);
  const body = await readJson(req);
  const sets = [];
  const vals = [];
  if (body.name !== undefined) { const n = cleanText(body.name, 40, 'name'); if (n.length < 2) fail(400, 'invalid_name', 'الاسم قصير أوي'); sets.push('name = ?'); vals.push(n); }
  if (body.bio !== undefined) { sets.push('bio = ?'); vals.push(cleanText(body.bio, 280, 'bio')); }
  if (body.gender !== undefined) {
    const g = String(body.gender || '');
    if (g !== '' && g !== 'male' && g !== 'female') fail(400, 'invalid', 'الجنس غير صحيح');
    sets.push('gender = ?'); vals.push(g);
  }
  if (body.country !== undefined) { sets.push('country = ?'); vals.push(cleanText(body.country, 40, 'country')); }
  if (body.notify && typeof body.notify === 'object') {
    const map = { messages: 'notify_messages', follows: 'notify_follows', posts: 'notify_posts', rooms: 'notify_rooms' };
    for (const k of Object.keys(map)) {
      if (body.notify[k] !== undefined) { sets.push(map[k] + ' = ?'); vals.push(body.notify[k] ? 1 : 0); }
    }
  }
  if (body.language !== undefined) { if (body.language !== 'ar' && body.language !== 'en') fail(400, 'invalid', 'اللغة غير مدعومة'); sets.push('language = ?'); vals.push(body.language); }
  if (body.avatarMediaId !== undefined) {
    if (body.avatarMediaId === null) { sets.push('avatar_media_id = ?'); vals.push(null); }
    else {
      const media = await env.DB.prepare('SELECT * FROM media WHERE id = ? AND owner_id = ?').bind(String(body.avatarMediaId), me.id).first();
      if (!media) fail(400, 'invalid_media', 'الصورة مش موجودة');
      await env.DB.prepare("UPDATE media SET scope = 'avatar' WHERE id = ?").bind(media.id).run();
      sets.push('avatar_media_id = ?'); vals.push(media.id);
    }
  }
  if (body.privacy && typeof body.privacy === 'object') {
    if (body.privacy.showInterests !== undefined) { sets.push('show_interests = ?'); vals.push(body.privacy.showInterests ? 1 : 0); }
    if (body.privacy.allowMessagesFrom !== undefined) {
      if (body.privacy.allowMessagesFrom !== 'everyone' && body.privacy.allowMessagesFrom !== 'followers') fail(400, 'invalid', 'إعداد الخصوصية غير صحيح');
      sets.push('allow_messages_from = ?'); vals.push(body.privacy.allowMessagesFrom);
    }
  }
  const interests = normalizeInterests(body.interests);
  if (sets.length) { vals.push(me.id); await env.DB.prepare('UPDATE users SET ' + sets.join(', ') + ' WHERE id = ?').bind(...vals).run(); }
  if (interests) {
    await env.DB.prepare('DELETE FROM interests WHERE user_id = ?').bind(me.id).run();
    for (const i of interests) await env.DB.prepare('INSERT OR IGNORE INTO interests (user_id, interest) VALUES (?, ?)').bind(me.id, i).run();
  }
  const row = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(me.id).first();
  return json({ user: await publicUser(env, row, me.id, await interestsFor(env, [me.id])), privacy: { showInterests: !!row.show_interests, allowMessagesFrom: row.allow_messages_from } });
});

route('DELETE', '/api/me', async (req, env) => {
  const me = await currentUser(req, env);
  await deleteAccount(env, me.id);
  return json({ deleted: true });
});

route('GET', '/api/users', async (req, env) => {
  const me = await currentUser(req, env);
  const url = new URL(req.url);
  const q = (url.searchParams.get('q') || '').trim().slice(0, 60);
  const interest = (url.searchParams.get('interest') || '').trim().slice(0, 30);
  const language = (url.searchParams.get('language') || '').trim();
  const limit = Math.min(50, Math.max(1, Number(url.searchParams.get('limit') || 20)));
  const offset = Math.max(0, Number(url.searchParams.get('offset') || 0));
  const where = ['u.deleted_at IS NULL', 'u.id != ?', 'NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = u.id AND b.blocked_id = ?) OR (b.blocker_id = ? AND b.blocked_id = u.id))'];
  const params = [me.id, me.id, me.id];
  if (q) { where.push('(u.name LIKE ? OR u.bio LIKE ?)'); params.push('%' + q + '%', '%' + q + '%'); }
  if (language === 'ar' || language === 'en') { where.push('u.language = ?'); params.push(language); }
  if (interest) { where.push('EXISTS (SELECT 1 FROM interests i WHERE i.user_id = u.id AND i.interest = ?)'); params.push(interest); }
  params.push(limit, offset);
  const res = await env.DB.prepare('SELECT u.* FROM users u WHERE ' + where.join(' AND ') + ' ORDER BY u.created_at DESC LIMIT ? OFFSET ?').bind(...params).all();
  const rows = res.results || [];
  const map = await interestsFor(env, rows.map((r) => r.id));
  const users = [];
  for (const r of rows) users.push(await publicUser(env, r, me.id, map));
  return json({ users, limit, offset });
});

route('GET', '/api/users/:id', async (req, env, params) => {
  const me = await currentUser(req, env);
  const row = await env.DB.prepare('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL').bind(params.id).first();
  if (!row) fail(404, 'not_found', 'المستخدم مش موجود');
  return json({ user: await publicUser(env, row, me.id, await interestsFor(env, [row.id])) });
});

route('POST', '/api/users/:id/follow', async (req, env, params, ctx) => {
  const me = await currentUser(req, env);
  if (params.id === me.id) fail(400, 'invalid', 'مش ممكن تتابع نفسك');
  const target = await env.DB.prepare('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL').bind(params.id).first();
  if (!target) fail(404, 'not_found', 'المستخدم مش موجود');
  await env.DB.prepare('INSERT OR IGNORE INTO follows (follower_id, followee_id, created_at) VALUES (?, ?, ?)').bind(me.id, params.id, nowIso()).run();
  ctx.waitUntil(sendPush(env, [params.id], { title: 'وصلة', body: me.name + ' بدأ يتابعك', data: { type: 'follow', userId: me.id } }));
  await notify(env, params.id, 'follow', me.name, 'بدأ يتابعك', me.id, 'user', me.id);
  return json({ following: true });
});

route('DELETE', '/api/users/:id/follow', async (req, env, params) => {
  const me = await currentUser(req, env);
  await env.DB.prepare('DELETE FROM follows WHERE follower_id = ? AND followee_id = ?').bind(me.id, params.id).run();
  return json({ following: false });
});

route('POST', '/api/push/register', async (req, env) => {
  const me = await currentUser(req, env);
  const body = await readJson(req);
  const token = typeof body.token === 'string' ? body.token.trim().slice(0, 4096) : '';
  if (token.length < 20) fail(400, 'invalid', 'توكن الإشعارات ناقص');
  await env.DB.prepare('INSERT OR REPLACE INTO push_tokens (token, user_id, platform, updated_at) VALUES (?, ?, ?, ?)')
    .bind(token, me.id, body.platform === 'ios' ? 'ios' : 'android', nowIso()).run();
  return json({ registered: true });
});

route('DELETE', '/api/push/register', async (req, env) => {
  const me = await currentUser(req, env);
  const body = await readJson(req).catch(() => ({}));
  if (body && typeof body.token === 'string' && body.token) {
    await env.DB.prepare('DELETE FROM push_tokens WHERE token = ? AND user_id = ?').bind(body.token, me.id).run();
  } else {
    await env.DB.prepare('DELETE FROM push_tokens WHERE user_id = ?').bind(me.id).run();
  }
  return json({ registered: false });
});

route('POST', '/api/push/test', async (req, env) => {
  const me = await currentUser(req, env);
  const result = await sendPush(env, [me.id], { title: 'وصلة', body: 'الإشعارات شغالة ✅', data: { type: 'test' } });
  return json({ result });
});

route('GET', '/api/me/following', async (req, env) => {
  const me = await currentUser(req, env);
  const res = await env.DB.prepare('SELECT u.* FROM follows f JOIN users u ON u.id = f.followee_id WHERE f.follower_id = ? AND u.deleted_at IS NULL ORDER BY f.created_at DESC LIMIT 100').bind(me.id).all();
  const rows = res.results || [];
  const map = await interestsFor(env, rows.map((r) => r.id));
  const users = [];
  for (const r of rows) users.push(await publicUser(env, r, me.id, map));
  return json({ users });
});

route('POST', '/api/blocks/:id', async (req, env, params) => {
  const me = await currentUser(req, env);
  if (params.id === me.id) fail(400, 'invalid', 'مش ممكن تحظر نفسك');
  await env.DB.prepare('INSERT OR IGNORE INTO blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)').bind(me.id, params.id, nowIso()).run();
  return json({ blocked: true });
});

route('DELETE', '/api/blocks/:id', async (req, env, params) => {
  const me = await currentUser(req, env);
  await env.DB.prepare('DELETE FROM blocks WHERE blocker_id = ? AND blocked_id = ?').bind(me.id, params.id).run();
  return json({ blocked: false });
});

route('POST', '/api/reports/underage', async (req, env) => {
  const me = await currentUser(req, env);
  const body = await readJson(req);
  const target = cleanText(body.userId, 80, 'userId');
  if (!target || target === me.id) fail(400, 'invalid', 'اختار حساب تاني');
  rateLimit('underage:' + me.id, 10, 3600000);
  await env.DB.prepare('INSERT INTO reports (id, reporter_id, target_type, target_id, reason, details, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(uid(), me.id, 'user', target, 'underage', 'بلاغ قاصر — أولوية قصوى', nowIso()).run();
  return json({ ok: true, message: 'تم البلاغ، الإشراف هيراجعه بأولوية قصوى.' }, 201);
});

route('POST', '/api/reports', async (req, env) => {
  const me = await currentUser(req, env);
  const body = await readJson(req);
  const targetType = ['user', 'message', 'post'].includes(body.targetType) ? body.targetType : null;
  if (!targetType) fail(400, 'invalid', 'نوع البلاغ غير صحيح');
  await env.DB.prepare('INSERT INTO reports (id, reporter_id, target_type, target_id, reason, details, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(uid(), me.id, targetType, cleanText(body.targetId, 80, 'targetId'), cleanText(body.reason, 40, 'reason'), typeof body.details === 'string' ? cleanText(body.details, 500, 'details') : '', nowIso()).run();
  return json({ received: true }, 201);
});

route('POST', '/api/media', async (req, env) => {
  const me = await currentUser(req, env);
  rateLimit('media:' + me.id, 60, 600000);
  const buf = new Uint8Array(await req.arrayBuffer());
  if (buf.length > MAX_IMAGE) fail(413, 'too_large', 'أقصى حجم صورة ٩٠٠ كيلوبايت في النسخة السحابية');
  const s = sniff(buf);
  if (!s) fail(415, 'unsupported_media', 'النوع ده مش مدعوم دلوقتي (JPEG / PNG / WEBP). الفيديو هييجي في المرحلة ٢.');
  const id = uid();
  await env.DB.prepare('INSERT INTO media (id, owner_id, kind, mime, byte_size, path, scope, created_at, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(id, me.id, s.kind, s.mime, buf.length, '', 'chat', nowIso(), buf).run();
  return json({ id, url: '/media/' + id, kind: s.kind, mime: s.mime, byteSize: buf.length }, 201);
});

route('GET', '/media/:id', async (req, env, params) => {
  const me = await currentUser(req, env);
  const row = await env.DB.prepare('SELECT * FROM media WHERE id = ?').bind(params.id).first();
  if (!row) fail(404, 'not_found', 'الملف مش موجود');
  if (row.owner_id !== me.id && row.scope !== 'avatar') {
    const shared = await env.DB.prepare('SELECT 1 AS x FROM messages m JOIN conversation_members cm ON cm.conversation_id = m.conversation_id WHERE m.media_id = ? AND cm.user_id = ? LIMIT 1').bind(row.id, me.id).first();
    if (!shared) fail(403, 'forbidden', 'مش مسموح تشوف الملف ده');
  }
  return new Response(row.data, { headers: { 'Content-Type': row.mime, 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' } });
});

async function memberOf(env, conversationId, userId) {
  return !!(await env.DB.prepare('SELECT 1 AS x FROM conversation_members WHERE conversation_id = ? AND user_id = ?').bind(conversationId, userId).first());
}

route('GET', '/api/conversations', async (req, env) => {
  const me = await currentUser(req, env);
  const res = await env.DB.prepare('SELECT c.id, c.created_at, c.last_message_at FROM conversations c JOIN conversation_members m ON m.conversation_id = c.id WHERE m.user_id = ? ORDER BY COALESCE(c.last_message_at, c.created_at) DESC LIMIT 50').bind(me.id).all();
  const out = [];
  for (const row of res.results || []) {
    const peer = await env.DB.prepare('SELECT u.* FROM conversation_members cm JOIN users u ON u.id = cm.user_id WHERE cm.conversation_id = ? AND cm.user_id != ? AND u.deleted_at IS NULL LIMIT 1').bind(row.id, me.id).first();
    const last = await env.DB.prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at DESC LIMIT 1').bind(row.id).first();
    out.push({ id: row.id, peer: peer ? { id: peer.id, name: peer.name, avatarUrl: peer.avatar_media_id ? '/media/' + peer.avatar_media_id : null } : null, lastMessage: last ? messageJson(last) : null, updatedAt: row.last_message_at || row.created_at });
  }
  return json({ conversations: out });
});

route('POST', '/api/conversations', async (req, env) => {
  const me = await currentUser(req, env);
  const body = await readJson(req);
  const peerId = cleanText(body.peerId, 80, 'peerId');
  if (peerId === me.id) fail(400, 'invalid', 'مش ممكن تحادث نفسك');
  const peer = await env.DB.prepare('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL').bind(peerId).first();
  if (!peer) fail(404, 'not_found', 'المستخدم مش موجود');
  const blocked = await env.DB.prepare('SELECT 1 AS x FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)').bind(me.id, peerId, peerId, me.id).first();
  if (blocked) fail(403, 'blocked', 'مش ممكن تبدأ محادثة مع المستخدم ده');
  if (peer.allow_messages_from === 'followers') {
    const follows = await env.DB.prepare('SELECT 1 AS x FROM follows WHERE follower_id = ? AND followee_id = ?').bind(me.id, peerId).first();
    if (!follows) fail(403, 'not_allowed', 'المستخدم ده بيسمح بالمحادثات من المتابعين بس');
  }
  const existing = await env.DB.prepare('SELECT c.id FROM conversations c JOIN conversation_members a ON a.conversation_id = c.id AND a.user_id = ? JOIN conversation_members b ON b.conversation_id = c.id AND b.user_id = ? WHERE (SELECT COUNT(*) FROM conversation_members x WHERE x.conversation_id = c.id) = 2 LIMIT 1').bind(me.id, peerId).first();
  if (existing) return json({ conversation: { id: existing.id }, created: false });
  const id = uid();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO conversations (id, created_at) VALUES (?, ?)').bind(id, nowIso()),
    env.DB.prepare('INSERT INTO conversation_members (conversation_id, user_id) VALUES (?, ?)').bind(id, me.id),
    env.DB.prepare('INSERT INTO conversation_members (conversation_id, user_id) VALUES (?, ?)').bind(id, peerId),
  ]);
  return json({ conversation: { id }, created: true }, 201);
});

route('GET', '/api/conversations/:id/messages', async (req, env, params) => {
  const me = await currentUser(req, env);
  if (!(await memberOf(env, params.id, me.id))) fail(403, 'forbidden', 'مش عضو في المحادثة دي');
  const url = new URL(req.url);
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') || 50)));
  const before = url.searchParams.get('before');
  const res = before
    ? await env.DB.prepare('SELECT * FROM messages WHERE conversation_id = ? AND created_at < ? ORDER BY created_at DESC LIMIT ?').bind(params.id, before, limit).all()
    : await env.DB.prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at DESC LIMIT ?').bind(params.id, limit).all();
  return json({ messages: (res.results || []).slice().reverse().map(messageJson) });
});

route('POST', '/api/conversations/:id/messages', async (req, env, params, ctx) => {
  const me = await currentUser(req, env);
  const muteRow = await env.DB.prepare('SELECT muted_until FROM mod_state WHERE user_id = ?').bind(me.id).first();
  if (muteRow && muteRow.muted_until && Date.parse(muteRow.muted_until) > Date.now()) fail(403, 'muted', 'أنت مكتوم من الإشراف مؤقتًا');
  if (!(await memberOf(env, params.id, me.id))) fail(403, 'forbidden', 'مش عضو في المحادثة دي');
  rateLimit('msg:' + me.id, 120, 60000);
  const peerBlocked = await env.DB.prepare(
    'SELECT 1 AS x FROM conversation_members m JOIN blocks b ON (b.blocker_id = ? AND b.blocked_id = m.user_id) OR (b.blocker_id = m.user_id AND b.blocked_id = ?) WHERE m.conversation_id = ? LIMIT 1'
  ).bind(me.id, me.id, params.id).first();
  if (peerBlocked) fail(403, 'blocked', 'مش ممكن تبعت رسالة في المحادثة دي');
  const body = await readJson(req);
  const text = typeof body.text === 'string' ? cleanText(body.text, 2000, 'text') : '';
  const mediaId = typeof body.mediaId === 'string' ? body.mediaId : null;
  if (!text && !mediaId) fail(400, 'empty', 'الرسالة فاضية');
  const hit = blockedText(text);
  if (hit) {
    await flagContent(env, me.id, hit, text);
    fail(422, 'blocked_content', 'الرسالة فيها محتوى ممنوع ومش هتتبعت. البلاغ اتحوّل للإشراف.');
  }
  if (mediaId) {
    const media = await env.DB.prepare('SELECT id FROM media WHERE id = ? AND owner_id = ?').bind(mediaId, me.id).first();
    if (!media) fail(400, 'invalid_media', 'الملف مش موجود');
  }
  const id = uid();
  const createdAt = nowIso();
  try {
    const peers = (await env.DB.prepare('SELECT user_id FROM conversation_members WHERE conversation_id = ? AND user_id <> ?').bind(params.id, me.id).all()).results || [];
    for (const p of peers) await notify(env, p.user_id, 'message', me.name, text || 'بعتنلك صورة', me.id, 'conversation', params.id);
  } catch (e) {}
  await env.DB.batch([
    env.DB.prepare('INSERT INTO messages (id, conversation_id, sender_id, body, media_id, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(id, params.id, me.id, text, mediaId, createdAt),
    env.DB.prepare('UPDATE conversations SET last_message_at = ? WHERE id = ?').bind(createdAt, params.id),
  ]);
  const row = await env.DB.prepare('SELECT * FROM messages WHERE id = ?').bind(id).first();
  const peers = (await env.DB.prepare('SELECT user_id FROM conversation_members WHERE conversation_id = ? AND user_id != ?').bind(params.id, me.id).all()).results || [];
  if (peers.length) {
    ctx.waitUntil(sendPush(env, peers.map((p) => p.user_id), {
      title: me.name,
      body: text ? text.slice(0, 140) : '📷 بعتلك صورة',
      data: { type: 'message', conversationId: params.id },
    }));
  }
  return json({ message: messageJson(row) }, 201);
});

route('GET', '/api/ice', async (req, env) => {
  await currentUser(req, env);
  const servers = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
  const turnUrls = (env.TURN_URLS || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (turnUrls.length && env.TURN_USERNAME && env.TURN_CREDENTIAL) {
    servers.push({ urls: turnUrls, username: env.TURN_USERNAME, credential: env.TURN_CREDENTIAL });
  }
  return json({ iceServers: servers, turn: turnUrls.length > 0 });
});



function ageFromBirthDate(str) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(str || ''));
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  if (!y || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const now = new Date();
  let age = now.getUTCFullYear() - y;
  const beforeBirthday = (now.getUTCMonth() + 1) < mo || ((now.getUTCMonth() + 1) === mo && now.getUTCDate() < d);
  if (beforeBirthday) age -= 1;
  return age;
}

/* ---------------------------------------------- فلترة المحتوى الممنوع */
const BANNED_PHRASES = [
  'سكس اطفال', 'سكس أطفال', 'جنس اطفال', 'جنس أطفال', 'اطفال عرايا', 'أطفال عرايا',
  'child porn', 'childporn', 'cp pedo', 'pedo', 'pedophile', 'underage sex', 'loli',
  'اقتل', 'هقتلك', 'هذبحك', 'i will kill you',
  'ابعتلي صورك', 'تعالى خاص يا صغير', 'انتي عندك كام سنة يا حبيبي',
  'sexting', 'nude', 'nudes', 'onlyfans', 'snapchat sexting',
  'تحويل فودافون', 'ابعتلي كود', 'فودافون كاش', 'instapay', 'محفظة الكود',
];
function blockedText(text) {
  if (!text) return null;
  const t = String(text).toLowerCase().replace(/\s+/g, ' ');
  for (const p of BANNED_PHRASES) if (t.includes(p)) return p;
  return null;
}
async function flagContent(env, ownerId, reason, details) {
  try {
    await env.DB.prepare('INSERT INTO reports (id, reporter_id, target_type, target_id, reason, details, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(uid(), 'system', 'content', ownerId, 'auto_filter', String(reason).slice(0, 60) + ' | ' + String(details).slice(0, 160), nowIso()).run();
  } catch (e) {}
}

/* ------------------------------------------------------- calls (phase 2) */
async function callById(env, id) {
  return await env.DB.prepare('SELECT * FROM calls WHERE id = ?').bind(id).first();
}
function callJson(row, meId) {
  return { id: row.id, kind: row.kind, status: row.status, role: row.a_id === meId ? 'caller' : 'callee', peerId: row.a_id === meId ? row.b_id : row.a_id, updatedAt: row.updated_at };
}
async function callParticipant(env, id, meId) {
  const row = await callById(env, id);
  if (!row) fail(404, 'not_found', 'المكالمة مش موجودة');
  if (row.a_id !== meId && row.b_id !== meId) fail(403, 'forbidden', 'مش طرف في المكالمة دي');
  return row;
}

route('POST', '/api/calls/invite', async (req, env, params, ctx) => {
  const me = await currentUser(req, env);
  const body = await readJson(req);
  const peerId = cleanText(body.peerId, 80, 'peerId');
  if (peerId === me.id) fail(400, 'invalid', 'مش ممكن تكلم نفسك');
  const peer = await env.DB.prepare('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL').bind(peerId).first();
  if (!peer) fail(404, 'not_found', 'المستخدم مش موجود');
  const blocked = await env.DB.prepare('SELECT 1 AS x FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)').bind(me.id, peerId, peerId, me.id).first();
  if (blocked) fail(403, 'blocked', 'مش ممكن تكلم المستخدم ده');
  const id = uid();
  const now = nowIso();
  await env.DB.prepare('INSERT INTO calls (id, kind, a_id, b_id, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id, 'invite', me.id, peerId, 'ringing', now, now).run();
  ctx.waitUntil(sendPush(env, [peerId], { title: 'مكالمة فيديو من ' + me.name, body: 'اضغط للرد', data: { type: 'call', callId: id } }));
  return json({ call: { id, kind: 'invite', status: 'ringing', role: 'caller', peerId, updatedAt: now } }, 201);
});

route('POST', '/api/calls/random', async (req, env) => {
  const me = await currentUser(req, env);
  rateLimit('random:' + me.id, 30, 60000);
  const waiting = await env.DB.prepare(
    `SELECT c.* FROM calls c
     WHERE c.kind = 'random' AND c.status = 'waiting' AND c.a_id != ?
       AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = c.a_id AND b.blocked_id = ?) OR (b.blocker_id = ? AND b.blocked_id = c.a_id))
     ORDER BY c.created_at ASC LIMIT 1`
  ).bind(me.id, me.id, me.id).first();
  const now = nowIso();
  if (waiting) {
    await env.DB.prepare("UPDATE calls SET b_id = ?, status = 'active', updated_at = ? WHERE id = ?").bind(me.id, now, waiting.id).run();
    const row = await callById(env, waiting.id);
    return json({ call: callJson(row, me.id), matched: true });
  }
  const id = uid();
  await env.DB.prepare('INSERT INTO calls (id, kind, a_id, b_id, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id, 'random', me.id, null, 'waiting', now, now).run();
  return json({ call: { id, kind: 'random', status: 'waiting', role: 'caller', peerId: null, updatedAt: now }, matched: false }, 201);
});

route('GET', '/api/calls/incoming', async (req, env) => {
  const me = await currentUser(req, env);
  const since = new Date(Date.now() - 90000).toISOString();
  const row = await env.DB.prepare(
    "SELECT * FROM calls WHERE b_id = ? AND status = 'ringing' AND created_at > ? ORDER BY created_at DESC LIMIT 1"
  ).bind(me.id, since).first();
  if (!row) return json({ call: null });
  const caller = await env.DB.prepare('SELECT id, name FROM users WHERE id = ?').bind(row.a_id).first();
  return json({
    call: {
      id: row.id,
      kind: row.kind,
      fromId: row.a_id,
      fromName: (caller && caller.name) || 'مستخدم',
      createdAt: row.created_at,
    },
  });
});

route('GET', '/api/calls/:id', async (req, env, params) => {
  const me = await currentUser(req, env);
  const row = await callParticipant(env, params.id, me.id);
  const url = new URL(req.url);
  const after = url.searchParams.get('after') || '';
  const res = after
    ? await env.DB.prepare('SELECT * FROM call_signals WHERE call_id = ? AND created_at > ? ORDER BY created_at ASC LIMIT 100').bind(params.id, after).all()
    : await env.DB.prepare('SELECT * FROM call_signals WHERE call_id = ? ORDER BY created_at ASC LIMIT 100').bind(params.id).all();
  const signals = (res.results || []).map((r) => ({ id: r.id, from: r.from_id, kind: r.kind, payload: r.payload, createdAt: r.created_at }));
  return json({ call: callJson(row, me.id), signals });
});

route('POST', '/api/calls/:id/signals', async (req, env, params) => {
  const me = await currentUser(req, env);
  const row = await callParticipant(env, params.id, me.id);
  if (row.status === 'ended') fail(409, 'ended', 'المكالمة خلصت');
  const body = await readJson(req);
  const kind = ['offer', 'answer', 'ice', 'hangup'].includes(body.kind) ? body.kind : null;
  if (!kind) fail(400, 'invalid', 'نوع الإشارة غير صحيح');
  const payload = typeof body.payload === 'string' ? body.payload.slice(0, 20000) : JSON.stringify(body.payload || {}).slice(0, 20000);
  const id = uid();
  const now = nowIso();
  await env.DB.prepare('INSERT INTO call_signals (id, call_id, from_id, kind, payload, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(id, params.id, me.id, kind, payload, now).run();
  if (kind === 'hangup') {
    await env.DB.prepare("UPDATE calls SET status = 'ended', updated_at = ? WHERE id = ?").bind(now, params.id).run();
  }
  return json({ signal: { id, from: me.id, kind, payload, createdAt: now } }, 201);
});

route('POST', '/api/calls/:id/answer', async (req, env, params) => {
  const me = await currentUser(req, env);
  const row = await callParticipant(env, params.id, me.id);
  const body = await readJson(req);
  const accept = body.accept === true;
  const now = nowIso();
  const status = accept ? 'active' : 'declined';
  await env.DB.prepare('UPDATE calls SET status = ?, updated_at = ? WHERE id = ?').bind(status, now, params.id).run();
  const fresh = await callById(env, params.id);
  return json({ call: callJson(fresh, me.id) });
});

route('POST', '/api/calls/:id/end', async (req, env, params) => {
  const me = await currentUser(req, env);
  await callParticipant(env, params.id, me.id);
  const now = nowIso();
  await env.DB.prepare("UPDATE calls SET status = 'ended', updated_at = ? WHERE id = ?").bind(now, params.id).run();
  return json({ ended: true });
});

route('GET', '/api/rooms', async (req, env) => {
  await currentUser(req, env);
  return json({ rooms: [], phase: 3, note: 'الغرف والبث المباشر في المرحلة ٣' });
});

const DELETE_PAGE = (message) => `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>حذف حساب وصلة</title>
<style>body{font-family:system-ui,sans-serif;background:#0f1115;color:#e8eaed;margin:0;padding:32px;display:flex;justify-content:center}main{max-width:420px;width:100%}h1{font-size:22px}label{display:block;margin:14px 0 6px;font-size:14px}input{width:100%;padding:12px;border-radius:10px;border:1px solid #333a45;background:#171a21;color:#fff;font-size:16px}button{margin-top:18px;width:100%;padding:12px;border:0;border-radius:10px;background:#e5484d;color:#fff;font-size:16px;font-weight:600}p{color:#9aa4b2;font-size:14px;line-height:1.7}.msg{background:#1b2430;padding:12px;border-radius:10px;margin-bottom:16px}</style>
</head><body><main><h1>حذف حساب وصلة</h1>${message ? '<div class="msg">' + message + '</div>' : ''}
<p>اكتب إيميل حسابك والباسورد. الحذف نهائي: بنمسح البروفايل والصور والرسايل اللي بعتها.</p>
<form method="post" action="/delete-account"><label>الإيميل</label><input name="email" type="email" required>
<label>الباسورد</label><input name="password" type="password" required>
<button type="submit">احذف حسابي نهائيًا</button></form></main></body></html>`;

const html = (body, status = 200) => new Response(body, { status, headers: { 'Content-Type': 'text/html; charset=utf-8' } });

route('GET', '/delete-account', async () => html(DELETE_PAGE('')));

route('POST', '/delete-account', async (req, env) => {
  rateLimit('delacct:' + (req.headers.get('CF-Connecting-IP') || 'x'), 6, 600000);
  const form = new URLSearchParams(await req.text());
  const email = String(form.get('email') || '').toLowerCase().trim();
  const password = String(form.get('password') || '');
  const row = await env.DB.prepare('SELECT * FROM users WHERE email = ? AND deleted_at IS NULL').bind(email).first();
  if (!row || !(await verifyPassword(password, row.password_salt, row.password_hash))) return html(DELETE_PAGE('الإيميل أو الباسورد غلط.'), 401);
  await deleteAccount(env, row.id);
  return html(DELETE_PAGE('تم حذف الحساب وكل البيانات المرتبطة بيه.'));
});


/* -------------------------------------------------------------------- admin */
const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function keyOk(env, key) {
  const expected = env.ADMIN_KEY || '';
  if (!expected || typeof key !== 'string') return false;
  if (key.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= key.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

const ADMIN_STYLE = `body{font-family:system-ui,'Segoe UI',sans-serif;background:#0f1115;color:#e8eaed;margin:0;padding:24px;direction:rtl}
h1{font-size:20px;margin:0 0 4px}h2{font-size:16px;margin:26px 0 10px;color:#c8d0da}
table{width:100%;border-collapse:collapse;font-size:13px;background:#151922;border-radius:12px;overflow:hidden}
th,td{padding:9px 10px;text-align:right;border-bottom:1px solid #232a36;vertical-align:top}
th{background:#1b2130;font-weight:600;color:#9fb0c4}
tr:last-child td{border-bottom:0}
.muted{color:#8a94a3;font-size:12px}
form{display:inline}button{font:inherit;font-size:12px;padding:5px 9px;border-radius:8px;border:1px solid #2c3442;background:#1d2534;color:#e8eaed;cursor:pointer;margin:1px}
button.danger{background:#3a1417;border-color:#5c1f24;color:#ff9ba0}
button.ok{background:#122a1c;border-color:#1f4a31;color:#8fe0ab}
input{padding:9px 11px;border-radius:9px;border:1px solid #2c3442;background:#151922;color:#fff;font:inherit}
a{color:#7cc4ff}code{background:#1b2130;padding:1px 5px;border-radius:5px;font-size:12px}
.badge{display:inline-block;padding:2px 7px;border-radius:999px;background:#1b2130;font-size:11px;color:#9fb0c4}`;

function adminPage(env, key, rows, stats, note, contactRows = []) {
  const list = rows.map((r) => {
    const canDelete = r.target_type === 'message';
    return `<tr>
<td class="muted">${esc(r.created_at.slice(0, 16).replace('T', ' '))}</td>
<td>${esc(r.reporter_name || r.reporter_id)}</td>
<td><span class="badge">${r.target_type === 'message' ? 'رسالة' : 'مستخدم'}</span></td>
<td><code>${esc(r.target_id)}</code></td>
<td>${esc(r.reason)}<div class="muted">${esc(r.details)}</div></td>
<td>
${canDelete ? `<form method="post" action="/admin/action"><input type="hidden" name="key" value="${esc(key)}"><input type="hidden" name="action" value="delete_message"><input type="hidden" name="target" value="${esc(r.target_id)}"><input type="hidden" name="report" value="${esc(r.id)}"><button class="danger">احذف الرسالة</button></form>` : ''}
<form method="post" action="/admin/action"><input type="hidden" name="key" value="${esc(key)}"><input type="hidden" name="action" value="block_user"><input type="hidden" name="target" value="${esc(r.target_owner || r.target_id)}"><input type="hidden" name="report" value="${esc(r.id)}"><button class="danger">احظر صاحب البلاغ</button></form>
<form method="post" action="/admin/action"><input type="hidden" name="key" value="${esc(key)}"><input type="hidden" name="action" value="resolve"><input type="hidden" name="report" value="${esc(r.id)}"><button class="ok">تم الحل</button></form>
<form method="post" action="/admin/action"><input type="hidden" name="key" value="${esc(key)}"><input type="hidden" name="action" value="dismiss"><input type="hidden" name="report" value="${esc(r.id)}"><button>رفض البلاغ</button></form>
</td></tr>`;
  }).join('');
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>إشراف وصلة</title><style>${ADMIN_STYLE}</style></head>
<body><h1>لوحة إشراف وصلة</h1>
<div class="muted">مستخدمين: ${stats.users} · رسايل: ${stats.messages} · بلاغات مفتوحة: ${stats.open} · محظورين: ${stats.blocks}</div>
${note ? `<p><strong>${esc(note)}</strong></p>` : ''}
<h2>البلاغات المفتوحة</h2>
${rows.length ? `<table><thead><tr><th>التاريخ</th><th>المُبلِّغ</th><th>النوع</th><th>الهدف</th><th>السبب</th><th>إجراء</th></tr></thead><tbody>${list}</tbody></table>` : '<p class="muted">مفيش بلاغات مفتوحة.</p>'}
<h2>حظر مستخدم بالـID</h2>
<form method="post" action="/admin/action"><input type="hidden" name="key" value="${esc(key)}"><input type="hidden" name="action" value="block_user">
<input name="target" placeholder="user id" required> <button class="danger">احظر</button></form>
<h2>رفع الحظر</h2>
<form method="post" action="/admin/action"><input type="hidden" name="key" value="${esc(key)}"><input type="hidden" name="action" value="unblock_user">
<input name="target" placeholder="user id" required> <button class="ok">ارفع الحظر</button></form>
<p class="muted">الحظر بيمنع المراسلة والمكالمات والظهور في الاكتشاف. <a href="/admin?key=${encodeURIComponent(key)}">تحديث</a></p>
<h2>رسايل التواصل من الموقع</h2>
${contactRows.length ? `<table><thead><tr><th>التاريخ</th><th>الاسم</th><th>الإيميل</th><th>الرسالة</th><th>إجراء</th></tr></thead><tbody>${contactRows.map((c) => `<tr>
<td class="muted">${esc(c.created_at.slice(0, 16).replace('T', ' '))}</td>
<td>${esc(c.name)}</td>
<td>${esc(c.email)}</td>
<td>${esc(c.body)}</td>
<td>
<form method="post" action="/admin/action"><input type="hidden" name="key" value="${esc(key)}"><input type="hidden" name="action" value="contact_done"><input type="hidden" name="target" value="${esc(c.id)}"><button class="ok">تم الرد</button></form>
<form method="post" action="/admin/action"><input type="hidden" name="key" value="${esc(key)}"><input type="hidden" name="action" value="contact_delete"><input type="hidden" name="target" value="${esc(c.id)}"><button class="danger">احذف</button></form>
</td></tr>`).join('')}</tbody></table>` : '<p class="muted">مفيش رسايل تواصل.</p>'}
</body></html>`;
}

async function adminData(env) {
  const contactRows = (await env.DB.prepare("SELECT * FROM contact_messages WHERE status != 'deleted' ORDER BY created_at DESC LIMIT 50").all()).results || [];
  const rows = (await env.DB.prepare(
    `SELECT r.*, u.name AS reporter_name,
       CASE WHEN r.target_type = 'message' THEN (SELECT m.sender_id FROM messages m WHERE m.id = r.target_id) ELSE r.target_id END AS target_owner
     FROM reports r LEFT JOIN users u ON u.id = r.reporter_id
     WHERE r.status = 'open' ORDER BY r.created_at DESC LIMIT 100`
  ).all()).results || [];
  const one = async (sql) => ((await env.DB.prepare(sql).first()) || {}).c || 0;
  const stats = {
    users: await one('SELECT COUNT(*) AS c FROM users WHERE deleted_at IS NULL'),
    messages: await one('SELECT COUNT(*) AS c FROM messages'),
    open: await one("SELECT COUNT(*) AS c FROM reports WHERE status = 'open'"),
    blocks: await one('SELECT COUNT(*) AS c FROM blocks'),
  };
  return { rows, stats, contactRows };
}

function adminCookie(req) {
  const raw = req.headers.get('Cookie') || '';
  const m = raw.match(/(?:^|;\s*)admin=([^;]+)/);
  return m ? m[1] : '';
}

async function adminAllowed(req, env) {
  const url = new URL(req.url);
  const key = url.searchParams.get('key') || '';
  if (env.ADMIN_KEY && keyOk(env, key)) return { ok: true, via: 'key' };
  const claims = await verifyToken(env.WISLA_JWT_SECRET, adminCookie(req));
  if (claims && typeof claims.uid === 'string' && claims.uid.startsWith('admin:')) return { ok: true, via: 'cookie' };
  return { ok: false };
}

const LOGIN_PAGE = (env) => {
  const clientId = (env.GOOGLE_CLIENT_IDS || '').split(',')[0].trim();
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>إشراف وصلة</title><style>${ADMIN_STYLE}</style>
<script src="https://accounts.google.com/gsi/client" async></script></head>
<body><h1>لوحة إشراف وصلة</h1>
<p class="muted">ادخل بحساب Google المالك (${esc(env.ADMIN_EMAIL || 'www.amramr9112000@gmail.com')}).</p>
<div id="gbtn"></div>
<p id="msg" class="muted"></p>
<script>
window.onload = function () {
  if (!window.google || !google.accounts) { document.getElementById('msg').textContent = 'مكتبة جوجل مش اتحملت، حدّث الصفحة.'; return; }
  google.accounts.id.initialize({ client_id: '${esc(clientId)}', callback: async function (res) {
    const r = await fetch('/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ credential: res.credential }) });
    if (r.ok) { location.href = '/admin'; } else { document.getElementById('msg').textContent = 'الحساب ده مش مسموح له.'; }
  }});
  google.accounts.id.renderButton(document.getElementById('gbtn'), { theme: 'filled_black', size: 'large', text: 'signin_with', locale: 'ar' });
};
</script></body></html>`;
};

route('GET', '/admin', async (req, env) => {
  const gate = await adminAllowed(req, env);
  if (!gate.ok) return html(LOGIN_PAGE(env), 401);
  const key = new URL(req.url).searchParams.get('key') || '';
  const { rows, stats, contactRows } = await adminData(env);
  return html(adminPage(env, key, rows, stats, '', contactRows));
});

route('POST', '/admin/login', async (req, env) => {
  const body = await readJson(req).catch(() => ({}));
  const credential = typeof body.credential === 'string' ? body.credential : '';
  if (!credential) fail(400, 'invalid', 'التوكن ناقص');
  const info = await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(credential)).then((r) => r.json()).catch(() => null);
  const allowed = String(env.ADMIN_EMAIL || 'www.amramr9112000@gmail.com').toLowerCase();
  if (!info || !info.email || String(info.email).toLowerCase() !== allowed) return json({ error: 'forbidden', message: 'الحساب مش مسموح' }, 403);
  const token = await issueToken(env.WISLA_JWT_SECRET, 'admin:' + info.email);
  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Set-Cookie': 'admin=' + token + '; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=43200',
    },
  });
});

route('POST', '/admin/action', async (req, env) => {
  const form = new URLSearchParams(await req.text());
  const key = form.get('key') || '';
  const gate = await adminAllowed(req, env);
  if (!gate.ok && !keyOk(env, key)) return html('<p>مش مسموح.</p>', 401);
  const action = form.get('action') || '';
  const target = (form.get('target') || '').trim();
  const report = (form.get('report') || '').trim();
  let note = '';
  if (action === 'delete_message' && target) {
    await env.DB.prepare('DELETE FROM messages WHERE id = ?').bind(target).run();
    note = 'اتحذفت الرسالة.';
  } else if (action === 'block_user' && target) {
    await env.DB.prepare('UPDATE users SET blocked_admin = 1 WHERE id = ?').bind(target).run();
    note = 'اتحظر المستخدم.';
  } else if (action === 'unblock_user' && target) {
    await env.DB.prepare('UPDATE users SET blocked_admin = 0 WHERE id = ?').bind(target).run();
    note = 'اترجع الحساب.';
  } else if (action === 'contact_done' && target) {
    await env.DB.prepare("UPDATE contact_messages SET status = 'done' WHERE id = ?").bind(target).run();
    note = 'الرسالة اتعلّمت كمتردود عليها.';
  } else if (action === 'contact_delete' && target) {
    await env.DB.prepare('DELETE FROM contact_messages WHERE id = ?').bind(target).run();
    note = 'الرسالة اتحذفت.';
  } else if (action === 'resolve' && report) {
    await env.DB.prepare("UPDATE reports SET status = 'resolved' WHERE id = ?").bind(report).run();
    note = 'البلاغ اتقفل.';
  } else if (action === 'dismiss' && report) {
    await env.DB.prepare("UPDATE reports SET status = 'dismissed' WHERE id = ?").bind(report).run();
    note = 'البلاغ اترفض.';
  }
  if (report && (action === 'delete_message' || action === 'block_user')) {
    await env.DB.prepare("UPDATE reports SET status = 'resolved' WHERE id = ?").bind(report).run();
  }
  const { rows, stats, contactRows } = await adminData(env);
  return html(adminPage(env, key, rows, stats, note, contactRows));
});

/* ------------------------------------------------------------- notifications */
const NOTIFY_COL = { message: 'notify_messages', follow: 'notify_follows', like: 'notify_posts', comment: 'notify_posts', invite: 'notify_rooms', room: 'notify_rooms' };

async function notify(env, userId, kind, title, body, actorId, refType, refId) {
  try {
    if (!userId || userId === actorId) return;
    const col = NOTIFY_COL[kind] || 'notify_messages';
    const u = await env.DB.prepare('SELECT ' + col + ' AS pref FROM users WHERE id = ?').bind(userId).first();
    if (u && u.pref === 0) return;
    await env.DB.prepare('INSERT INTO notifications (id, owner, kind, body, from_owner, created_at, title, ref_type, ref_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(uid(), userId, kind, String(body || '').slice(0, 200), actorId || '', nowIso(), String(title || '').slice(0, 120), refType || '', refId || '').run();
  } catch (e) {}
}

route('GET', '/api/notifications', async (req, env) => {
  const me = await currentUser(req, env);
  const url = new URL(req.url);
  const limit = Math.min(50, Math.max(1, Number(url.searchParams.get('limit')) || 30));
  const rows = (await env.DB.prepare('SELECT id, owner, kind, title, body, from_owner, ref_type, ref_id, created_at, read_at FROM notifications WHERE owner = ? ORDER BY created_at DESC LIMIT ?').bind(me.id, limit).all()).results || [];
  const ids = Array.from(new Set(rows.map(function (r) { return r.from_owner; }).filter(Boolean)));
  const people = {};
  if (ids.length) {
    const marks = ids.map(function () { return '?'; }).join(',');
    const users = (await env.DB.prepare('SELECT id, name, avatar_media_id FROM users WHERE id IN (' + marks + ')').bind(...ids).all()).results || [];
    for (const u of users) people[u.id] = { name: u.name, avatar: u.avatar_media_id ? '/media/' + u.avatar_media_id : null };
  }
  const unread = await env.DB.prepare('SELECT COUNT(*) AS n FROM notifications WHERE owner = ? AND read_at IS NULL').bind(me.id).first();
  return json({
    unread: (unread && unread.n) || 0,
    notifications: rows.map(function (r) {
      const p = people[r.from_owner] || {};
      return {
        id: r.id, kind: r.kind, title: r.title, body: r.body,
        actorName: p.name || '', actorAvatar: p.avatar || null,
        refType: r.ref_type, refId: r.ref_id, createdAt: r.created_at, read: !!r.read_at,
      };
    }),
  });
});

route('POST', '/api/notifications/read', async (req, env) => {
  const me = await currentUser(req, env);
  const body = await readJson(req).catch(function () { return {}; });
  const id = typeof body.id === 'string' ? body.id : '';
  if (id) {
    await env.DB.prepare('UPDATE notifications SET read_at = ? WHERE id = ? AND owner = ?').bind(nowIso(), id, me.id).run();
  } else {
    await env.DB.prepare('UPDATE notifications SET read_at = ? WHERE owner = ? AND read_at IS NULL').bind(nowIso(), me.id).run();
  }
  return json({ ok: true });
});

/* ----------------------------------------------------------------- discover */
function discoverJson(row, photos, interests, online) {
  return {
    id: row.id, name: row.name, bio: row.bio || '',
    age: row.birth_year ? (new Date().getFullYear() - row.birth_year) : null,
    avatar: row.avatar_media_id ? '/media/' + row.avatar_media_id : null,
    photos: (photos || []).map(function (m) { return '/media/' + m; }),
    interests: interests || [],
    gender: row.gender || '', country: row.country || '',
    verified: !!row.verified,
    online: !!online, following: !!row.following,
  };
}

route('GET', '/api/discover', async (req, env) => {
  const me = await currentUser(req, env);
  const url = new URL(req.url);
  const mode = url.searchParams.get('mode') === 'online' ? 'online' : 'recommend';
  const genderParam = url.searchParams.get('gender') || '';
  const gender = (genderParam === 'male' || genderParam === 'female') ? genderParam : '';
  const country = (url.searchParams.get('country') || '').trim().toLowerCase().slice(0, 40);
  const interest = (url.searchParams.get('interest') || '').trim().slice(0, 40);
  const limit = Math.min(30, Math.max(1, Number(url.searchParams.get('limit')) || 20));

  let sql = "SELECT u.id, u.name, u.bio, u.birth_year, u.avatar_media_id, u.gender, u.country, u.last_seen, u.verified,"
    + " (SELECT COUNT(*) FROM follows f WHERE f.follower_id = ? AND f.followee_id = u.id) AS following"
    + " FROM users u WHERE u.deleted_at IS NULL AND u.id <> ?"
    + " AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id = ? AND b.blocked_id = u.id) OR (b.blocker_id = u.id AND b.blocked_id = ?))";
  const binds = [me.id, me.id, me.id, me.id];
  if (gender) { sql += ' AND u.gender = ?'; binds.push(gender); }
  if (country) { sql += ' AND lower(u.country) = ?'; binds.push(country); }
  if (interest) { sql += ' AND EXISTS(SELECT 1 FROM interests i WHERE i.user_id = u.id AND i.interest = ?)'; binds.push(interest); }
  if (mode === 'online') {
    sql += ' AND u.last_seen IS NOT NULL AND u.last_seen > ? ORDER BY u.last_seen DESC LIMIT ?';
    binds.push(new Date(Date.now() - 15 * 60000).toISOString());
  } else {
    sql += ' ORDER BY u.created_at DESC LIMIT ?';
  }
  binds.push(limit);
  const rows = (await env.DB.prepare(sql).bind(...binds).all()).results || [];
  if (!rows.length) return json({ mode: mode, users: [] });

  const ids = rows.map(function (r) { return r.id; });
  const marks = ids.map(function () { return '?'; }).join(',');
  const iRows = (await env.DB.prepare('SELECT user_id, interest FROM interests WHERE user_id IN (' + marks + ')').bind(...ids).all()).results || [];
  const pRows = (await env.DB.prepare('SELECT user_id, media_id FROM user_photos WHERE user_id IN (' + marks + ') ORDER BY position').bind(...ids).all()).results || [];
  const iMap = {}, pMap = {};
  for (const r of iRows) { (iMap[r.user_id] = iMap[r.user_id] || []).push(r.interest); }
  for (const r of pRows) { (pMap[r.user_id] = pMap[r.user_id] || []).push(r.media_id); }
  const mine = new Set(((await env.DB.prepare('SELECT interest FROM interests WHERE user_id = ?').bind(me.id).all()).results || []).map(function (r) { return r.interest; }));
  const onlineCut = Date.now() - 15 * 60000;
  const out = rows.map(function (r) {
    return { row: r, inter: iMap[r.id] || [], photos: pMap[r.id] || [], online: !!(r.last_seen && Date.parse(r.last_seen) > onlineCut) };
  });
  if (mode === 'recommend') {
    out.sort(function (a, b) {
      const sa = a.inter.filter(function (x) { return mine.has(x); }).length;
      const sb = b.inter.filter(function (x) { return mine.has(x); }).length;
      if (sb !== sa) return sb - sa;
      return a.online === b.online ? 0 : (a.online ? -1 : 1);
    });
  }
  return json({ mode: mode, users: out.map(function (o) { return discoverJson(o.row, o.photos, o.inter, o.online); }) });
});

route('POST', '/api/me/photos', async (req, env) => {
  const me = await currentUser(req, env);
  const body = await readJson(req);
  const mediaId = cleanText(body.mediaId, 80, 'mediaId');
  const media = await env.DB.prepare('SELECT id FROM media WHERE id = ? AND owner_id = ?').bind(mediaId, me.id).first();
  if (!media) fail(400, 'invalid_media', 'الصورة مش موجودة');
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM user_photos WHERE user_id = ?').bind(me.id).first();
  const count = (n && n.n) || 0;
  if (count >= 3) fail(400, 'too_many', 'أقصى ٣ صور');
  await env.DB.prepare('INSERT OR IGNORE INTO user_photos (user_id, media_id, position) VALUES (?, ?, ?)').bind(me.id, mediaId, count).run();
  const rows = (await env.DB.prepare('SELECT media_id FROM user_photos WHERE user_id = ? ORDER BY position').bind(me.id).all()).results || [];
  return json({ photos: rows.map(function (r) { return '/media/' + r.media_id; }) }, 201);
});

route('DELETE', '/api/me/photos/:id', async (req, env, params) => {
  const me = await currentUser(req, env);
  await env.DB.prepare('DELETE FROM user_photos WHERE user_id = ? AND media_id = ?').bind(me.id, params.id).run();
  const rows = (await env.DB.prepare('SELECT media_id FROM user_photos WHERE user_id = ? ORDER BY position').bind(me.id).all()).results || [];
  return json({ photos: rows.map(function (r) { return '/media/' + r.media_id; }) });
});

/* -------------------------------------------------------------- leaderboard */
route('GET', '/api/leaderboard', async (req, env) => {
  await currentUser(req, env);
  const url = new URL(req.url);
  const kindParam = url.searchParams.get('kind') || 'gifts';
  const kind = ['gifts', 'received', 'active'].includes(kindParam) ? kindParam : 'gifts';
  const days = Math.min(30, Math.max(1, Number(url.searchParams.get('days')) || 7));
  const since = new Date(Date.now() - days * 86400000).toISOString();
  let rows = [];
  if (kind === 'gifts' || kind === 'received') {
    const col = kind === 'gifts' ? 'from_owner' : 'to_owner';
    rows = (await env.DB.prepare(
      'SELECT ' + col + ' AS user_id, SUM(amount) AS score FROM coin_ledger WHERE kind = ? AND created_at >= ? GROUP BY ' + col + ' ORDER BY score DESC LIMIT 20'
    ).bind('gift', since).all()).results || [];
  } else {
    rows = (await env.DB.prepare(
      "SELECT user_id, COUNT(*) AS score FROM ("
      + " SELECT sender_id AS user_id FROM messages WHERE created_at >= ?"
      + " UNION ALL SELECT author_id AS user_id FROM posts WHERE created_at >= ? AND deleted_at IS NULL"
      + " UNION ALL SELECT author_id AS user_id FROM post_comments WHERE created_at >= ? AND deleted_at IS NULL"
      + ") GROUP BY user_id ORDER BY score DESC LIMIT 20"
    ).bind(since, since, since).all()).results || [];
  }
  const ids = rows.map(function (r) { return r.user_id; }).filter(Boolean);
  const names = {};
  if (ids.length) {
    const marks = ids.map(function () { return '?'; }).join(',');
    const users = (await env.DB.prepare('SELECT id, name, avatar_media_id FROM users WHERE id IN (' + marks + ')').bind(...ids).all()).results || [];
    for (const u of users) names[u.id] = { name: u.name, avatar: u.avatar_media_id ? '/media/' + u.avatar_media_id : null };
  }
  const entries = rows.filter(function (r) { return r.user_id && names[r.user_id]; }).map(function (r, i) {
    return { rank: i + 1, userId: r.user_id, name: names[r.user_id].name, avatar: names[r.user_id].avatar, score: r.score || 0 };
  });
  return json({ kind: kind, days: days, since: since, entries: entries });
});

/* ------------------------------------------------------------------- posts */
const POST_VIS = { everyone: 1, followers: 1, friends: 1 };
const MAX_POST_MEDIA = 4;

const POST_SELECT = "SELECT p.id, p.author_id, p.body, p.visibility, p.created_at, u.name AS author_name, u.avatar_media_id AS author_avatar, u.verified AS author_verified,"
  + " (SELECT COUNT(*) FROM post_likes l WHERE l.post_id = p.id) AS likes,"
  + " (SELECT COUNT(*) FROM post_comments c WHERE c.post_id = p.id AND c.deleted_at IS NULL) AS comments,"
  + " (SELECT COUNT(*) FROM post_shares s WHERE s.post_id = p.id) AS shares,"
  + " EXISTS(SELECT 1 FROM post_likes l2 WHERE l2.post_id = p.id AND l2.user_id = ?) AS liked,"
  + " EXISTS(SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.followee_id = p.author_id) AS following_author"
  + " FROM posts p JOIN users u ON u.id = p.author_id WHERE p.deleted_at IS NULL AND u.deleted_at IS NULL";

function postJson(row, media) {
  return {
    id: row.id, authorId: row.author_id, authorName: row.author_name,
    authorAvatar: row.author_avatar ? '/media/' + row.author_avatar : null,
    authorVerified: !!row.author_verified,
    body: row.body, visibility: row.visibility, createdAt: row.created_at,
    likes: row.likes || 0, comments: row.comments || 0, shares: row.shares || 0,
    liked: !!row.liked, followingAuthor: !!row.following_author,
    media: (media || []).map(function (m) { return '/media/' + m; }),
  };
}

async function postsWithMedia(env, rows) {
  const out = [];
  if (!rows.length) return out;
  const ids = rows.map(function (r) { return r.id; });
  const marks = ids.map(function () { return '?'; }).join(',');
  const mediaRows = (await env.DB.prepare('SELECT post_id, media_id FROM post_media WHERE post_id IN (' + marks + ') ORDER BY position').bind(...ids).all()).results || [];
  const byPost = {};
  for (const m of mediaRows) { (byPost[m.post_id] = byPost[m.post_id] || []).push(m.media_id); }
  for (const r of rows) out.push(postJson(r, byPost[r.id]));
  return out;
}

async function loadPost(env, id, meId) {
  const row = await env.DB.prepare(POST_SELECT + ' AND p.id = ?').bind(meId, meId, id).first();
  if (!row) return null;
  const list = await postsWithMedia(env, [row]);
  return list[0];
}

route('POST', '/api/posts', async (req, env) => {
  const me = await currentUser(req, env);
  const muteRow = await env.DB.prepare('SELECT muted_until FROM mod_state WHERE user_id = ?').bind(me.id).first();
  if (muteRow && muteRow.muted_until && Date.parse(muteRow.muted_until) > Date.now()) fail(403, 'muted', 'أنت مكتوم من الإشراف مؤقتًا');
  rateLimit('post:' + me.id, 20, 600000);
  const body = await readJson(req);
  const text = typeof body.body === 'string' ? cleanText(body.body, 2000, 'body') : '';
  const rawMedia = Array.isArray(body.mediaIds) ? body.mediaIds.filter(function (x) { return typeof x === 'string'; }).slice(0, MAX_POST_MEDIA) : [];
  if (!text && !rawMedia.length) fail(400, 'empty', 'المنشور فاضي');
  const visibility = POST_VIS[body.visibility] ? body.visibility : 'everyone';
  const hit = blockedText(text);
  if (hit) {
    await flagContent(env, me.id, hit, text);
    fail(422, 'blocked_content', 'المنشور فيه محتوى ممنوع ومش هيتنشر. البلاغ اتحوّل للإشراف.');
  }
  for (const mid of rawMedia) {
    const owned = await env.DB.prepare('SELECT id FROM media WHERE id = ? AND owner_id = ?').bind(mid, me.id).first();
    if (!owned) fail(400, 'invalid_media', 'الصورة مش موجودة');
  }
  const id = uid();
  const createdAt = nowIso();
  await env.DB.prepare('INSERT INTO posts (id, author_id, body, visibility, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(id, me.id, text, visibility, createdAt).run();
  for (let i = 0; i < rawMedia.length; i++) {
    await env.DB.prepare('INSERT OR IGNORE INTO post_media (post_id, media_id, position) VALUES (?, ?, ?)').bind(id, rawMedia[i], i).run();
  }
  return json({ post: await loadPost(env, id, me.id) }, 201);
});

route('GET', '/api/feed', async (req, env) => {
  const me = await currentUser(req, env);
  const url = new URL(req.url);
  const following = url.searchParams.get('mode') === 'following' ? 1 : 0;
  const before = url.searchParams.get('before') || '9999-12-31T23:59:59.999Z';
  const sql = POST_SELECT
    + " AND p.created_at < ?"
    + " AND (? = 0 OR p.author_id = ? OR EXISTS(SELECT 1 FROM follows f0 WHERE f0.follower_id = ? AND f0.followee_id = p.author_id))"
    + " AND (p.author_id = ? OR p.visibility = 'everyone'"
    + "   OR (p.visibility = 'followers' AND EXISTS(SELECT 1 FROM follows f1 WHERE f1.follower_id = p.author_id AND f1.followee_id = ?))"
    + "   OR (p.visibility = 'friends' AND EXISTS(SELECT 1 FROM follows f2 WHERE f2.follower_id = p.author_id AND f2.followee_id = ?)"
    + "       AND EXISTS(SELECT 1 FROM follows f3 WHERE f3.follower_id = ? AND f3.followee_id = p.author_id)))"
    + " ORDER BY p.created_at DESC LIMIT 20";
  const rows = (await env.DB.prepare(sql).bind(me.id, me.id, before, following, me.id, me.id, me.id, me.id, me.id, me.id).all()).results || [];
  const blocked = new Set(((await env.DB.prepare('SELECT blocked_id FROM blocks WHERE blocker_id = ?').bind(me.id).all()).results || []).map(function (b) { return b.blocked_id; }));
  const visible = rows.filter(function (r) { return !blocked.has(r.author_id); });
  return json({ posts: await postsWithMedia(env, visible), next: visible.length ? visible[visible.length - 1].created_at : null });
});

route('GET', '/api/posts/:id', async (req, env, params) => {
  const me = await currentUser(req, env);
  const post = await loadPost(env, params.id, me.id);
  if (!post) fail(404, 'not_found', 'المنشور مش موجود');
  return json({ post: post });
});

route('DELETE', '/api/posts/:id', async (req, env, params) => {
  const me = await currentUser(req, env);
  const row = await env.DB.prepare('SELECT id, author_id FROM posts WHERE id = ? AND deleted_at IS NULL').bind(params.id).first();
  if (!row) fail(404, 'not_found', 'المنشور مش موجود');
  const role = await roleOf(env, me);
  const isOwner = row.author_id === me.id;
  if (!isOwner && (ROLE_RANK[role] || 0) < 1) fail(403, 'forbidden', 'مش منشورك');
  await env.DB.prepare('UPDATE posts SET deleted_at = ? WHERE id = ?').bind(nowIso(), params.id).run();
  if (!isOwner) await logMod(env, me, 'delete_post', row.author_id, '', 'اتحذف منشور');
  return json({ ok: true, deleted: params.id });
});

route('POST', '/api/posts/:id/like', async (req, env, params) => {
  const me = await currentUser(req, env);
  try {
    const p = await env.DB.prepare('SELECT author_id FROM posts WHERE id = ?').bind(params.id).first();
    if (p) await notify(env, p.author_id, 'like', me.name, 'عمل لايك على منشورك', me.id, 'post', params.id);
  } catch (e) {}
  await env.DB.prepare('INSERT OR IGNORE INTO post_likes (post_id, user_id, created_at) VALUES (?, ?, ?)').bind(params.id, me.id, nowIso()).run();
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM post_likes WHERE post_id = ?').bind(params.id).first();
  return json({ liked: true, likes: (n && n.n) || 0 });
});

route('DELETE', '/api/posts/:id/like', async (req, env, params) => {
  const me = await currentUser(req, env);
  await env.DB.prepare('DELETE FROM post_likes WHERE post_id = ? AND user_id = ?').bind(params.id, me.id).run();
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM post_likes WHERE post_id = ?').bind(params.id).first();
  return json({ liked: false, likes: (n && n.n) || 0 });
});

route('GET', '/api/posts/:id/comments', async (req, env, params) => {
  await currentUser(req, env);
  const rows = (await env.DB.prepare('SELECT c.id, c.author_id, c.body, c.created_at, u.name AS author_name, u.avatar_media_id AS avatar FROM post_comments c JOIN users u ON u.id = c.author_id WHERE c.post_id = ? AND c.deleted_at IS NULL ORDER BY c.created_at ASC LIMIT 100').bind(params.id).all()).results || [];
  return json({ comments: rows.map(function (c) { return { id: c.id, authorId: c.author_id, authorName: c.author_name, avatar: c.avatar ? '/media/' + c.avatar : null, body: c.body, createdAt: c.created_at }; }) });
});

route('POST', '/api/posts/:id/comments', async (req, env, params) => {
  const me = await currentUser(req, env);
  const muteRow = await env.DB.prepare('SELECT muted_until FROM mod_state WHERE user_id = ?').bind(me.id).first();
  if (muteRow && muteRow.muted_until && Date.parse(muteRow.muted_until) > Date.now()) fail(403, 'muted', 'أنت مكتوم من الإشراف مؤقتًا');
  rateLimit('comment:' + me.id, 60, 600000);
  const body = await readJson(req);
  const text = cleanText(body.body, 500, 'body');
  if (!text) fail(400, 'empty', 'التعليق فاضي');
  const hit = blockedText(text);
  if (hit) { await flagContent(env, me.id, hit, text); fail(422, 'blocked_content', 'التعليق فيه محتوى ممنوع.'); }
  const exists = await env.DB.prepare('SELECT id FROM posts WHERE id = ? AND deleted_at IS NULL').bind(params.id).first();
  if (!exists) fail(404, 'not_found', 'المنشور مش موجود');
  const id = uid();
  const created = nowIso();
  try {
    const p = await env.DB.prepare('SELECT author_id FROM posts WHERE id = ?').bind(params.id).first();
    if (p) await notify(env, p.author_id, 'comment', me.name, text, me.id, 'post', params.id);
  } catch (e) {}
  await env.DB.prepare('INSERT INTO post_comments (id, post_id, author_id, body, created_at) VALUES (?, ?, ?, ?, ?)').bind(id, params.id, me.id, text, created).run();
  return json({ comment: { id: id, authorId: me.id, authorName: me.name, avatar: me.avatar_media_id ? '/media/' + me.avatar_media_id : null, body: text, createdAt: created } }, 201);
});

route('POST', '/api/posts/:id/share', async (req, env, params) => {
  const me = await currentUser(req, env);
  const post = await env.DB.prepare('SELECT id FROM posts WHERE id = ? AND deleted_at IS NULL').bind(params.id).first();
  if (!post) fail(404, 'not_found', 'المنشور مش موجود');
  await env.DB.prepare('INSERT INTO post_shares (id, post_id, user_id, created_at) VALUES (?, ?, ?, ?)').bind(uid(), params.id, me.id, nowIso()).run();
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM post_shares WHERE post_id = ?').bind(params.id).first();
  return json({ shared: true, shares: (n && n.n) || 0 });
});

/* ------------------------------------------------------------------- admin */
const ROLE_RANK = { user: 0, moderator: 1, admin: 2 };
const ROLE_AR = { user: 'مستخدم', moderator: 'مشرف', admin: 'أدمن' };

function ownerEmails(env) {
  return String(env.OWNER_EMAILS || 'www.amramr9112000@gmail.com')
    .split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
}

async function roleOf(env, row) {
  let role = row.role || 'user';
  if (role !== 'admin' && ownerEmails(env).includes(String(row.email || '').toLowerCase())) {
    await env.DB.prepare("UPDATE users SET role = 'admin' WHERE id = ?").bind(row.id).run();
    role = 'admin';
  }
  return role;
}

async function modStateOf(env, userId) {
  const row = await env.DB.prepare('SELECT muted_until, banned_until FROM mod_state WHERE user_id = ?').bind(userId).first();
  const now = Date.now();
  return {
    muted: !!(row && row.muted_until && Date.parse(row.muted_until) > now),
    banned: !!(row && row.banned_until && Date.parse(row.banned_until) > now),
    mutedUntil: row ? row.muted_until : null,
    bannedUntil: row ? row.banned_until : null,
  };
}

async function requireRole(req, env, min) {
  const me = await currentUser(req, env);
  const role = await roleOf(env, me);
  if ((ROLE_RANK[role] || 0) < ROLE_RANK[min]) fail(403, 'forbidden', 'مالكش صلاحية للخطوة دي');
  return { me: me, role: role };
}

async function logMod(env, actor, action, targetId, targetLabel, note) {
  try {
    await env.DB.prepare('INSERT INTO mod_actions (id, actor_id, actor_name, action, target_user_id, target_label, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(uid(), actor.id, actor.name || '', action, targetId || '', targetLabel || '', note || '', nowIso()).run();
  } catch (e) {}
}

async function kickFromRooms(env, owner) {
  const base = env.ROOMS_URL || 'https://wisla-rooms.amramr9112000.workers.dev';
  try {
    const res = await fetch(base + '/admin/kick', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-admin-key': String(env.ROOMS_ADMIN_KEY || '') },
      body: JSON.stringify({ owner: owner, minutes: 15 }),
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, kicked: data.kicked || 0 };
  } catch (e) { return { ok: false, kicked: 0 }; }
}

route('GET', '/api/admin/me', async (req, env) => {
  const me = await currentUser(req, env);
  const role = await roleOf(env, me);
  const st = await modStateOf(env, me.id);
  return json({ role: role, roleLabel: ROLE_AR[role] || role, canModerate: (ROLE_RANK[role] || 0) >= 1,
    canAdmin: (ROLE_RANK[role] || 0) >= 2, muted: st.muted, mutedUntil: st.mutedUntil });
});

route('GET', '/api/admin/users', async (req, env) => {
  await requireRole(req, env, 'admin');
  const url = new URL(req.url);
  const q = (url.searchParams.get('q') || '').trim().toLowerCase();
  const rows = q
    ? (await env.DB.prepare('SELECT id, email, name, role, blocked_admin, verified, created_at FROM users WHERE lower(name) LIKE ? OR lower(email) LIKE ? ORDER BY created_at DESC LIMIT 60').bind('%' + q + '%', '%' + q + '%').all()).results || []
    : (await env.DB.prepare('SELECT id, email, name, role, blocked_admin, verified, created_at FROM users ORDER BY created_at DESC LIMIT 60').all()).results || [];
  const states = (await env.DB.prepare('SELECT * FROM mod_state').all()).results || [];
  const byId = {};
  for (const st of states) byId[st.user_id] = st;
  const now = Date.now();
  return json({ users: rows.map((r) => {
    const st = byId[r.id] || {};
    return {
      id: r.id, name: r.name, email: r.email, role: r.role || 'user', verified: !!r.verified,
      banned: !!r.blocked_admin || !!(st.banned_until && Date.parse(st.banned_until) > now),
      muted: !!(st.muted_until && Date.parse(st.muted_until) > now),
      mutedUntil: st.muted_until || null,
      createdAt: r.created_at,
    };
  }) });
});

route('POST', '/api/admin/role', async (req, env) => {
  const gate = await requireRole(req, env, 'admin');
  const body = await readJson(req);
  const targetId = cleanText(body.userId, 80, 'userId');
  const role = ['user', 'moderator', 'admin'].includes(body.role) ? body.role : null;
  if (!role) fail(400, 'invalid', 'الدور غير معروف');
  const row = await env.DB.prepare('SELECT id, name, email, role FROM users WHERE id = ?').bind(targetId).first();
  if (!row) fail(404, 'not_found', 'المستخدم مش موجود');
  if (targetId === gate.me.id && role !== 'admin') fail(400, 'invalid', 'مش ممكن تشيل صلاحية الأدمن من نفسك');
  if (row.role === 'admin' && role !== 'admin' && ownerEmails(env).includes(String(row.email || '').toLowerCase())) {
    fail(400, 'invalid', 'صاحب التطبيق لازم يفضل أدمن');
  }
  await env.DB.prepare('UPDATE users SET role = ? WHERE id = ?').bind(role, targetId).run();
  await logMod(env, gate.me, 'role:' + role, targetId, row.name, 'الدور بقى ' + (ROLE_AR[role] || role));
  return json({ ok: true, userId: targetId, role: role });
});

route('POST', '/api/admin/moderate', async (req, env) => {
  const gate = await requireRole(req, env, 'moderator');
  const body = await readJson(req);
  const action = String(body.action || '');
  const minutes = Math.min(43200, Math.max(0, Number(body.minutes) || 0));
  const reason = typeof body.reason === 'string' ? cleanText(body.reason, 200, 'reason') : '';
  const targetId = body.userId ? cleanText(body.userId, 80, 'userId') : '';
  let target = null;
  if (targetId) target = await env.DB.prepare('SELECT id, name, email, role FROM users WHERE id = ?').bind(targetId).first();
  const needsTarget = ['mute', 'unmute', 'ban', 'unban', 'kick', 'warn'].includes(action);
  if (needsTarget && !target) fail(404, 'not_found', 'المستخدم مش موجود');
  if (target) {
    const mine = ROLE_RANK[gate.role] || 0;
    const theirs = ROLE_RANK[target.role || 'user'] || 0;
    if (theirs >= mine && target.id !== gate.me.id) fail(403, 'forbidden', 'مش ممكن تعمل ده مع حد في نفس مستواك أو أعلى');
    if (target.id === gate.me.id && action !== 'warn') fail(400, 'invalid', 'مش ممكن تعمل ده مع نفسك');
  }
  const now = Date.now();
  let note = '';
  if (action === 'mute') {
    const until = new Date(now + (minutes || 60) * 60000).toISOString();
    await env.DB.prepare('INSERT INTO mod_state (user_id, muted_until, updated_at) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET muted_until = ?, updated_at = ?')
      .bind(target.id, until, nowIso(), until, nowIso()).run();
    note = 'كتم لحد ' + until + (reason ? ' — ' + reason : '');
  } else if (action === 'unmute') {
    await env.DB.prepare('UPDATE mod_state SET muted_until = NULL, updated_at = ? WHERE user_id = ?').bind(nowIso(), target.id).run();
    note = 'فك الكتم';
  } else if (action === 'ban') {
    const until = minutes ? new Date(now + minutes * 60000).toISOString() : null;
    await env.DB.prepare('INSERT INTO mod_state (user_id, banned_until, reason, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET banned_until = ?, reason = ?, updated_at = ?')
      .bind(target.id, until, reason, nowIso(), until, reason, nowIso()).run();
    if (!minutes) await env.DB.prepare('UPDATE users SET blocked_admin = 1 WHERE id = ?').bind(target.id).run();
    note = (minutes ? 'حظر مؤقت لحد ' + until : 'حظر دائم') + (reason ? ' — ' + reason : '');
  } else if (action === 'unban') {
    await env.DB.batch([
      env.DB.prepare('UPDATE users SET blocked_admin = 0 WHERE id = ?').bind(target.id),
      env.DB.prepare('UPDATE mod_state SET banned_until = NULL, updated_at = ? WHERE user_id = ?').bind(nowIso(), target.id),
    ]);
    note = 'فك الحظر';
  } else if (action === 'kick') {
    const res = await kickFromRooms(env, target.id);
    note = 'طرد من الغرف — اتصالات مقفولة: ' + res.kicked;
  } else if (action === 'warn') {
    note = 'إنذار' + (reason ? ': ' + reason : '');
  } else if (action === 'delete_post') {
    const postId = cleanText(body.postId, 80, 'postId');
    const post = await env.DB.prepare('SELECT id, author_id, body FROM posts WHERE id = ? AND deleted_at IS NULL').bind(postId).first();
    if (!post) fail(404, 'not_found', 'المنشور مش موجود');
    await env.DB.prepare('UPDATE posts SET deleted_at = ? WHERE id = ?').bind(nowIso(), postId).run();
    await logMod(env, gate.me, 'delete_post', post.author_id, '', 'اتحذف منشور: ' + String(post.body || '').slice(0, 80));
    return json({ ok: true, action: action, deleted: postId });
  } else if (action === 'delete_message') {
    const messageId = cleanText(body.messageId, 80, 'messageId');
    const msg = await env.DB.prepare('SELECT id, sender_id, body FROM messages WHERE id = ?').bind(messageId).first();
    if (!msg) fail(404, 'not_found', 'الرسالة مش موجودة');
    await env.DB.prepare('DELETE FROM messages WHERE id = ?').bind(messageId).run();
    await logMod(env, gate.me, 'delete_message', msg.sender_id, '', 'اتحذفت رسالة: ' + String(msg.body || '').slice(0, 80));
    return json({ ok: true, action: action, deleted: messageId });
  } else {
    fail(400, 'invalid', 'الإجراء غير معروف');
  }
  await logMod(env, gate.me, action, target ? target.id : '', target ? target.name : '', note);
  return json({ ok: true, action: action, note: note });
});

route('GET', '/api/admin/reports', async (req, env) => {
  await requireRole(req, env, 'moderator');
  const url = new URL(req.url);
  const status = ['open', 'resolved', 'dismissed'].includes(url.searchParams.get('status')) ? url.searchParams.get('status') : 'open';
  const rows = (await env.DB.prepare(
    'SELECT r.id, r.reporter_id, r.target_type, r.target_id, r.reason, r.details, r.created_at, r.status, u.name AS target_name, u.email AS target_email FROM reports r LEFT JOIN users u ON u.id = r.target_id WHERE r.status = ? ORDER BY r.created_at DESC LIMIT 80'
  ).bind(status).all()).results || [];
  return json({ reports: rows.map((r) => ({
    id: r.id, reporterId: r.reporter_id, targetType: r.target_type, targetId: r.target_id,
    targetName: r.target_name || '', targetEmail: r.target_email || '',
    reason: r.reason, details: r.details, createdAt: r.created_at, status: r.status,
  })) });
});

route('POST', '/api/admin/reports/resolve', async (req, env) => {
  const gate = await requireRole(req, env, 'moderator');
  const body = await readJson(req);
  const id = cleanText(body.id, 80, 'id');
  const status = body.status === 'dismissed' ? 'dismissed' : 'resolved';
  const row = await env.DB.prepare('SELECT id, target_id, reason FROM reports WHERE id = ?').bind(id).first();
  if (!row) fail(404, 'not_found', 'البلاغ مش موجود');
  await env.DB.prepare('UPDATE reports SET status = ? WHERE id = ?').bind(status, id).run();
  await logMod(env, gate.me, 'report:' + status, row.target_id || '', '', 'بلاغ ' + row.reason);
  return json({ ok: true, id: id, status: status });
});

route('POST', '/api/admin/verify', async (req, env) => {
  const gate = await requireRole(req, env, 'admin');
  const body = await readJson(req);
  const userId = cleanText(body.userId, 80, 'userId');
  const on = !!body.verified;
  const row = await env.DB.prepare('SELECT id, name FROM users WHERE id = ?').bind(userId).first();
  if (!row) fail(404, 'not_found', 'المستخدم مش موجود');
  await env.DB.prepare('UPDATE users SET verified = ? WHERE id = ?').bind(on ? 1 : 0, userId).run();
  await logMod(env, gate.me, on ? 'verify' : 'unverify', userId, row.name, on ? 'اتوثّق' : 'اتشال التوثيق');
  return json({ ok: true, userId: userId, verified: on });
});

route('GET', '/api/admin/audit', async (req, env) => {
  const gate = await requireRole(req, env, 'moderator');
  const url = new URL(req.url);
  const limit = Math.min(200, Math.max(1, Number(url.searchParams.get('limit')) || 80));
  const rows = (ROLE_RANK[gate.role] >= 2
    ? await env.DB.prepare('SELECT * FROM mod_actions ORDER BY created_at DESC LIMIT ?').bind(limit).all()
    : await env.DB.prepare('SELECT * FROM mod_actions WHERE actor_id = ? ORDER BY created_at DESC LIMIT ?').bind(gate.me.id, limit).all()).results || [];
  return json({ actions: rows.map((r) => ({
    id: r.id, actorId: r.actor_id, actorName: r.actor_name, action: r.action,
    targetUserId: r.target_user_id, targetLabel: r.target_label, note: r.note, createdAt: r.created_at,
  })) });
});

/* --------------------------------------------------------------- entrypoint */
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS' } });
    }
    const matched = matchRoute(request.method, url.pathname);
    if (!matched) return json({ error: 'not_found', message: 'المسار مش موجود' }, 404);
    try {
      return await matched.handler(request, env, matched.params, ctx);
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.code, message: err.message }, err.status);
      return json({ error: 'server_error', message: 'حصل خطأ في السيرفر' }, 500);
    }
  },
};
