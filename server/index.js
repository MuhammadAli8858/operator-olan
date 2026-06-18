import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dataDir = path.join(__dirname, 'data');
const messagesFile = path.join(dataDir, 'messages.json');
const chatsFile = path.join(dataDir, 'chats.json');
const contentFile = path.join(dataDir, 'content.json');
const seedFile = path.join(__dirname, 'content.seed.json');

mkdirSync(dataDir, { recursive: true });
if (!existsSync(messagesFile)) writeFileSync(messagesFile, '[]', 'utf8');
if (!existsSync(chatsFile)) writeFileSync(chatsFile, '{}', 'utf8');
// При первом запуске наполняем контент начальными данными сайта.
if (!existsSync(contentFile)) {
  try {
    const seed = readFileSync(seedFile, 'utf8');
    writeFileSync(contentFile, seed, 'utf8');
  } catch {
    writeFileSync(contentFile, '{}', 'utf8');
  }
}

const OPERATOR_KEY = process.env.OPERATOR_KEY || 'adminOper';
const ADMIN_KEY = process.env.ADMIN_KEY || 'admin1971';
const OPERATOR_USER = process.env.OPERATOR_USER || 'user';
const ADMIN_USER = process.env.ADMIN_USER || 'user';

function readJson(filePath, fallback) {
  try { return JSON.parse(readFileSync(filePath, 'utf8')); } catch { return fallback; }
}
function writeJson(filePath, value) {
  writeFileSync(filePath, JSON.stringify(value, null, 2), 'utf8');
}

// Хранилище чатов в памяти + запись на диск.
let chats = readJson(chatsFile, {});
function persistChats() { writeJson(chatsFile, chats); }
function publicMessages(session) {
  return session.messages.map((m) => ({ id: m.id, from: m.from, text: m.text, at: m.at }));
}

function json(response, statusCode, payload) {
  response.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  });
  response.end(JSON.stringify(payload));
}

function parseBody(request) {
  return new Promise((resolve, reject) => {
    let body = '';
    request.on('data', (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) { request.destroy(); reject(new Error('Payload too large')); }
    });
    request.on('end', () => {
      try { resolve(body ? JSON.parse(body) : {}); } catch { reject(new Error('Invalid JSON body')); }
    });
    request.on('error', reject);
  });
}

// ---------- Чат (для клиента на основном сайте) ----------
function handleChatStart(body, response) {
  const name = String(body.name || '').trim();
  const email = String(body.email || '').trim();
  const phone = String(body.phone || '').trim();
  if (!name || !email || !phone) {
    json(response, 400, { message: 'Имя, email и телефон обязательны.' });
    return;
  }
  const id = randomUUID();
  chats[id] = { id, name, email, phone, createdAt: new Date().toISOString(), messages: [] };
  persistChats();
  console.log(`[chat] Новый чат #${id} — ${name} (${email}, ${phone})`);
  json(response, 200, { sessionId: id, messages: [] });
}

function handleChatSend(body, response) {
  const sessionId = String(body.sessionId || '');
  const text = String(body.text || '').trim();
  const session = chats[sessionId];
  if (!session) { json(response, 404, { message: 'Сессия не найдена.' }); return; }
  if (!text) { json(response, 400, { message: 'Пустое сообщение.' }); return; }
  const message = { id: randomUUID(), from: 'user', text, at: new Date().toISOString() };
  session.messages.push(message);
  persistChats();
  console.log(`[chat] #${sessionId} ${session.name}: ${text}`);
  json(response, 200, { ok: true, message: { id: message.id, from: message.from, text: message.text, at: message.at } });
}

function handleChatHistory(response, query) {
  const sessionId = query.get('sessionId') || '';
  const after = Number(query.get('after') || 0);
  const session = chats[sessionId];
  if (!session) { json(response, 404, { message: 'Сессия не найдена.' }); return; }
  const all = publicMessages(session);
  json(response, 200, { total: all.length, messages: all.slice(after) });
}

// ---------- Кабинет оператора ----------
function operatorAuthorized(query, body) {
  const key = (query && query.get && query.get('key')) || (body && body.key) || '';
  return key && key === OPERATOR_KEY;
}

