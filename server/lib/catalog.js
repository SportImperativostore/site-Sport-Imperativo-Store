const { persFree } = require('./promo');
const { q, setting } = require('../db');
const search = require('./search');
const { norm } = require('./util');

const nowSql = () => new Date().toISOString().slice(0, 19).replace('T', ' ');

/* Promoção valendo agora (respeita início e fim) — usado em filtros e ordenação. */
const SALE_ACTIVE = "(p.sale_price_cents IS NOT NULL AND (p.sale_starts IS NULL OR p.sale_starts='' OR p.sale_starts<=datetime('now')) AND (p.sale_ends IS NULL OR p.sale_ends='' OR p.sale_ends>=datetime('now')))";
const EFF_PRICE = "(CASE WHEN (p.sale_price_cents IS NOT NULL AND (p.sale_starts IS NULL OR p.sale_starts='' OR p.sale_starts<=datetime('now')) AND (p.sale_ends IS NULL OR p.sale_ends='' OR p.sale_ends>=datetime('now'))) THEN p.sale_price_cents ELSE p.price_cents END)";

function salePrice(p) {
  if (!p.sale_price_cents) return null;
  const n = nowSql();
  if (p.sale_starts && p.sale_starts > n) return null;
  if (p.sale_ends && p.sale_ends < n) return null;
  return p.sale_price_cents;
}
function pricing(p) {
  const orig = p.price_cents, sale = salePrice(p);
  const final = sale && sale < orig ? sale : orig;
  const pixPct = p.pix_pct ?? parseFloat(setting('pix_pct', '5'));
  const maxInst = p.max_installments || parseInt(setting('max_installments', '12'), 10);
  const minInst = parseInt(setting('min_installment_cents', '3000'), 10);
  const n = Math.max(1, Math.min(maxInst, Math.floor(final / minInst)));
  return {
    original: orig, final, onSale: final < orig, discountPct: final < orig ? Math.round((1 - final / orig) * 100) : 0,
    pix: Math.round(final * (1 - pixPct / 100)), pixPct, installments: { n, value: Math.ceil(final / n) },
  };
}
function availability(p, variants) {
  if (p.fulfillment === 'import') return { code: 'on_demand', label: 'SOB ENCOMENDA' };
  const total = variants && variants.length ? variants.reduce((a, v) => a + v.stock, 0) : p.stock;
  if (total <= 0) return { code: 'out', label: 'ESGOTADO' };
  if (total <= 3) return { code: 'low', label: 'ÚLTIMAS UNIDADES' };
  return { code: 'in_stock', label: 'PRONTA ENTREGA' };
}
const group = (rows, key) => { const m = new Map(); for (const r of rows) { if (!m.has(r[key])) m.set(r[key], []); m.get(r[key]).push(r); } return m; };

