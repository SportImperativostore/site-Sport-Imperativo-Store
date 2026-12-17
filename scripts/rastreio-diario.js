/* Apoio à conferência diária de rastreio (tarefa agendada, sem API paga).
 *   node --use-system-ca --env-file=.env scripts/rastreio-diario.js                      lista os envios pendentes
 *   node ... scripts/rastreio-diario.js --entregue=COD1,COD2 --transito=COD3            grava o que o rastreio confirmou
 * Não envia e-mail nem mensagem ao cliente. */
const { init, q } = require('../server/db');
const orders = require('../server/lib/orders');
const codes = (name) => ((process.argv.find((a) => a.startsWith(`--${name}=`)) || '').split('=')[1] || '').split(',').map((c) => c.trim().toUpperCase()).filter(Boolean);
const PENDING = "SELECT o.id, o.status, o.customer, s.id sid, upper(s.code) code, s.status sstatus, substr(s.created_at,1,10) desde FROM shipments s JOIN orders o ON o.id=s.order_id WHERE o.status IN ('shipped','in_transit')";

(async () => {
  await init();
  const done = codes('entregue'), moving = codes('transito');
  const rows = await q.all(PENDING + ' ORDER BY o.id');
  if (!done.length && !moving.length) {
    for (const r of rows) console.log(`#${r.id} ${r.status} ${r.sstatus === 'delivered' ? '(chegou) ' : ''}${r.code || 'SEM CÓDIGO'} desde ${r.desde} ${JSON.parse(r.customer).name}`);
    console.log('CODIGOS:', [...new Set(rows.filter((r) => r.code && r.sstatus !== 'delivered').map((r) => r.code))].join(','));
    return process.exit(0);
  }
  for (const r of rows) if (done.includes(r.code)) await q.run("UPDATE shipments SET status='delivered' WHERE id=?", r.sid);
  for (const id of new Set(rows.map((r) => r.id))) {
    const parts = await q.all('SELECT upper(code) code, status FROM shipments WHERE order_id=?', id);
    const { status } = await q.get('SELECT status FROM orders WHERE id=?', id);
    if (parts.every((p) => p.status === 'delivered')) { await orders.setStatus(id, 'delivered', 'Entrega confirmada pelo rastreio'); console.log(`#${id} -> Entregue`); }
    else if (status === 'shipped' && parts.some((p) => moving.includes(p.code) || done.includes(p.code))) { await orders.setStatus(id, 'in_transit', 'Movimentação confirmada pelo rastreio'); console.log(`#${id} -> Em trânsito`); }
  }
  process.exit(0);
})().catch((e) => { console.error(e.message); process.exit(1); });