function handleOperatorChats(response, query) {
  if (!operatorAuthorized(query)) { json(response, 401, { message: 'Неверный ключ оператора.' }); return; }
  const list = Object.values(chats).map((s) => {
    const last = s.messages[s.messages.length - 1];
    return {
      sessionId: s.id, name: s.name, email: s.email, phone: s.phone,
      total: s.messages.length,
      lastFrom: last ? last.from : null,
      lastText: last ? last.text : '',
      lastAt: last ? last.at : s.createdAt,
      createdAt: s.createdAt,
    };
  }).sort((a, b) => new Date(b.lastAt) - new Date(a.lastAt));
  json(response, 200, { chats: list });
}

function handleOperatorHistory(response, query) {
  if (!operatorAuthorized(query)) { json(response, 401, { message: 'Неверный ключ оператора.' }); return; }
  const sessionId = query.get('sessionId') || '';
  const session = chats[sessionId];
  if (!session) { json(response, 404, { message: 'Сессия не найдена.' }); return; }
  json(response, 200, { sessionId, name: session.name, email: session.email, phone: session.phone, messages: publicMessages(session) });
}

function handleOperatorReply(body, response) {
  if (!operatorAuthorized(null, body)) { json(response, 401, { message: 'Неверный ключ оператора.' }); return; }
  const sessionId = String(body.sessionId || '');
  const text = String(body.text || '').trim();
  const session = chats[sessionId];
  if (!session) { json(response, 404, { message: 'Сессия не найдена.' }); return; }
  if (!text) { json(response, 400, { message: 'Пустое сообщение.' }); return; }
  const message = { id: randomUUID(), from: 'operator', text, at: new Date().toISOString() };
  session.messages.push(message);
  persistChats();
  console.log(`[chat] #${sessionId} ОПЕРАТОР: ${text}`);
  json(response, 200, { ok: true });
}

// ---------- Заявки с формы (без почты, просто сохраняем) ----------
function handleContact(body, response) {
  if (!body.name || !body.email || !body.phone || !body.message) {
    json(response, 400, { message: 'Все поля обязательны.' });
    return;
  }
  const messages = readJson(messagesFile, []);
  const item = {
    id: randomUUID(),
    name: String(body.name).trim(),
    email: String(body.email).trim(),
    phone: String(body.phone).trim(),
    message: String(body.message).trim(),
    createdAt: new Date().toISOString(),
  };
  messages.push(item);
  writeJson(messagesFile, messages);
  console.log(`[contact] Заявка от ${item.name} (${item.email})`);
  json(response, 200, { ok: true, message: 'Заявка сохранена.' });
}

// ---------- Контент сайта (для админ-панели) ----------
function handleGetContent(response) {
  const content = readJson(contentFile, {});
  json(response, 200, content);
}

function handleAdminSave(body, response) {
  if (!body || body.key !== ADMIN_KEY) {
    json(response, 401, { message: 'Неверный ключ администратора.' });
    return;
  }
  const content = body.content;
  if (!content || typeof content !== 'object' || Array.isArray(content)) {
    json(response, 400, { message: 'Некорректные данные контента.' });
    return;
  }
  writeJson(contentFile, content);
  console.log('[admin] Контент сайта обновлён.');
  json(response, 200, { ok: true });
}

function handleAdminResetContent(body, response) {
  if (!body || body.key !== ADMIN_KEY) {
    json(response, 401, { message: 'Неверный ключ администратора.' });
    return;
  }
  try {
    const seed = readFileSync(seedFile, 'utf8');
    writeFileSync(contentFile, seed, 'utf8');
    json(response, 200, { ok: true });
  } catch (error) {
    json(response, 500, { message: 'Не удалось сбросить контент.' });
  }
}