/** Monta cards de vários produtos com 3 consultas em lote (evita N+1 com banco remoto). */
async function cards(products) {
  if (!products.length) return [];
  const ids = JSON.stringify(products.map((p) => p.id));
  const [ents, vars, imgs] = await Promise.all([
    q.all(`SELECT pe.product_id,e.type,e.name FROM product_entities pe JOIN entities e ON e.id=pe.entity_id WHERE pe.product_id IN (SELECT value FROM json_each(?))`, ids),
    q.all(`SELECT product_id,size,stock FROM variants WHERE product_id IN (SELECT value FROM json_each(?))`, ids),
    q.all(`SELECT product_id,url FROM product_images WHERE kind='image' AND product_id IN (SELECT value FROM json_each(?)) ORDER BY sort,id`, ids),
  ]);
  const E = group(ents, 'product_id'), V = group(vars, 'product_id'), I = group(imgs, 'product_id');
  return products.map((p) => {
    const es = E.get(p.id) || [];
    const pick = (t) => (es.find((e) => e.type === t) || {}).name || null;
    const pr = pricing(p);
    return {
      id: p.id, slug: p.slug, name: p.name, image: (I.get(p.id) || [])[0] ? I.get(p.id)[0].url : `/img/p/${p.id}.svg`, image2: (I.get(p.id) || [])[1] ? I.get(p.id)[1].url : null, pricing: pr,
      badge: p.badge || (pr.onSale ? 'OFERTA' : null), availability: availability(p, p.fulfillment === 'stock' ? V.get(p.id) || [] : []),
      rating: { avg: p.rating_avg, count: p.rating_count }, club: pick('club') || pick('national_team') || pick('brand'),
      category: pick('category') || pick('modality') || (es.find((e) => e.type === 'sport') || {}).name || '',
      fulfillment: p.fulfillment, customizable: !!p.customizable,
    };
  });
}
async function fullProduct(p) {
  const [images, variants, entities, guide, [base]] = await Promise.all([
    q.all('SELECT url,kind FROM product_images WHERE product_id=? ORDER BY sort,id', p.id),
    q.all('SELECT size,stock FROM variants WHERE product_id=? ORDER BY (SELECT sort FROM sizes WHERE name=variants.size),size', p.id),
    q.all(`SELECT e.id,e.type,e.name,e.slug FROM product_entities pe JOIN entities e ON e.id=pe.entity_id WHERE pe.product_id=?`, p.id),
    p.size_guide_id ? q.get('SELECT id,name,headers,rows,notes FROM size_guides WHERE id=?', p.size_guide_id) : null,
    cards([p]),
  ]);
  const imgs = images.length ? images : [0, 1].map((v) => ({ url: `/img/p/${p.id}.svg${v ? '?v=1' : ''}`, kind: 'image' }));
  return {
    ...base, description: p.description, images: imgs, video: p.video_url || null, variants, entities, tags: p.tags,
    shipping: {
      rule: p.shipping_rule, fixed: p.shipping_fixed_cents, origin: p.fulfillment === 'import' ? (p.origin || 'Exterior') : 'Brasil',
      leadMin: p.lead_min, leadMax: p.lead_max, importNotice: p.fulfillment === 'import' ? (p.import_notes || setting('import_notice')) : null,
    },
    customization: p.customizable ? { priceCents: persFree() ? 0 : p.custom_price_cents ?? parseInt(setting('personalization_cents', '2500'), 10), patchCents: parseInt(setting('patch_cents', '3000'), 10), sponsorCents: parseInt(setting('sponsor_cents', '3000'), 10) } : null,
    sizeGuide: guide ? { ...guide, headers: JSON.parse(guide.headers), rows: JSON.parse(guide.rows) } : null,
    meta: { title: p.meta_title, description: p.meta_description }, sku: p.sku,
  };
}

// Atualiza texto de busca e propaga entidades (clube → ligas/país) para o produto. Aceita um executor Q de transação.
async function reindexProduct(id, Q = q) {
  const ents = await Q.all('SELECT e.id,e.name,e.type,e.country_id FROM product_entities pe JOIN entities e ON e.id=pe.entity_id WHERE pe.product_id=?', id);
  const have = new Set(ents.map((e) => e.id));
  for (const e of ents.filter((x) => x.type === 'club' || x.type === 'national_team')) {
    const parents = await Q.all("SELECT p.id FROM entity_links l JOIN entities p ON p.id=l.parent_id WHERE l.child_id=? AND p.type IN ('league','competition','sport')", e.id);
    const extra = parents.map((x) => x.id);
    if (e.country_id) extra.push(e.country_id);
    for (const x of extra) if (!have.has(x)) { await Q.run('INSERT OR IGNORE INTO product_entities(product_id,entity_id) VALUES(?,?)', id, x); have.add(x); }
  }
  const names = (await Q.all('SELECT e.name FROM product_entities pe JOIN entities e ON e.id=pe.entity_id WHERE pe.product_id=?', id)).map((r) => r.name);
  const p = await Q.get('SELECT name,tags,sku FROM products WHERE id=?', id);
  await Q.run('UPDATE products SET search_text=? WHERE id=?', norm([p.name, p.tags, p.sku, ...names].join(' ')), id);
}
async function recalcRating(productId) {
  const r = await q.get("SELECT COUNT(*) c, AVG(stars) a FROM reviews WHERE product_id=? AND status='approved'", productId);
  await q.run('UPDATE products SET rating_count=?, rating_avg=? WHERE id=?', r.c, r.a ? Math.round(r.a * 10) / 10 : 0, productId);
}

const SYN = { camiseta: 'camisa', camisas: 'camisa', chuteiras: 'chuteira', tenis: 'chuteira', jersey: 'camisa' };
function tokens(s) { return norm(s).split(/[^a-z0-9]+/).filter(Boolean).map((t) => SYN[t] || t); }

