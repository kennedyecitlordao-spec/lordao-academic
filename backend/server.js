'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');

const store = require('./store');
const auth = require('./auth');

const PORT = process.env.PORT || 3000;
const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
};

// Persistência do front-end (estado da aplicação e anexos) no mesmo diretório
// de dados do back-end. Em produção, LORDAO_DATA_DIR aponta para o volume.
const DATA_DIR = store.DATA_DIR;
const STATE_FILE = path.join(DATA_DIR, 'state.json');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

function readState() {
  try {
    if (fs.existsSync(STATE_FILE)) return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
  } catch (e) { /* arquivo corrompido -> estado vazio */ }
  return null;
}

function writeState(body) {
  ensureDataDir();
  fs.writeFileSync(STATE_FILE, JSON.stringify(body, null, 2), 'utf8');
}

function buildPdf(lines) {
  // Gera um PDF mínimo válido com texto (fonte Helvetica padrão).
  const esc = function (s) {
    return String(s).split('\\').join('\\\\').split('(').join('\\(').split(')').join('\\)');
  };
  let stream = 'BT\n/F1 12 Tf\n50 780 Td\n';
  lines.forEach(function (line, i) {
    if (i > 0) stream += '0 -16 Td\n';
    stream += '(' + esc(line) + ') Tj\n';
  });
  stream += 'ET\n';
  const objects = [];
  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  objects.push('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');
  objects.push('3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n');
  objects.push('4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n');
  objects.push('5 0 obj\n<< /Length ' + Buffer.byteLength(stream, 'latin1') + ' >>\nstream\n' + stream + 'endstream\nendobj\n');

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach(function (obj) {
    offsets.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += obj;
  });
  const xrefPos = Buffer.byteLength(pdf, 'latin1');
  pdf += 'xref\n0 ' + (objects.length + 1) + '\n';
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
  }
  pdf += 'trailer\n<< /Size ' + (objects.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + xrefPos + '\n%%EOF\n';
  return Buffer.from(pdf, 'latin1');
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization'
  });
  res.end(body);
}

function sendNoContent(res) {
  res.writeHead(204, {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization'
  });
  res.end();
}

function readBody(req) {
  return new Promise(function (resolve, reject) {
    let data = '';
    req.on('data', function (chunk) { data += chunk; if (data.length > 1e6) req.destroy(); });
    req.on('end', function () {
      if (!data) return resolve({});
      try { resolve(JSON.parse(data)); } catch (e) { reject(new Error('JSON inválido')); }
    });
    req.on('error', reject);
  });
}

function publicUser(user) {
  return {
    id: user.id,
    login: user.login,
    email: user.email,
    role: user.role,
    status: user.status,
    mustChangePassword: !!user.mustChangePassword,
    profile: user.profile
  };
}

function getSession(req) {
  const header = req.headers.authorization || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  const token = match[1].trim();
  const db = store.load();
  const session = db.sessions[token];
  if (!session) return null;
  if (session.expiresAt && Date.now() > session.expiresAt) {
    delete db.sessions[token];
    store.save(db);
    return null;
  }
  const user = db.users.find(function (u) { return u.id === session.userId; });
  if (!user) return null;
  return { token: token, user: user, session: session };
}

function requireAuth(req, res) {
  const ctx = getSession(req);
  if (!ctx) {
    sendJson(res, 401, { error: 'Não autenticado. Faça login para continuar.' });
    return null;
  }
  return ctx;
}

function roleLabelToKey(role) {
  const r = String(role || '').toLowerCase();
  if (r === 'aluno' || r === 'student') return 'aluno';
  if (r === 'professor' || r === 'teacher') return 'professor';
  if (r === 'secretaria' || r === 'secretary' || r === 'admin') return 'secretaria';
  return r;
}

