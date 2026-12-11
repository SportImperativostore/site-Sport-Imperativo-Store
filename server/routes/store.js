const express = require('express');
const { q, allSettings, setting } = require('../db');
const cat = require('../lib/catalog');
const { ALIASES } = require('../lib/search');
const { priceCart } = require('../lib/cart');
const art = require('../lib/art');
const { wrap, HttpError, norm, onlyDigits } = require('../lib/util');

const r = express.Router();
const PUBLIC_SETTINGS = ['store_name', 'slogan', 'whatsapp', 'instagram', 'whatsapp_link', 'youtube', 'email', 'pix_pct', 'max_installments', 'import_notice', 'free_shipping_over_cents', 'payments_notice', 'personalization_cents', 'instagram_feedback_url', 'company_name', 'cnpj'];
const cacheHdr = (res, s = 60) => res.set('Cache-Control', `public, s-maxage=${s}, stale-while-revalidate=${s * 5}, max-age=${Math.min(s, 30)}`);

r.get('/config', wrap(async (_req, res) => {
  const s = allSettings(), o = {};
  for (const k of PUBLIC_SETTINGS) o[k] = s[k] ?? '';
  o.hosted_installments = s.infinitepay_handle || process.env.INFINITEPAY_HANDLE ? '1' : ''; // parcelas escolhidas na página do meio de pagamento
  cacheHdr(res);
  res.json({ settings: o, sizes: (await q.all('SELECT name FROM sizes ORDER BY sort,name')).map((x) => x.name) });
}));
r.get('/menu', wrap(async (_req, res) => { cacheHdr(res, 600); res.json(await cat.memo('menu', 15 * 60000, cat.buildMenu)); }));