// ---------- Автоперевод (бесплатный Google Translate, без ключа) ----------
const GT_LANG = { zh: 'zh-CN' };
async function translateOne(text, from, to) {
  try {
    const value = text == null ? '' : String(text);
    if (!value.trim()) return value;
    const sl = GT_LANG[from] || from;
    const tl = GT_LANG[to] || to;
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sl}&tl=${tl}&dt=t&q=${encodeURIComponent(value)}`;
    const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (!res.ok) return value;
    const data = await res.json();
    const out = (data[0] || []).map((seg) => (seg && seg[0]) || '').join('');
    return out || value;
  } catch {
    return text == null ? '' : String(text);
  }
}

async function handleAdminTranslate(body, response) {
  if (!body || body.key !== ADMIN_KEY) {
    json(response, 401, { message: 'Неверный ключ администратора.' });
    return;
  }
  const from = body.from || 'ru';
  const to = Array.isArray(body.to) ? body.to : [];
  const texts = Array.isArray(body.texts) ? body.texts.map((t) => (t == null ? '' : String(t))) : [];
  const translations = {};
  for (const lang of to) {
    if (lang === from) {
      translations[lang] = texts.slice();
      continue;
    }
    // eslint-disable-next-line no-await-in-loop
    translations[lang] = await Promise.all(texts.map((t) => translateOne(t, from, lang)));
  }
  json(response, 200, { translations });
}

// ---------- Вход по логину и паролю ----------
function handleOperatorLogin(body, response) {
  if (!body || body.login !== OPERATOR_USER || body.password !== OPERATOR_KEY) {
    json(response, 401, { message: 'Неверный логин или пароль.' });
    return;
  }
  json(response, 200, { ok: true });
}

function handleAdminLogin(body, response) {
  if (!body || body.login !== ADMIN_USER || body.password !== ADMIN_KEY) {
    json(response, 401, { message: 'Неверный логин или пароль.' });
    return;
  }
  json(response, 200, { ok: true });
}

// ---------- HTTP-сервер ----------
const server = createServer(async (request, response) => {
  if (!request.url) { json(response, 404, { message: 'Not found' }); return; }
  if (request.method === 'OPTIONS') {
    response.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    });
    response.end();
    return;
  }
  const url = new URL(request.url, 'http://localhost');
  const { pathname } = url;
  const query = url.searchParams;
  try {
    if (request.method === 'GET' && pathname === '/api/health') { json(response, 200, { ok: true }); return; }

    if (request.method === 'POST' && pathname === '/api/operator/login') { handleOperatorLogin(await parseBody(request), response); return; }
    if (request.method === 'POST' && pathname === '/api/admin/login') { handleAdminLogin(await parseBody(request), response); return; }

    if (request.method === 'POST' && pathname === '/api/chat/start') { handleChatStart(await parseBody(request), response); return; }
    if (request.method === 'POST' && pathname === '/api/chat/send') { handleChatSend(await parseBody(request), response); return; }
    if (request.method === 'GET' && pathname === '/api/chat/history') { handleChatHistory(response, query); return; }

    if (request.method === 'GET' && pathname === '/api/operator/chats') { handleOperatorChats(response, query); return; }
    if (request.method === 'GET' && pathname === '/api/operator/history') { handleOperatorHistory(response, query); return; }
    if (request.method === 'POST' && pathname === '/api/operator/reply') { handleOperatorReply(await parseBody(request), response); return; }

    if (request.method === 'POST' && pathname === '/api/contact') { handleContact(await parseBody(request), response); return; }

    if (request.method === 'GET' && pathname === '/api/content') { handleGetContent(response); return; }
    if (request.method === 'POST' && pathname === '/api/admin/save') { handleAdminSave(await parseBody(request), response); return; }
    if (request.method === 'POST' && pathname === '/api/admin/reset') { handleAdminResetContent(await parseBody(request), response); return; }
    if (request.method === 'POST' && pathname === '/api/admin/translate') { await handleAdminTranslate(await parseBody(request), response); return; }

    json(response, 404, { message: 'Not found' });
  } catch (error) {
    json(response, 500, { message: error.message || 'Server error' });
  }
});

const port = Number(process.env.PORT || 3001);
server.listen(port, () => {
  console.log(`Сервер чата оператора запущен на http://localhost:${port}`);
  console.log(`[operator] Вход: логин "${OPERATOR_USER}", пароль "${OPERATOR_KEY}"`);
  console.log(`[admin] Вход: логин "${ADMIN_USER}", пароль "${ADMIN_KEY}"`);
  console.log('(логин/пароль можно сменить переменными OPERATOR_USER/OPERATOR_KEY и ADMIN_USER/ADMIN_KEY)');
});
