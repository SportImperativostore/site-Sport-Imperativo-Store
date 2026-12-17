/* Atualização automática do rastreio pela API do 17track (v2.2).
 * Só roda com TRACK17_KEY definida. Consulta os pedidos "enviado"/"em trânsito" e avança o status sozinho.
 * Não envia e-mail nem mensagem ao cliente. */
const { q } = require('../db');
const orders = require('./orders');

const API = 'https://api.17track.net/track/v2.2';
const EVERY_HOURS = 3;
const MOVING = ['InTransit', 'AvailableForPickup', 'OutForDelivery', 'DeliveryFailure', 'Delivered'];

async function call(path, body) {
  const res = await fetch(`${API}/${path}`, { method: 'POST', headers: { '17token': process.env.TRACK17_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`17track ${path}: HTTP ${res.status}`);
  const json = await res.json();
  if (json.code !== 0) throw new Error(`17track ${path}: código ${json.code}`);
  return json.data || {};
}

const chunks = (list, n) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, (i + 1) * n));
const norm = (c) => String(c || '').trim().toUpperCase();

/** Situação atual de cada código. Código ainda não cadastrado no 17track é cadastrado e fica para a próxima rodada. */
async function statuses(codes) {
  const found = new Map();
  let registered = 0;
  for (const part of chunks(codes, 40)) {
    const data = await call('gettrackinfo', part.map((number) => ({ number })));
    for (const a of data.accepted || []) found.set(norm(a.number), a.track_info?.latest_status?.status || 'NotFound');
    const missing = (data.rejected || []).map((x) => ({ number: x.number }));
    if (missing.length) registered += ((await call('register', missing)).accepted || []).length;
  }
  return { found, registered };
}

async function run({ force = false } = {}) {
  if (!process.env.TRACK17_KEY) return { skipped: 'sem TRACK17_KEY' };
  if (!force) {
    const last = await q.get("SELECT value FROM settings WHERE key='rastreio_last'");
    if (last && Date.now() - Number(last.value) < EVERY_HOURS * 3600e3) return { skipped: 'aguardando intervalo' };
  }
  await q.run("INSERT INTO settings(key,value) VALUES('rastreio_last',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", String(Date.now()));

  const rows = await q.all("SELECT s.id, s.order_id, s.code FROM shipments s JOIN orders o ON o.id=s.order_id WHERE o.status IN ('shipped','in_transit') AND s.code IS NOT NULL AND s.code<>'' AND s.status<>'delivered'");
  if (!rows.length) return { checked: 0 };
  const { found, registered } = await statuses([...new Set(rows.map((r) => norm(r.code)))]);

  for (const r of rows) if (found.get(norm(r.code)) === 'Delivered') await q.run("UPDATE shipments SET status='delivered' WHERE id=?", r.id);

  const out = { checked: found.size, registered, delivered: [], inTransit: [] };
  for (const id of new Set(rows.map((r) => r.order_id))) {
    const order = await q.get('SELECT status FROM orders WHERE id=?', id);
    if (!['shipped', 'in_transit'].includes(order.status)) continue;          // alterado à mão enquanto consultava
    const parts = await q.all('SELECT code, status FROM shipments WHERE order_id=?', id);
    if (parts.every((p) => p.status === 'delivered')) {                       // só entrega quando todos os envios chegaram
      await orders.setStatus(id, 'delivered', 'Entrega confirmada pelo rastreio');
      out.delivered.push(id);
    } else if (order.status === 'shipped' && parts.some((p) => MOVING.includes(found.get(norm(p.code))))) {
      await orders.setStatus(id, 'in_transit', 'Movimentação confirmada pelo rastreio');
      out.inTransit.push(id);
    }
  }
  return out;
}

module.exports = { run };