const routes = {
  'GET /api/health': function (req, res) {
    sendJson(res, 200, { ok: true, service: 'lordao-academic-api', step: 1 });
  },
  'GET /api/state': function (req, res) {
    sendJson(res, 200, readState() || { v: 1 });
  },
  'PUT /api/state': async function (req, res) {
    try {
      const body = await readBody(req);
      writeState(body);
      sendJson(res, 200, { ok: true });
    } catch (e) {
      sendJson(res, 400, { error: e.message || 'Estado inválido.' });
    }
  },
  'POST /api/state': async function (req, res) {
    try {
      const body = await readBody(req);
      writeState(body);
      sendJson(res, 200, { ok: true });
    } catch (e) {
      sendJson(res, 400, { error: e.message || 'Estado inválido.' });
    }
  },
  'POST /api/upload': function (req, res) {
    const contentType = req.headers['content-type'] || '';
    const m = contentType.match(/boundary=(.+)$/);
    if (!m) return sendJson(res, 400, { error: 'multipart/form-data esperado' });
    const boundary = '--' + m[1].trim();
    const chunks = [];
    req.on('data', function (c) { chunks.push(c); });
    req.on('end', function () {
      try {
        const buf = Buffer.concat(chunks);
        const text = buf.toString('latin1');
        const parts = text.split(boundary);
        let filePart = null;
        for (let i = 0; i < parts.length; i++) {
          if (parts[i].indexOf('filename=') !== -1) { filePart = parts[i]; break; }
        }
        if (!filePart) return sendJson(res, 400, { error: 'Nenhum arquivo enviado' });
        const headerEnd = filePart.indexOf('\r\n\r\n');
        if (headerEnd === -1) return sendJson(res, 400, { error: 'Arquivo malformado' });
        const headers = filePart.slice(0, headerEnd);
        let body = filePart.slice(headerEnd + 4);
        if (body.endsWith('\r\n')) body = body.slice(0, -2);
        const nameMatch = headers.match(/filename="([^"]+)"/);
        const originalName = nameMatch ? nameMatch[1] : 'arquivo';
        const safeName = Date.now() + '-' + originalName.replace(/[^a-zA-Z0-9._-]/g, '_');
        ensureDataDir();
        fs.writeFileSync(path.join(UPLOAD_DIR, safeName), Buffer.from(body, 'latin1'));
        return sendJson(res, 200, {
          ok: true,
          url: '/api/files/' + encodeURIComponent(safeName),
          name: originalName,
          size: body.length
        });
      } catch (e) {
        return sendJson(res, 500, { error: String(e) });
      }
    });
  },
  'POST /api/auth/login': async function (req, res) {
    try {
      const body = await readBody(req);
      const username = String(body.username || body.usuario || '').trim();
      const password = String(body.password || body.senha || '');
      const role = body.role ? roleLabelToKey(body.role) : null;

      if (!username || !password) {
        return sendJson(res, 400, { error: 'Informe o usuário e a senha.' });
      }

      const db = store.load();
      const user = db.users.find(function (u) {
        return u.login.toLowerCase() === username.toLowerCase() ||
          u.email.toLowerCase() === username.toLowerCase();
      });

      if (!user) return sendJson(res, 401, { error: 'Credenciais inválidas.' });
      if (!auth.verifyPassword(password, user.passwordHash)) {
        return sendJson(res, 401, { error: 'Credenciais inválidas.' });
      }
      if (role && user.role !== role) {
        return sendJson(res, 401, { error: 'O perfil selecionado não corresponde a este usuário.' });
      }
      if (user.status !== 'Ativo') {
        return sendJson(res, 403, { error: 'Acesso ainda não liberado pela secretaria.' });
      }

      const token = auth.newToken();
      db.sessions[token] = { userId: user.id, createdAt: Date.now(), expiresAt: Date.now() + TOKEN_TTL_MS };
      store.save(db);

      sendJson(res, 200, { token: token, user: publicUser(user) });
    } catch (e) {
      sendJson(res, 400, { error: e.message || 'Erro ao processar login.' });
    }
  },
  'POST /api/auth/register': async function (req, res) {
    try {
      const body = await readBody(req);
      const name = String(body.name || body.nome || '').trim();
      const email = String(body.email || '').trim().toLowerCase();
      const document = String(body.document || body.documento || '').trim();
      const roleRaw = String(body.role || body.perfil || 'Aluno');
      const role = roleRaw.toLowerCase().indexOf('prof') > -1 ? 'professor' : 'aluno';

      if (!name || !email) {
        return sendJson(res, 400, { error: 'Nome e e-mail são obrigatórios.' });
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return sendJson(res, 400, { error: 'Informe um e-mail válido.' });
      }

      const db = store.load();
      if (db.users.some(function (u) { return u.email.toLowerCase() === email; })) {
        return sendJson(res, 409, { error: 'Já existe um cadastro com este e-mail.' });
      }
      if (db.registrations.some(function (r) { return r.email === email && r.status === 'Pendente'; })) {
        return sendJson(res, 409, { error: 'Já existe uma solicitação pendente para este e-mail.' });
      }

      const login = auth.suggestLogin(email, db.users.concat(db.registrations.map(function (r) { return { login: r.login }; })));
      const reg = {
        id: auth.newId('reg'),
        name: name,
        email: email,
        document: document,
        role: role,
        login: login,
        status: 'Pendente',
        created: new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', '') + ' 2026',
        createdAt: new Date().toISOString()
      };
      db.registrations.unshift(reg);
      store.save(db);

      sendJson(res, 201, { message: 'Solicitação de acesso enviada. A secretaria irá confirmar seus dados.', login: login });
    } catch (e) {
      sendJson(res, 400, { error: e.message || 'Erro ao processar cadastro.' });
    }
  },
  'POST /api/auth/forgot': async function (req, res) {
    try {
      const body = await readBody(req);
      const email = String(body.email || '').trim().toLowerCase();
      if (!email) return sendJson(res, 400, { error: 'Informe o e-mail.' });

      const db = store.load();
      const user = db.users.find(function (u) { return u.email.toLowerCase() === email; });
      if (user) {
        const token = auth.newToken();
        db.resetTokens[token] = { userId: user.id, email: user.email, expiresAt: Date.now() + 60 * 60 * 1000 };
        store.save(db);
        // Em produção o token seria enviado por e-mail. Em demonstração registramos no console.
        console.log('[auth] link de redefinição para', email, '-> token:', token);
      }
      // Resposta genérica para não revelar se o e-mail existe.
      sendJson(res, 200, { message: 'Se o e-mail estiver cadastrado, você receberá as instruções em instantes.' });
    } catch (e) {
      sendJson(res, 400, { error: e.message || 'Erro ao processar solicitação.' });
    }
  },
  'GET /api/auth/me': function (req, res) {
    const ctx = requireAuth(req, res);
    if (!ctx) return;
    sendJson(res, 200, { user: publicUser(ctx.user) });
  },
  'POST /api/auth/change-password': async function (req, res) {
    const ctx = requireAuth(req, res);
    if (!ctx) return;
    try {
      const body = await readBody(req);
      const current = String(body.currentPassword || body.atual || '');
      const next = String(body.newPassword || body.nova || '');
      if (next.length < 6) {
        return sendJson(res, 400, { error: 'A nova senha precisa ter 6 caracteres ou mais.' });
      }
      if (!auth.verifyPassword(current, ctx.user.passwordHash)) {
        return sendJson(res, 401, { error: 'Senha atual incorreta.' });
      }
      const db = store.load();
      const user = db.users.find(function (u) { return u.id === ctx.user.id; });
      user.passwordHash = auth.hashPassword(next);
      user.mustChangePassword = false;
      store.save(db);
      sendJson(res, 200, { message: 'Senha atualizada com sucesso.' });
    } catch (e) {
      sendJson(res, 400, { error: e.message || 'Erro ao alterar senha.' });
    }
  },
  'POST /api/auth/logout': function (req, res) {
    const ctx = getSession(req);
    if (ctx) {
      const db = store.load();
      delete db.sessions[ctx.token];
      store.save(db);
    }
    sendJson(res, 200, { message: 'Sessão encerrada.' });
  },
  'GET /api/auth/registrations': function (req, res) {
    // Lista de solicitações pendentes (uso da secretaria). Protegida.
    const ctx = requireAuth(req, res);
    if (!ctx) return;
    if (ctx.user.role !== 'secretaria') {
      return sendJson(res, 403, { error: 'Apenas a secretaria pode listar solicitações.' });
    }
    const db = store.load();
    sendJson(res, 200, { registrations: db.registrations });
  }
};

