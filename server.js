// ==============================================================================
// SISTEMA EDITORIAL DE HINÁRIO & MATRIZ LÍRICA POLIMÓRFICA
// Servidor Nativo Node.js (v22.5+) + SQLite Nativo (WAL Mode)
// Sem dependências externas • Alta Densidade Monocromática Suíça P&B
// ==============================================================================

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const PORT = process.env.PORT || 3005;
const DB_PATH = path.join(__dirname, 'database.sqlite');
const SCHEMA_PATH = path.join(__dirname, 'schema.sql');
const PUBLIC_DIR = path.join(__dirname, 'public');

// 1. INICIALIZAÇÃO DO BANCO SQLITE NATIVO
const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

// Aplica Schema
const schemaSql = fs.readFileSync(SCHEMA_PATH, 'utf8');
db.exec(schemaSql);

// Migração segura para novas colunas
try {
  db.exec('ALTER TABLE acervo_lirico ADD COLUMN autor TEXT;');
} catch (_) {}

// Funções de Criptografia e Autenticação Nativa
function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

function verifyPassword(password, salt, storedHash) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  const storedBuf = Buffer.from(storedHash, 'hex');
  const hashBuf = Buffer.from(hash, 'hex');
  if (storedBuf.length !== hashBuf.length) return false;
  return crypto.timingSafeEqual(storedBuf, hashBuf);
}

function parseCookies(req) {
  const list = {};
  const rc = req.headers.cookie;
  if (!rc) return list;
  rc.split(';').forEach(cookie => {
    const parts = cookie.split('=');
    const key = parts.shift().trim();
    const val = decodeURIComponent(parts.join('='));
    if (key) list[key] = val;
  });
  return list;
}

function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  // 30 dias de validade
  const expira = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  db.prepare('INSERT INTO sessoes (token, user_id, expira_em) VALUES (?, ?, ?)').run(token, userId, expira);
  return { token, expira };
}

function getAuthUser(req) {
  let token = null;
  const authHeader = req.headers['authorization'];
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  }
  if (!token) {
    const cookies = parseCookies(req);
    token = cookies['auth_token'];
  }
  if (!token) return null;

  const now = new Date().toISOString();
  const session = db.prepare(`
    SELECT s.token, s.expira_em, u.id, u.username, u.is_admin
    FROM sessoes s
    JOIN usuarios u ON s.user_id = u.id
    WHERE s.token = ? AND s.expira_em > ?
  `).get(token, now);

  if (!session) return null;
  return {
    id: session.id,
    username: session.username,
    isAdmin: Boolean(session.is_admin),
    token: session.token
  };
}

// Rate Limiting para tentativas de login (Proteção contra Brute-Force)
const loginAttempts = new Map();

function getClientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

function checkLoginRateLimit(ip) {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    return { allowed: true };
  }
  if (entry.count >= 8) {
    const waitSec = Math.ceil((entry.resetAt - now) / 1000);
    return { allowed: false, waitSec };
  }
  return { allowed: true };
}

function recordFailedLogin(ip) {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + 5 * 60 * 1000 });
  } else {
    entry.count += 1;
  }
}

function clearFailedLogin(ip) {
  loginAttempts.delete(ip);
}

// Inicializa usuário mestre "douglas" caso não exista
function ensureMasterUser() {
  const user = db.prepare('SELECT id FROM usuarios WHERE username = ? COLLATE NOCASE').get('douglas');
  if (!user) {
    const { hash, salt } = hashPassword('doug408796*');
    db.prepare('INSERT INTO usuarios (username, password_hash, salt, is_admin) VALUES (?, ?, ?, 1)')
      .run('douglas', hash, salt);
    console.log('Usuário mestre "douglas" criado com sucesso.');
  }
}
ensureMasterUser();

