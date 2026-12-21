/* Promoção "Compre 2, Leve 3" nas camisas de futebol sob encomenda.
 * A cada 3 camisas, a mais barata do trio sai de graça. Nome, número, patch e patrocinador continuam pagos.
 * Não soma com cupom. Liga e desliga sozinha pelas datas abaixo (horário de Brasília). */
const { q } = require('../db');

const START = Date.parse('2026-12-21T00:00:00-03:00');   // reativada em 21/12 (última do ano)
const END = Date.parse('2026-12-22T00:00:00-03:00');
const NONE = { active: false, discount: 0, pixAdjust: 0, free: 0, missing: 0 };

async function buy2get1(lines, pixPct, now = Date.now()) {
  if (now < START || now >= END) return NONE;
  const candidates = lines.filter((l) => l.fulfillment === 'import' && /^Camisa /.test(l.name));
  if (!candidates.length) return { ...NONE, active: true };
  const marks = candidates.map(() => '?').join(',');
  const rows = await q.all(`SELECT pe.product_id id FROM product_entities pe JOIN entities e ON e.id=pe.entity_id WHERE e.slug='futebol' AND pe.product_id IN (${marks})`, ...candidates.map((l) => l.productId));
  const football = new Set(rows.map((r) => Number(r.id)));
  const units = [];
  for (const l of candidates) if (football.has(Number(l.productId))) for (let i = 0; i < l.qty; i++) units.push(l.unitCents);
  units.sort((a, b) => b - a);
  const gratis = units.filter((_, i) => i % 3 === 2);
  return {
    active: true,
    discount: gratis.reduce((a, v) => a + v, 0),
    pixAdjust: gratis.reduce((a, v) => a + (v - Math.round(v * (1 - pixPct / 100))), 0),   // não dá desconto do Pix sobre a peça grátis
    free: gratis.length,
    missing: units.length % 3 === 2 ? 1 : 0,
  };
}
/* Personalização (nome e número) grátis: só em 14/12, horário de Brasília. Patch e patrocinador continuam pagos. */
const PERS_START = Date.parse('2026-12-14T00:00:00-03:00');
const PERS_END = Date.parse('2026-12-15T00:00:00-03:00');
const persFree = (now = Date.now()) => now >= PERS_START && now < PERS_END;

module.exports = { buy2get1, START, END, persFree };
