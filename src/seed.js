'use strict';
/**
 * Development seed: three demo accounts so the discovery screen and chat have
 * something to show while testing locally. Safe to run more than once.
 * Demo password for all three: WislaDemo123!
 */
const crypto = require('node:crypto');
const { getDb } = require('./db');
const { hashPassword } = require('./auth');

const DEMO = [
  { email: 'demo.sara@wisla.local', name: 'سارة', bio: 'بحب الكاميرا والتصوير. هادئة وبحب التعرف على ناس جديدة.', birthYear: 1998, interests: ['تصوير', 'سفر', 'موسيقى'] },
  { email: 'demo.omar@wisla.local', name: 'عمر', bio: 'مبرمج ومهتم بالتقنية والألعاب. دايماً فاتح كاميرتي في الغرفة.', birthYear: 1995, interests: ['تقنية', 'ألعاب', 'قراءة'] },
  { email: 'demo.nour@wisla.local', name: 'نور', bio: 'طالبة طب، بحب الرياضة والطبخ.', birthYear: 2001, interests: ['رياضة', 'طبخ', 'سفر'] },
];

const db = getDb();
const now = new Date().toISOString();
for (const person of DEMO) {
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(person.email);
  if (existing) {
    console.log('exists:', person.email);
    continue;
  }
  const id = crypto.randomUUID();
  const { salt, hash } = hashPassword('WislaDemo123!');
  db.prepare(
    'INSERT INTO users (id, email, name, bio, birth_year, language, password_salt, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(id, person.email, person.name, person.bio, person.birthYear, 'ar', salt, hash, now);
  for (const interest of person.interests) {
    db.prepare('INSERT OR IGNORE INTO interests (user_id, interest) VALUES (?, ?)').run(id, interest);
  }
  console.log('created:', person.name, person.email);
}
console.log('done. password for every demo account: WislaDemo123!');