/** Um produto de cada seção (na ordem dada) + completa com os melhores — vitrine variada em vez de só a categoria mais nova. */
async function mix(slugs, order, total = 8) {
  const out = [], seen = new Set();
  const add = (rows) => { for (const r of rows) if (!seen.has(r.id) && out.length < total) { seen.add(r.id); out.push(r); } };
  for (const s of slugs) add(await q.all(`SELECT p.* FROM products p WHERE p.active=1 AND EXISTS (SELECT 1 FROM product_entities pe JOIN entities e ON e.id=pe.entity_id WHERE pe.product_id=p.id AND e.slug=?) AND EXISTS (SELECT 1 FROM product_images i WHERE i.product_id=p.id) ORDER BY ${order} LIMIT 1`, s));
  if (out.length < total) add(await q.all(`SELECT p.* FROM products p WHERE p.active=1 ORDER BY ${order} LIMIT ${total * 2}`));
  return out;
}
/** Cada banner tem várias versões (mesma arte, outros produtos): sorteia uma a cada visita. As versões ficam em settings.banner_variants = {"cr7":6,...}. */
function rotateBanners(list) {
  let v = {}; try { v = JSON.parse(setting('banner_variants', '{}')); } catch { /* sem rotação */ }
  return list.map((b) => {
    const m = String(b.image_desktop || '').match(/^\/img\/banners\/([a-z0-9-]+)\.webp$/); const n = m && Number(v[m[1]]);
    if (!n || n < 2) return b;
    const k = 1 + Math.floor(Math.random() * n);
    return { ...b, image_desktop: `/img/banners/${m[1]}-v${k}.webp`, image_mobile: `/img/banners/${m[1]}-v${k}-m.webp` };
  });
}
let homeMemo = { t: 0, v: null, p: null };
r.get('/home', wrap(async (_req, res) => {
  // resultado em memória por 2 min (o servidor reaproveita entre visitas); o sorteio de banners é refeito a cada resposta
  if (!homeMemo.v || Date.now() - homeMemo.t > 600000) {
    homeMemo.p = homeMemo.p || buildHome().then((v) => { homeMemo = { t: Date.now(), v, p: null }; return v; }, (e) => { homeMemo.p = null; throw e; });
    if (!homeMemo.v) await homeMemo.p; else homeMemo.p.catch(() => {});
  }
  const v = homeMemo.v;
  cacheHdr(res, 60);
  res.json({ ...v, banners: rotateBanners(v.banners) });
}));
async function buildHome() {
  const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
  const [banners, best, offers, news, sports, testimonials] = await Promise.all([
    q.all(`SELECT id,title,subtitle,cta_text,link,image_desktop,image_mobile FROM banners WHERE active=1 AND (starts_at IS NULL OR starts_at='' OR starts_at<=?) AND (ends_at IS NULL OR ends_at='' OR ends_at>=?) ORDER BY sort,id`, now, now),
    mix(['clubes', 'jerseys-nba', 'chuteiras', 'selecoes', 'torcedor', 'jerseys-nfl', 'infantil-futebol', 'f1'], 'p.sold DESC, p.rating_count DESC, p.id DESC').then(cat.cards),
    cat.listProductsMemo({ sale: true, sort: 'discount' }, 1, 8).then((x) => x.items),
    mix(['clubes', 'chuteiras', 'jerseys-nba', 'selecoes', 'f1', 'retro', 'agasalhos', 'calcoes'], 'p.id DESC').then(cat.cards),
    q.all("SELECT name,slug,logo,banner,description FROM entities WHERE type='sport' AND active=1 ORDER BY sort,name"),
    q.all('SELECT t.*, p.slug product_slug FROM testimonials t LEFT JOIN products p ON p.id=t.product_id WHERE t.active=1 ORDER BY t.sort,t.id LIMIT 24'),
  ]);
  // Vitrine: 4 categorias principais com a foto de um produto real (o mais vendido com foto)
  const SHOW = [['camisas-de-futebol', 'Camisas de Futebol', 'Vista a camisa do seu time.', '/futebol/camisas-de-futebol'], ['chuteiras', 'Chuteiras', 'Entre em campo preparado.', '/chuteiras'], ['nba', 'NBA', 'Vista seu time.', '/nba'], ['nfl', 'NFL', 'Vista a paixão pelo futebol americano.', '/nfl']];
  const showcase = await Promise.all(SHOW.map(async ([slug, title, tagline, path]) => {
    const r = await q.get("SELECT p.id, (SELECT url FROM product_images i WHERE i.product_id=p.id AND i.kind='image' ORDER BY i.sort,i.id LIMIT 1) image FROM products p WHERE p.active=1 AND p.id IN (SELECT product_id FROM product_entities pe JOIN entities e ON e.id=pe.entity_id WHERE e.slug=?) ORDER BY (SELECT COUNT(*) FROM product_images i WHERE i.product_id=p.id) DESC, p.sold DESC, p.id DESC LIMIT 1", slug);
    const n = (await q.get('SELECT COUNT(*) n FROM product_entities pe JOIN entities e ON e.id=pe.entity_id JOIN products p ON p.id=pe.product_id WHERE e.slug=? AND p.active=1', slug)).n;
    return { key: slug === 'camisas-de-futebol' ? 'futebol' : slug, title, tagline, path, image: r && r.image, count: n };
  }));
  return { banners, best, offers, news, sports, testimonials, showcase };
}