function serveStatic(req, res) {
  const parsed = url.parse(req.url);
  let pathname;
  try {
    pathname = decodeURIComponent(parsed.pathname || '/');
  } catch (e) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Bad request');
  }
  if (pathname === '/') pathname = '/index.html';
  const root = path.join(__dirname, '..');

  // Nunca servir código do servidor, dados persistidos ou metadados do git.
  const lower = pathname.toLowerCase();
  const blocked = ['/backend', '/data', '/.git'];
  if (blocked.some(function (p) { return lower === p || lower.indexOf(p + '/') === 0; })) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Not found');
  }

  const filePath = path.join(root, pathname);
  if (filePath !== root && !filePath.startsWith(root + path.sep)) {
    res.writeHead(403); res.end('Forbidden'); return;
  }
  fs.readFile(filePath, function (err, data) {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(data);
  });
}

const server = http.createServer(async function (req, res) {
  // CORS preflight
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Max-Age': '86400'
    });
    res.end();
    return;
  }

  const parsed = url.parse(req.url);
  const key = req.method + ' ' + parsed.pathname;
  const handler = routes[key];
  if (handler) {
    try { await handler(req, res); } catch (e) {
      sendJson(res, 500, { error: 'Erro interno do servidor.' });
    }
    return;
  }
  // Arquivos enviados (anexos)
  if (req.method === 'GET' && parsed.pathname && parsed.pathname.indexOf('/api/files/') === 0) {
    const name = decodeURIComponent(parsed.pathname.slice('/api/files/'.length));
    const filePath = path.join(UPLOAD_DIR, name);
    if (filePath !== UPLOAD_DIR && !filePath.startsWith(UPLOAD_DIR + path.sep)) {
      res.writeHead(403); res.end('Forbidden'); return;
    }
    fs.stat(filePath, function (err, stats) {
      if (err || !stats.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    return;
  }

  // Boletim em PDF
  if (req.method === 'GET' && parsed.pathname && parsed.pathname.indexOf('/api/boletim/') === 0) {
    const matricula = decodeURIComponent(parsed.pathname.slice('/api/boletim/'.length));
    const lines = [
      'Lordao Academic - Boletim',
      'Matricula: ' + matricula,
      'Gerado em: ' + new Date().toLocaleDateString('pt-BR'),
      '',
      'Disciplina        Media   Freq.',
      'Matematica       8.2     96%',
      'Portugues        7.8     94%',
      'Biologia         8.0     97%',
      'Historia         7.5     92%',
      '',
      'Media geral: 7.9   Situacao: Em curso'
    ];
    const content = buildPdf(lines);
    res.writeHead(200, {
      'Content-Type': 'application/pdf',
      'Content-Disposition': 'attachment; filename="boletim-' + matricula.replace(/[^a-zA-Z0-9._-]/g, '_') + '.pdf"'
    });
    return res.end(content);
  }

  // API 404
  if (parsed.pathname && parsed.pathname.startsWith('/api/')) {
    return sendJson(res, 404, { error: 'Rota não encontrada.' });
  }
  serveStatic(req, res);
});

server.listen(PORT, function () {
  console.log('Lordão Academic API (passo 1) ouvindo em http://localhost:' + PORT);
  console.log('Front-end estático disponível na mesma origem.');
});
