'use strict';
/**
 * Wisla (وصلة) API - Phase 1
 * Zero external dependencies: node:http + node:sqlite + node:crypto.
 * Run: node --experimental-sqlite src/server.js
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { getDb } = require('./db');
const { MEDIA_DIR, PORT } = require('./config');
const { hashPassword, verifyPassword, issueToken, verifyToken } = require('./auth');

const MAX_JSON = 256 * 1024;
const MAX_IMAGE = 8 * 1024 * 1024;
const MAX_VIDEO = 25 * 1024 * 1024;
const MAX_INTERESTS = 8;

class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
const fail = (status, code, message) => {
  throw new HttpError(status, code, message);
};
const uid = () => crypto.randomUUID();
const nowIso = () => new Date().toISOString();

/* ------------------------------------------------------------------ helpers */

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new HttpError(413, 'too_large', 'حجم البيانات أكبر من المسموح'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJson(req) {
  const raw = await readBody(req, MAX_JSON);
  if (!raw.length) return {};
  try {
    const parsed = JSON.parse(raw.toString('utf8'));
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      fail(400, 'bad_json', 'البيانات المرسلة غير صحيحة');
    }
    return parsed;
  } catch {
    fail(400, 'bad_json', 'البيانات المرسلة غير صحيحة');
  }
}

const CORS_ORIGINS = (process.env.WISLA_CORS_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);

function applyCors(req, res) {
  const origin = req.headers.origin;
  if (origin && (CORS_ORIGINS.includes('*') || CORS_ORIGINS.includes(origin))) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
  }
}

function sendJson(res, status, obj) {
  const body = Buffer.from(JSON.stringify(obj), 'utf8');
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function sendHtml(res, status, html) {
  const body = Buffer.from(html, 'utf8');
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': body.length,
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

/* --------------------------------------------------------------- rate limit */

const buckets = new Map();
function rateLimit(key, max, windowMs) {
  const now = Date.now();
  const entry = buckets.get(key);
  if (!entry || entry.resetAt < now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }
  entry.count += 1;
  if (entry.count > max) fail(429, 'rate_limited', 'محاولات كثيرة، جرّب بعد شوية');
}
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of buckets) if (v.resetAt < now) buckets.delete(k);
}, 60_000).unref();

/* ------------------------------------------------------------------- router */

const routes = [];
function route(method, pattern, handler) {
  routes.push({ method, parts: pattern.split('/').filter(Boolean), handler });
}
function matchRoute(method, pathname) {
  const parts = pathname.split('/').filter(Boolean);
  for (const r of routes) {
    if (r.method !== method || r.parts.length !== parts.length) continue;
    const params = {};
    let ok = true;
    for (let i = 0; i < parts.length; i += 1) {
      const spec = r.parts[i];
      if (spec.startsWith(':')) params[spec.slice(1)] = decodeURIComponent(parts[i]);
      else if (spec !== parts[i]) {
        ok = false;
        break;
      }
    }
    if (ok) return { handler: r.handler, params };
  }
  return null;
}