// 2. SEED INICIAL DE VALIDAÇÃO (3 MATRIZES DEMONSTRATIVAS)
function seedDatabaseIfEmpty() {
  const countRow = db.prepare('SELECT COUNT(*) AS total FROM acervo_lirico').get();
  if (countRow && countRow.total > 0) return;

  console.log('Populando banco SQLite com as 3 matrizes de exemplo editorial...');

  // Matriz 1: Hino Tradicional (Estrofes Numeradas + Refrão Recuado)
  const hino1Estrutura = [
    {
      id: 'b1',
      tipo: 'estrofe_numerada',
      rotuloCustom: '',
      comentarioEsquerdo: '',
      comentarioDireito: '',
      italico: false,
      recuo: false,
      barraLateral: false,
      html: 'Senhor meu Deus, quando eu maravilhado<br>Fico a pensar nas obras de Tuas mãos<br>O céu azul de estrelas pontilhado<br>O Seu poder mostrando a criação'
    },
    {
      id: 'b2',
      tipo: 'refrao',
      rotuloCustom: '',
      comentarioEsquerdo: '',
      comentarioDireito: '2×',
      italico: false,
      recuo: true,
      barraLateral: true,
      html: '<strong>Então canta minh\'alma, <u>Senhor, a Ti</u>:</strong><br><strong>Grandioso és Tu, grandioso és Tu!</strong><br><strong>Então canta minh\'alma, <u>Senhor, a Ti</u>:</strong><br><strong>Grandioso és Tu, grandioso és Tu!</strong>'
    },
    {
      id: 'b3',
      tipo: 'estrofe_numerada',
      rotuloCustom: '',
      comentarioEsquerdo: '',
      comentarioDireito: '',
      italico: false,
      recuo: false,
      barraLateral: false,
      html: 'Quando a vagar nas matas e florestas<br>Ouvir as aves belas a cantar<br>Olhando os montes, vales e campinas<br>E a doce brisa mansa a sussurrar'
    },
    {
      id: 'b4',
      tipo: 'refrao',
      rotuloCustom: '',
      comentarioEsquerdo: '',
      comentarioDireito: '2×',
      italico: false,
      recuo: true,
      barraLateral: true,
      html: '<strong>Então canta minh\'alma, <u>Senhor, a Ti</u>:</strong><br><strong>Grandioso és Tu, grandioso és Tu!</strong><br><strong>Então canta minh\'alma, <u>Senhor, a Ti</u>:</strong><br><strong>Grandioso és Tu, grandioso és Tu!</strong>'
    },
    {
      id: 'b5',
      tipo: 'estrofe_numerada',
      rotuloCustom: '',
      comentarioEsquerdo: '',
      comentarioDireito: '',
      italico: false,
      recuo: false,
      barraLateral: false,
      html: 'E quando enfim, Jesus vier buscar-me<br>E ao lar celeste eu transportar-me além<br>Eu me prostrarei em santa reverência<br>E lá direi: Meu Deus, grandioso és Tu!'
    }
  ];

  const hino1Config = {
    paperMode: 'a5-duplo',
    columns: 1,
    fontSizePt: 11.0,
    lineHeight: 1.45,
    blockGapMm: 5.5,
    verticalDist: 'top',
    alinhamentoCorpo: 'left',
    fontFamily: 'Cinzel, serif'
  };

  // Matriz 2: Hino Clássico Longo SEM Refrão (6 Estrofes Numeradas em 2 Colunas)
  const hino2Estrutura = [
    {
      id: 'b2_1',
      tipo: 'estrofe_numerada',
      rotuloCustom: '',
      italico: false,
      recuo: false,
      barraLateral: false,
      html: 'De valor em seu valor prossegue a hoste santa<br>Sob a glória do estandarte de Jesus!<br>Nem perigo ou temporal a fé quebranta<br>Pois caminha rumo ao reino desta Luz.'
    },
    {
      id: 'b2_2',
      tipo: 'estrofe_numerada',
      rotuloCustom: '',
      italico: false,
      recuo: false,
      barraLateral: false,
      html: 'Nas batalhas desta lida pelejando<br>Com a espada da Palavra sempre em punho<br>Cada santo a verdade vai guardando<br>Por amor do verdadeiro testemunho.'
    },
    {
      id: 'b2_3',
      tipo: 'estrofe_numerada',
      rotuloCustom: '',
      italico: false,
      recuo: false,
      barraLateral: false,
      html: 'Quando as trevas sobre a terra se estenderem<br>E o cansaço parecer desanimar<br>Seus clamores ao Senhor socorro obtiverem<br>E o poder divino há de renovar.'
    },
    {
      id: 'b2_4',
      tipo: 'estrofe_numerada',
      rotuloCustom: '',
      italico: false,
      recuo: false,
      barraLateral: false,
      html: 'Pela graça triunfante e soberana<br>Toda a rocha no deserto manará<br>Nem a força do inimigo nos engana<br>Pois o braço do Senhor nos guardará.'
    },
    {
      id: 'b2_5',
      tipo: 'estrofe_numerada',
      rotuloCustom: '',
      italico: false,
      recuo: false,
      barraLateral: false,
      html: 'Ó fiéis, permanecei na confiança<br>Que a coroa da vitória brilhará<br>Segurai com zelo e paz a esperança<br>Pois o Mestre prometeu e cumprirá.'
    },
    {
      id: 'b2_6',
      tipo: 'estrofe_numerada',
      rotuloCustom: '',
      italico: false,
      recuo: false,
      barraLateral: false,
      html: 'E nos montes de Sião em glória eterna<br>Junto aos anjos para sempre havemos de estar<br>Onde a santa caridade doce e terna<br>Em louvores perenais há de ecoar.'
    }
  ];

  const hino2Config = {
    paperMode: 'a5-duplo',
    columns: 2,
    fontSizePt: 10.5,
    lineHeight: 1.30,
    blockGapMm: 4.0,
    verticalDist: 'top',
    alinhamentoCorpo: 'left',
    fontFamily: 'Cinzel, serif'
  };

  // Matriz 3: Corinho / Música Curta (Apenas 2 Blocos com Preenchimento Equilibrado na A4)
  const hino3Estrutura = [
    {
      id: 'b3_1',
      tipo: 'estrofe_livre',
      rotuloCustom: '',
      comentarioEsquerdo: 'Solo',
      comentarioDireito: '2×',
      italico: false,
      recuo: false,
      barraLateral: false,
      html: 'Bondade e misericórdia certamente me seguirão<br>Todos os dias da minha vida,<br>E habitarei na <u>Casa do Senhor</u><br>Por longos e incontáveis dias.'
    },
    {
      id: 'b3_2',
      tipo: 'ponte',
      rotuloCustom: 'DECLARAÇÃO DE FÉ',
      comentarioEsquerdo: 'Todos',
      comentarioDireito: '',
      italico: true,
      recuo: false,
      barraLateral: false,
      html: '<strong>O Senhor é o meu pastor e nada me faltará.</strong><br>Ele me faz repousar em pastos verdejantes,<br>Guia-me mansamente a águas tranquilas,<br><strong>Refrigera com amor a minha alma.</strong>'
    }
  ];

  const hino3Config = {
    paperMode: 'a4',
    columns: 1,
    fontSizePt: 13.0,
    lineHeight: 1.75,
    blockGapMm: 10.0,
    verticalDist: 'space-between',
    alinhamentoCorpo: 'center-block',
    fontFamily: 'Cinzel, serif'
  };

  const insertStmt = db.prepare(`
    INSERT INTO acervo_lirico (numero_ordem, titulo, interprete, tom_compasso, tags, estrutura_json, config_editorial_json)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  insertStmt.run(
    '015',
    'GRANDIOSO ÉS TU',
    'Hino Tradicional Cristão',
    'Tom: Bb • 4/4',
    'Adoração, Louvor, Clássico',
    JSON.stringify(hino1Estrutura),
    JSON.stringify(hino1Config)
  );

  insertStmt.run(
    '186',
    'DE VALOR EM SEU VALOR',
    'Harpa & Saltério',
    'Tom: F • 3/4',
    'Jornada, Fé, Consagração',
    JSON.stringify(hino2Estrutura),
    JSON.stringify(hino2Config)
  );

  insertStmt.run(
    '',
    'BONDADE E MISERICÓRDIA',
    'Ministério de Louvor',
    'Tom: G • 6/8',
    'Comunhão, Salmo 23, Gratidão',
    JSON.stringify(hino3Estrutura),
    JSON.stringify(hino3Config)
  );

  console.log('Seed inicial de matrizes líricas concluído com sucesso.');
}

seedDatabaseIfEmpty();

// 3. SANITIZADOR CIRÚRGICO DE HTML
// Permite apenas quebras de linha (<br>), negrito (<strong>), sublinhado (<u class="grifo-suico">), sobrescrito (<sup>) e subscrito (<sub>)
function sanitizeLyricHtml(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    // Normaliza quebras de linha
    .replace(/\r\n|\r/g, '\n')
    // Remove tags de script, style ou eventos inline
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
    .replace(/on\w+="[^"]*"/gi, '')
    .replace(/on\w+='[^']*'/gi, '')
    // Substitui <b> por <strong>
    .replace(/<\/?b>/gi, tag => tag.toLowerCase() === '<b>' ? '<strong>' : '</strong>')
    // Remove qualquer outra tag exceto br, strong, u, sup, sub
    .replace(/<(?!\/?(br|strong|u|sup|sub)\b)[^>]*>/gi, '')
    // Normaliza tags sem classes para compatibilidade nativa perfeita com execCommand
    .replace(/<u\b[^>]*>/gi, '<u>')
    .replace(/<sup\b[^>]*>/gi, '<sup>')
    .replace(/<sub\b[^>]*>/gi, '<sub>')
    .replace(/<strong\b[^>]*>/gi, '<strong>')
    .replace(/<br\b[^>]*>/gi, '<br>')
    .trim();
}

function sanitizeBlockForStorage(b, idx) {
  const clean = {
    id: b.id || `b_${Date.now()}_${idx}`,
    tipo: ['estrofe_numerada', 'estrofe_livre', 'refrao', 'ponte'].includes(b.tipo) ? b.tipo : 'estrofe_numerada',
    rotuloCustom: (b.rotuloCustom || '').trim().slice(0, 60),
    comentarioEsquerdo: (b.comentarioEsquerdo || '').trim().slice(0, 300),
    comentarioDireito: (b.comentarioDireito || '').trim().slice(0, 300),
    italico: Boolean(b.italico),
    recuo: Boolean(b.recuo),
    barraLateral: Boolean(b.barraLateral),
    quebraColuna: Boolean(b.quebraColuna),
    alinhamento: ['left', 'center', 'right', 'justify'].includes(b.alinhamento) ? b.alinhamento : 'left',
    layerId: typeof b.layerId === 'string' ? b.layerId.slice(0, 60) : 'layer_1',
    zOrder: typeof b.zOrder === 'number' && Number.isFinite(b.zOrder) ? b.zOrder : (idx + 1),
    oculto: Boolean(b.oculto),
    travado: Boolean(b.travado),
    nomeCamada: typeof b.nomeCamada === 'string' ? b.nomeCamada.trim().slice(0, 80) : '',
    html: sanitizeLyricHtml(b.html || '')
  };
  if (b.tamComentarioEsq) clean.tamComentarioEsq = Number(b.tamComentarioEsq);
  if (b.tamComentarioDir) clean.tamComentarioDir = Number(b.tamComentarioDir);
  if (b.livre) {
    clean.livre = true;
    clean.xMm = Number.isFinite(Number(b.xMm)) ? Number(b.xMm) : 12;
    clean.yMm = Number.isFinite(Number(b.yMm)) ? Number(b.yMm) : 30;
    clean.wMm = Number.isFinite(Number(b.wMm)) ? Number(b.wMm) : 65;
    clean.hMm = Number.isFinite(Number(b.hMm)) ? Number(b.hMm) : 0;
    clean.fontSizePt = Number.isFinite(Number(b.fontSizePt)) ? Number(b.fontSizePt) : 0;
    clean.bordaCaixa = ['none', 'solid', 'thick', 'dashed'].includes(b.bordaCaixa) ? b.bordaCaixa : 'none';
    clean.zIndex = Number.isFinite(Number(b.zIndex)) ? Number(b.zIndex) : 21;
  }
  return clean;
}

// 4. PARSER DE BODY REQUISITADO
function parseJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 25 * 1024 * 1024) { // 25MB limite
        reject(new Error('Corpo da requisição excede o limite permitido (25MB).'));
      }
    });
    req.on('end', () => {
      if (!body.trim()) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch (err) {
        reject(new Error('JSON malformado no corpo da requisição.'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, statusCode, data, extraHeaders = {}) {
  const json = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(json),
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    ...extraHeaders
  });
  res.end(json);
}

// 5. ROTEAMENTO HTTP REST & SERVIÇO DE ARQUIVOS ESTÁTICOS
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = parsedUrl.pathname;
  const method = req.method.toUpperCase();

  // CORS local
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (method === 'OPTIONS') {
    res.writeHead(204);
    return res.end();
  }

  try {
    // --------------------------------------------------------------------------
    // ROTAS DE AUTENTICAÇÃO E CONTROLE DE USUÁRIOS
    // --------------------------------------------------------------------------

    // LOGIN: POST /api/auth/login
    if (pathname === '/api/auth/login' && method === 'POST') {
      const ip = getClientIp(req);
      const rate = checkLoginRateLimit(ip);
      if (!rate.allowed) {
        return sendJson(res, 429, {
          error: `Muitas tentativas de login. Aguarde ${rate.waitSec} segundos antes de tentar novamente.`
        });
      }

      const body = await parseJsonBody(req);
      const username = (body.username || '').trim();
      const password = String(body.password || '');

      if (!username || !password) {
        return sendJson(res, 400, { error: 'Informe o usuário e a senha.' });
      }

      const user = db.prepare('SELECT * FROM usuarios WHERE username = ? COLLATE NOCASE').get(username);
      if (!user || !verifyPassword(password, user.salt, user.password_hash)) {
        recordFailedLogin(ip);
        return sendJson(res, 401, { error: 'Usuário ou senha incorretos.' });
      }

      clearFailedLogin(ip);

      const { token } = createSession(user.id);
      return sendJson(res, 200, {
        success: true,
        token,
        user: { id: user.id, username: user.username, isAdmin: Boolean(user.is_admin) }
      }, {
        'Set-Cookie': `auth_token=${token}; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=${30 * 24 * 60 * 60}`
      });
    }

    // ME / SESSÃO ATIVA: GET /api/auth/me
    if (pathname === '/api/auth/me' && method === 'GET') {
      const user = getAuthUser(req);
      if (!user) {
        return sendJson(res, 401, { error: 'Sessão não autenticada.' });
      }
      return sendJson(res, 200, {
        user: { id: user.id, username: user.username, isAdmin: user.isAdmin }
      });
    }

    // LOGOUT: POST /api/auth/logout
    if (pathname === '/api/auth/logout' && method === 'POST') {
      const user = getAuthUser(req);
      if (user && user.token) {
        db.prepare('DELETE FROM sessoes WHERE token = ?').run(user.token);
      }
      return sendJson(res, 200, { success: true, message: 'Desconectado com sucesso.' }, {
        'Set-Cookie': 'auth_token=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0'
      });
    }

    // ALTERAR A PRÓPRIA SENHA: POST /api/auth/alterar-senha
    if (pathname === '/api/auth/alterar-senha' && method === 'POST') {
      const user = getAuthUser(req);
      if (!user) {
        return sendJson(res, 401, { error: 'Não autenticado.' });
      }

      const body = await parseJsonBody(req);
      const senhaAtual = String(body.senhaAtual || '');
      const novaSenha = String(body.novaSenha || '');

      if (!senhaAtual || !novaSenha) {
        return sendJson(res, 400, { error: 'Preencha a senha atual e a nova senha.' });
      }

      if (novaSenha.length < 4) {
        return sendJson(res, 400, { error: 'A nova senha deve ter no mínimo 4 caracteres.' });
      }

      const userRow = db.prepare('SELECT * FROM usuarios WHERE id = ?').get(user.id);
      if (!userRow || !verifyPassword(senhaAtual, userRow.salt, userRow.password_hash)) {
        return sendJson(res, 400, { error: 'Senha atual incorreta.' });
      }

      const { hash, salt } = hashPassword(novaSenha);
      db.prepare('UPDATE usuarios SET password_hash = ?, salt = ? WHERE id = ?').run(hash, salt, user.id);
      return sendJson(res, 200, { success: true, message: 'Sua senha foi alterada com sucesso!' });
    }

    // LISTAR USUÁRIOS: GET /api/auth/usuarios
    if (pathname === '/api/auth/usuarios' && method === 'GET') {
      const user = getAuthUser(req);
      if (!user) {
        return sendJson(res, 401, { error: 'Não autenticado.' });
      }
      if (!user.isAdmin) {
        return sendJson(res, 403, { error: 'Apenas administradores podem visualizar usuários.' });
      }
      const rows = db.prepare('SELECT id, username, is_admin, criado_em FROM usuarios ORDER BY username ASC').all();
      return sendJson(res, 200, rows);
    }

    // CRIAR NOVO USUÁRIO: POST /api/auth/usuarios
    if (pathname === '/api/auth/usuarios' && method === 'POST') {
      const user = getAuthUser(req);
      if (!user) {
        return sendJson(res, 401, { error: 'Não autenticado.' });
      }
      if (!user.isAdmin) {
        return sendJson(res, 403, { error: 'Apenas administradores podem cadastrar novos usuários.' });
      }

      const body = await parseJsonBody(req);
      const username = (body.username || '').trim();
      const password = String(body.password || '');

      if (!username || username.length < 3) {
        return sendJson(res, 400, { error: 'O nome de usuário deve ter pelo menos 3 caracteres.' });
      }
      if (!/^[a-zA-Z0-9_\-\.]+$/.test(username)) {
        return sendJson(res, 400, { error: 'O nome de usuário pode conter apenas letras, números, ponto, hífen e underline.' });
      }
      if (!password || password.length < 4) {
        return sendJson(res, 400, { error: 'A senha do usuário deve ter pelo menos 4 caracteres.' });
      }

      const existing = db.prepare('SELECT id FROM usuarios WHERE username = ? COLLATE NOCASE').get(username);
      if (existing) {
        return sendJson(res, 409, { error: `O usuário "${username}" já existe.` });
      }

      const { hash, salt } = hashPassword(password);
      db.prepare('INSERT INTO usuarios (username, password_hash, salt, is_admin) VALUES (?, ?, ?, 1)')
        .run(username, hash, salt);
      const lastRow = db.prepare('SELECT last_insert_rowid() AS id').get();

      return sendJson(res, 201, {
        success: true,
        user: { id: lastRow.id, username },
        message: `Usuário "${username}" criado com sucesso e liberado para acesso.`
      });
    }

    // EXCLUIR USUÁRIO: DELETE /api/auth/usuarios/:id
    const userDelMatch = pathname.match(/^\/api\/auth\/usuarios\/(\d+)$/);
    if (userDelMatch && method === 'DELETE') {
      const user = getAuthUser(req);
      if (!user) {
        return sendJson(res, 401, { error: 'Não autenticado.' });
      }
      if (!user.isAdmin) {
        return sendJson(res, 403, { error: 'Apenas administradores podem excluir usuários.' });
      }
      const targetId = Number(userDelMatch[1]);
      if (targetId === user.id) {
        return sendJson(res, 400, { error: 'Você não pode excluir a sua própria conta ativa.' });
      }
      const total = db.prepare('SELECT COUNT(*) AS count FROM usuarios').get().count;
      if (total <= 1) {
        return sendJson(res, 400, { error: 'Não é possível excluir o único usuário restante do sistema.' });
      }
      db.prepare('DELETE FROM usuarios WHERE id = ?').run(targetId);
      return sendJson(res, 200, { success: true, message: 'Usuário removido com sucesso.' });
    }

    // BLOQUEIO DE SEGURANÇA: Todas as demais APIs requerem usuário autenticado
    if (pathname.startsWith('/api/')) {
      const authUser = getAuthUser(req);
      if (!authUser) {
        return sendJson(res, 401, { error: 'Acesso restrito. Faça login para continuar.' });
      }
    }

    // --------------------------------------------------------------------------
    // API 1: LISTAR HINOS (GET /api/hinos?q=...)
    // --------------------------------------------------------------------------
    if (pathname === '/api/hinos' && method === 'GET') {
      const q = (parsedUrl.searchParams.get('q') || '').trim();
      let rows;
      if (q) {
        const queryPattern = `%${q}%`;
        rows = db.prepare(`
          SELECT id, numero_ordem, titulo, autor, interprete, tom_compasso, tags, atualizado_em
          FROM acervo_lirico
          WHERE titulo LIKE ? OR numero_ordem LIKE ? OR autor LIKE ? OR interprete LIKE ? OR tags LIKE ?
          ORDER BY
            CASE WHEN numero_ordem IS NOT NULL AND numero_ordem != '' THEN 0 ELSE 1 END,
            CAST(numero_ordem AS INTEGER) ASC,
            titulo ASC
        `).all(queryPattern, queryPattern, queryPattern, queryPattern, queryPattern);
      } else {
        rows = db.prepare(`
          SELECT id, numero_ordem, titulo, autor, interprete, tom_compasso, tags, atualizado_em
          FROM acervo_lirico
          ORDER BY
            CASE WHEN numero_ordem IS NOT NULL AND numero_ordem != '' THEN 0 ELSE 1 END,
            CAST(numero_ordem AS INTEGER) ASC,
            titulo ASC
        `).all();
      }
      return sendJson(res, 200, rows);
    }

    // --------------------------------------------------------------------------
    // API 2: OBTER HINO COMPLETO (GET /api/hinos/:id)
    // --------------------------------------------------------------------------
    const singleMatch = pathname.match(/^\/api\/hinos\/(\d+)$/);
    if (singleMatch && method === 'GET') {
      const id = Number(singleMatch[1]);
      const row = db.prepare('SELECT * FROM acervo_lirico WHERE id = ?').get(id);
      if (!row) {
        return sendJson(res, 404, { error: 'Hino / Matriz lírica não encontrada.' });
      }
      return sendJson(res, 200, {
        ...row,
        estrutura: JSON.parse(row.estrutura_json || '[]'),
        config: JSON.parse(row.config_editorial_json || '{}')
      });
    }

    // --------------------------------------------------------------------------
    // API 3: SALVAR / ATUALIZAR HINO (POST /api/hinos)
    // --------------------------------------------------------------------------
    if (pathname === '/api/hinos' && method === 'POST') {
      const body = await parseJsonBody(req);
      const titulo = (body.titulo || '').trim();
      if (!titulo) {
        return sendJson(res, 400, { error: 'O título da música é obrigatório.' });
      }

      const numero_ordem = (body.numero_ordem || '').trim();
      const autor = (body.autor || '').trim();
      const interprete = (body.interprete || '').trim();
      const tom_compasso = (body.tom_compasso || '').trim();
      const tags = (body.tags || '').trim();

      // Sanitiza cada bloco da estrutura
      let rawEstrutura = Array.isArray(body.estrutura) ? body.estrutura : [];
      if (!rawEstrutura.length && typeof body.estrutura_json === 'string') {
        try { rawEstrutura = JSON.parse(body.estrutura_json); } catch (_) {}
      }

      const cleanEstrutura = rawEstrutura.map((b, idx) => sanitizeBlockForStorage(b, idx));

      const defaultCfg = {
        paperMode: 'a5-duplo',
        columns: 1,
        fontSizePt: 11.0,
        lineHeight: 1.45,
        blockGapMm: 5.5,
        verticalDist: 'top',
        alinhamentoCorpo: 'left',
        fontFamily: 'Cinzel, serif',
        rodapeEsquerdo: '',
        rodapeDireito: ''
      };

      const configObj = body.config && typeof body.config === 'object'
        ? {
            ...defaultCfg,
            ...body.config,
            fontFamily: (body.config.fontFamily || defaultCfg.fontFamily).trim().slice(0, 100),
            rodapeEsquerdo: String(body.config.rodapeEsquerdo || '').trim().slice(0, 150),
            rodapeDireito: String(body.config.rodapeDireito || '').trim().slice(0, 150)
          }
        : defaultCfg;

      const estruturaJson = JSON.stringify(cleanEstrutura);
      const configJson = JSON.stringify(configObj);

      if (body.id) {
        const id = Number(body.id);
        const updateStmt = db.prepare(`
          UPDATE acervo_lirico
          SET numero_ordem = ?, titulo = ?, autor = ?, interprete = ?, tom_compasso = ?, tags = ?,
              estrutura_json = ?, config_editorial_json = ?, atualizado_em = CURRENT_TIMESTAMP
          WHERE id = ?
        `);
        updateStmt.run(numero_ordem, titulo, autor, interprete, tom_compasso, tags, estruturaJson, configJson, id);
        return sendJson(res, 200, { id, message: 'Matriz lírica atualizada com sucesso no SQLite.' });
      } else {
        const insertStmt = db.prepare(`
          INSERT INTO acervo_lirico (numero_ordem, titulo, autor, interprete, tom_compasso, tags, estrutura_json, config_editorial_json)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `);
        insertStmt.run(numero_ordem, titulo, autor, interprete, tom_compasso, tags, estruturaJson, configJson);
        const lastRow = db.prepare('SELECT last_insert_rowid() AS id').get();
        return sendJson(res, 201, { id: lastRow.id, message: 'Nova matriz lírica cadastrada com sucesso no SQLite.' });
      }
    }

    // --------------------------------------------------------------------------
    // API 4: DUPLICAR HINO (POST /api/hinos/:id/duplicar)
    // --------------------------------------------------------------------------
    const dupMatch = pathname.match(/^\/api\/hinos\/(\d+)\/duplicar$/);
    if (dupMatch && method === 'POST') {
      const origId = Number(dupMatch[1]);
      const orig = db.prepare('SELECT * FROM acervo_lirico WHERE id = ?').get(origId);
      if (!orig) {
        return sendJson(res, 404, { error: 'Hino de origem não encontrado para duplicação.' });
      }

      const novoTitulo = `${orig.titulo} (Cópia)`;
      const dupStmt = db.prepare(`
        INSERT INTO acervo_lirico (numero_ordem, titulo, autor, interprete, tom_compasso, tags, estrutura_json, config_editorial_json)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      dupStmt.run(orig.numero_ordem, novoTitulo, orig.autor || '', orig.interprete, orig.tom_compasso, orig.tags, orig.estrutura_json, orig.config_editorial_json);
      const lastRow = db.prepare('SELECT last_insert_rowid() AS id').get();
      return sendJson(res, 201, { id: lastRow.id, titulo: novoTitulo, message: 'Hino duplicado com sucesso.' });
    }

    // --------------------------------------------------------------------------
    // API 5: EXCLUIR HINO (DELETE /api/hinos/:id)
    // --------------------------------------------------------------------------
    if (singleMatch && method === 'DELETE') {
      const id = Number(singleMatch[1]);
      const delStmt = db.prepare('DELETE FROM acervo_lirico WHERE id = ?');
      delStmt.run(id);
      return sendJson(res, 200, { message: 'Matriz lírica excluída com sucesso.' });
    }

    // --------------------------------------------------------------------------
    // API 6: EXPORTAR BACKUP COMPLETO JSON (GET /api/backup/exportar)
    // --------------------------------------------------------------------------
    if (pathname === '/api/backup/exportar' && method === 'GET') {
      const rows = db.prepare('SELECT * FROM acervo_lirico ORDER BY id ASC').all();
      const exportData = {
        sistema: 'hinario-editorial-suico',
        versao: '1.0',
        exportadoEm: new Date().toISOString(),
        totalRegistros: rows.length,
        acervo: rows.map(r => ({
          numero_ordem: r.numero_ordem || '',
          titulo: r.titulo,
          autor: r.autor || '',
          interprete: r.interprete || '',
          tom_compasso: r.tom_compasso || '',
          tags: r.tags || '',
          estrutura: JSON.parse(r.estrutura_json || '[]'),
          config: JSON.parse(r.config_editorial_json || '{}'),
          atualizado_em: r.atualizado_em
        }))
      };

      const jsonStr = JSON.stringify(exportData, null, 2);
      const today = new Date().toISOString().slice(0, 10);
      const filename = `acervo-hinario-backup-${today}.json`;

      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Content-Length': Buffer.byteLength(jsonStr)
      });
      return res.end(jsonStr);
    }

    // --------------------------------------------------------------------------
    // API 7: IMPORTAR BACKUP ATÔMICO COM TRANSAÇÃO SQLITE (POST /api/backup/importar)
    // --------------------------------------------------------------------------
    if (pathname === '/api/backup/importar' && method === 'POST') {
      const payload = await parseJsonBody(req);
      const modo = payload.modo === 'substituir' ? 'substituir' : 'mesclar';
      const backupObj = payload.backup || payload.dados || payload;
      const acervoList = Array.isArray(backupObj.acervo) ? backupObj.acervo : (Array.isArray(backupObj) ? backupObj : null);

      if (!acervoList) {
        return sendJson(res, 400, { error: 'Arquivo de backup inválido: lista "acervo" não encontrada.' });
      }

      // Validação estrita
      for (let i = 0; i < acervoList.length; i++) {
        const item = acervoList[i];
        if (!item.titulo || typeof item.titulo !== 'string') {
          return sendJson(res, 400, { error: `Registro #${i + 1} inválido: campo 'titulo' obrigatório ausente.` });
        }
      }

      // Executa dentro de uma Transação SQLite Nativa
      db.exec('BEGIN IMMEDIATE TRANSACTION;');
      try {
        if (modo === 'substituir') {
          db.exec('DELETE FROM acervo_lirico;');
        }

        const insertStmt = db.prepare(`
          INSERT INTO acervo_lirico (numero_ordem, titulo, autor, interprete, tom_compasso, tags, estrutura_json, config_editorial_json)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `);

        const updateStmt = db.prepare(`
          UPDATE acervo_lirico
          SET autor = ?, interprete = ?, tom_compasso = ?, tags = ?, estrutura_json = ?, config_editorial_json = ?, atualizado_em = CURRENT_TIMESTAMP
          WHERE id = ?
        `);

        const findExistingStmt = db.prepare(`
          SELECT id FROM acervo_lirico
          WHERE LOWER(titulo) = LOWER(?) AND COALESCE(numero_ordem, '') = COALESCE(?, '')
        `);

        let inseridos = 0;
        let atualizados = 0;

        for (const item of acervoList) {
          const num = (item.numero_ordem || '').trim();
          const tit = (item.titulo || '').trim();
          const aut = (item.autor || '').trim();
          const intp = (item.interprete || '').trim();
          const tom = (item.tom_compasso || '').trim();
          const tgs = (item.tags || '').trim();

          const rawEstr = Array.isArray(item.estrutura)
            ? item.estrutura
            : (typeof item.estrutura_json === 'string' ? JSON.parse(item.estrutura_json) : []);

          const cleanEstr = rawEstr.map((b, idx) => sanitizeBlockForStorage(b, idx));

          const rawItemCfg = item.config || (item.config_editorial_json ? JSON.parse(item.config_editorial_json) : {});
          const defaultImportCfg = {
            paperMode: 'a5-duplo',
            columns: 1,
            fontSizePt: 11.0,
            lineHeight: 1.45,
            blockGapMm: 5.5,
            verticalDist: 'top',
            alinhamentoCorpo: 'left',
            fontFamily: 'Cinzel, serif',
            rodapeEsquerdo: '',
            rodapeDireito: ''
          };
          const cleanCfg = {
            ...defaultImportCfg,
            ...rawItemCfg,
            fontFamily: (rawItemCfg.fontFamily || defaultImportCfg.fontFamily).trim().slice(0, 100),
            rodapeEsquerdo: String(rawItemCfg.rodapeEsquerdo || '').trim().slice(0, 150),
            rodapeDireito: String(rawItemCfg.rodapeDireito || '').trim().slice(0, 150)
          };

          const estrJson = JSON.stringify(cleanEstr);
          const cfgJson = JSON.stringify(cleanCfg);

          if (modo === 'mesclar') {
            const existing = findExistingStmt.get(tit, num);
            if (existing) {
              updateStmt.run(aut, intp, tom, tgs, estrJson, cfgJson, existing.id);
              atualizados++;
            } else {
              insertStmt.run(num, tit, aut, intp, tom, tgs, estrJson, cfgJson);
              inseridos++;
            }
          } else {
            insertStmt.run(num, tit, aut, intp, tom, tgs, estrJson, cfgJson);
            inseridos++;
          }
        }

        db.exec('COMMIT;');

        return sendJson(res, 200, {
          success: true,
          modo,
          totalProcessado: acervoList.length,
          inseridos,
          atualizados,
          message: modo === 'substituir'
            ? `Acervo totalmente restaurado: ${inseridos} registros carregados.`
            : `Mesclagem concluída: ${inseridos} novos registros inseridos, ${atualizados} atualizados.`
        });
      } catch (err) {
        db.exec('ROLLBACK;');
        console.error('Falha na transação de importação:', err);
        return sendJson(res, 500, { error: `Erro na importação atômica do backup: ${err.message}` });
      }
    }

    // --------------------------------------------------------------------------
    // API 8: PROJETOS / LIVROS (.hstudio) — CRUD NO SQLITE
    // --------------------------------------------------------------------------
    if (pathname === '/api/projetos' && method === 'GET') {
      const rows = db.prepare(`
        SELECT id, nome, tipo, autor, descricao, total_paginas, atualizado_em
        FROM projetos
        ORDER BY atualizado_em DESC, id DESC
      `).all();
      return sendJson(res, 200, rows);
    }

    const projMatch = pathname.match(/^\/api\/projetos\/(\d+)$/);
    if (projMatch && method === 'GET') {
      const id = Number(projMatch[1]);
      const row = db.prepare('SELECT * FROM projetos WHERE id = ?').get(id);
      if (!row) return sendJson(res, 404, { error: 'Projeto não encontrado.' });
      return sendJson(res, 200, {
        id: row.id,
        nome: row.nome,
        tipo: row.tipo,
        autor: row.autor || '',
        descricao: row.descricao || '',
        total_paginas: row.total_paginas,
        atualizado_em: row.atualizado_em,
        dados: JSON.parse(row.dados_json || '{}')
      });
    }

    if (pathname === '/api/projetos' && method === 'POST') {
      const body = await parseJsonBody(req);
      const nome = String(body.nome || '').trim().slice(0, 120);
      if (!nome) return sendJson(res, 400, { error: 'Informe o nome do projeto.' });
      const tipo = body.tipo === 'hino' ? 'hino' : 'livro';
      const autor = String(body.autor || '').trim().slice(0, 120);
      const descricao = String(body.descricao || '').trim().slice(0, 400);
      const paginas = Array.isArray(body.paginas) ? body.paginas : [];
      if (!paginas.length) return sendJson(res, 400, { error: 'O projeto precisa conter ao menos 1 página.' });

      const cleanPaginas = paginas.map((pg, pIdx) => ({
        uid: pg.uid || `pg_${Date.now()}_${pIdx}`,
        numero_ordem: String(pg.numero_ordem || '').trim(),
        titulo: String(pg.titulo || `Página ${pIdx + 1}`).trim(),
        autor: String(pg.autor || '').trim(),
        interprete: String(pg.interprete || '').trim(),
        tom_compasso: String(pg.tom_compasso || '').trim(),
        tags: String(pg.tags || '').trim(),
        estrutura: (Array.isArray(pg.estrutura) ? pg.estrutura : []).map((b, i) => sanitizeBlockForStorage(b, i)),
        config: pg.config && typeof pg.config === 'object' ? pg.config : {}
      }));

      const dadosJson = JSON.stringify({
        nome,
        tipo,
        autor,
        descricao,
        paginas: cleanPaginas
      });

      if (body.id) {
        const id = Number(body.id);
        db.prepare(`
          UPDATE projetos
          SET nome = ?, tipo = ?, autor = ?, descricao = ?, total_paginas = ?, dados_json = ?, atualizado_em = CURRENT_TIMESTAMP
          WHERE id = ?
        `).run(nome, tipo, autor, descricao, cleanPaginas.length, dadosJson, id);
        return sendJson(res, 200, { id, nome, total_paginas: cleanPaginas.length, message: `Projeto "${nome}" salvo com sucesso!` });
      } else {
        db.prepare(`
          INSERT INTO projetos (nome, tipo, autor, descricao, total_paginas, dados_json)
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(nome, tipo, autor, descricao, cleanPaginas.length, dadosJson);
        const lastRow = db.prepare('SELECT last_insert_rowid() AS id').get();
        return sendJson(res, 201, { id: lastRow.id, nome, total_paginas: cleanPaginas.length, message: `Projeto "${nome}" criado no SQLite!` });
      }
    }

    if (projMatch && method === 'DELETE') {
      const id = Number(projMatch[1]);
      db.prepare('DELETE FROM projetos WHERE id = ?').run(id);
      return sendJson(res, 200, { message: 'Projeto excluído do SQLite.' });
    }

    // --------------------------------------------------------------------------
    // SERVIDOR DE ARQUIVOS ESTÁTICOS (public/)
    // --------------------------------------------------------------------------
    let safePath = path.normalize(pathname).replace(/^(\.\.[\/\\])+/, '');
    if (safePath === '/' || safePath === '\\') {
      safePath = 'index.html';
    }

    const filePath = path.join(PUBLIC_DIR, safePath);
    if (!filePath.startsWith(PUBLIC_DIR)) {
      res.writeHead(403);
      return res.end('Acesso proibido.');
    }

    fs.stat(filePath, (err, stats) => {
      if (err || !stats.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end('Arquivo não encontrado.');
      }

      const ext = path.extname(filePath).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';

      res.writeHead(200, {
        'Content-Type': contentType,
        'Content-Length': stats.size,
        'Cache-Control': 'no-cache'
      });

      fs.createReadStream(filePath).pipe(res);
    });

  } catch (globalErr) {
    console.error('Erro de requisição não tratada:', globalErr);
    sendJson(res, 500, { error: `Erro interno no servidor: ${globalErr.message}` });
  }
});

server.listen(PORT, () => {
  console.log(`====================================================================`);
  console.log(` SISTEMA EDITORIAL DE HINÁRIO & MATRIZ LÍRICA POLIMÓRFICA (P&B)`);
  console.log(` Servidor ativo em: http://localhost:${PORT}`);
  console.log(` Banco SQLite:      ${DB_PATH}`);
  console.log(`====================================================================`);
});
