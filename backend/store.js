'use strict';

const fs = require('fs');
const path = require('path');

// Em produção (Railway) aponte LORDAO_DATA_DIR para o volume montado (ex.: /data).
// Por padrão usa a pasta `data/` na raiz do projeto.
const DATA_DIR = process.env.LORDAO_DATA_DIR || path.join(__dirname, '..', 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function defaultDb() {
  const crypto = require('crypto');
  function hashPassword(password, salt) {
    salt = salt || crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(password, salt, 64).toString('hex');
    return salt + ':' + hash;
  }
  const now = new Date().toISOString();
  const provisional = 'lordao2026';
  return {
    users: [
      {
        id: 'u-aluno',
        login: 'maria.clara',
        email: 'maria.clara@lordao.edu.br',
        passwordHash: hashPassword(provisional),
        role: 'aluno',
        status: 'Ativo',
        mustChangePassword: false,
        profile: {
          role: 'aluno',
          roleLabel: 'Aluno',
          name: 'Maria Clara Nunes',
          firstName: 'Maria Clara',
          shortName: 'Maria',
          matricula: '2026-0142',
          turma: '2º B',
          turno: 'Integral',
          email: 'maria.clara@lordao.edu.br',
          initials: 'MC',
          since: 'Fevereiro de 2025',
          login: 'maria.clara'
        },
        createdAt: now
      },
      {
        id: 'u-professor',
        login: 'pedro.almeida',
        email: 'pedro.almeida@lordao.edu.br',
        passwordHash: hashPassword(provisional),
        role: 'professor',
        status: 'Ativo',
        mustChangePassword: false,
        profile: {
          role: 'professor',
          roleLabel: 'Professor',
          name: 'Pedro Almeida',
          firstName: 'Pedro',
          shortName: 'Prof. Pedro',
          disciplina: 'Matemática',
          registro: 'MAT-018',
          turmas: '2º B · 3º A · 1º C',
          email: 'pedro.almeida@lordao.edu.br',
          initials: 'PA',
          since: 'Março de 2021',
          login: 'pedro.almeida'
        },
        createdAt: now
      },
      {
        id: 'u-secretaria',
        login: 'ana.lima',
        email: 'ana.lima@lordao.edu.br',
        passwordHash: hashPassword(provisional),
        role: 'secretaria',
        status: 'Ativo',
        mustChangePassword: false,
        profile: {
          role: 'secretaria',
          roleLabel: 'Secretaria',
          name: 'Ana Beatriz Lima',
          firstName: 'Ana',
          shortName: 'Ana',
          setor: 'Secretaria Escolar',
          registro: 'SEC-004',
          email: 'ana.lima@lordao.edu.br',
          initials: 'AB',
          since: 'Janeiro de 2019',
          login: 'ana.lima'
        },
        createdAt: now
      }
    ],
    registrations: [],
    sessions: {},
    resetTokens: {}
  };
}

function load() {
  ensureDir();
  if (!fs.existsSync(DB_FILE)) {
    const db = defaultDb();
    fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
    return db;
  }
  try {
    return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  } catch (e) {
    const db = defaultDb();
    fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
    return db;
  }
}

function save(db) {
  ensureDir();
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
}

module.exports = { load, save, defaultDb, DB_FILE, DATA_DIR };