/* -------------------------------------------------------------- validation */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function cleanText(value, max, field) {
  if (typeof value !== 'string') fail(400, 'invalid', 'حقل غير صحيح: ' + field);
  const trimmed = value.trim();
  if (trimmed.length > max) fail(400, 'invalid', 'طويل أوي: ' + field);
  return trimmed;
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

/* ------------------------------------------------------------- serialization */

function interestsFor(userIds) {
  const db = getDb();
  const map = new Map();
  if (!userIds.length) return map;
  const placeholders = userIds.map(() => '?').join(',');
  const rows = db
    .prepare('SELECT user_id, interest FROM interests WHERE user_id IN (' + placeholders + ') ORDER BY interest')
    .all(...userIds);
  for (const row of rows) {
    if (!map.has(row.user_id)) map.set(row.user_id, []);
    map.get(row.user_id).push(row.interest);
  }
  return map;
}

function countFor(table, column, id) {
  const row = getDb().prepare('SELECT COUNT(*) AS n FROM ' + table + ' WHERE ' + column + ' = ?').get(id);
  return row ? Number(row.n) : 0;
}

function publicUser(row, viewerId, interestMap) {
  const db = getDb();
  const interests = interestMap ? interestMap.get(row.id) || [] : [];
  const isFollowing = viewerId
    ? !!db.prepare('SELECT 1 AS x FROM follows WHERE follower_id = ? AND followee_id = ?').get(viewerId, row.id)
    : false;
  return {
    id: row.id,
    name: row.name,
    bio: row.bio,
    language: row.language,
    avatarUrl: row.avatar_media_id ? '/media/' + row.avatar_media_id : null,
    interests: row.show_interests ? interests : [],
    isFollowing,
    followers: countFor('follows', 'followee_id', row.id),
    following: countFor('follows', 'follower_id', row.id),
    createdAt: row.created_at,
  };
}

function messageJson(row) {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    senderId: row.sender_id,
    text: row.body,
    mediaUrl: row.media_id ? '/media/' + row.media_id : null,
    createdAt: row.created_at,
  };
}

/* -------------------------------------------------------------------- auth */

function currentUser(req) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const claims = verifyToken(token);
  if (!claims) fail(401, 'unauthorized', 'لازم تسجّل دخول تاني');
  const row = getDb().prepare('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL').get(claims.uid);
  if (!row) fail(401, 'unauthorized', 'الحساب مش موجود');
  return row;
}

/* ------------------------------------------------------------------- media */

function sniff(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg', kind: 'image' };
  }
  if (
    buf.length > 8 &&
    buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
    buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: 'png', kind: 'image' };
  }
  if (buf.length > 12 && buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP') {
    return { mime: 'image/webp', ext: 'webp', kind: 'image' };
  }
  if (buf.length > 12 && buf.slice(4, 8).toString('ascii') === 'ftyp') {
    return { mime: 'video/mp4', ext: 'mp4', kind: 'video' };
  }
  return null;
}

function canReadMedia(mediaRow, userId) {
  if (mediaRow.owner_id === userId) return true;
  if (mediaRow.scope === 'avatar') return true;
  const db = getDb();
  const row = db
    .prepare(
      'SELECT 1 AS x FROM messages m JOIN conversation_members cm ON cm.conversation_id = m.conversation_id ' +
        'WHERE m.media_id = ? AND cm.user_id = ? LIMIT 1'
    )
    .get(mediaRow.id, userId);
  return !!row;
}

/* -------------------------------------------------------------- accounts */

