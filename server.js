'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

// Tiny .env loader; existing process environment always wins.
try { for (const line of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/)) { const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/); if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^['\"]|['\"]$/g, ''); } } catch {}

const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const DATA_DIR = path.join(ROOT, 'data');
const DB_FILE = path.join(DATA_DIR, 'orders.json');
const PORT = Number(process.env.PORT || 8080);
const PEPPER = process.env.PLAYER_TOKEN_PEPPER || '';
const WEBHOOK_SECRET = process.env.PAYMENT_WEBHOOK_SECRET || '';
const PROVIDER = process.env.PAYMENT_PROVIDER || 'disabled';
const CATALOG = {
  pack_starter: { title: 'Стартовый набор', price: 149, crystals: 250, items: { hammer: 3, bomb: 3, shuffle: 2, rainbow: 1 }, chests: 1 },
  pack_adventurer: { title: 'Набор путника', price: 349, crystals: 650, items: { hammer: 5, bomb: 5, shuffle: 3, rainbow: 2 }, chests: 2 },
  pack_royal: { title: 'Королевский набор', price: 999, crystals: 1700, items: { hammer: 10, bomb: 10, shuffle: 6, rainbow: 4 }, chests: 3 },
  crystals_100: { title: 'Горсть кристаллов', price: 99, crystals: 100 },
  crystals_330: { title: 'Мешочек кристаллов', price: 299, crystals: 330 },
  crystals_700: { title: 'Сундучок кристаллов', price: 599, crystals: 700 },
  crystals_1200: { title: 'Ларец кристаллов', price: 899, crystals: 1200 },
  crystals_2800: { title: 'Сокровищница', price: 1890, crystals: 2800 }
};
fs.mkdirSync(DATA_DIR, { recursive: true });
function readDb() { try { return JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); } catch { return { orders: [] }; } }
function writeDb(db) { const tmp = DB_FILE + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(db, null, 2), { mode: 0o600 }); fs.renameSync(tmp, DB_FILE); }
function json(res, code, data) { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); res.end(JSON.stringify(data)); }
function readBody(req) { return new Promise((resolve, reject) => { let raw = ''; req.on('data', c => { raw += c; if (raw.length > 32_000) req.destroy(); }); req.on('end', () => { try { resolve(JSON.parse(raw || '{}')); } catch { reject(new Error('Invalid JSON')); } }); req.on('error', reject); }); }
function safeEqual(a, b) { const aa = Buffer.from(String(a)); const bb = Buffer.from(String(b)); return aa.length === bb.length && crypto.timingSafeEqual(aa, bb); }
function tokenFor(playerId) { return crypto.createHmac('sha256', PEPPER || 'NOT_CONFIGURED').update(playerId).digest('hex'); }
function authorized(req, playerId) { const supplied = req.headers['x-player-token'] || ''; return !!PEPPER && safeEqual(supplied, playerId); }
function htmlEscape(s) { return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (req.method === 'GET' && url.pathname === '/health') return json(res, 200, { ok: true, service: 'gem-quest-shop', paymentProvider: PROVIDER });
  if (req.method === 'POST' && url.pathname === '/api/orders') {
    try {
      const body = await readBody(req); const productId = String(body.product_id || ''); const playerId = String(body.player_id || '');
      if (!CATALOG[productId] || !/^[a-f0-9]{32}$/.test(playerId)) return json(res, 400, { error: 'Некорректный товар или игровой профиль.' });
      if (!PEPPER) return json(res, 503, { error: 'Магазин ещё не настроен владельцем: отсутствует секрет PLAYER_TOKEN_PEPPER.' });
      if (PROVIDER === 'disabled') return json(res, 503, { error: 'Приём платежей ещё не подключён. Заказ не создан и деньги не списаны.', payment_setup_required: true });
      const order = { order_id: crypto.randomUUID(), player_id: playerId, product_id: productId, amount_rub: CATALOG[productId].price, status: 'awaiting_payment', created_at: new Date().toISOString(), delivered_at: null };
      const db = readDb(); db.orders.push(order); writeDb(db);
      // A real provider adapter must create a provider-side payment here and return its hosted confirmation URL.
      // Never trust a browser success redirect as proof of payment.
      return json(res, 503, { error: 'Платёжный адаптер провайдера ещё не реализован.', order_id: order.order_id });
    } catch { return json(res, 400, { error: 'Не удалось обработать заказ.' }); }
  }
  const pendingMatch = url.pathname.match(/^\/api\/player\/([a-f0-9]{32})\/pending$/);
  if (req.method === 'GET' && pendingMatch) {
    const playerId = pendingMatch[1]; if (!authorized(req, playerId)) return json(res, 401, { error: 'Unauthorized' });
    const db = readDb(); const orders = db.orders.filter(o => o.player_id === playerId && o.status === 'paid' && !o.delivered_at).map(o => ({ order_id: o.order_id, product_id: o.product_id }));
    return json(res, 200, { orders });
  }
  if (req.method === 'POST' && url.pathname === '/api/player/ack') {
    try { const body = await readBody(req); const orderId = String(body.order_id || ''); const db = readDb(); const order = db.orders.find(o => o.order_id === orderId);
      if (!order || !authorized(req, order.player_id)) return json(res, 404, { error: 'Order not found' });
      if (order.status !== 'paid') return json(res, 409, { error: 'Order is not paid' });
      order.delivered_at = order.delivered_at || new Date().toISOString(); order.status = 'delivered'; writeDb(db); return json(res, 200, { ok: true });
    } catch { return json(res, 400, { error: 'Invalid request' }); }
  }
  if (req.method === 'POST' && url.pathname === '/api/payments/webhook') {
    if (!WEBHOOK_SECRET) return json(res, 503, { error: 'Webhook secret is not configured' });
    try {
      const body = await readBody(req); const signature = String(req.headers['x-gq-signature'] || '');
      const expected = crypto.createHmac('sha256', WEBHOOK_SECRET).update(JSON.stringify(body)).digest('hex');
      if (!safeEqual(signature, expected)) return json(res, 401, { error: 'Invalid signature' });
      const db = readDb(); const order = db.orders.find(o => o.order_id === String(body.order_id || ''));
      if (!order) return json(res, 404, { error: 'Unknown order' });
      if (Number(body.amount_rub) !== order.amount_rub || String(body.currency) !== 'RUB' || String(body.payment_status) !== 'succeeded') return json(res, 409, { error: 'Payment data mismatch' });
      if (order.status === 'awaiting_payment') { order.status = 'paid'; order.provider_payment_id = String(body.provider_payment_id || ''); order.paid_at = new Date().toISOString(); writeDb(db); }
      return json(res, 200, { ok: true });
    } catch { return json(res, 400, { error: 'Invalid webhook' }); }
  }
  if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
    return fs.createReadStream(path.join(PUBLIC, 'index.html')).pipe(res);
  }
  const asset = path.join(PUBLIC, path.basename(url.pathname));
  if (req.method === 'GET' && asset.startsWith(PUBLIC) && fs.existsSync(asset) && fs.statSync(asset).isFile()) return fs.createReadStream(asset).pipe(res);
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Not found');
});
server.listen(PORT, () => console.log(`Gem Quest Shop listening on :${PORT}; provider=${PROVIDER}`));