function buildFilters(f) {
  const where = ['p.active=1'], args = [];
  for (const s of f.entities || []) { where.push('EXISTS(SELECT 1 FROM product_entities pe JOIN entities e ON e.id=pe.entity_id WHERE pe.product_id=p.id AND e.slug=?)'); args.push(s); }
  if (f.qc) { const s = search.toSql(f.qc); where.push(...s.where); args.push(...s.args); }
  else if (f.q) for (const t of tokens(f.q)) { where.push('p.search_text LIKE ?'); args.push('%' + t + '%'); }
  if (f.min) { where.push(EFF_PRICE + '>=?'); args.push(Math.round(f.min * 100)); }
  if (f.max) { where.push(EFF_PRICE + '<=?'); args.push(Math.round(f.max * 100)); }
  if (f.ship === 'stock' || f.ship === 'import') { where.push('p.fulfillment=?'); args.push(f.ship); }
  if (f.custom) where.push('p.customizable=1');
  if (f.sale) where.push('p.sale_price_cents<p.price_cents AND ' + SALE_ACTIVE);
  if (f.rating) { where.push('p.rating_avg>=?'); args.push(f.rating); }
  if (f.size) { where.push("(p.fulfillment='import' OR EXISTS(SELECT 1 FROM variants v WHERE v.product_id=p.id AND v.size=? AND v.stock>0))"); args.push(f.size); }
  if (f.avail) where.push("(p.fulfillment='import' OR p.stock>0 OR EXISTS(SELECT 1 FROM variants v WHERE v.product_id=p.id AND v.stock>0))");
  return { where: where.join(' AND '), args };
}
const SORTS = {
  relevance: 'p.sold DESC, p.id DESC', price_asc: EFF_PRICE + ' ASC', price_desc: EFF_PRICE + ' DESC',
  newest: 'p.id DESC', rating: 'p.rating_avg DESC, p.rating_count DESC', discount: '(1.0*' + EFF_PRICE + '/p.price_cents) ASC',
};
// clubes campeões da Champions League / Copa dos Campeões (slugs do site)
const CL_WINNERS = ['real-madrid', 'milan', 'liverpool', 'bayern-de-munique', 'barcelona', 'internazionale', 'manchester-united', 'chelsea', 'juventus', 'ajax', 'porto', 'manchester-city', 'paris-saint-germain', 'borussia-dortmund', 'benfica', 'nottingham-forest', 'celtic', 'feyenoord', 'aston-villa', 'psv-eindhoven', 'estrela-vermelha', 'hamburgo'];
const BIG_TEAMS = ['selecao-brasil', 'selecao-argentina', 'selecao-portugal', 'selecao-franca', 'selecao-inglaterra', 'selecao-espanha', 'selecao-alemanha', 'flamengo', 'corinthians', 'palmeiras', 'sao-paulo', 'santos', 'gremio', 'vasco-da-gama', 'cruzeiro', 'atletico-mineiro', 'botafogo', 'fluminense', 'internacional', 'boca-juniors', 'river-plate', 'arsenal', 'napoli', 'roma', 'lazio', 'al-nassr', 'inter-miami'];
// retrô da temporada em que o clube foi campeão da Champions League / Copa dos Campeões
const TITLE_RETRO = "(x.name LIKE '%Milan%' AND (x.name LIKE '%1988/89%' OR x.name LIKE '% 1989 %' OR x.name LIKE '% 1989')) OR (x.name LIKE '%Milan%' AND (x.name LIKE '%1989/90%' OR x.name LIKE '% 1990 %' OR x.name LIKE '% 1990')) OR (x.name LIKE '%Estrela Vermelha%' AND (x.name LIKE '%1990/91%' OR x.name LIKE '% 1991 %' OR x.name LIKE '% 1991')) OR (x.name LIKE '%Barcelona%' AND (x.name LIKE '%1991/92%' OR x.name LIKE '% 1992 %' OR x.name LIKE '% 1992')) OR (x.name LIKE '%Marseille%' AND (x.name LIKE '%1992/93%' OR x.name LIKE '% 1993 %' OR x.name LIKE '% 1993')) OR (x.name LIKE '%Milan%' AND (x.name LIKE '%1993/94%' OR x.name LIKE '% 1994 %' OR x.name LIKE '% 1994')) OR (x.name LIKE '%Ajax%' AND (x.name LIKE '%1994/95%' OR x.name LIKE '% 1995 %' OR x.name LIKE '% 1995')) OR (x.name LIKE '%Juventus%' AND (x.name LIKE '%1995/96%' OR x.name LIKE '% 1996 %' OR x.name LIKE '% 1996')) OR (x.name LIKE '%Borussia Dortmund%' AND (x.name LIKE '%1996/97%' OR x.name LIKE '% 1997 %' OR x.name LIKE '% 1997')) OR (x.name LIKE '%Real Madrid%' AND (x.name LIKE '%1997/98%' OR x.name LIKE '% 1998 %' OR x.name LIKE '% 1998')) OR (x.name LIKE '%Manchester United%' AND (x.name LIKE '%1998/99%' OR x.name LIKE '% 1999 %' OR x.name LIKE '% 1999')) OR (x.name LIKE '%Real Madrid%' AND (x.name LIKE '%1999/00%' OR x.name LIKE '% 2000 %' OR x.name LIKE '% 2000')) OR (x.name LIKE '%Bayern%' AND (x.name LIKE '%2000/01%' OR x.name LIKE '% 2001 %' OR x.name LIKE '% 2001')) OR (x.name LIKE '%Real Madrid%' AND (x.name LIKE '%2001/02%' OR x.name LIKE '% 2002 %' OR x.name LIKE '% 2002')) OR (x.name LIKE '%Milan%' AND (x.name LIKE '%2002/03%' OR x.name LIKE '% 2003 %' OR x.name LIKE '% 2003')) OR (x.name LIKE '%Porto%' AND (x.name LIKE '%2003/04%' OR x.name LIKE '% 2004 %' OR x.name LIKE '% 2004')) OR (x.name LIKE '%Liverpool%' AND (x.name LIKE '%2004/05%' OR x.name LIKE '% 2005 %' OR x.name LIKE '% 2005')) OR (x.name LIKE '%Barcelona%' AND (x.name LIKE '%2005/06%' OR x.name LIKE '% 2006 %' OR x.name LIKE '% 2006')) OR (x.name LIKE '%Milan%' AND (x.name LIKE '%2006/07%' OR x.name LIKE '% 2007 %' OR x.name LIKE '% 2007')) OR (x.name LIKE '%Manchester United%' AND (x.name LIKE '%2007/08%' OR x.name LIKE '% 2008 %' OR x.name LIKE '% 2008')) OR (x.name LIKE '%Barcelona%' AND (x.name LIKE '%2008/09%' OR x.name LIKE '% 2009 %' OR x.name LIKE '% 2009')) OR (x.name LIKE '%Inter de Milão%' AND (x.name LIKE '%2009/10%' OR x.name LIKE '% 2010 %' OR x.name LIKE '% 2010')) OR (x.name LIKE '%Barcelona%' AND (x.name LIKE '%2010/11%' OR x.name LIKE '% 2011 %' OR x.name LIKE '% 2011')) OR (x.name LIKE '%Chelsea%' AND (x.name LIKE '%2011/12%' OR x.name LIKE '% 2012 %' OR x.name LIKE '% 2012')) OR (x.name LIKE '%Bayern%' AND (x.name LIKE '%2012/13%' OR x.name LIKE '% 2013 %' OR x.name LIKE '% 2013')) OR (x.name LIKE '%Real Madrid%' AND (x.name LIKE '%2013/14%' OR x.name LIKE '% 2014 %' OR x.name LIKE '% 2014')) OR (x.name LIKE '%Barcelona%' AND (x.name LIKE '%2014/15%' OR x.name LIKE '% 2015 %' OR x.name LIKE '% 2015')) OR (x.name LIKE '%Real Madrid%' AND (x.name LIKE '%2015/16%' OR x.name LIKE '% 2016 %' OR x.name LIKE '% 2016')) OR (x.name LIKE '%Real Madrid%' AND (x.name LIKE '%2016/17%' OR x.name LIKE '% 2017 %' OR x.name LIKE '% 2017')) OR (x.name LIKE '%Real Madrid%' AND (x.name LIKE '%2017/18%' OR x.name LIKE '% 2018 %' OR x.name LIKE '% 2018')) OR (x.name LIKE '%Liverpool%' AND (x.name LIKE '%2018/19%' OR x.name LIKE '% 2019 %' OR x.name LIKE '% 2019')) OR (x.name LIKE '%Bayern%' AND (x.name LIKE '%2019/20%' OR x.name LIKE '% 2020 %' OR x.name LIKE '% 2020')) OR (x.name LIKE '%Chelsea%' AND (x.name LIKE '%2020/21%' OR x.name LIKE '% 2021 %' OR x.name LIKE '% 2021')) OR (x.name LIKE '%Real Madrid%' AND (x.name LIKE '%2021/22%' OR x.name LIKE '% 2022 %' OR x.name LIKE '% 2022')) OR (x.name LIKE '%Manchester City%' AND (x.name LIKE '%2022/23%' OR x.name LIKE '% 2023 %' OR x.name LIKE '% 2023')) OR (x.name LIKE '%Real Madrid%' AND (x.name LIKE '%2023/24%' OR x.name LIKE '% 2024 %' OR x.name LIKE '% 2024')) OR (x.name LIKE '%Paris Saint%' AND (x.name LIKE '%2024/25%' OR x.name LIKE '% 2025 %' OR x.name LIKE '% 2025'))";
// vitrine: camisa adulta atual primeiro; retrô, goleiro/treino e variações depois
const FEATURED = "CASE WHEN p.name LIKE 'Camisa%' THEN 0 ELSE 1 END, CASE WHEN p.name LIKE '%Retro%' OR p.name LIKE '%Retrô%' THEN 1 ELSE 0 END, CASE WHEN p.name LIKE '%Goleiro%' OR p.name LIKE '%Treino%' OR p.name LIKE '%Jogo%' THEN 1 ELSE 0 END, CASE WHEN p.name LIKE '%2026%' THEN 0 ELSE 1 END, CASE WHEN p.name LIKE '%Feminina%' OR p.name LIKE '%Manga Longa%' THEN 1 ELSE 0 END, ";
const BIG_FIRST = "CASE WHEN EXISTS(SELECT 1 FROM product_entities pe JOIN entities e ON e.id=pe.entity_id WHERE pe.product_id=p.id AND e.slug IN (" + [...CL_WINNERS, ...BIG_TEAMS].map((x) => "'" + x + "'").join(',') + ")) THEN 0 ELSE 1 END, ";
async function listProducts(f, page = 1, per = 24) {
  if (f.q && !f.qc) f = { ...f, qc: await search.parse(f.q) };
  const { where, args } = buildFilters(f);
  const first = f.qc && f.qc[0] && f.qc[0].alts[0][0];
  const qn = norm(f.q || '');
  const wantsOther = /calcao|short|conjunto|kit|jaqueta|corta|agasalho|moletom|chuteira|infantil|casaco|polo|camiseta|regata|bone|bola/.test(qn), wantsRetro = /retro|antiga|historic|classic|vintage/.test(qn);
  const pref = (wantsOther ? '' : "CASE WHEN p.name LIKE 'Camisa%' THEN 0 ELSE 1 END, ") + (wantsRetro ? '' : "CASE WHEN p.name LIKE '%Retro%' THEN 1 ELSE 0 END, ");
  const wantsSpecific = wantsOther || wantsRetro || /(19|20)[0-9]{2}|[0-9]{2}\/[0-9]{2}|goleiro|treino|feminin|manga|jogo/.test(qn);
  const relevance = (f.sort || 'relevance') === 'relevance';
  const order = first && relevance ? (wantsSpecific ? pref : FEATURED + BIG_FIRST) + 'CASE WHEN instr(p.search_text, ?) = 0 THEN 9999 ELSE instr(p.search_text, ?) END, p.sold DESC, p.id DESC'
    : relevance && (f.entities || []).length ? FEATURED + SORTS.relevance : (SORTS[f.sort] || SORTS.relevance);
  const oargs = order.includes('?') ? [first, first] : [];
  // Ofertas (ordem padrão): alterna torcedor/jogador e retrô em cada página; retrôs dos campeões da Champions League primeiro, depois as mais vendidas
  if (f.sale && !f.q && (f.sort || 'relevance') === 'relevance') {
    const slugs = CL_WINNERS.map(() => '?').join(','), slugs2 = BIG_TEAMS.map(() => '?').join(',');
    const [tot, rows] = await Promise.all([
      q.get(`SELECT COUNT(*) c FROM products p WHERE ${where}`, ...args),
      q.all(`SELECT * FROM (SELECT x.*, ROW_NUMBER() OVER (PARTITION BY x.isr ORDER BY CASE WHEN x.name LIKE '%Goleiro%' OR x.name LIKE '%Treino%' OR x.name LIKE '%Baseball%' OR x.name LIKE '%Pré-Jogo%' OR x.name LIKE '%Pre-Jogo%' THEN 1 ELSE 0 END, CASE WHEN x.isr=1 AND (${TITLE_RETRO}) THEN 0 WHEN x.cl=1 OR (x.isr=0 AND x.bg=1) THEN 1 ELSE 2 END, x.sold DESC, x.rating_count DESC, (((x.id + ?) * 2654435761) % 1000003)) rk
        FROM (SELECT p.*, CASE WHEN p.name LIKE '%Retro%' THEN 1 ELSE 0 END isr,
          CASE WHEN EXISTS(SELECT 1 FROM product_entities pe JOIN entities e ON e.id=pe.entity_id WHERE pe.product_id=p.id AND e.slug IN (${slugs})) THEN 1 ELSE 0 END cl,
          CASE WHEN EXISTS(SELECT 1 FROM product_entities pe JOIN entities e ON e.id=pe.entity_id WHERE pe.product_id=p.id AND e.slug IN (${slugs2})) THEN 1 ELSE 0 END bg
          FROM products p WHERE ${where}) x) ORDER BY rk, isr LIMIT ? OFFSET ?`, Math.floor(Date.now() / 86400000) % 997, ...CL_WINNERS, ...BIG_TEAMS, ...args, per, (page - 1) * per),
    ]);
    return { total: tot.c, page, per, items: await cards(rows) };
  }
  const [tot, rows] = await Promise.all([
    q.get(`SELECT COUNT(*) c FROM products p WHERE ${where}`, ...args),
    q.all(`SELECT p.* FROM products p WHERE ${where} ORDER BY ${order} LIMIT ? OFFSET ?`, ...args, ...oargs, per, (page - 1) * per),
  ]);
  return { total: tot.c, page, per, items: await cards(rows) };
}
/* Cache em memória (por instância) para consultas pesadas do catálogo: economiza leituras do Turso. */
const MEMO = new Map();
async function memo(key, ttlMs, fn) {
  const hit = MEMO.get(key);
  if (hit && hit.exp > Date.now()) return hit.val;
  const val = await fn();
  if (MEMO.size > 500) MEMO.delete(MEMO.keys().next().value);
  MEMO.set(key, { val, exp: Date.now() + ttlMs });
  return val;
}
async function facets(f) { return memo('f:' + JSON.stringify(f), 15 * 60000, () => facetsRaw(f)); }
async function facetsRaw(f) {
  if (f.q && !f.qc) f = { ...f, qc: await search.parse(f.q) };
  const { where, args } = buildFilters(f);
  const ids = JSON.stringify((await q.all(`SELECT p.id FROM products p WHERE ${where}`, ...args)).map((r) => r.id));
  const [ents, sizes, ship, custom] = await Promise.all([
    q.all(`SELECT e.type,e.name,e.slug,COUNT(*) n FROM product_entities pe JOIN entities e ON e.id=pe.entity_id
      WHERE pe.product_id IN (SELECT value FROM json_each(?)) AND e.active=1 GROUP BY e.id ORDER BY e.type, n DESC, e.name`, ids),
    q.all(`SELECT v.size,COUNT(DISTINCT v.product_id) n FROM variants v WHERE v.stock>0 AND v.product_id IN (SELECT value FROM json_each(?)) GROUP BY v.size ORDER BY (SELECT sort FROM sizes WHERE name=v.size)`, ids),
    q.all(`SELECT fulfillment,COUNT(*) n FROM products WHERE id IN (SELECT value FROM json_each(?)) GROUP BY fulfillment`, ids),
    q.get('SELECT COUNT(*) n FROM products WHERE customizable=1 AND id IN (SELECT value FROM json_each(?))', ids),
  ]);
  const byType = {};
  for (const e of ents) (byType[e.type] ||= []).push({ name: e.name, slug: e.slug, n: e.n });
  return { entities: byType, sizes, ship, custom: custom.n };
}

