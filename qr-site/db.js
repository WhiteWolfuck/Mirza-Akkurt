'use strict';
// Veritabanı: Node.js'in yerleşik SQLite modülü (Node 22.13+), ek paket gerekmez.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const { DatabaseSync } = require('node:sqlite');

const scrypt = promisify(crypto.scrypt);
const DAY = 864e5;

// limit: dinamik QR sayısı, null = sınırsız. Fiyatlar sitedeki app.js PLANS ile aynı olmalı.
const PLANS = {
  trial: { name: 'Pro deneme', limit: 100 },
  start: { name: 'Başlangıç', limit: 10 },
  pro: { name: 'Pro', limit: 100 },
  biz: { name: 'İşletme', limit: null }
};

function open(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      pass TEXT NOT NULL,
      plan TEXT NOT NULL,
      plan_until INTEGER NOT NULL,
      created INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS qrs (
      id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      target TEXT NOT NULL,
      created INTEGER NOT NULL,
      updated INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS scans (
      id INTEGER PRIMARY KEY,
      qr_id INTEGER NOT NULL REFERENCES qrs(id) ON DELETE CASCADE,
      ts INTEGER NOT NULL,
      device TEXT NOT NULL,
      city TEXT
    );
    CREATE INDEX IF NOT EXISTS qrs_user ON qrs(user_id);
    CREATE INDEX IF NOT EXISTS scans_qr_ts ON scans(qr_id, ts);
  `);
  return db;
}

async function hashPass(pw) {
  const salt = crypto.randomBytes(16);
  const h = await scrypt(pw, salt, 64);
  return `scrypt$${salt.toString('hex')}$${h.toString('hex')}`;
}

async function checkPass(pw, stored) {
  const [kind, s, h] = String(stored).split('$');
  if (kind !== 'scrypt' || !s || !h) return false;
  const want = Buffer.from(h, 'hex');
  const got = await scrypt(pw, Buffer.from(s, 'hex'), want.length);
  return crypto.timingSafeEqual(want, got);
}

module.exports = { open, hashPass, checkPass, PLANS, DAY };