/** Feed infinito da home: camisas de futebol (clubes, seleções, retrôs) das mais procuradas (520 não retrô + só as 180 retrôs mais vendidas), embaralhadas de forma estável por dia (páginas consistentes e cacheáveis). */
r.get('/home/feed', wrap(async (req, res) => {
  const page = Math.min(5, Math.max(1, parseInt(req.query.page, 10) || 1)), per = 24;
  const seed = Math.floor(Date.now() / 86400000) % 997;
  const rows = await cat.memo('feed:' + seed + ':' + page, 30 * 60000, () => q.all(`SELECT p.* FROM products p WHERE p.active=1
    AND EXISTS (SELECT 1 FROM product_entities pe JOIN entities e ON e.id=pe.entity_id WHERE pe.product_id=p.id AND e.slug='camisas-de-futebol')
    AND EXISTS (SELECT 1 FROM product_images i WHERE i.product_id=p.id)
    AND p.id IN (SELECT id FROM (SELECT p2.id id FROM products p2 WHERE p2.active=1 AND EXISTS (SELECT 1 FROM product_entities pe2 JOIN entities e2 ON e2.id=pe2.entity_id WHERE pe2.product_id=p2.id AND e2.slug='camisas-de-futebol') AND NOT EXISTS (SELECT 1 FROM product_entities pe3 JOIN entities e3 ON e3.id=pe3.entity_id WHERE pe3.product_id=p2.id AND e3.slug='retro') ORDER BY p2.sold DESC, p2.rating_count DESC, p2.id DESC LIMIT 520) UNION SELECT id FROM (SELECT p2.id id FROM products p2 WHERE p2.active=1 AND EXISTS (SELECT 1 FROM product_entities pe2 JOIN entities e2 ON e2.id=pe2.entity_id WHERE pe2.product_id=p2.id AND e2.slug='camisas-de-futebol') AND EXISTS (SELECT 1 FROM product_entities pe3 JOIN entities e3 ON e3.id=pe3.entity_id WHERE pe3.product_id=p2.id AND e3.slug='retro') ORDER BY p2.sold DESC, p2.rating_count DESC, p2.id DESC LIMIT 180))
    ORDER BY (((p.id + ?) * 2654435761) % 1000003) LIMIT ? OFFSET ?`, seed, per, (page - 1) * per));
  cacheHdr(res, 600);
  res.json({ page, hasMore: rows.length === per && page < 5, items: await cat.cards(rows) });
}));