// Árvore de navegação (mega menu) 100% derivada do banco: esporte → departamento → grupo → liga → clube (até 4 níveis).
async function buildMenu() {
  const [ents, links] = await Promise.all([
    q.all("SELECT id,type,name,slug,sort FROM entities WHERE active=1 AND show_in_menu=1"),
    q.all('SELECT parent_id,child_id,sort FROM entity_links'),
  ]);
  const byId = new Map(ents.map((e) => [e.id, e]));
  const kids = new Map();
  for (const l of links) { const ch = byId.get(l.child_id); if (!ch || !byId.has(l.parent_id)) continue; if (!kids.has(l.parent_id)) kids.set(l.parent_id, []); kids.get(l.parent_id).push({ e: ch, sort: l.sort }); }
  const STRUCT = new Set(['department', 'group']);
  const sorted = (id) => (kids.get(id) || []).sort((x, y) => x.sort - y.sort || x.e.name.localeCompare(y.e.name, 'pt')).map((k) => k.e);
  // Caminho: departamentos/grupos formam o caminho (/futebol/camisas-de-futebol/retro); times, ligas e marcas filtram direto no esporte (/futebol/arsenal).
  const build = (e, sport, struct, depth) => {
    const isS = STRUCT.has(e.type), sp = isS ? [...struct, e.slug] : struct;
    return { name: e.name, slug: e.slug, type: e.type, path: '/' + [sport.slug, ...(isS ? sp : [e.slug])].join('/'), children: depth < 4 ? sorted(e.id).map((k) => build(k, sport, sp, depth + 1)) : [] };
  };
  return ents.filter((e) => e.type === 'sport').sort((x, y) => x.sort - y.sort).map((s) => ({ name: s.name, slug: s.slug, path: '/' + s.slug, items: sorted(s.id).map((k) => build(k, s, [], 1)) }));
}

