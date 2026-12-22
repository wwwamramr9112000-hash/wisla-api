'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = process.env.WISLA_DATA_DIR
  ? path.resolve(ROOT, process.env.WISLA_DATA_DIR)
  : path.join(ROOT, 'data');
const MEDIA_DIR = path.join(DATA_DIR, 'media');
const PORT = Number(process.env.PORT || 8787);
const PUBLIC_BASE_URL = process.env.WISLA_PUBLIC_BASE_URL || `http://localhost:${PORT}`;
const TOKEN_TTL_SECONDS = Number(process.env.WISLA_TOKEN_TTL_SECONDS || 60 * 60 * 24 * 30);

function loadSecret() {
  if (process.env.WISLA_JWT_SECRET && process.env.WISLA_JWT_SECRET.length >= 16) {
    return process.env.WISLA_JWT_SECRET;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('WISLA_JWT_SECRET must be set in production');
  }
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const file = path.join(DATA_DIR, 'dev-jwt-secret');
  if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8').trim();
  const secret = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(file, secret, { mode: 0o600 });
  console.warn('[wisla] WISLA_JWT_SECRET not set: generated a development secret at ' + file);
  return secret;
}

module.exports = {
  ROOT,
  DATA_DIR,
  MEDIA_DIR,
  PORT,
  PUBLIC_BASE_URL,
  TOKEN_TTL_SECONDS,
  JWT_SECRET: loadSecret(),
};