function parseFilters(qs) {
  const f = {};
  f.q = String(qs.q || '').slice(0, 80);
  f.entities = String(qs.e || '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 12);
  f.min = parseFloat(qs.min) || 0; f.max = parseFloat(qs.max) || 0;
  f.ship = ['stock', 'import'].includes(qs.ship) ? qs.ship : '';
  f.custom = qs.custom === '1'; f.sale = qs.sale === '1'; f.avail = qs.avail === '1';
  f.rating = parseFloat(qs.rating) || 0; f.size = qs.size ? String(qs.size).slice(0, 20) : '';
  f.sort = qs.sort || 'relevance';
  return f;
}
r.get('/products', wrap(async (req, res) => {
  const f = parseFilters(req.query);
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  cacheHdr(res, 300);
  const [list, facets] = await Promise.all([cat.listProductsMemo(f, page, 24), req.query.facets === '1' ? cat.facets(f) : undefined]);
  res.json({ ...list, facets });
}));

// Resolve /futebol/premier-league/liverpool em um conjunto de entidades (ordem livre) e devolve a página de catálogo.
r.get('/catalog', wrap(async (req, res) => {
  const segs = String(req.query.path || '').split('/').map((s) => s.trim()).filter(Boolean);
  if (!segs.length || segs.length > 6) throw new HttpError(404, 'Página não encontrada.');
  const ents = [];
  for (const s of segs) {
    const e = await q.get('SELECT * FROM entities WHERE slug=? AND active=1', s);
    if (!e) throw new HttpError(404, 'Página não encontrada.');
    ents.push(e);
  }
  cacheHdr(res, 300);
  const f = parseFilters(req.query);
  f.entities = [...new Set([...segs, ...f.entities])];
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  // entidade principal (banner): time/liga/marca > departamento/grupo > esporte
  const RANK = { club: 5, national_team: 5, league: 5, brand: 5, model: 5, driver: 5, competition: 4, country: 4, color: 3, modality: 3, group: 2, department: 2, version: 1, category: 1, sport: 0 };
  const main = [...ents].sort((x, y) => (RANK[y.type] ?? 1) - (RANK[x.type] ?? 1) || ents.indexOf(y) - ents.indexOf(x))[0];
  const sport = ents.find((e) => e.type === 'sport');
  const [list, facets, children, catTabs] = await Promise.all([
    cat.listProductsMemo(f, page, 24), cat.facets(f),
    q.all(`SELECT e.name,e.slug,e.type,e.logo FROM entity_links l JOIN entities e ON e.id=l.child_id WHERE l.parent_id=? AND e.active=1 ORDER BY l.sort,e.name`, main.id),
    (async () => { // abas: grupos do departamento atual; sem departamento, os departamentos do esporte
      const dept = ents.find((e) => e.type === 'department'), parent = dept || sport;
      if (!parent) return [];
      return q.all("SELECT e.name,e.slug FROM entity_links l JOIN entities e ON e.id=l.child_id WHERE l.parent_id=? AND e.active=1 AND e.type IN ('group','department') ORDER BY l.sort,e.name", parent.id);
    })(),
  ]);
  res.json({
    entities: ents.map((e) => ({ id: e.id, type: e.type, name: e.name, slug: e.slug })), title: main.name, main: { name: main.name, type: main.type, logo: main.logo, banner: main.banner, description: main.description, color1: main.color1, color2: main.color2 },
    breadcrumbs: ents.map((e, i) => ({ name: e.name, path: '/' + segs.slice(0, i + 1).join('/') })), sport: sport ? sport.slug : null, children, categoryTabs: catTabs,
    ...list, facets,
  });
}));

r.get('/products/:slug', wrap(async (req, res) => {
  const p = await q.get('SELECT * FROM products WHERE slug=? AND active=1', req.params.slug);
  if (!p) throw new HttpError(404, 'Produto não encontrado.');
  const [product, reviewsRaw, ents, relatedRows, dist, feedbacks] = await Promise.all([
    cat.fullProduct(p),
    q.all("SELECT id,author,stars,body,photos,video_url,featured,created_at FROM reviews WHERE product_id=? AND status='approved' ORDER BY featured DESC,id DESC LIMIT 50", p.id),
    q.all('SELECT e.slug,e.type FROM product_entities pe JOIN entities e ON e.id=pe.entity_id WHERE pe.product_id=?', p.id),
    cat.related(p, 8),
    q.all("SELECT stars,COUNT(*) n FROM reviews WHERE product_id=? AND status='approved' GROUP BY stars", p.id),
    q.all('SELECT t.*, p.slug product_slug FROM testimonials t LEFT JOIN products p ON p.id=t.product_id WHERE t.active=1 AND t.product_id=? ORDER BY t.sort,t.id', p.id),
  ]);
  const reviews = reviewsRaw.map((x) => ({ ...x, photos: JSON.parse(x.photos || '[]') }));
  const club = ents.find((e) => e.type === 'club' || e.type === 'national_team');
  const sport = ents.find((e) => e.type === 'sport');
  // opções do mesmo produto (ex.: dois modelos): grupo de entidade "opcoes-*"; rótulos curtos em settings.option_labels
  let options = [];
  const optEnt = ents.find((e) => String(e.slug).startsWith('opcoes-'));
  if (optEnt) {
    const rows = await q.all("SELECT p2.id,p2.slug,p2.name,(SELECT url FROM product_images i WHERE i.product_id=p2.id AND i.kind='image' ORDER BY i.sort,i.id LIMIT 1) image FROM products p2 JOIN product_entities pe2 ON pe2.product_id=p2.id JOIN entities e2 ON e2.id=pe2.entity_id WHERE e2.slug=? AND p2.active=1 ORDER BY p2.id", optEnt.slug);
    let labels = {}; try { labels = JSON.parse(setting('option_labels', '{}')); } catch { /* sem rótulos */ }
    options = rows.map((r) => ({ slug: r.slug, label: labels[r.id] || r.name, image: r.image, current: r.id === p.id }));
  }
  cacheHdr(res, 300);
  res.json({ product, feedbacks, reviews, related: await cat.cards(relatedRows), ratingDist: dist, options, crumbPath: sport ? '/' + sport.slug + (club ? '/' + club.slug : '') : '/' });
}));

r.get('/search/suggest', wrap(async (req, res) => {
  const term = String(req.query.q || '').slice(0, 60);
  const ts = cat.tokens(term);
  if (!ts.length || term.length < 2) return res.json({ entities: [], products: [] });
  const n = norm(term).trim();
  const names = [n, ...(ALIASES[n] || []).map((a) => a.join(' '))];
  const [entities, list] = await Promise.all([
    // só times/ligas/marcas que têm produto (sem os grupos internos "pe-"), os com mais produtos primeiro
    q.all(`SELECT e.type,e.name,e.slug,e.logo,(SELECT s.slug FROM entity_links l JOIN entities s ON s.id=l.parent_id WHERE l.child_id=e.id AND s.type='sport' LIMIT 1) sport_slug
      FROM entities e JOIN product_entities pe ON pe.entity_id=e.id JOIN products p ON p.id=pe.product_id AND p.active=1
      WHERE e.active=1 AND e.type NOT IN ('sport','category') AND e.slug NOT LIKE 'pe-%' AND (${names.map(() => 'LOWER(e.name) LIKE ? OR e.slug LIKE ?').join(' OR ')})
      GROUP BY e.id ORDER BY COUNT(*) DESC LIMIT 6`, ...names.flatMap((x) => [`%${x}%`, `%${x.replace(/\s+/g, '-')}%`])),
    cat.listProductsMemo({ q: term, sort: 'relevance' }, 1, 6),
  ]);
  res.json({ entities, products: list.items });
}));

r.post('/cart/price', wrap(async (req, res) => {
  const out = await priceCart({ items: req.body.items, cep: req.body.cep, method: req.body.method, coupon: req.body.coupon, userId: req.user && req.user.id, email: req.body.email, cpf: req.body.cpf });
  // dados internos (fornecedor/SKU do fornecedor) nunca vão ao navegador
  res.json({ ...out, lines: out.lines.map(({ supplierId, supplierSku, ...l }) => l) });
}));

const cepCache = new Map();
r.get('/cep/:cep', wrap(async (req, res) => {
  const cep = onlyDigits(req.params.cep);
  if (cep.length !== 8) throw new HttpError(400, 'CEP inválido.');
  if (cepCache.has(cep)) return res.json(cepCache.get(cep));
  try {
    const j = await (await fetch(`https://viacep.com.br/ws/${cep}/json/`, { signal: AbortSignal.timeout(5000) })).json();
    if (j.erro) throw new HttpError(404, 'CEP não encontrado.');
    const out = { cep, street: j.logradouro, district: j.bairro, city: j.localidade, state: j.uf };
    cepCache.set(cep, out);
    res.json(out);
  } catch (e) {
    if (e instanceof HttpError) throw e;
    res.json({ cep, street: '', district: '', city: '', state: '', manual: true });
  }
}));

r.get('/pages/:slug', wrap(async (req, res) => {
  const p = await q.get('SELECT slug,title,body FROM pages WHERE slug=?', req.params.slug);
  if (!p) throw new HttpError(404, 'Página não encontrada.');
  res.json(p);
}));
r.get('/size-guides', wrap(async (_req, res) => res.json((await q.all('SELECT * FROM size_guides ORDER BY id')).map((g) => ({ ...g, headers: JSON.parse(g.headers), rows: JSON.parse(g.rows) })))));
r.get('/testimonials', wrap(async (_req, res) => res.json(await q.all('SELECT t.*, p.slug product_slug FROM testimonials t LEFT JOIN products p ON p.id=t.product_id WHERE t.active=1 ORDER BY t.sort,t.id'))));

module.exports = r;
// Imagens ilustrativas geradas (produtos sem foto enviada)
module.exports.imgHandler = wrap(async (req, res) => {
  const p = await q.get('SELECT shape,color1,color2,style,name FROM products WHERE id=?', parseInt(req.params.id, 10));
  if (!p) return res.status(404).end();
  res.set({ 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, s-maxage=86400, max-age=3600' });
  res.send(art.render({ shape: p.shape, c1: p.color1, c2: p.color2, style: p.style, label: p.name, view: req.query.v === '1' ? 1 : 0 }));
});