const listProductsRaw = listProducts;
const listProductsMemo = (f, page, per) => memo('l:' + JSON.stringify([f, page, per]), 5 * 60000, () => listProductsRaw(f, page, per));
module.exports = { listProductsMemo, memo, pricing, cards, fullProduct, reindexProduct, recalcRating, listProducts, facets, buildMenu, tokens, availability, salePrice };

/** Produtos relacionados: ponderados por time/marca/modelo/jogador, mais outras camisas do mesmo craque, sem repetir nomes. */
async function related(p, limit = 8) { return memo('r:' + p.id + ':' + limit, 30 * 60000, () => relatedRaw(p, limit)); }
async function relatedRaw(p, limit = 8) {
  const W = "CASE e.type WHEN 'club' THEN 6 WHEN 'national_team' THEN 6 WHEN 'driver' THEN 6 WHEN 'brand' THEN 4 WHEN 'model' THEN 4 WHEN 'department' THEN 3 WHEN 'group' THEN 3 WHEN 'league' THEN 2 WHEN 'color' THEN 1 WHEN 'sport' THEN 1 ELSE 1 END";
  const retro = await q.get("SELECT id FROM entities WHERE slug='retro'");
  const pRetro = retro ? ((await q.get('SELECT 1 x FROM product_entities WHERE product_id=? AND entity_id=?', p.id, retro.id)) ? 1 : 0) : 0;
  const penal = retro ? `- CASE WHEN (EXISTS(SELECT 1 FROM product_entities x WHERE x.product_id=p2.id AND x.entity_id=${retro.id})) != ${pRetro} THEN 5 ELSE 0 END` : '';
  const byEntity = await q.all(`SELECT p2.*, SUM(${W}) ${penal} sc FROM products p2
    JOIN product_entities b ON b.product_id=p2.id JOIN entities e ON e.id=b.entity_id
    WHERE p2.active=1 AND p2.id!=? AND b.entity_id IN (SELECT entity_id FROM product_entities WHERE product_id=?)
    GROUP BY p2.id ORDER BY sc DESC, p2.sold DESC, p2.id DESC LIMIT 40`, p.id, p.id);
  const terms = search.starTerms(p.search_text).slice(0, 6);
  let star = [];
  if (terms.length) {
    const args = [], w = terms.map((t) => '(' + t.split(' ').map((x) => { args.push('%' + x + '%'); return 'p2.search_text LIKE ?'; }).join(' AND ') + ')').join(' OR ');
    star = await q.all(`SELECT p2.* FROM products p2 WHERE p2.active=1 AND p2.id!=? AND (${w}) ORDER BY p2.sold DESC, p2.id DESC LIMIT 12`, p.id, ...args);
  }
  const seen = new Set(), out = [];
  const take = (rows, max) => { let n = 0; for (const r of rows) { if (out.length >= limit || n >= max) break; const k = norm(r.name); if (seen.has(r.id) || seen.has(k)) continue; seen.add(r.id); seen.add(k); out.push(r); n++; } };
  take(byEntity, Math.ceil(limit / 2));
  take(star, 3);
  take(byEntity, limit);
  return out;
}
module.exports.related = related;
