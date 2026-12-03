'use strict';

const crypto = require('crypto');

function hashPassword(password, salt) {
  salt = salt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return salt + ':' + hash;
}

function verifyPassword(password, stored) {
  try {
    const parts = String(stored || '').split(':');
    if (parts.length !== 2) return false;
    const salt = parts[0];
    const hash = parts[1];
    const computed = crypto.scryptSync(password, salt, 64).toString('hex');
    return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(computed, 'hex'));
  } catch (e) {
    return false;
  }
}

function newToken() {
  return crypto.randomBytes(32).toString('hex');
}

function newId(prefix) {
  return prefix + '-' + Date.now().toString(36) + '-' + crypto.randomBytes(4).toString('hex');
}

function suggestLogin(email, existing) {
  const base = String(email || '').split('@')[0].toLowerCase().replace(/[^a-z0-9._-]/g, '') || 'usuario';
  let login = base;
  let n = 1;
  const set = new Set((existing || []).map(function (u) { return u.login; }));
  while (set.has(login)) login = base + (n++);
  return login;
}

module.exports = { hashPassword, verifyPassword, newToken, newId, suggestLogin };
