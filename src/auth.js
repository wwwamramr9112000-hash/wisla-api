'use strict';
const crypto = require('node:crypto');
const { JWT_SECRET, TOKEN_TTL_SECONDS } = require('./config');

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

function verifyPassword(password, salt, expectedHex) {
  const actual = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

function b64url(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function sign(payloadObj) {
  const payload = b64url(JSON.stringify(payloadObj));
  const mac = b64url(crypto.createHmac('sha256', JWT_SECRET).update(payload).digest());
  return payload + '.' + mac;
}

function verifyToken(token) {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const [payload, mac] = token.split('.');
  const expected = b64url(crypto.createHmac('sha256', JWT_SECRET).update(payload).digest());
  const a = Buffer.from(mac || '');
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  let data;
  try {
    data = JSON.parse(Buffer.from(payload.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
  } catch {
    return null;
  }
  if (!data || typeof data.uid !== 'string') return null;
  if (typeof data.exp !== 'number' || data.exp * 1000 < Date.now()) return null;
  return data;
}

function issueToken(userId) {
  return sign({ uid: userId, exp: Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS });
}

module.exports = { hashPassword, verifyPassword, issueToken, verifyToken };