function deleteAccount(userId) {
  const db = getDb();
  const media = db.prepare('SELECT * FROM media WHERE owner_id = ?').all(userId);
  for (const m of media) {
    try {
      fs.unlinkSync(m.path);
    } catch {
      /* file already gone */
    }
  }
  db.exec('BEGIN');
  try {
    const sentMedia = db
      .prepare('SELECT media_id FROM messages WHERE sender_id = ? AND media_id IS NOT NULL')
      .all(userId);
    for (const row of sentMedia) {
      const m = db.prepare('SELECT * FROM media WHERE id = ?').get(row.media_id);
      if (m) {
        try {
          fs.unlinkSync(m.path);
        } catch {
          /* ignore */
        }
      }
    }
    db.prepare('DELETE FROM media WHERE owner_id = ?').run(userId);
    db.prepare('DELETE FROM messages WHERE sender_id = ?').run(userId);
    const convs = db.prepare('SELECT conversation_id FROM conversation_members WHERE user_id = ?').all(userId);
    db.prepare('DELETE FROM conversation_members WHERE user_id = ?').run(userId);
    for (const c of convs) {
      const left = db.prepare('SELECT COUNT(*) AS n FROM conversation_members WHERE conversation_id = ?').get(c.conversation_id);
      if (!left || Number(left.n) === 0) {
        db.prepare('DELETE FROM messages WHERE conversation_id = ?').run(c.conversation_id);
        db.prepare('DELETE FROM conversations WHERE id = ?').run(c.conversation_id);
      }
    }
    db.prepare('DELETE FROM interests WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM follows WHERE follower_id = ? OR followee_id = ?').run(userId, userId);
    db.prepare('DELETE FROM blocks WHERE blocker_id = ? OR blocked_id = ?').run(userId, userId);
    db.prepare("UPDATE reports SET reporter_id = 'deleted' WHERE reporter_id = ?").run(userId);
    db.prepare('DELETE FROM users WHERE id = ?').run(userId);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

/* ----------------------------------------------------------------- routes */

route('GET', '/healthz', async (req, res) => {
  sendJson(res, 200, { ok: true, phase: 1, time: nowIso() });
});

route('POST', '/api/auth/register', async (req, res) => {
  rateLimit('register:' + req.socket.remoteAddress, 8, 10 * 60_000);
  const body = await readJson(req);
  const email = cleanText(body.email, 120, 'email').toLowerCase();
  if (!EMAIL_RE.test(email)) fail(400, 'invalid_email', 'اكتب إيميل صحيح');
  const name = cleanText(body.name, 40, 'name');
  if (name.length < 2) fail(400, 'invalid_name', 'الاسم قصير أوي');
  const password = typeof body.password === 'string' ? body.password : '';
  if (password.length < 8) fail(400, 'weak_password', 'الباسورد لازم ٨ حروف على الأقل');
  if (password.length > 200) fail(400, 'weak_password', 'الباسورد طويل أوي');
  const birthYear = Number(body.birthYear);
  const thisYear = new Date().getFullYear();
  if (!Number.isInteger(birthYear) || birthYear < thisYear - 100 || birthYear > thisYear) {
    fail(400, 'invalid_birth_year', 'سنة الميلاد غير صحيحة');
  }
  if (thisYear - birthYear < 18) fail(403, 'underage', 'التطبيق لسن ١٨ سنة أو أكثر');
  const db = getDb();
  if (db.prepare('SELECT 1 AS x FROM users WHERE email = ?').get(email)) {
    fail(409, 'email_taken', 'الإيميل ده مسجّل قبل كده');
  }
  const id = uid();
  const { salt, hash } = hashPassword(password);
  const interests = normalizeInterests(body.interests) || [];
  db.prepare(
    'INSERT INTO users (id, email, name, bio, birth_year, language, password_salt, password_hash, created_at) ' +
      'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(id, email, name, '', birthYear, body.language === 'en' ? 'en' : 'ar', salt, hash, nowIso());
  const insertInterest = db.prepare('INSERT OR IGNORE INTO interests (user_id, interest) VALUES (?, ?)');
  for (const interest of interests) insertInterest.run(id, interest);
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  sendJson(res, 201, { token: issueToken(id), user: publicUser(row, id, interestsFor([id])) });
});

route('POST', '/api/auth/login', async (req, res) => {
  rateLimit('login:' + req.socket.remoteAddress, 12, 10 * 60_000);
  const body = await readJson(req);
  const email = cleanText(body.email, 120, 'email').toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';
  const db = getDb();
  const row = db.prepare('SELECT * FROM users WHERE email = ? AND deleted_at IS NULL').get(email);
  if (!row || !verifyPassword(password, row.password_salt, row.password_hash)) {
    fail(401, 'bad_credentials', 'الإيميل أو الباسورد غلط');
  }
  sendJson(res, 200, { token: issueToken(row.id), user: publicUser(row, row.id, interestsFor([row.id])) });
});

route('GET', '/api/me', async (req, res) => {
  const me = currentUser(req);
  sendJson(res, 200, {
    user: publicUser(me, me.id, interestsFor([me.id])),
    privacy: { showInterests: !!me.show_interests, allowMessagesFrom: me.allow_messages_from },
    email: me.email,
  });
});

route('PATCH', '/api/me', async (req, res) => {
  const me = currentUser(req);
  const body = await readJson(req);
  const db = getDb();
  const updates = [];
  const values = [];
  if (body.name !== undefined) {
    const name = cleanText(body.name, 40, 'name');
    if (name.length < 2) fail(400, 'invalid_name', 'الاسم قصير أوي');
    updates.push('name = ?');
    values.push(name);
  }
  if (body.bio !== undefined) {
    updates.push('bio = ?');
    values.push(cleanText(body.bio, 280, 'bio'));
  }
  if (body.language !== undefined) {
    if (body.language !== 'ar' && body.language !== 'en') fail(400, 'invalid', 'اللغة غير مدعومة');
    updates.push('language = ?');
    values.push(body.language);
  }
  if (body.avatarMediaId !== undefined) {
    if (body.avatarMediaId === null) {
      updates.push('avatar_media_id = ?');
      values.push(null);
    } else {
      const media = db.prepare('SELECT * FROM media WHERE id = ? AND owner_id = ?').get(String(body.avatarMediaId), me.id);
      if (!media) fail(400, 'invalid_media', 'الصورة مش موجودة');
      if (media.kind !== 'image') fail(400, 'invalid_media', 'لازم تكون صورة');
      db.prepare("UPDATE media SET scope = 'avatar' WHERE id = ?").run(media.id);
      updates.push('avatar_media_id = ?');
      values.push(media.id);
    }
  }
  const privacy = body.privacy;
  if (privacy && typeof privacy === 'object') {
    if (privacy.showInterests !== undefined) {
      updates.push('show_interests = ?');
      values.push(privacy.showInterests ? 1 : 0);
    }
    if (privacy.allowMessagesFrom !== undefined) {
      if (privacy.allowMessagesFrom !== 'everyone' && privacy.allowMessagesFrom !== 'followers') {
        fail(400, 'invalid', 'إعداد الخصوصية غير صحيح');
      }
      updates.push('allow_messages_from = ?');
      values.push(privacy.allowMessagesFrom);
    }
  }
  const interests = normalizeInterests(body.interests);
  if (updates.length) {
    values.push(me.id);
    db.prepare('UPDATE users SET ' + updates.join(', ') + ' WHERE id = ?').run(...values);
  }
  if (interests) {
    db.prepare('DELETE FROM interests WHERE user_id = ?').run(me.id);
    const insert = db.prepare('INSERT OR IGNORE INTO interests (user_id, interest) VALUES (?, ?)');
    for (const interest of interests) insert.run(me.id, interest);
  }
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(me.id);
  sendJson(res, 200, {
    user: publicUser(row, me.id, interestsFor([me.id])),
    privacy: { showInterests: !!row.show_interests, allowMessagesFrom: row.allow_messages_from },
  });
});

route('DELETE', '/api/me', async (req, res) => {
  const me = currentUser(req);
  deleteAccount(me.id);
  sendJson(res, 200, { deleted: true });
});

/* --------------------------------------------------------------- discovery */

route('GET', '/api/users', async (req, res) => {
  const me = currentUser(req);
  const url = new URL(req.url, 'http://localhost');
  const q = (url.searchParams.get('q') || '').trim().slice(0, 60);
  const interest = (url.searchParams.get('interest') || '').trim().slice(0, 30);
  const language = (url.searchParams.get('language') || '').trim();
  const limit = Math.min(50, Math.max(1, Number(url.searchParams.get('limit') || 20)));
  const offset = Math.max(0, Number(url.searchParams.get('offset') || 0));
  const where = [
    'u.deleted_at IS NULL',
    'u.id != ?',
    'NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = u.id AND b.blocked_id = ?) OR (b.blocker_id = ? AND b.blocked_id = u.id))',
  ];
  const params = [me.id, me.id, me.id];
  if (q) {
    where.push('(u.name LIKE ? OR u.bio LIKE ?)');
    params.push('%' + q + '%', '%' + q + '%');
  }
  if (language === 'ar' || language === 'en') {
    where.push('u.language = ?');
    params.push(language);
  }
  if (interest) {
    where.push('EXISTS (SELECT 1 FROM interests i WHERE i.user_id = u.id AND i.interest = ?)');
    params.push(interest);
  }
  params.push(limit, offset);
  const rows = getDb()
    .prepare('SELECT u.* FROM users u WHERE ' + where.join(' AND ') + ' ORDER BY u.created_at DESC LIMIT ? OFFSET ?')
    .all(...params);
  const interestMap = interestsFor(rows.map((r) => r.id));
  sendJson(res, 200, { users: rows.map((r) => publicUser(r, me.id, interestMap)), limit, offset });
});

route('GET', '/api/users/:id', async (req, res) => {
  const me = currentUser(req);
  const row = getDb().prepare('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL').get(req.params.id);
  if (!row) fail(404, 'not_found', 'المستخدم مش موجود');
  sendJson(res, 200, { user: publicUser(row, me.id, interestsFor([row.id])) });
});

route('POST', '/api/users/:id/follow', async (req, res) => {
  const me = currentUser(req);
  const targetId = req.params.id;
  if (targetId === me.id) fail(400, 'invalid', 'مش ممكن تتابع نفسك');
  const db = getDb();
  const target = db.prepare('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL').get(targetId);
  if (!target) fail(404, 'not_found', 'المستخدم مش موجود');
  db.prepare('INSERT OR IGNORE INTO follows (follower_id, followee_id, created_at) VALUES (?, ?, ?)').run(me.id, targetId, nowIso());
  sendJson(res, 200, { following: true });
});

route('DELETE', '/api/users/:id/follow', async (req, res) => {
  const me = currentUser(req);
  getDb().prepare('DELETE FROM follows WHERE follower_id = ? AND followee_id = ?').run(me.id, req.params.id);
  sendJson(res, 200, { following: false });
});

route('GET', '/api/me/following', async (req, res) => {
  const me = currentUser(req);
  const rows = getDb()
    .prepare('SELECT u.* FROM follows f JOIN users u ON u.id = f.followee_id WHERE f.follower_id = ? AND u.deleted_at IS NULL ORDER BY f.created_at DESC LIMIT 100')
    .all(me.id);
  sendJson(res, 200, { users: rows.map((r) => publicUser(r, me.id, interestsFor(rows.map((x) => x.id)))) });
});

/* ------------------------------------------------------------- moderation */

route('POST', '/api/blocks/:id', async (req, res) => {
  const me = currentUser(req);
  if (req.params.id === me.id) fail(400, 'invalid', 'مش ممكن تحظر نفسك');
  getDb().prepare('INSERT OR IGNORE INTO blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)').run(me.id, req.params.id, nowIso());
  sendJson(res, 200, { blocked: true });
});

route('DELETE', '/api/blocks/:id', async (req, res) => {
  const me = currentUser(req);
  getDb().prepare('DELETE FROM blocks WHERE blocker_id = ? AND blocked_id = ?').run(me.id, req.params.id);
  sendJson(res, 200, { blocked: false });
});

route('POST', '/api/reports', async (req, res) => {
  const me = currentUser(req);
  const body = await readJson(req);
  const targetType = body.targetType === 'user' || body.targetType === 'message' ? body.targetType : null;
  if (!targetType) fail(400, 'invalid', 'نوع البلاغ غير صحيح');
  const targetId = cleanText(body.targetId, 80, 'targetId');
  const reason = cleanText(body.reason, 40, 'reason');
  if (!reason) fail(400, 'invalid', 'اكتب سبب البلاغ');
  const details = typeof body.details === 'string' ? cleanText(body.details, 500, 'details') : '';
  getDb()
    .prepare('INSERT INTO reports (id, reporter_id, target_type, target_id, reason, details, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(uid(), me.id, targetType, targetId, reason, details, nowIso());
  sendJson(res, 201, { received: true });
});

/* ------------------------------------------------------------------- media */

route('POST', '/api/media', async (req, res) => {
  const me = currentUser(req);
  rateLimit('media:' + me.id, 60, 10 * 60_000);
  const raw = await readBody(req, MAX_VIDEO + 1024);
  const sniffed = sniff(raw);
  if (!sniffed) fail(415, 'unsupported_media', 'النوع ده مش مدعوم (JPEG / PNG / WEBP / MP4)');
  const limit = sniffed.kind === 'image' ? MAX_IMAGE : MAX_VIDEO;
  if (raw.length > limit) fail(413, 'too_large', 'الملف أكبر من المسموح');
  const id = uid();
  fs.mkdirSync(MEDIA_DIR, { recursive: true });
  const filePath = path.join(MEDIA_DIR, id + '.' + sniffed.ext);
  fs.writeFileSync(filePath, raw, { mode: 0o600 });
  getDb()
    .prepare('INSERT INTO media (id, owner_id, kind, mime, byte_size, path, scope, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, me.id, sniffed.kind, sniffed.mime, raw.length, filePath, 'chat', nowIso());
  sendJson(res, 201, { id, url: '/media/' + id, kind: sniffed.kind, mime: sniffed.mime, byteSize: raw.length });
});

route('GET', '/media/:id', async (req, res) => {
  const me = currentUser(req);
  const row = getDb().prepare('SELECT * FROM media WHERE id = ?').get(req.params.id);
  if (!row) fail(404, 'not_found', 'الملف مش موجود');
  if (!canReadMedia(row, me.id)) fail(403, 'forbidden', 'مش مسموح تشوف الملف ده');
  let stat;
  try {
    stat = fs.statSync(row.path);
  } catch {
    fail(404, 'not_found', 'الملف مش موجود');
  }
  res.writeHead(200, {
    'Content-Type': row.mime,
    'Content-Length': stat.size,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, max-age=86400',
  });
  fs.createReadStream(row.path).pipe(res);
});

/* ------------------------------------------------------- conversations/chat */

function memberOf(conversationId, userId) {
  return !!getDb()
    .prepare('SELECT 1 AS x FROM conversation_members WHERE conversation_id = ? AND user_id = ?')
    .get(conversationId, userId);
}

route('GET', '/api/conversations', async (req, res) => {
  const me = currentUser(req);
  const db = getDb();
  const rows = db
    .prepare(
      'SELECT c.id, c.created_at, c.last_message_at FROM conversations c ' +
        'JOIN conversation_members m ON m.conversation_id = c.id WHERE m.user_id = ? ' +
        'ORDER BY COALESCE(c.last_message_at, c.created_at) DESC LIMIT 50'
    )
    .all(me.id);
  const out = [];
  for (const row of rows) {
    const peerRow = db
      .prepare(
        'SELECT u.* FROM conversation_members cm JOIN users u ON u.id = cm.user_id ' +
          'WHERE cm.conversation_id = ? AND cm.user_id != ? AND u.deleted_at IS NULL LIMIT 1'
      )
      .get(row.id, me.id);
    const last = db.prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at DESC LIMIT 1').get(row.id);
    out.push({
      id: row.id,
      peer: peerRow ? { id: peerRow.id, name: peerRow.name, avatarUrl: peerRow.avatar_media_id ? '/media/' + peerRow.avatar_media_id : null } : null,
      lastMessage: last ? messageJson(last) : null,
      updatedAt: row.last_message_at || row.created_at,
    });
  }
  sendJson(res, 200, { conversations: out });
});

route('POST', '/api/conversations', async (req, res) => {
  const me = currentUser(req);
  const body = await readJson(req);
  const peerId = cleanText(body.peerId, 80, 'peerId');
  if (peerId === me.id) fail(400, 'invalid', 'مش ممكن تحادث نفسك');
  const db = getDb();
  const peer = db.prepare('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL').get(peerId);
  if (!peer) fail(404, 'not_found', 'المستخدم مش موجود');
  const blocked = db
    .prepare('SELECT 1 AS x FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)')
    .get(me.id, peerId, peerId, me.id);
  if (blocked) fail(403, 'blocked', 'مش ممكن تبدأ محادثة مع المستخدم ده');
  if (peer.allow_messages_from === 'followers') {
    const follows = db.prepare('SELECT 1 AS x FROM follows WHERE follower_id = ? AND followee_id = ?').get(me.id, peerId);
    if (!follows) fail(403, 'not_allowed', 'المستخدم ده بيسمح بالمحادثات من المتابعين بس');
  }
  const existing = db
    .prepare(
      'SELECT c.id FROM conversations c ' +
        'JOIN conversation_members a ON a.conversation_id = c.id AND a.user_id = ? ' +
        'JOIN conversation_members b ON b.conversation_id = c.id AND b.user_id = ? ' +
        'WHERE (SELECT COUNT(*) FROM conversation_members x WHERE x.conversation_id = c.id) = 2 LIMIT 1'
    )
    .get(me.id, peerId);
  if (existing) {
    sendJson(res, 200, { conversation: { id: existing.id }, created: false });
    return;
  }
  const id = uid();
  db.exec('BEGIN');
  try {
    db.prepare('INSERT INTO conversations (id, created_at) VALUES (?, ?)').run(id, nowIso());
    db.prepare('INSERT INTO conversation_members (conversation_id, user_id) VALUES (?, ?)').run(id, me.id);
    db.prepare('INSERT INTO conversation_members (conversation_id, user_id) VALUES (?, ?)').run(id, peerId);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  sendJson(res, 201, { conversation: { id }, created: true });
});

route('GET', '/api/conversations/:id/messages', async (req, res) => {
  const me = currentUser(req);
  if (!memberOf(req.params.id, me.id)) fail(403, 'forbidden', 'مش عضو في المحادثة دي');
  const url = new URL(req.url, 'http://localhost');
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') || 50)));
  const before = url.searchParams.get('before');
  const db = getDb();
  const rows = before
    ? db.prepare('SELECT * FROM messages WHERE conversation_id = ? AND created_at < ? ORDER BY created_at DESC LIMIT ?').all(req.params.id, before, limit)
    : db.prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at DESC LIMIT ?').all(req.params.id, limit);
  sendJson(res, 200, { messages: rows.reverse().map(messageJson) });
});

route('POST', '/api/conversations/:id/messages', async (req, res) => {
  const me = currentUser(req);
  if (!memberOf(req.params.id, me.id)) fail(403, 'forbidden', 'مش عضو في المحادثة دي');
  rateLimit('msg:' + me.id, 120, 60_000);
  const body = await readJson(req);
  const text = typeof body.text === 'string' ? cleanText(body.text, 2000, 'text') : '';
  const mediaId = typeof body.mediaId === 'string' ? body.mediaId : null;
  if (!text && !mediaId) fail(400, 'empty', 'الرسالة فاضية');
  const db = getDb();
  if (mediaId) {
    const media = db.prepare('SELECT * FROM media WHERE id = ? AND owner_id = ?').get(mediaId, me.id);
    if (!media) fail(400, 'invalid_media', 'الملف مش موجود');
  }
  const id = uid();
  const createdAt = nowIso();
  db.prepare('INSERT INTO messages (id, conversation_id, sender_id, body, media_id, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
    id, req.params.id, me.id, text, mediaId, createdAt
  );
  db.prepare('UPDATE conversations SET last_message_at = ? WHERE id = ?').run(createdAt, req.params.id);
  const row = db.prepare('SELECT * FROM messages WHERE id = ?').get(id);
  sendJson(res, 201, { message: messageJson(row) });
});

/* --------------------------------------------------------- rooms (phase 3) */

route('GET', '/api/rooms', async (req, res) => {
  currentUser(req);
  sendJson(res, 200, { rooms: [], phase: 3, note: 'الغرف والبث المباشر في المرحلة ٣' });
});

/* ---------------------------------------------- web account deletion page */

const DELETE_PAGE = (message) => `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>حذف حساب وصلة</title>
<style>body{font-family:system-ui,sans-serif;background:#0f1115;color:#e8eaed;margin:0;padding:32px;display:flex;justify-content:center}
main{max-width:420px;width:100%}h1{font-size:22px}label{display:block;margin:14px 0 6px;font-size:14px}
input{width:100%;padding:12px;border-radius:10px;border:1px solid #333a45;background:#171a21;color:#fff;font-size:16px}
button{margin-top:18px;width:100%;padding:12px;border:0;border-radius:10px;background:#e5484d;color:#fff;font-size:16px;font-weight:600}
p{color:#9aa4b2;font-size:14px;line-height:1.7}.msg{background:#1b2430;padding:12px;border-radius:10px;margin-bottom:16px}</style>
</head><body><main><h1>حذف حساب وصلة</h1>${message ? '<div class="msg">' + message + '</div>' : ''}
<p>اكتب إيميل حسابك والباسورد. الحذف نهائي: بنمسح البروفايل والصور والرسايل اللي بعتها.</p>
<form method="post" action="/delete-account"><label>الإيميل</label><input name="email" type="email" required>
<label>الباسورد</label><input name="password" type="password" required>
<button type="submit">احذف حسابي نهائيًا</button></form></main></body></html>`;

route('GET', '/delete-account', async (req, res) => {
  sendHtml(res, 200, DELETE_PAGE(''));
});

function readForm(req) {
  return readBody(req, 8192).then((raw) => {
    const out = {};
    for (const [k, v] of new URLSearchParams(raw.toString('utf8'))) out[k] = v;
    return out;
  });
}

route('POST', '/delete-account', async (req, res) => {
  rateLimit('delacct:' + req.socket.remoteAddress, 6, 10 * 60_000);
  const form = await readForm(req);
  const email = String(form.email || '').toLowerCase().trim();
  const password = String(form.password || '');
  const row = getDb().prepare('SELECT * FROM users WHERE email = ? AND deleted_at IS NULL').get(email);
  if (!row || !verifyPassword(password, row.password_salt, row.password_hash)) {
    sendHtml(res, 401, DELETE_PAGE('الإيميل أو الباسورد غلط.'));
    return;
  }
  deleteAccount(row.id);
  sendHtml(res, 200, DELETE_PAGE('تم حذف الحساب وكل البيانات المرتبطة بيه.'));
});

/* ------------------------------------------------------------------ server */

const server = http.createServer(async (req, res) => {
  applyCors(req, res);
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }
  const url = new URL(req.url, 'http://localhost');
  const matched = matchRoute(req.method, url.pathname);
  if (!matched) {
    sendJson(res, 404, { error: 'not_found', message: 'المسار مش موجود' });
    return;
  }
  try {
    req.params = matched.params;
    await matched.handler(req, res, matched.params);
  } catch (err) {
    if (err instanceof HttpError) {
      sendJson(res, err.status, { error: err.code, message: err.message });
    } else {
      console.error('[wisla] unhandled', err);
      sendJson(res, 500, { error: 'server_error', message: 'حصل خطأ في السيرفر' });
    }
  }
});

if (require.main === module) {
  getDb();
  server.listen(PORT, () => {
    console.log('[wisla] API listening on http://localhost:' + PORT);
  });
}

module.exports = { server, deleteAccount };
