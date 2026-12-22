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
    id: row.id, name: row.name, bio: row.bio, language: row.language,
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
  return row;
}

/* ------------------------------------------------------------------- media */
function sniff(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: 'image/jpeg', kind: 'image' };
  if (buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return { mime: 'image/png', kind: 'image' };
  if (buf.length > 12 && dec.decode(buf.slice(0, 4)) === 'RIFF' && dec.decode(buf.slice(8, 12)) === 'WEBP') return { mime: 'image/webp', kind: 'image' };
  return null;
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
  const birthYear = Number(body.birthYear);
  const thisYear = new Date().getFullYear();
  if (!Number.isInteger(birthYear) || birthYear < thisYear - 100 || birthYear > thisYear) fail(400, 'invalid_birth_year', 'سنة الميلاد غير صحيحة');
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
  return json({ token: await issueToken(env.WISLA_JWT_SECRET, id), user: await publicUser(env, row, id, await interestsFor(env, [id])) }, 201);
});

route('POST', '/api/auth/login', async (req, env) => {
  rateLimit('login:' + (req.headers.get('CF-Connecting-IP') || 'x'), 12, 600000);
  const body = await readJson(req);
  const email = cleanText(body.email, 120, 'email').toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';
  const row = await env.DB.prepare('SELECT * FROM users WHERE email = ? AND deleted_at IS NULL').bind(email).first();
  if (!row || !(await verifyPassword(password, row.password_salt, row.password_hash))) fail(401, 'bad_credentials', 'الإيميل أو الباسورد غلط');
  return json({ token: await issueToken(env.WISLA_JWT_SECRET, row.id), user: await publicUser(env, row, row.id, await interestsFor(env, [row.id])) });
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
  return json({ token: await issueToken(env.WISLA_JWT_SECRET, row.id), user: await publicUser(env, row, row.id, await interestsFor(env, [row.id])), created: !row.birth_year });
});

route('GET', '/api/me', async (req, env) => {
  const me = await currentUser(req, env);
  return json({ user: await publicUser(env, me, me.id, await interestsFor(env, [me.id])), privacy: { showInterests: !!me.show_interests, allowMessagesFrom: me.allow_messages_from }, email: me.email });
});

route('PATCH', '/api/me', async (req, env) => {
  const me = await currentUser(req, env);
  const body = await readJson(req);
  const sets = [];
  const vals = [];
  if (body.name !== undefined) { const n = cleanText(body.name, 40, 'name'); if (n.length < 2) fail(400, 'invalid_name', 'الاسم قصير أوي'); sets.push('name = ?'); vals.push(n); }
  if (body.bio !== undefined) { sets.push('bio = ?'); vals.push(cleanText(body.bio, 280, 'bio')); }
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

route('POST', '/api/users/:id/follow', async (req, env, params) => {
  const me = await currentUser(req, env);
  if (params.id === me.id) fail(400, 'invalid', 'مش ممكن تتابع نفسك');
  const target = await env.DB.prepare('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL').bind(params.id).first();
  if (!target) fail(404, 'not_found', 'المستخدم مش موجود');
  await env.DB.prepare('INSERT OR IGNORE INTO follows (follower_id, followee_id, created_at) VALUES (?, ?, ?)').bind(me.id, params.id, nowIso()).run();
  return json({ following: true });
});

route('DELETE', '/api/users/:id/follow', async (req, env, params) => {
  const me = await currentUser(req, env);
  await env.DB.prepare('DELETE FROM follows WHERE follower_id = ? AND followee_id = ?').bind(me.id, params.id).run();
  return json({ following: false });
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

route('POST', '/api/reports', async (req, env) => {
  const me = await currentUser(req, env);
  const body = await readJson(req);
  const targetType = body.targetType === 'user' || body.targetType === 'message' ? body.targetType : null;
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

route('POST', '/api/conversations/:id/messages', async (req, env, params) => {
  const me = await currentUser(req, env);
  if (!(await memberOf(env, params.id, me.id))) fail(403, 'forbidden', 'مش عضو في المحادثة دي');
  rateLimit('msg:' + me.id, 120, 60000);
  const body = await readJson(req);
  const text = typeof body.text === 'string' ? cleanText(body.text, 2000, 'text') : '';
  const mediaId = typeof body.mediaId === 'string' ? body.mediaId : null;
  if (!text && !mediaId) fail(400, 'empty', 'الرسالة فاضية');
  if (mediaId) {
    const media = await env.DB.prepare('SELECT id FROM media WHERE id = ? AND owner_id = ?').bind(mediaId, me.id).first();
    if (!media) fail(400, 'invalid_media', 'الملف مش موجود');
  }
  const id = uid();
  const createdAt = nowIso();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO messages (id, conversation_id, sender_id, body, media_id, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(id, params.id, me.id, text, mediaId, createdAt),
    env.DB.prepare('UPDATE conversations SET last_message_at = ? WHERE id = ?').bind(createdAt, params.id),
  ]);
  const row = await env.DB.prepare('SELECT * FROM messages WHERE id = ?').bind(id).first();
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

route('POST', '/api/calls/invite', async (req, env) => {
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
  return json({ call: { id, kind: 'invite', status: 'ringing', role: 'caller', peerId, updatedAt: now } }, 201);
});

route('POST', '/api/calls/random', async (req, env) => {
  const me = await currentUser(req, env);
  rateLimit('random:' + me.id, 30, 60000);
  const waiting = await env.DB.prepare("SELECT * FROM calls WHERE kind = 'random' AND status = 'waiting' AND a_id != ? ORDER BY created_at ASC LIMIT 1").bind(me.id).first();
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

/* --------------------------------------------------------------- entrypoint */
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS' } });
    }
    const matched = matchRoute(request.method, url.pathname);
    if (!matched) return json({ error: 'not_found', message: 'المسار مش موجود' }, 404);
    try {
      return await matched.handler(request, env, matched.params);
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.code, message: err.message }, err.status);
      return json({ error: 'server_error', message: 'حصل خطأ في السيرفر' }, 500);
    }
  },
};
