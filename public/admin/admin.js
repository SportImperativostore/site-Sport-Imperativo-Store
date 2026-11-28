const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const e = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const brl = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const brlv = (v) => (v == null || v === '' ? '' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));
const dt = (s) => (s ? new Date(s.replace(' ', 'T') + 'Z').toLocaleString('pt-BR') : '');
const toast = (m, err) => { const t = document.createElement('div'); t.className = 'toast' + (err ? ' err' : ''); t.textContent = m; $('#toasts').appendChild(t); setTimeout(() => t.remove(), 3500); };

async function api(path, { method = 'GET', body, raw } = {}) {
  const res = await fetch('/api' + path, { method, headers: raw ? { 'X-Requested-With': 'fetch', 'Content-Type': raw.type } : { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch' }, body: raw ? raw : body ? JSON.stringify(body) : undefined });
  let j = null; try { j = await res.json(); } catch { /* sem corpo */ }
  if (!res.ok) throw new Error((j && j.error) || 'Erro');
  return j;
}
const S = { user: null, sizes: [], entities: [], suppliers: [], guides: [] };
const ENT_TYPES = [['sport', 'Esporte / seção'], ['category', 'Categoria'], ['country', 'País'], ['league', 'Liga'], ['competition', 'Competição'], ['club', 'Clube / time / equipe'], ['national_team', 'Seleção'], ['brand', 'Marca'], ['model', 'Modelo'], ['modality', 'Modalidade'], ['driver', 'Piloto'], ['collection', 'Coleção'], ['department', 'Subcategoria (departamento)'], ['group', 'Grupo (ex.: Retrô, Clubes)'], ['version', 'Versão (torcedor, feminina…)'], ['color', 'Cor']];
const ENT_LABEL = Object.fromEntries(ENT_TYPES);

/* ---------- Layout ---------- */
const NAV = [['dashboard', 'Dashboard'], ['orders', 'Pedidos'], ['manual-order', 'Pedido manual'], ['supplier-orders', 'Ordens a fornecedores'], ['whatsapp', 'WhatsApp / Pós-venda'], ['marketing', 'E-mail marketing'], ['products', 'Produtos'], ['prices', 'Tabela de preços'], ['entities', 'Categorias, clubes e ligas'], ['suppliers', 'Fornecedores'], ['coupons', 'Cupons'], ['banners', 'Banners'], ['reviews', 'Avaliações'], ['testimonials', 'Prova social'], ['sizes', 'Tamanhos'], ['size_guides', 'Guias de tamanho'], ['pages', 'Páginas e políticas'], ['settings', 'Configurações'], ['users', 'Clientes'], ['audit', 'Logs / Backup']];
function shell(active, html) {
  $('#root').innerHTML = `<div class="app"><nav class="side"><a class="logo" href="#/dashboard"><img src="/img/logo.png" alt="Sport Imperativo"></a>${NAV.map(([k, n]) => `<a href="#/${k}" class="${active === k ? 'on' : ''}">${n}</a>`).join('')}<small>CONTA</small><a href="/" target="_blank">Ver loja ↗</a><a href="#" id="out">Sair</a></nav><main>${html}</main></div>`;
  $('#out').onclick = async (ev) => { ev.preventDefault(); await api('/auth/logout', { method: 'POST' }); S.user = null; boot(); };
}
async function loadRefs() {
  const [ents, sup, sz, g] = await Promise.all([api('/admin/entities'), api('/admin/suppliers'), api('/admin/sizes'), api('/admin/size_guides')]);
  S.entities = ents; S.suppliers = sup; S.sizes = sz; S.guides = g;
}

/* ---------- Campos genéricos ---------- */
function fieldHtml(f, v) {
  const val = v ?? '';
  const id = 'f_' + f.k, cls = f.full ? 'f full' : 'f';
  let inp;
  switch (f.t) {
    case 'textarea': case 'html': inp = `<textarea id="${id}" ${f.t === 'html' ? 'style="min-height:240px;font-family:monospace"' : ''}>${e(val)}</textarea>`; break;
    case 'bool': return `<div class="${cls}"><label class="chk"><input type="checkbox" id="${id}" ${val === 1 || val === true || val === '1' ? 'checked' : ''}> ${e(f.l)}</label>${f.help ? `<small>${e(f.help)}</small>` : ''}</div>`;
    case 'select': inp = `<select id="${id}">${(typeof f.opts === 'function' ? f.opts() : f.opts).map(([o, l]) => `<option value="${e(o)}" ${String(o) === String(val) ? 'selected' : ''}>${e(l)}</option>`).join('')}</select>`; break;
    case 'date': inp = `<input type="datetime-local" id="${id}" value="${e(String(val).replace(' ', 'T').slice(0, 16))}">`; break;
    case 'color': inp = `<input type="color" id="${id}" value="${/^#[0-9a-f]{6}$/i.test(val) ? val : '#0b5cff'}" style="height:38px;padding:2px"><label class="chk"><input type="checkbox" id="${id}_off" ${val ? '' : 'checked'}> sem cor</label>`; break;
    case 'image': inp = `<div style="display:flex;gap:8px"><input id="${id}" value="${e(val)}" placeholder="URL ou envie um arquivo"><input type="file" data-up="${id}" accept="image/*,video/mp4,video/webm" style="width:auto"></div>${val ? (/.(mp4|webm)$/i.test(val) ? `<video class="thumb" src="${e(val)}" muted style="margin-top:6px"></video>` : `<img class="thumb" src="${e(val)}" alt="" style="margin-top:6px">`) : ''}`; break;
    case 'number': case 'money': inp = `<input id="${id}" type="number" step="${f.t === 'money' ? '0.01' : 'any'}" value="${e(val)}">`; break;
    default: inp = `<input id="${id}" value="${e(val)}" ${f.ph ? `placeholder="${e(f.ph)}"` : ''}>`;
  }
  return `<div class="${cls}"><label for="${id}">${e(f.l)}</label>${inp}${f.help ? `<small>${e(f.help)}</small>` : ''}</div>`;
}
function readFields(fields) {
  const o = {};
  for (const f of fields) {
    const el = $('#f_' + f.k); if (!el) continue;
    if (f.t === 'bool') o[f.k] = el.checked ? 1 : 0;
    else if (f.t === 'color') o[f.k] = $('#f_' + f.k + '_off').checked ? '' : el.value;
    else o[f.k] = el.value;
  }
  return o;
}
function bindUploads(root = document) {
  $$('[data-up]', root).forEach((inp) => inp.addEventListener('change', async () => {
    const file = inp.files[0]; if (!file) return;
    try { const r = await api('/admin/upload', { method: 'POST', raw: new Blob([file], { type: file.type }) }); const t = $('#' + inp.dataset.up); t.value = r.url; t.dispatchEvent(new Event('input')); toast('Arquivo enviado.'); } catch (err) { toast(err.message, true); }
  }));
}

/* ---------- Recursos CRUD genéricos ---------- */
const yn = (v) => (v ? '<span class="pill g">sim</span>' : '<span class="pill r">não</span>');
const RES = {
  suppliers: { title: 'Fornecedores', cols: [['name', 'Nome'], ['channel', 'Canal'], ['whatsapp', 'WhatsApp'], ['email', 'E-mail'], ['active', 'Ativo', yn]],
    fields: [{ k: 'name', l: 'Nome do fornecedor' }, { k: 'channel', l: 'Método de envio da ordem de compra', t: 'select', opts: [['whatsapp', 'WhatsApp (link com mensagem pronta)'], ['email', 'E-mail'], ['webhook', 'Webhook / API']] }, { k: 'contact', l: 'Contato / canal' }, { k: 'whatsapp', l: 'WhatsApp do fornecedor', ph: '5511999999999', help: 'Com DDI+DDD, só números.' }, { k: 'email', l: 'E-mail do fornecedor' }, { k: 'link', l: 'Link do fornecedor' }, { k: 'webhook_url', l: 'URL do webhook (canal Webhook/API)', full: true }, { k: 'notes', l: 'Observações internas', t: 'textarea', full: true }, { k: 'active', l: 'Ativo', t: 'bool' }] },
  coupons: { title: 'Cupons', cols: [['code', 'Código'], ['type', 'Tipo'], ['value', 'Valor'], ['uses', 'Usos'], ['max_uses', 'Limite'], ['ends_at', 'Validade'], ['active', 'Ativo', yn]],
    fields: [{ k: 'code', l: 'Código' }, { k: 'type', l: 'Tipo', t: 'select', opts: [['percent', 'Percentual (%)'], ['fixed', 'Valor fixo (R$)'], ['free_shipping', 'Frete grátis'], ['free_personalization', 'Personalização grátis (nome e número)']] }, { k: 'value', l: 'Valor (% ou R$)', t: 'number' }, { k: 'min_cents', l: 'Valor mínimo do pedido (R$)', t: 'money' },
      { k: 'product_id', l: 'Produto específico (ID)', t: 'number', help: 'Opcional' }, { k: 'entity_id', l: 'Categoria/clube específico (ID da entidade)', t: 'number', help: 'Opcional — veja o ID na lista de entidades' }, { k: 'first_purchase', l: 'Somente primeira compra', t: 'bool' }, { k: 'is_public', l: 'Exibir na área do cliente', t: 'bool' },
      { k: 'description', l: 'Descrição', full: true }, { k: 'starts_at', l: 'Início', t: 'date' }, { k: 'ends_at', l: 'Fim', t: 'date' }, { k: 'max_uses', l: 'Limite de usos', t: 'number' }, { k: 'active', l: 'Ativo', t: 'bool' }] },
  banners: { title: 'Banners', cols: [['sort', 'Ordem'], ['title', 'Título'], ['link', 'Link'], ['starts_at', 'Início'], ['ends_at', 'Fim'], ['active', 'Ativo', yn]],
    fields: [{ k: 'title', l: 'Título', full: true }, { k: 'subtitle', l: 'Subtítulo / texto', full: true }, { k: 'cta_text', l: 'Texto do botão' }, { k: 'link', l: 'Link (ex.: /futebol)' }, { k: 'image_desktop', l: 'Imagem desktop (1920×600)', t: 'image' }, { k: 'image_mobile', l: 'Imagem mobile (900×900)', t: 'image' }, { k: 'starts_at', l: 'Data de início', t: 'date' }, { k: 'ends_at', l: 'Data de término', t: 'date' }, { k: 'sort', l: 'Ordem', t: 'number' }, { k: 'active', l: 'Ativo', t: 'bool' }] },
  testimonials: { title: 'Prova social ("Quem compra, recomenda")', cols: [['sort', 'Ordem'], ['kind', 'Tipo'], ['name', 'Cliente'], ['product_name', 'Produto'], ['stars', '★'], ['active', 'Ativo', yn]],
    fields: [{ k: 'kind', l: 'Tipo', t: 'select', opts: [['text', 'Depoimento'], ['photo', 'Foto'], ['video', 'Vídeo'], ['instagram', 'Instagram / Reels (link)']] }, { k: 'name', l: 'Nome do cliente' }, { k: 'product_name', l: 'Produto comprado (texto)' }, { k: 'product_id', l: 'ID do produto (opcional)', t: 'number', help: 'Vincula o relato ao produto: aparece na página dele e o story leva até ele. Veja o ID na lista de produtos (URL ao editar).' }, { k: 'stars', l: 'Estrelas (1-5)', t: 'number' }, { k: 'body', l: 'Depoimento', t: 'textarea', full: true }, { k: 'media_url', l: 'Foto ou vídeo (envie arquivo ou cole URL)', t: 'image', help: 'Vídeos MP4/WebM: use o mesmo campo; para vídeo, escolha o tipo Vídeo.' }, { k: 'link', l: 'Link do Reel/post do Instagram (tipo Instagram)', full: true, help: 'Ex.: https://www.instagram.com/reel/XXXX/ — Stories comuns expiram em 24h e não podem ser incorporados: baixe o vídeo do story e envie como Vídeo.' }, { k: 'sort', l: 'Ordem', t: 'number' }, { k: 'active', l: 'Ativo', t: 'bool' }] },
  sizes: { title: 'Tamanhos', cols: [['sort', 'Ordem'], ['name', 'Tamanho']], fields: [{ k: 'name', l: 'Nome do tamanho (ex.: 3XG, Infantil 14, 45)' }, { k: 'sort', l: 'Ordem de exibição', t: 'number' }] },
};
const money = ['min_cents'];
async function listPage(key) {
  const r = RES[key]; const rows = await api('/admin/' + key);
  shell(key, `<h1>${r.title}<a class="btn" href="#/${key}/new">+ Novo</a></h1><div class="tw"><table><thead><tr>${r.cols.map(([, l]) => `<th>${l}</th>`).join('')}<th></th></tr></thead><tbody>${rows.map((x) => `<tr>${r.cols.map(([k, , fmt]) => `<td>${fmt ? fmt(x[k]) : e(x[k] ?? '')}</td>`).join('')}<td style="white-space:nowrap"><a class="btn sm ghost" href="#/${key}/${x.id}">Editar</a> <button class="btn sm red" data-del="${x.id}">Excluir</button></td></tr>`).join('') || `<tr><td colspan="9">Nada cadastrado.</td></tr>`}</tbody></table></div>`);
  $$('[data-del]').forEach((b) => b.onclick = async () => { if (confirm('Excluir este item?')) { try { await api(`/admin/${key}/${b.dataset.del}`, { method: 'DELETE' }); listPage(key); } catch (err) { toast(err.message, true); } } });
}
async function formPage(key, id) {
  const r = RES[key]; const row = id === 'new' ? {} : await api(`/admin/${key}/${id}`);
  shell(key, `<h1>${id === 'new' ? 'Novo' : 'Editar'} — ${r.title}</h1><form class="card form" id="form">${r.fields.map((f) => fieldHtml(f, row[f.k])).join('')}<div class="full"><button class="btn">Salvar</button> <a class="btn ghost" href="#/${key}">Cancelar</a></div></form>`);
  bindUploads();
  $('#form').onsubmit = async (ev) => { ev.preventDefault(); try { await api(`/admin/${key}${id === 'new' ? '' : '/' + id}`, { method: id === 'new' ? 'POST' : 'PUT', body: readFields(r.fields) }); toast('Salvo.'); location.hash = `#/${key}`; } catch (err) { toast(err.message, true); } };
}

/* ---------- Dashboard ---------- */
async function dashboard() {
  const d = await api('/admin/dashboard'); const max = Math.max(1, ...d.daily.map((x) => x.rev));
  let fn = null; try { fn = await api('/admin/funnel?days=7'); } catch { /* opcional */ }
  const FN = { view_product: 'Viram um produto', add_to_cart: 'Colocaram no carrinho', view_cart: 'Abriram o carrinho', begin_checkout: 'Iniciaram o checkout', step_dados: 'Etapa: seus dados', step_endereco: 'Etapa: endereço', step_entrega: 'Etapa: entrega', step_pagamento: 'Chegaram ao pagamento', place_order: 'Geraram o pedido', whatsapp_buy: 'Clicaram em comprar pelo WhatsApp' };
  const funnel = fn ? `<div class="card" style="margin-bottom:14px"><b>Funil de compra — últimos ${fn.days} dias</b> <small>(pessoas únicas; só passam a contar depois da ativação)</small><table style="margin-top:8px">${fn.steps.map((s) => `<tr><td>${FN[s.name] || s.name}</td><td><b>${s.n}</b></td></tr>`).join('')}<tr><td><b>Pedidos pagos</b></td><td><b>${fn.paid}</b></td></tr></table></div>` : '';
  shell('dashboard', `<h1>Dashboard</h1>${funnel}<div class="kpis">
    <div class="kpi"><span>Faturamento (total)</span><b>${brl(d.revenue)}</b></div><div class="kpi"><span>Pedidos pagos</span><b>${d.orders}</b></div><div class="kpi"><span>Ticket médio</span><b>${brl(d.ticket)}</b></div><div class="kpi"><span>Produtos vendidos</span><b>${d.itemsSold}</b></div>
    <div class="kpi"><span>Últimos 30 dias</span><b>${brl(d.last30.rev)}</b><span>${d.last30.n} pedidos</span></div><div class="kpi"><span>Últimos 7 dias</span><b>${brl(d.last7.rev)}</b><span>${d.last7.n} pedidos</span></div>
    <div class="kpi"><span>Clientes</span><b>${d.customers}</b></div><div class="kpi"><span>Avaliações pendentes</span><b>${d.pendingReviews}</b></div>
    <a class="kpi" href="#/orders?status=awaiting_supplier"><span>Aguardando fornecedor</span><b style="color:var(--warn)">${d.awaitingSupplier}</b></a><a class="kpi" href="#/orders?status=payment_pending"><span>Pagamento pendente</span><b>${d.pendingPayment}</b></a></div>
  <div class="grid2"><div class="card"><b>Faturamento — últimos 14 dias</b><div class="bars" style="margin:14px 0 24px">${d.daily.map((x) => `<div style="height:${(x.rev / max) * 100}%" title="${x.d}: ${brl(x.rev)}"><span>${x.d.slice(8)}</span></div>`).join('') || '<span style="color:var(--mut)">Sem vendas ainda</span>'}</div></div>
  <div class="card"><b>Pedidos por status</b><table style="margin-top:8px">${d.byStatus.map((s) => `<tr><td>${e(s.label)}</td><td>${s.n}</td></tr>`).join('') || '<tr><td>—</td></tr>'}</table></div>
  <div class="card"><b>Estoque baixo</b><table style="margin-top:8px">${d.lowStock.map((p) => `<tr><td><a href="#/products/${p.id}">${e(p.name)}</a></td><td><span class="pill r">${p.stock}</span></td></tr>`).join('') || '<tr><td>Tudo certo ✔</td></tr>'}</table></div>
  <div class="card"><b>Mais vendidos</b><table style="margin-top:8px">${d.top.map((p) => `<tr><td>${e(p.name)}</td><td>${p.sold}</td></tr>`).join('')}</table></div></div>`);
}

/* ---------- Pedidos ---------- */
const STAT_PILL = { delivered: 'g', cancelled: 'r', payment_pending: 'y', awaiting_supplier: 'y', received: 'y' };
async function manualOrder() {
  const f = (id, l, ph = '', w = '') => `<div class="field" ${w ? `style="width:${w}"` : ''}><label>${l}</label><input id="${id}" placeholder="${ph}"></div>`;
  shell('manual-order', `<h1>Pedido manual</h1><p>Para venda fechada fora do site (ex.: WhatsApp). Se marcar "já foi pago", o pedido entra no fluxo normal (fornecedor, aviso, estoque).</p>
  <div class="card"><b>Cliente</b><div class="toolbar">${f('mn', 'Nome completo')}${f('mc', 'CPF')}${f('me', 'E-mail')}${f('mp', 'Telefone')}</div></div>
  <div class="card"><b>Endereço</b><div class="toolbar">${f('ac', 'CEP', '', '120px')}${f('as', 'Rua')}${f('an', 'Número', '', '90px')}${f('ao', 'Complemento')}${f('ad', 'Bairro')}${f('at', 'Cidade')}${f('au', 'UF', '', '70px')}</div></div>
  <div class="card"><b>Itens</b> (um por linha: <code>ID do produto; tamanho; quantidade</code> — o ID aparece na lista de produtos)<textarea id="mi" rows="4" style="width:100%" placeholder="5035; M; 1"></textarea>
  <div class="toolbar" style="margin-top:8px">${f('mk', 'Cupom (opcional)')}</div></div>
  <label class="check"><input type="checkbox" id="mpaid"> Já foi pago (Pix/transferência confirmado por mim)</label><br><br>
  <button class="btn" id="mgo">Criar pedido</button>`);
  $('#mgo').onclick = async () => {
    const items = $('#mi').value.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => { const [id, size, qty] = l.split(/[;,]/).map((x) => x.trim()); return { productId: +id, size: size || null, qty: +qty || 1 }; });
    try {
      const r = await api('/admin/orders/manual', { method: 'POST', body: { customer: { name: $('#mn').value, cpf: $('#mc').value, email: $('#me').value, phone: $('#mp').value }, address: { cep: $('#ac').value, street: $('#as').value, number: $('#an').value, complement: $('#ao').value, district: $('#ad').value, city: $('#at').value, state: $('#au').value }, items, coupon: $('#mk').value, paid: $('#mpaid').checked } });
      toast('Pedido ' + r.ref + ' criado (' + brl(r.total) + ').'); location.hash = '#/orders/' + r.id;
    } catch (err) { toast(err.message || 'Erro ao criar o pedido.'); }
  };
}
async function ordersList(qs) {
  const p = new URLSearchParams(qs || '');
  const rows = await api('/admin/orders?' + p);
  const ST = [['', 'Todos'], ['payment_pending', 'Pagamento pendente'], ['paid', 'Pagamento aprovado'], ['awaiting_supplier', 'Aguardando fornecedor'], ['sent_supplier', 'Enviado ao fornecedor'], ['supplier_confirmed', 'Fornecedor confirmou'], ['preparing', 'Em preparação'], ['shipped', 'Enviado'], ['in_transit', 'Em trânsito'], ['delivered', 'Entregue'], ['cancelled', 'Cancelado']];
  shell('orders', `<h1>Pedidos</h1><div class="toolbar"><select id="st">${ST.map(([v, l]) => `<option value="${v}" ${p.get('status') === v ? 'selected' : ''}>${l}</option>`).join('')}</select><input id="q" placeholder="Nº do pedido ou cliente" value="${e(p.get('q') || '')}"><button class="btn" id="go">Filtrar</button></div>
  <div class="tw"><table><thead><tr><th>#</th><th>Data</th><th>Cliente</th><th>Itens</th><th>Total</th><th>Pgto</th><th>Status</th><th></th></tr></thead><tbody>${rows.map((o) => `<tr><td><b>#${o.ref || o.id}</b></td><td>${dt(o.created_at)}</td><td>${e(o.customer)}</td><td>${o.items || 0}</td><td>${brl(o.total)}</td><td>${e(o.method || '')}</td><td><span class="pill ${STAT_PILL[o.status] || ''}">${e(o.statusLabel)}</span></td><td><a class="btn sm ghost" href="#/orders/${o.id}">Abrir</a></td></tr>`).join('') || '<tr><td colspan="8">Nenhum pedido.</td></tr>'}</tbody></table></div>`);
  $('#go').onclick = () => { location.hash = `#/orders?status=${$('#st').value}&q=${encodeURIComponent($('#q').value)}`; };
}
const WA_TPL = [['pending', 'Pagamento pendente (ajuda para pagar)'], ['pix', 'Pix não passou (limite do banco)'], ['paid', 'Pagamento aprovado'], ['shipped', 'Pedido enviado + rastreio'], ['delivered', 'Pedido entregue (pedir avaliação)'], ['free', 'Mensagem livre']];
const waDefault = (st) => (st === 'payment_pending' ? 'pending' : ['shipped', 'in_transit'].includes(st) ? 'shipped' : st === 'delivered' ? 'delivered' : ['paid', 'awaiting_supplier', 'sent_supplier', 'supplier_confirmed', 'preparing'].includes(st) ? 'paid' : 'free');
function waText(k, d) {
  const N = String.fromCharCode(10), NN = N + N;
  const oi = `Olá, ${d.nome || 'tudo bem'}! Aqui é da Sport Imperativo 😊`;
  if (k === 'pending') return oi + NN + `Vimos que o seu pedido #${d.ref} (${d.total}) ainda está aguardando pagamento:` + N + d.items + NN + 'Teve alguma dificuldade? Se precisar, te ajudo por aqui. Você pode pagar pelo link do pedido:' + N + d.link;
  if (k === 'pix') return oi + NN + `Sobre o seu pedido #${d.ref} (${d.total}): se o Pix não passou, normalmente é o limite de Pix do banco (à noite costuma ser R$ 1.000). Você pode:` + N + '1) aumentar o limite no app do banco e pagar de novo;' + N + '2) pagar no cartão em até 12x;' + N + '3) dividir em dois pedidos menores.' + NN + 'Link do pedido: ' + d.link + NN + 'Qualquer dúvida, é só chamar!';
  if (k === 'paid') return oi + NN + `O pagamento do seu pedido #${d.ref} foi aprovado ✅ Já estamos cuidando de tudo e te avisamos assim que for enviado.` + NN + 'Acompanhe aqui: ' + d.link;
  if (k === 'shipped') return oi + NN + `Seu pedido #${d.ref} foi enviado! 📦` + (d.track ? N + 'Rastreio: ' + d.track.code + (d.track.url ? N + d.track.url : '') : '') + NN + 'Acompanhe aqui: ' + d.link;
  if (k === 'delivered') return oi + NN + `Seu pedido #${d.ref} chegou? Esperamos que tenha gostado! Se puder, manda uma foto com a camisa ou deixa sua avaliação no site, ajuda muito a gente 🙏`;
  return oi + NN;
}
async function orderPage(id) {
  const o = await api('/admin/orders/' + id); const c = o.customer, a = o.address;
  shell('orders', `<h1>Pedido #${o.ref || o.id} <span class="pill ${STAT_PILL[o.status] || ''}">${e(o.statusLabel)}</span></h1>
  <div class="grid2"><div class="card"><b>Cliente</b><p>${e(c.name)}<br>CPF ${e(c.cpf)} • ${e(c.email)}<br>Tel ${e(c.phone)} • WhatsApp ${e(c.whatsapp || '')}</p><b style="display:block;margin-top:10px">Entrega</b><p>${e(a.street)}, ${e(a.number)} ${e(a.complement || '')}<br>${e(a.district)} — ${e(a.city)}/${e(a.state)} • CEP ${e(a.cep)}</p>
    <p style="margin-top:8px">${o.shipping_info.map((g) => `<span class="pill ${g.id === 'import' ? 'y' : 'g'}">${e(g.title)}: ${e(g.carrier || '')} ${g.price ? brl(g.price) : 'grátis'}</span>`).join(' ')}</p></div>
  <div class="card" id="wa-card"><b>💬 Mensagem para o cliente (WhatsApp)</b>
    <div class="toolbar" style="margin-top:8px"><select id="wa-tpl">${WA_TPL.map(([k, l]) => `<option value="${k}" ${k === waDefault(o.status) ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    <textarea id="wa-msg" rows="6" style="margin-top:6px;width:100%"></textarea>
    <div class="toolbar" style="margin-top:6px"><a class="btn green" id="wa-go" target="_blank" rel="noopener">Enviar no WhatsApp</a><button class="btn sm ghost" id="wa-copy">Copiar mensagem</button><small id="wa-to" style="color:var(--mut)"></small></div></div>
  <div class="card"><b>Alterar status</b><div class="toolbar" style="margin-top:8px"><select id="newst">${Object.entries(o.statuses).map(([k, l]) => `<option value="${k}" ${k === o.status ? 'selected' : ''}>${e(l)}</option>`).join('')}</select><button class="btn" id="setst">Atualizar</button></div>
    <b>Pagamento</b>${o.payments.map((p) => `<p>${e(p.provider)} • ${e(p.method)} • <span class="pill ${p.status === 'approved' ? 'g' : 'y'}">${e(p.status)}</span> • ${brl(p.amount_cents)} ${p.paid_at ? '• ' + dt(p.paid_at) : ''}</p>`).join('')}
    <p>Subtotal ${brl(o.subtotal)} • Desc. ${brl(o.discount)} • Frete ${brl(o.shipping)} • <b>Total ${brl(o.total)}</b> ${o.coupon ? '• Cupom ' + e(o.coupon) : ''}</p></div></div>
  <div class="card"><b>Itens</b><div class="tw"><table><thead><tr><th>Produto</th><th>Tam.</th><th>Qtd</th><th>Personalização</th><th>Envio</th><th>Fornecedor / SKU</th><th>Valor</th></tr></thead><tbody>${o.items.map((i) => `<tr><td>${e(i.name)}</td><td>${e(i.size || '')}</td><td>${i.qty}</td><td>${i.custom_name || i.custom_number ? `<b>${e(i.custom_name || '')}</b> #${e(i.custom_number || '')}` : '—'}${i.custom_extra ? `<br><small>${e(i.custom_extra)}</small>` : ''}</td><td>${i.fulfillment === 'import' ? '<span class="pill y">Importado</span>' : '<span class="pill g">Pronta entrega</span>'}</td><td>${e(i.supplier_name || '—')} ${e(i.supplier_sku || '')}</td><td>${brl((i.unit_cents + (i.custom_cents || 0)) * i.qty)}</td></tr>`).join('')}</tbody></table></div></div>
  <div class="card"><b>Ordens de compra ao fornecedor</b>${o.supplierOrders.map((s) => `<div style="border-top:1px solid var(--line);margin-top:10px;padding-top:10px"><p><b>${e(s.supplier_name || '—')}</b> • canal ${e(s.channel)} • <span class="pill ${s.status === 'confirmed' ? 'g' : s.status === 'sent' ? '' : s.status === 'failed' ? 'r' : 'y'}">${e({ awaiting: 'Aguardando envio', sending: 'Enviando…', sent: 'Enviado ao fornecedor', confirmed: 'Fornecedor confirmou', failed: 'Falha no envio' }[s.status] || s.status)}</span> ${s.wa_status ? `<span class="pill">WhatsApp: ${e(s.wa_status)}</span>` : ''} ${s.sent_at ? '• enviado ' + dt(s.sent_at) : ''} ${s.sent_to ? '• para ' + e(s.sent_to) : ''}</p>${s.error ? `<p style="color:var(--bad)">Erro: ${e(s.error)}</p>` : ''}<pre class="msg">${e(s.message)}</pre><div class="toolbar"><button class="btn sm green" data-auto="${s.id}" ${['sent', 'confirmed'].includes(s.status) ? 'disabled title="Já enviado (proteção contra duplicidade)"' : ''}>Enviar pelo WhatsApp oficial (API)</button>${s.link ? `<a class="btn sm ghost" target="_blank" rel="noopener" href="${e(s.link)}" data-sent="${s.id}">Enviar pedido pelo WhatsApp (manual)</a>` : ''}<button class="btn sm ghost" data-copy="${s.id}">Copiar mensagem</button><button class="btn sm ghost" data-marksent="${s.id}">Marcar como enviado</button><button class="btn sm" data-conf="${s.id}">Fornecedor confirmou</button>${['sent', 'confirmed'].includes(s.status) ? `<button class="btn sm red" data-resend="${s.id}">Reenviar (duplica!)</button>` : ''}</div></div>`).join('') || '<p style="color:var(--mut)">Nenhuma ordem de compra (ainda não pago ou sem fornecedor associado).</p>'}</div><div class="card"><b>Conversa com fornecedor</b> <small style="color:var(--mut)">(somente a loja vê — o cliente nunca)</small><table style="margin-top:8px">${(o.comm || []).map((c) => `<tr><td style="white-space:nowrap">${dt(c.created_at)}</td><td>${c.direction === 'in' ? '⬅ Fornecedor' : '➡ Loja'}</td><td><b>${e({ created: 'Ordem criada', template: 'Pedido enviado (template)', text: 'Pedido enviado', manual: 'Envio manual', webhook: 'Webhook', confirm: 'Fornecedor confirmou', processing: 'Em preparação', shipped: 'Enviado', tracking: 'Rastreio', message: 'Mensagem', error: 'Erro' }[c.kind] || c.kind)}</b> ${c.status ? `<span class="pill">${e(c.status)}</span>` : ''}<br><small style="white-space:pre-wrap;color:var(--mut)">${e((c.body || '').slice(0, 300))}</small></td></tr>`).join('') || '<tr><td>Sem registros ainda.</td></tr>'}</table></div><div class="card"><b>Rastreamento</b> <small style="color:var(--mut)">— ao salvar, o status vira "Em trânsito" e o cliente recebe o e-mail com o código.</small>${o.shipments.map((s) => `<form class="form" data-ship="${s.id}" style="margin-top:8px"><div class="f"><label>Grupo</label><input disabled value="${s.grp === 'import' ? 'Importado' : 'Pronta entrega'}"></div><div class="f"><label>Transportadora</label><input name="carrier" value="${e(s.carrier || '')}"></div><div class="f"><label>Código</label><input name="code" value="${e(s.code || '')}"></div><div class="f"><label>Link de rastreio</label><input name="url" value="${e(s.url || '')}"></div><div class="f"><label>&nbsp;</label><button class="btn">Salvar rastreio</button></div></form>`).join('') || '<p style="color:var(--mut)">Os envios aparecem após a aprovação do pagamento.</p>'}</div>
  <div class="card"><b>Observações internas / ao fornecedor</b><textarea id="notes" style="margin-top:6px">${e(o.notes || '')}</textarea><button class="btn sm" id="savenotes" style="margin-top:6px">Salvar</button></div>
  <div class="card"><b>Histórico</b><table style="margin-top:8px">${o.events.slice().reverse().map((ev) => `<tr><td>${dt(ev.created_at)}</td><td>${e(ev.note || ev.status)}</td></tr>`).join('')}</table></div>
  <a class="btn ghost" href="#/orders">← Voltar</a>`);
  const act = (sel, fn) => $$(sel).forEach((b) => b.addEventListener('click', async (ev) => { try { await fn(b, ev); } catch (err) { toast(err.message, true); } }));
  { // mensagem pronta ao cliente: abre o WhatsApp com o texto preenchido; você confere e aperta enviar
    let ph = String(c.whatsapp || c.phone || '').replace(/[^0-9]/g, ''); if (ph && !ph.startsWith('55')) ph = '55' + ph;
    const track = (o.shipments || []).find((s) => s.code);
    const upd = () => { $('#wa-go').href = ph ? `https://wa.me/${ph}?text=${encodeURIComponent($('#wa-msg').value)}` : '#'; $('#wa-to').textContent = ph ? 'para +' + ph : 'Cliente sem telefone no pedido.'; };
    const fill = () => { $('#wa-msg').value = waText($('#wa-tpl').value, { nome: ((n) => n.charAt(0).toUpperCase() + n.slice(1).toLowerCase())(String(c.name || '').trim().split(' ')[0]), ref: o.ref || o.id, total: brl(o.total), link: o.orderLink, items: o.items.map((i) => '• ' + i.name + (i.size ? ' (' + i.size + ')' : '')).join(String.fromCharCode(10)), track }); upd(); };
    $('#wa-tpl').onchange = fill; $('#wa-msg').oninput = upd; fill();
    $('#wa-copy').onclick = async () => { await navigator.clipboard.writeText($('#wa-msg').value); toast('Mensagem copiada.'); };
  }
  $('#setst').onclick = async () => { await api(`/admin/orders/${id}/status`, { method: 'PUT', body: { status: $('#newst').value } }); toast('Status atualizado.'); orderPage(id); };
  act('[data-copy]', async (b) => { await navigator.clipboard.writeText(o.supplierOrders.find((s) => s.id == b.dataset.copy).message); toast('Mensagem copiada.'); });
  act('[data-auto]', async (b) => { const r = await api(`/admin/supplier-orders/${b.dataset.auto}/send`, { method: 'POST', body: {} }); toast(r.sent ? 'Pedido enviado ao fornecedor.' : r.manual ? 'API não configurada: use o envio manual.' : r.skipped ? 'Já enviado — nada foi duplicado.' : 'Falha: ' + (r.error || ''), !r.sent && !r.skipped && !r.manual); orderPage(id); });
  act('[data-resend]', async (b) => { if (!confirm('O pedido JÁ foi enviado. Reenviar vai duplicar a mensagem ao fornecedor. Continuar?')) return; const r = await api(`/admin/supplier-orders/${b.dataset.resend}/send`, { method: 'POST', body: { force: true } }); toast(r.sent ? 'Reenviado.' : 'Falha: ' + (r.error || '')); orderPage(id); });
  act('[data-marksent]', async (b) => { await api(`/admin/supplier-orders/${b.dataset.marksent}/mark-sent`, { method: 'POST' }); orderPage(id); });
  act('[data-conf]', async (b) => { await api(`/admin/supplier-orders/${b.dataset.conf}/confirm`, { method: 'POST' }); orderPage(id); });
  act('[data-sent]', async (b) => { setTimeout(async () => { if (confirm('Você enviou a mensagem ao fornecedor? Marcar a ordem como enviada?')) { await api(`/admin/supplier-orders/${b.dataset.sent}/mark-sent`, { method: 'POST' }); orderPage(id); } }, 800); });
  $$('[data-ship]').forEach((f) => f.onsubmit = async (ev) => { ev.preventDefault(); try { await api('/admin/shipments/' + f.dataset.ship, { method: 'PUT', body: Object.fromEntries(new FormData(f)) }); toast('Rastreio salvo.'); orderPage(id); } catch (err) { toast(err.message, true); } });
  $('#savenotes').onclick = async () => { await api(`/admin/orders/${id}/notes`, { method: 'PUT', body: { notes: $('#notes').value } }); toast('Salvo.'); };
}
async function supplierOrders() {
  const rows = await api('/admin/supplier-orders');
  shell('supplier-orders', `<h1>Ordens a fornecedores</h1><div class="tw"><table><thead><tr><th>#</th><th>Pedido</th><th>Fornecedor</th><th>Canal</th><th>Status</th><th>Criada</th><th></th></tr></thead><tbody>${rows.map((s) => `<tr><td>${s.id}</td><td>#${s.order_id}</td><td>${e(s.supplier || '')}</td><td>${e(s.channel)}</td><td><span class="pill ${s.status === 'confirmed' ? 'g' : s.status === 'sent' ? '' : 'y'}">${e({ awaiting: 'Pendente', sent: 'Enviada', confirmed: 'Confirmada' }[s.status] || s.status)}</span></td><td>${dt(s.created_at)}</td><td><a class="btn sm ghost" href="#/orders/${s.order_id}">Abrir pedido</a></td></tr>`).join('') || '<tr><td colspan="7">Nenhuma.</td></tr>'}</tbody></table></div>`);
}

/* ---------- Entidades ---------- */
async function entitiesList(qs) {
  const p = new URLSearchParams(qs || ''); const type = p.get('type') || '';
  const rows = await api('/admin/entities?' + new URLSearchParams({ type, q: p.get('q') || '' }));
  shell('entities', `<h1>Categorias, clubes, ligas e mais<a class="btn" href="#/entities/new${type ? '?type=' + type : ''}">+ Novo</a></h1><div class="toolbar"><select id="t"><option value="">Todos os tipos</option>${ENT_TYPES.map(([v, l]) => `<option value="${v}" ${v === type ? 'selected' : ''}>${l}</option>`).join('')}</select><input id="q" placeholder="Buscar nome" value="${e(p.get('q') || '')}"><button class="btn" id="go">Filtrar</button></div>
  <div class="tw"><table><thead><tr><th>ID</th><th>Tipo</th><th>Nome</th><th>Slug (URL)</th><th>Menu</th><th>Ativo</th><th></th></tr></thead><tbody>${rows.map((x) => `<tr><td>${x.id}</td><td>${ENT_LABEL[x.type] || x.type}</td><td><b>${e(x.name)}</b></td><td>${e(x.slug)}</td><td>${yn(x.show_in_menu)}</td><td>${yn(x.active)}</td><td style="white-space:nowrap"><a class="btn sm ghost" href="#/entities/${x.id}">Editar</a> <button class="btn sm red" data-del="${x.id}">Excluir</button></td></tr>`).join('')}</tbody></table></div>`);
  $('#go').onclick = () => { location.hash = `#/entities?type=${$('#t').value}&q=${encodeURIComponent($('#q').value)}`; };
  $$('[data-del]').forEach((b) => b.onclick = async () => { if (confirm('Excluir? Produtos perdem esta relação.')) { await api('/admin/entities/' + b.dataset.del, { method: 'DELETE' }); entitiesList(qs); } });
}
async function entityForm(id, qs) {
  const row = id === 'new' ? { type: new URLSearchParams(qs || '').get('type') || 'club', active: 1, show_in_menu: 1, sort: 100, parents: [] } : await api('/admin/entities/' + id);
  const countries = S.entities.filter((x) => x.type === 'country');
  const fields = [{ k: 'type', l: 'Tipo', t: 'select', opts: ENT_TYPES }, { k: 'name', l: 'Nome' }, { k: 'slug', l: 'Slug (URL)', help: 'Deixe em branco para gerar automaticamente.' }, { k: 'country_id', l: 'País', t: 'select', opts: [['', '—'], ...countries.map((c) => [c.id, c.name])] },
    { k: 'logo', l: 'Escudo / logo', t: 'image' }, { k: 'banner', l: 'Banner da página', t: 'image' }, { k: 'color1', l: 'Cor principal', t: 'color' }, { k: 'color2', l: 'Cor secundária', t: 'color' }, { k: 'description', l: 'Descrição', t: 'textarea', full: true }, { k: 'sort', l: 'Ordem', t: 'number' }, { k: 'show_in_menu', l: 'Mostrar no menu', t: 'bool' }, { k: 'active', l: 'Ativo', t: 'bool' }];
  const parentCandidates = S.entities.filter((x) => x.id != id && ['sport', 'league', 'competition', 'club', 'brand', 'category'].includes(x.type));
  shell('entities', `<h1>${id === 'new' ? 'Nova' : 'Editar'} entidade</h1><form class="card form" id="form">${fields.map((f) => fieldHtml(f, row[f.k])).join('')}
    <div class="f full"><label>Aparece dentro de (relações — ex.: um clube dentro de uma liga e do esporte)</label><input id="pfilter" placeholder="Filtrar..." style="margin-bottom:6px"><div class="ents" id="parents">${ENT_TYPES.map(([t, l]) => { const list = parentCandidates.filter((x) => x.type === t); return list.length ? `<h4>${l}</h4>${list.map((x) => `<label data-n="${e(x.name.toLowerCase())}"><input type="checkbox" value="${x.id}" ${row.parents.includes(x.id) ? 'checked' : ''}>${e(x.name)}</label>`).join('')}` : ''; }).join('')}</div></div>
    <div class="full"><button class="btn">Salvar</button> <a class="btn ghost" href="#/entities">Cancelar</a></div></form>`);
  bindUploads();
  $('#pfilter').oninput = (ev) => $$('#parents label').forEach((l) => l.hidden = !l.dataset.n.includes(ev.target.value.toLowerCase()));
  $('#form').onsubmit = async (ev) => { ev.preventDefault(); const b = readFields(fields); b.parents = $$('#parents input:checked').map((c) => +c.value); try { await api(`/admin/entities${id === 'new' ? '' : '/' + id}`, { method: id === 'new' ? 'POST' : 'PUT', body: b }); toast('Salvo.'); await loadRefs(); location.hash = '#/entities'; } catch (err) { toast(err.message, true); } };
}

/* ---------- Produtos ---------- */
async function productsList(qs) {
  const p = new URLSearchParams(qs || ''); const rows = await api('/admin/products?' + new URLSearchParams({ q: p.get('q') || '' }));
  shell('products', `<h1>Produtos<a class="btn" href="#/products/new">+ Novo produto</a></h1><div class="toolbar"><input id="q" placeholder="Buscar por nome ou SKU" value="${e(p.get('q') || '')}"><button class="btn" id="go">Buscar</button></div>
  <div class="tw"><table><thead><tr><th></th><th>Produto</th><th>SKU</th><th>Preço</th><th>Promo</th><th>Estoque</th><th>Tipo</th><th>Vendidos</th><th>Ativo</th><th></th></tr></thead><tbody>${rows.map((x) => `<tr><td><img class="thumb" style="width:44px;height:44px" src="${e(x.image)}" alt=""></td><td><b>${e(x.name)}</b></td><td>${e(x.sku || '')}</td><td><input data-q="price" data-id="${x.id}" type="number" step="0.01" value="${x.price}" style="width:100px"></td><td><input data-q="sale" data-id="${x.id}" type="number" step="0.01" value="${x.sale ?? ''}" style="width:100px"></td><td>${x.fulfillment === 'stock' ? `<input data-q="stock" data-id="${x.id}" type="number" value="${x.stock}" style="width:70px">` : '—'}</td><td>${x.fulfillment === 'import' ? '<span class="pill y">Importado</span>' : '<span class="pill g">Pronta entrega</span>'}</td><td>${x.sold}</td><td><input type="checkbox" data-q="active" data-id="${x.id}" ${x.active ? 'checked' : ''}></td><td style="white-space:nowrap"><a class="btn sm ghost" href="#/products/${x.id}">Editar</a> <button class="btn sm ghost" data-dup="${x.id}">Duplicar</button> <button class="btn sm red" data-del="${x.id}">Excluir</button></td></tr>`).join('')}</tbody></table></div>`);
  $('#go').onclick = () => { location.hash = `#/products?q=${encodeURIComponent($('#q').value)}`; };
  $$('[data-q]').forEach((i) => i.addEventListener('change', async () => { const k = i.dataset.q; try { await api(`/admin/products/${i.dataset.id}/quick`, { method: 'PATCH', body: { [k]: k === 'active' ? i.checked : i.value } }); toast('Atualizado.'); } catch (err) { toast(err.message, true); } }));
  $$('[data-dup]').forEach((b) => b.onclick = async () => { const r = await api(`/admin/products/${b.dataset.dup}/duplicate`, { method: 'POST' }); toast('Duplicado (inativo).'); location.hash = '#/products/' + r.id; });
  $$('[data-del]').forEach((b) => b.onclick = async () => { if (confirm('Excluir produto?')) { await api('/admin/products/' + b.dataset.del, { method: 'DELETE' }); productsList(qs); } });
}
async function productForm(id) {
  const row = id === 'new' ? { fulfillment: 'stock', shipping_rule: 'cep', active: 1, shape: 'jersey', weight_g: 400, entity_ids: [], variants: [], images: [] } : await api('/admin/products/' + id);
  const F = (a) => a.map((f) => fieldHtml(f, row[f.k])).join('');
  const sup = [['', '— sem fornecedor (estoque próprio) —'], ...S.suppliers.map((s) => [s.id, s.name])];
  const guides = [['', '—'], ...S.guides.map((g) => [g.id, g.name])];
  shell('products', `<h1>${id === 'new' ? 'Novo produto' : 'Editar produto'}</h1><form class="card form" id="form">
  <div class="sec">Básico</div>${F([{ k: 'name', l: 'Nome do produto', full: true }, { k: 'sku', l: 'SKU interno' }, { k: 'badge', l: 'Selo', t: 'select', opts: [['', 'Nenhum'], ['OFERTA', 'OFERTA'], ['MAIS VENDIDO', 'MAIS VENDIDO'], ['NOVO', 'NOVO'], ['ÚLTIMAS UNIDADES', 'ÚLTIMAS UNIDADES']] }, { k: 'description', l: 'Descrição', t: 'textarea', full: true }, { k: 'tags', l: 'Tags de busca (separadas por espaço)', full: true }, { k: 'active', l: 'Produto ativo (visível na loja)', t: 'bool' }])}
  <div class="sec">Preços</div>${F([{ k: 'price_cents', l: 'Preço original (R$)', t: 'money' }, { k: 'sale_price_cents', l: 'Preço promocional (R$)', t: 'money' }, { k: 'sale_starts', l: 'Promoção início', t: 'date' }, { k: 'sale_ends', l: 'Promoção fim', t: 'date' }, { k: 'pix_pct', l: '% desconto Pix', t: 'number', help: 'Vazio = padrão da loja' }, { k: 'max_installments', l: 'Máx. de parcelas', t: 'number', help: 'Vazio = padrão da loja' }])}
  <div class="sec">Tipo de envio, estoque e frete</div>${F([{ k: 'fulfillment', l: 'TIPO DE ENVIO', t: 'select', opts: [['stock', 'PRONTA ENTREGA (estoque próprio no Brasil)'], ['import', 'SOB ENCOMENDA / IMPORTADO (fornecedor no exterior)']] }, { k: 'stock', l: 'Estoque total (pronta entrega)', t: 'number', help: 'Se houver tamanhos abaixo, é a soma deles.' }, { k: 'shipping_rule', l: 'Regra de frete', t: 'select', opts: [['cep', 'Calculado pelo CEP'], ['free', 'Frete grátis'], ['fixed', 'Frete fixo'], ['custom', 'Personalizado (valor fixo + observação)']] }, { k: 'shipping_fixed_cents', l: 'Valor do frete fixo/personalizado (R$)', t: 'money' }, { k: 'weight_g', l: 'Peso (g)', t: 'number' },
    { k: 'origin', l: 'Origem (importado)', ph: 'China' }, { k: 'lead_min', l: 'Prazo mínimo (dias úteis)', t: 'number' }, { k: 'lead_max', l: 'Prazo máximo (dias úteis)', t: 'number' }, { k: 'import_notes', l: 'Informações adicionais de importação (vazio = aviso padrão)', t: 'textarea', full: true }])}
  <div class="f full"><label>Tamanhos e estoque por tamanho</label><div id="vars"></div><div class="toolbar"><select id="vsel" style="min-width:140px">${S.sizes.map((s) => `<option>${e(s.name)}</option>`).join('')}</select><button type="button" class="btn sm ghost" id="addv">+ Adicionar tamanho</button><button type="button" class="btn sm ghost" id="addstd">+ P a XGG</button></div><small>Para importados o estoque é ignorado (sob encomenda).</small></div>
  <div class="sec">Fornecedor (interno — nunca exibido ao cliente)</div>${F([{ k: 'supplier_id', l: 'Fornecedor', t: 'select', opts: sup }, { k: 'supplier_sku', l: 'SKU do fornecedor' }, { k: 'supplier_link', l: 'Link do produto no fornecedor' }, { k: 'supplier_cost_cents', l: 'Custo (R$)', t: 'money' }, { k: 'supplier_notes', l: 'Observações', t: 'textarea', full: true }])}
  <div class="sec">Personalização e guia de tamanhos</div>${F([{ k: 'customizable', l: 'Permite personalizar (nome e número)', t: 'bool' }, { k: 'custom_price_cents', l: 'Custo da personalização (R$)', t: 'money', help: 'Vazio = padrão da loja' }, { k: 'size_guide_id', l: 'Guia de tamanhos', t: 'select', opts: guides }])}
  <div class="sec">Categorias, clubes, ligas, países, marcas…</div>
  <div class="f full"><input id="efilter" placeholder="Filtrar entidades..." style="margin-bottom:6px"><div class="ents" id="ents">${ENT_TYPES.map(([t, l]) => { const list = S.entities.filter((x) => x.type === t); return list.length ? `<h4>${l}</h4>${list.map((x) => `<label data-n="${e(x.name.toLowerCase())}"><input type="checkbox" value="${x.id}" ${row.entity_ids.includes(x.id) ? 'checked' : ''}>${e(x.name)}</label>`).join('')}` : ''; }).join('')}</div><small>Ao marcar um clube, a liga e o país relacionados são adicionados automaticamente. Um produto pode pertencer a várias categorias, clubes, coleções…</small></div>
  <div class="sec">Fotos e vídeo</div><div class="f full"><div class="imgs" id="imgs"></div><div class="toolbar" style="margin-top:8px"><input type="file" id="upl" accept="image/*,video/mp4,video/webm" multiple style="width:auto"><input id="imgurl" placeholder="ou cole URL (imagem, YouTube ou MP4)"><button type="button" class="btn sm ghost" id="addurl">Adicionar</button></div><small>A primeira imagem é a principal. Sem fotos, a loja usa uma ilustração gerada.</small></div>
  ${F([{ k: 'video_url', l: 'Vídeo (YouTube ou MP4)', full: true }])}
  <div class="sec">Ilustração gerada (usada só se não houver fotos)</div>${F([{ k: 'shape', l: 'Modelo', t: 'select', opts: [['jersey', 'Camisa'], ['tank', 'Regata'], ['boot', 'Chuteira']] }, { k: 'style', l: 'Padrão', t: 'select', opts: [['plain', 'Liso'], ['stripes', 'Listras'], ['hoops', 'Faixas horizontais'], ['sash', 'Faixa diagonal'], ['half', 'Metade']] }, { k: 'color1', l: 'Cor 1', t: 'color' }, { k: 'color2', l: 'Cor 2', t: 'color' }])}
  <div class="sec">SEO</div>${F([{ k: 'slug', l: 'Slug (URL)', help: 'Vazio = gerado do nome' }, { k: 'meta_title', l: 'Meta title' }, { k: 'meta_description', l: 'Meta description', t: 'textarea', full: true }])}
  <div class="full"><button class="btn">Salvar produto</button> <a class="btn ghost" href="#/products">Cancelar</a></div></form>`);
  let vars = row.variants.map((v) => ({ ...v })), imgs = row.images.map((i) => ({ ...i }));
  const drawVars = () => { $('#vars').innerHTML = vars.map((v, i) => `<div class="var-row"><input value="${e(v.size)}" disabled><input type="number" min="0" value="${v.stock}" data-vs="${i}" aria-label="Estoque ${e(v.size)}"><button type="button" class="btn sm red" data-vd="${i}">×</button></div>`).join('') || '<small>Sem tamanhos (produto de tamanho único).</small>'; $$('[data-vs]').forEach((i) => i.oninput = () => { vars[+i.dataset.vs].stock = +i.value; }); $$('[data-vd]').forEach((b) => b.onclick = () => { vars.splice(+b.dataset.vd, 1); drawVars(); }); };
  const drawImgs = () => { $('#imgs').innerHTML = imgs.map((m, i) => `<div class="it">${m.kind === 'video' ? '<div class="thumb" style="display:grid;place-items:center">▶</div>' : `<img class="thumb" src="${e(m.url)}" alt="">`}<button type="button" data-id="${i}" aria-label="Remover">×</button></div>`).join(''); $$('[data-id]', $('#imgs')).forEach((b) => b.onclick = () => { imgs.splice(+b.dataset.id, 1); drawImgs(); }); };
  drawVars(); drawImgs();
  $('#addv').onclick = () => { const s = $('#vsel').value; if (!vars.find((v) => v.size === s)) vars.push({ size: s, stock: 5 }); drawVars(); };
  $('#addstd').onclick = () => { ['P', 'M', 'G', 'GG', 'XGG'].forEach((s) => { if (!vars.find((v) => v.size === s)) vars.push({ size: s, stock: 5 }); }); drawVars(); };
  $('#efilter').oninput = (ev) => $$('#ents label').forEach((l) => l.hidden = !l.dataset.n.includes(ev.target.value.toLowerCase()));
  $('#upl').onchange = async (ev) => { for (const file of ev.target.files) { try { const r = await api('/admin/upload', { method: 'POST', raw: new Blob([file], { type: file.type }) }); imgs.push({ url: r.url, kind: file.type.startsWith('video') ? 'video' : 'image' }); drawImgs(); } catch (err) { toast(file.name + ': ' + err.message, true); } } ev.target.value = ''; };
  $('#addurl').onclick = () => { const u = $('#imgurl').value.trim(); if (!u) return; imgs.push({ url: u, kind: /youtu|\.mp4|\.webm/i.test(u) ? 'video' : 'image' }); $('#imgurl').value = ''; drawImgs(); };
  $('#form').onsubmit = async (ev) => {
    ev.preventDefault();
    const allFields = ['name', 'sku', 'badge', 'description', 'tags', 'active', 'price_cents', 'sale_price_cents', 'sale_starts', 'sale_ends', 'pix_pct', 'max_installments', 'fulfillment', 'stock', 'shipping_rule', 'shipping_fixed_cents', 'weight_g', 'origin', 'lead_min', 'lead_max', 'import_notes', 'supplier_id', 'supplier_sku', 'supplier_link', 'supplier_cost_cents', 'supplier_notes', 'customizable', 'custom_price_cents', 'size_guide_id', 'video_url', 'shape', 'style', 'color1', 'color2', 'slug', 'meta_title', 'meta_description'];
    const bools = ['active', 'customizable'], colors = ['color1', 'color2'];
    const b = {};
    for (const k of allFields) { const el = $('#f_' + k); if (!el) continue; b[k] = bools.includes(k) ? (el.checked ? 1 : 0) : colors.includes(k) ? ($('#f_' + k + '_off').checked ? '' : el.value) : el.value; }
    b.entity_ids = $$('#ents input:checked').map((c) => +c.value); b.variants = vars; b.images = imgs;
    try { const r = await api(`/admin/products${id === 'new' ? '' : '/' + id}`, { method: id === 'new' ? 'POST' : 'PUT', body: b }); toast('Produto salvo.'); location.hash = '#/products'; void r; } catch (err) { toast(err.message, true); }
  };
}

/* ---------- Avaliações, guias, páginas, configurações, usuários, logs ---------- */
async function reviews(qs) {
  const p = new URLSearchParams(qs || ''); const rows = await api('/admin/reviews?' + (p.get('status') ? 'status=' + p.get('status') : ''));
  shell('reviews', `<h1>Avaliações</h1><div class="toolbar"><a class="btn sm ghost" href="#/reviews">Todas</a><a class="btn sm ghost" href="#/reviews?status=pending">Pendentes</a><a class="btn sm ghost" href="#/reviews?status=approved">Aprovadas</a><a class="btn sm ghost" href="#/reviews?status=hidden">Ocultas</a></div>
  ${rows.map((r) => `<div class="card"><b>${e(r.product)}</b> • ${'★'.repeat(r.stars)} • ${e(r.author || '')} • ${dt(r.created_at)} <span class="pill ${r.status === 'approved' ? 'g' : r.status === 'pending' ? 'y' : 'r'}">${r.status}</span> ${r.featured ? '<span class="pill">destaque</span>' : ''}<p style="margin:6px 0">${e(r.body || '')}</p><div class="toolbar"><button class="btn sm green" data-s="approved" data-id="${r.id}">Aprovar</button><button class="btn sm ghost" data-s="hidden" data-id="${r.id}">Ocultar</button><button class="btn sm ghost" data-f="${r.featured ? 0 : 1}" data-id="${r.id}">${r.featured ? 'Remover destaque' : 'Destacar'}</button><button class="btn sm red" data-d="${r.id}">Excluir</button></div></div>`).join('') || '<p>Nenhuma avaliação.</p>'}`);
  $$('[data-s]').forEach((b) => b.onclick = async () => { await api('/admin/reviews/' + b.dataset.id, { method: 'PUT', body: { status: b.dataset.s } }); reviews(qs); });
  $$('[data-f]').forEach((b) => b.onclick = async () => { await api('/admin/reviews/' + b.dataset.id, { method: 'PUT', body: { featured: +b.dataset.f } }); reviews(qs); });
  $$('[data-d]').forEach((b) => b.onclick = async () => { if (confirm('Excluir avaliação?')) { await api('/admin/reviews/' + b.dataset.d, { method: 'DELETE' }); reviews(qs); } });
}
async function guidesList() {
  const rows = await api('/admin/size_guides');
  shell('size_guides', `<h1>Guias de tamanho<a class="btn" href="#/size_guides/new">+ Novo guia</a></h1><div class="tw"><table><thead><tr><th>Nome</th><th>Colunas</th><th>Linhas</th><th></th></tr></thead><tbody>${rows.map((g) => `<tr><td>${e(g.name)}</td><td>${JSON.parse(g.headers).length}</td><td>${JSON.parse(g.rows).length}</td><td><a class="btn sm ghost" href="#/size_guides/${g.id}">Editar</a> <button class="btn sm red" data-del="${g.id}">Excluir</button></td></tr>`).join('')}</tbody></table></div>`);
  $$('[data-del]').forEach((b) => b.onclick = async () => { if (confirm('Excluir guia?')) { await api('/admin/size_guides/' + b.dataset.del, { method: 'DELETE' }); await loadRefs(); guidesList(); } });
}
async function guideForm(id) {
  const g = id === 'new' ? { name: '', headers: '["Tamanho","Largura (cm)","Comprimento (cm)"]', rows: '[]', notes: '' } : await api('/admin/size_guides/' + id);
  const toTxt = (h, r) => [JSON.parse(h), ...JSON.parse(r)].map((l) => l.join(';')).join('\n');
  shell('size_guides', `<h1>${id === 'new' ? 'Novo' : 'Editar'} guia de tamanhos</h1><form class="card form" id="form"><div class="f full"><label>Nome (ex.: Torcedor, Player, Feminina, Infantil, Retrô, Chuteiras)</label><input id="n" value="${e(g.name)}"></div><div class="f full"><label>Tabela — uma linha por tamanho, colunas separadas por ponto e vírgula. A 1ª linha é o cabeçalho.</label><textarea id="t" style="min-height:200px;font-family:monospace">${e(toTxt(g.headers, g.rows))}</textarea></div><div class="f full"><label>Observações</label><textarea id="no">${e(g.notes || '')}</textarea></div><div class="full"><button class="btn">Salvar</button> <a class="btn ghost" href="#/size_guides">Cancelar</a></div></form>`);
  $('#form').onsubmit = async (ev) => { ev.preventDefault(); const lines = $('#t').value.split('\n').map((l) => l.split(';').map((c) => c.trim())).filter((l) => l.some(Boolean)); try { await api(`/admin/size_guides${id === 'new' ? '' : '/' + id}`, { method: id === 'new' ? 'POST' : 'PUT', body: { name: $('#n').value, headers: lines[0] || [], rows: lines.slice(1), notes: $('#no').value } }); await loadRefs(); toast('Salvo.'); location.hash = '#/size_guides'; } catch (err) { toast(err.message, true); } };
}
async function pages(slug) {
  const rows = await api('/admin/pages');
  if (!slug) { shell('pages', `<h1>Páginas e políticas</h1><div class="tw"><table><tbody>${rows.map((p) => `<tr><td>${e(p.title)}</td><td>/pagina/${p.slug}</td><td><a class="btn sm ghost" href="#/pages/${p.slug}">Editar</a></td></tr>`).join('')}</tbody></table></div><p style="margin-top:10px"><a class="btn ghost" href="#/pages/nova-pagina">+ Nova página</a></p><div class="card" style="margin-top:14px">⚠ Os textos de políticas (privacidade, termos, trocas) são <b>modelos</b>. Revise com assessoria jurídica antes de publicar.</div>`); return; }
  const p = rows.find((x) => x.slug === slug) || { slug, title: '', body: '' };
  shell('pages', `<h1>Editar página: ${e(slug)}</h1><form class="card form" id="form"><div class="f full"><label>Título</label><input id="t" value="${e(p.title)}"></div><div class="f full"><label>Conteúdo (HTML)</label><textarea id="b" style="min-height:320px;font-family:monospace">${e(p.body)}</textarea></div><div class="full"><button class="btn">Salvar</button> <a class="btn ghost" href="#/pages">Cancelar</a></div></form>`);
  $('#form').onsubmit = async (ev) => { ev.preventDefault(); await api('/admin/pages/' + slug, { method: 'PUT', body: { title: $('#t').value, body: $('#b').value } }); toast('Salvo.'); location.hash = '#/pages'; };
}
async function settings() {
  const s = await api('/admin/settings');
  const F = [{ k: 'store_name', l: 'Nome da loja' }, { k: 'slogan', l: 'Slogan' }, { k: 'whatsapp', l: 'WhatsApp da loja (só números, com DDD)' }, { k: 'instagram', l: 'Instagram (URL)' }, { k: 'whatsapp_link', l: 'Link do WhatsApp da loja (wa.me)' }, { k: 'youtube', l: 'YouTube (URL)' }, { k: 'instagram_feedback_url', l: 'Link "Ver mais feedbacks" (Instagram)' }, { k: 'email', l: 'E-mail de atendimento' }, { k: 'company_name', l: 'Razão social' }, { k: 'cnpj', l: 'CNPJ' },
    { k: 'pix_pct', l: '% desconto Pix padrão', t: 'number' }, { k: 'max_installments', l: 'Máx. de parcelas no cartão', t: 'number' }, { k: 'min_installment_cents', l: 'Parcela mínima (centavos)', t: 'number' }, { k: 'personalization_cents', l: 'Custo da personalização (centavos)', t: 'number' }, { k: 'free_shipping_over_cents', l: 'Frete grátis (pronta entrega) acima de (centavos; 0 = desativado)', t: 'number' }, { k: 'origin_cep', l: 'CEP de origem do estoque próprio' }, { k: 'low_stock_threshold', l: 'Alerta de estoque baixo (≤)', t: 'number' }, { k: 'import_notice', l: 'Aviso padrão de produto importado', t: 'textarea', full: true }];
  shell('settings', `<h1>Configurações</h1><form class="card form" id="form">${F.map((f) => fieldHtml(f, s[f.k])).join('')}<div class="full"><button class="btn">Salvar</button></div></form>`);
  $('#form').onsubmit = async (ev) => { ev.preventDefault(); try { await api('/admin/settings', { method: 'PUT', body: readFields(F) }); toast('Configurações salvas.'); } catch (err) { toast(err.message, true); } };
}
async function users() {
  const rows = await api('/admin/users');
  shell('users', `<h1>Clientes</h1><div class="tw"><table><thead><tr><th>Nome</th><th>E-mail</th><th>Perfil</th><th>Pedidos</th><th>Cadastro</th></tr></thead><tbody>${rows.map((u) => `<tr><td>${e(u.name)}</td><td>${e(u.email)}</td><td>${e(u.role)}</td><td>${u.orders}</td><td>${dt(u.created_at)}</td></tr>`).join('')}</tbody></table></div>`);
}
async function audit() {
  const rows = await api('/admin/audit');
  shell('audit', `<h1>Logs / Backup<a class="btn" href="/api/admin/backup" download>⬇ Baixar backup (JSON)</a></h1><div class="tw"><table><thead><tr><th>Data</th><th>Usuário</th><th>Ação</th><th>Detalhe</th><th>IP</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${dt(r.created_at)}</td><td>${r.user_id || ''}</td><td>${e(r.action)}</td><td>${e(r.detail || '')}</td><td>${e(r.ip || '')}</td></tr>`).join('')}</tbody></table></div>`);
}


async function pricesPage() {
  const d = await api('/admin/price-table');
  shell('prices', `<h1>Tabela de preços</h1><p class="muted">Altere o preço de um tipo e clique em <b>Aplicar</b>: todos os produtos ativos daquele tipo recebem o novo valor. Os tipos são identificados pelo nome do produto. Para um produto específico, edite em <a href="#/products">Produtos</a>.</p>
  <div class="tw"><table><thead><tr><th>Tipo</th><th>Produtos</th><th>Preço atual</th><th>Novo preço (R$)</th><th></th></tr></thead><tbody>${d.rules.map((r) => `<tr><td><b>${e(r.label)}</b></td><td>${r.count}</td><td>${r.count ? (r.price != null ? brl(r.price) : '—') + (r.mixed ? ' <small>(há preços diferentes)</small>' : '') : '—'}</td>
    <td><input data-k="${r.key}" type="number" step="0.01" min="1" style="width:120px" value="${r.price != null ? (r.price / 100).toFixed(2) : ''}" ${r.count ? '' : 'disabled'}></td><td><button class="btn sm" data-apply="${r.key}" ${r.count ? '' : 'disabled'}>Aplicar</button></td></tr>`).join('')}</tbody></table></div>
  ${d.semTipo ? `<p class="muted">${d.semTipo} produto(s) não se encaixam em nenhum tipo (edite em Produtos).</p>` : ''}`);
  document.querySelectorAll('[data-apply]').forEach((b) => b.onclick = async () => {
    const k = b.dataset.apply, v = parseFloat(document.querySelector(`[data-k="${k}"]`).value);
    if (!(v >= 1)) return toast('Informe um preço válido.', true);
    if (!confirm('Aplicar R$ ' + v.toFixed(2).replace('.', ',') + ' a todos os produtos deste tipo?')) return;
    try { const r = await api('/admin/price-table/apply', { method: 'POST', body: { key: k, price_cents: Math.round(v * 100) } }); toast(r.updated + ' produtos atualizados.'); pricesPage(); } catch (err) { toast(err.message, true); }
  });
}
async function whatsappPage() {
  const [st, inbox, mails] = await Promise.all([api('/admin/whatsapp/status'), api('/admin/whatsapp/inbox'), api('/admin/emails')]);
  const dot = st.state === 'connected' ? '<span style="color:var(--ok)">●</span> WhatsApp conectado' : st.state === 'error' ? '<span style="color:var(--bad)">●</span> Credenciais inválidas / erro na API' : '<span style="color:var(--warn)">●</span> API oficial ainda não configurada (modo manual ativo)';
  const envRows = Object.entries(st.env).map(([k, v]) => `<tr><td><code>${k}</code></td><td>${v ? '<span class="pill g">definida</span>' : '<span class="pill r">faltando</span>'}</td></tr>`).join('');
  shell('whatsapp', `<h1>WhatsApp / Pós-venda automático</h1>
  <div class="grid2"><div class="card"><b>Status</b><p style="font-size:18px;margin:8px 0">${dot}</p>${st.live && st.live.ok ? `<p>Número na plataforma: <b>${e(st.live.number || '')}</b> • ${e(st.live.name || '')} • qualidade ${e(st.live.quality || '-')}</p>` : ''}${st.live && !st.live.ok ? `<p style="color:var(--bad)">${e(st.live.error)}</p>` : ''}
    <p>Número da loja (clientes falam só com ele): <b>${e(st.storeNumber)}</b></p>
    <p>Fornecedor(es) — <i>somente você vê</i>:<br>${st.suppliers.map((x) => `${e(x.name)}: <b>${e(x.number || '— não cadastrado —')}</b> (${e(x.channel)})`).join('<br>') || '—'}${st.envSupplierNumber ? '<br><small>Número do fornecedor definido por variável de ambiente.</small>' : ''}</p>
    <p><small>Para alterar o número do fornecedor: menu <a href="#/suppliers">Fornecedores</a>. O número NUNCA aparece para o cliente.</small></p>
    <label class="chk" style="display:flex;gap:8px;align-items:center;margin-top:8px"><input type="checkbox" id="share" ${st.sharePhone ? 'checked' : ''}> Enviar o telefone do cliente ao fornecedor (necessário para a transportadora)</label></div>
  <div class="card"><b>Credenciais (variáveis de ambiente do servidor)</b><table style="margin-top:8px">${envRows}</table><p><small>Os valores ficam apenas no backend (Vercel → Settings → Environment Variables). Nunca são exibidos aqui.</small></p>
    <p>E-mail ao cliente: ${st.emailConfigured ? '<span class="pill g">configurado</span>' : '<span class="pill y">sem RESEND_API_KEY/MAIL_FROM — e-mails ficam na fila abaixo</span>'}</p>
    <p><button class="btn sm" id="mt">Enviar e-mail de teste para mim</button> <small id="mtr"></small></p>
    <p><button class="btn sm" id="ab">Prévia do e-mail "esqueceu no carrinho"</button> <small id="abr"></small></p>
    <p><label class="chk" style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="abt"> Enviar lembretes de carrinho abandonado (1 e-mail, 1 hora depois, só para quem informou o e-mail)</label></p>
    <p><small id="abs">Carrinho abandonado: carregando…</small></p></div></div>
  <div class="card"><b>URL do webhook (cole no app da Meta → WhatsApp → Configuração)</b><pre class="msg">${e(st.webhookUrl)}</pre><small>Token de verificação = valor de WHATSAPP_WEBHOOK_VERIFY_TOKEN. Assine o campo <b>messages</b>.</small></div>
  <div class="card"><b>Template de mensagem a criar/aprovar no WhatsApp Manager</b><p><small>A Meta exige template aprovado para a loja iniciar conversa com o fornecedor. Nome: <b>${e(st.template.name)}</b> • idioma <b>${e(st.template.language)}</b> • categoria <b>UTILITY</b>. Corpo (6 variáveis):</small></p><pre class="msg">${e(st.template.components[0].text)}</pre></div>
  <div class="card"><b>Teste</b><div class="toolbar" style="margin-top:8px"><input id="tn" placeholder="Seu número com DDI (ex.: 5511999999999)"><button class="btn" id="tt">Enviar template de teste para este número</button></div><small>Envia para o número que você digitar (nunca ao cliente nem ao fornecedor).</small></div>
  <div class="card"><b>RASTREIO PRECISA DE IDENTIFICAÇÃO</b> <span class="pill ${inbox.length ? 'y' : 'g'}">${inbox.length}</span>
    ${inbox.map((m) => `<div style="border-top:1px solid var(--line);margin-top:10px;padding-top:10px"><small>${dt(m.created_at)} • tipo: ${e(m.kind)}</small><pre class="msg">${e(m.body)}</pre>
    <div class="toolbar"><input data-o="${m.id}" placeholder="Pedido (#SIS-10482)" style="min-width:160px"><input data-t="${m.id}" placeholder="Rastreio" value="${e(m.tracking_code || '')}"><button class="btn sm" data-act="tracking" data-id="${m.id}">Registrar rastreio</button><button class="btn sm ghost" data-act="confirm" data-id="${m.id}">É confirmação</button><button class="btn sm red" data-act="dismiss" data-id="${m.id}">Descartar</button></div></div>`).join('') || '<p style="color:var(--mut);margin-top:6px">Nada pendente.</p>'}</div>
  <div class="card"><b>E-mails ao cliente (últimos)</b><div class="tw"><table style="margin-top:8px"><thead><tr><th>Data</th><th>Pedido</th><th>Para</th><th>Assunto</th><th>Status</th></tr></thead><tbody>${mails.map((m) => `<tr><td>${dt(m.created_at)}</td><td>${m.order_id ? '#SIS-' + (10000 + m.order_id) : ''}</td><td>${e(m.to_email)}</td><td>${e(m.subject)}</td><td><span class="pill ${m.status === 'sent' ? 'g' : m.status === 'failed' ? 'r' : 'y'}">${e(m.status)}</span></td></tr>`).join('') || '<tr><td colspan="5">Nenhum.</td></tr>'}</tbody></table></div></div>`);
  $('#share').onchange = async (ev) => { await api('/admin/settings', { method: 'PUT', body: { supplier_share_phone: ev.target.checked ? '1' : '0' } }); toast('Salvo.'); };
  $('#mt').onclick = async () => { const out = $('#mtr'); out.textContent = 'Enviando…'; try { const r = await api('/admin/emails/test', { method: 'POST', body: {} }); out.textContent = r.sent ? `Enviado para ${r.to}. Confira a caixa de entrada (e o spam).` : r.failed ? 'Falhou: veja o status na lista de e-mails abaixo.' : 'Sem configuração: ficou na fila (verifique RESEND_API_KEY e MAIL_FROM).'; toast(r.sent ? 'E-mail de teste enviado.' : 'Veja o resultado ao lado do botão.', !r.sent); } catch (err) { out.textContent = err.message; toast(err.message, true); } };
  $('#ab').onclick = async () => { const out = $('#abr'); out.textContent = 'Enviando…'; try { const r = await api('/admin/abandoned/preview', { method: 'POST', body: {} }); out.textContent = r.sent ? `Prévia enviada para ${r.to}.` : 'Não foi possível enviar a prévia (veja o status dos e-mails abaixo).'; } catch (err) { out.textContent = err.message; } };
  api('/admin/abandoned/status').then((s) => {
    $('#abt').checked = !!s.enabled;
    $('#abt').onchange = async (ev) => { try { await api('/admin/settings', { method: 'PUT', body: { abandoned_cart_enabled: ev.target.checked ? '1' : '0' } }); toast(ev.target.checked ? 'Lembretes de carrinho LIGADOS.' : 'Lembretes de carrinho DESLIGADOS.'); } catch (er) { ev.target.checked = !ev.target.checked; toast(er.message, true); } };
    $('#abs').textContent = `Carrinho abandonado: ${s.enabled ? 'LIGADO' : 'DESLIGADO'} • capturados: ${s.total} • lembretes enviados: ${s.sent} • recuperados: ${s.recovered} • na fila agora: ${s.due}`;
  }).catch(() => { $('#abs').textContent = ''; });
  $('#tt').onclick = async () => { try { await api('/admin/whatsapp/test', { method: 'POST', body: { to: $('#tn').value } }); toast('Template enviado. Confira o WhatsApp.'); } catch (err) { toast(err.message, true); } };
  $$('[data-act]').forEach((b) => b.onclick = async () => { const id = b.dataset.id; try { await api(`/admin/whatsapp/inbox/${id}/assign`, { method: 'POST', body: { action: b.dataset.act, order: ($(`[data-o="${id}"]`) || {}).value, tracking: ($(`[data-t="${id}"]`) || {}).value } }); toast('Feito.'); whatsappPage(); } catch (err) { toast(err.message, true); } });
}

const AUD = { opted: 'Todos que aceitaram receber ofertas', buyers: 'Quem aceitou e já comprou', nonbuyers: 'Quem aceitou e ainda não comprou', aviso: '🔔 Quem pediu aviso no botão "Me avise" (Black Friday)', invite: 'CONVITE único: clientes já cadastrados/compradores que ainda não aceitaram' };
async function marketingPage() {
  const [ov, camps] = await Promise.all([api('/admin/marketing/overview'), api('/admin/marketing/campaigns')]);
  const stat = (n, l) => `<div class="card" style="text-align:center"><div style="font-size:26px;font-weight:800">${n}</div><small>${l}</small></div>`;
  const rows = camps.map((c) => {
    const pct = c.total ? Math.round(((c.sent + c.failed) / c.total) * 100) : 0;
    const st = { draft: 'Rascunho', sending: 'Enviando', done: 'Concluída', cancelled: 'Cancelada' }[c.status] || c.status;
    return `<tr><td>${e(c.name)}<br><small>${e(c.subject)}</small></td><td>${e(AUD[c.audience] || c.audience)}</td><td>${st}</td><td>${c.sent}/${c.total} (${pct}%)${c.failed ? ` • ${c.failed} falhas` : ''}</td><td>${dt(c.started_at || c.created_at)}</td>
      <td>${c.status === 'draft' ? `<button class="btn sm" data-start="${c.id}">Iniciar envio</button>` : ''}${c.status === 'sending' || c.status === 'draft' ? ` <button class="btn sm ghost" data-cancel="${c.id}">Cancelar</button>` : ''}</td></tr>`;
  }).join('');
  shell('marketing', `<h1>E-mail marketing</h1>
  <p><small>Só recebe quem marcou "Quero receber ofertas" no cadastro ou no checkout (LGPD). Todo e-mail leva o link para cancelar. O envio é feito em lotes, respeitando o limite diário do Resend.</small></p>
  <div class="grid4" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-bottom:12px">
    ${stat(ov.opted, 'aceitaram ofertas')}${stat(ov.buyers, 'aceitaram e já compraram')}${stat(ov.unsub, 'cancelaram')}${stat(ov.invite, 'clientes para convidar')}${stat(`${ov.sentToday}/${ov.dailyLimit}`, 'enviados hoje / limite diário')}</div>
  <p><label class="chk" style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="mon" ${ov.enabled ? 'checked' : ''}> Permitir o envio de campanhas ${ov.enabled ? '<span class="pill g">LIGADO</span>' : '<span class="pill y">DESLIGADO</span>'}</label><small>Ligado, as campanhas iniciadas saem em lotes pela tarefa agendada (a cada 30 minutos).</small></p>
  <div class="card"><b>Nova campanha</b>
    <div class="fgrid" style="margin-top:10px">
      <div class="field"><label>Nome interno</label><input id="mn" placeholder="Ex.: Promoção de camisas retrô"></div>
      <div class="field"><label>Assunto do e-mail</label><input id="ms" maxlength="150" placeholder="Ex.: Retrôs com 10% de desconto"></div>
      <div class="field"><label>Para quem</label><select id="ma">${Object.entries(AUD).map(([k, v]) => `<option value="${k}">${e(v)}</option>`).join('')}</select></div>
      <div class="field"><label>Título (dentro do e-mail)</label><input id="mt2" maxlength="120"></div>
      <div class="field full"><label>Texto (separe parágrafos com uma linha em branco)</label><textarea id="mb" rows="5"></textarea></div>
      <div class="field"><label>Imagem de banner (URL ou /img/banners/…)</label><input id="mbn" placeholder="https://…"></div>
      <div class="field"><label>Cupom (opcional)</label><input id="mc" placeholder="CODIGO10"></div>
      <div class="field"><label>Texto do botão</label><input id="mbt" maxlength="40" placeholder="Ver ofertas"></div>
      <div class="field"><label>Link do botão</label><input id="mbl" placeholder="/futebol/retro ou https://…"></div>
      <div class="field full"><label>Produtos em destaque (cole os links das páginas de produto, um por linha, até 8)</label><textarea id="mp" rows="3" placeholder="https://sportimperativostore.com.br/produto/…"></textarea></div>
    </div>
    <div class="toolbar" style="margin-top:10px"><button class="btn" id="mprev">Ver prévia</button><button class="btn" id="mtest">Enviar teste para mim</button><button class="btn pri" id="msave">Salvar como rascunho</button> <small id="mres"></small></div>
    <iframe id="mfr" style="width:100%;height:420px;border:1px solid var(--line);border-radius:10px;margin-top:10px;display:none;background:#fff"></iframe></div>
  <div class="card"><b>Campanhas</b><div class="tw"><table style="margin-top:8px"><thead><tr><th>Campanha</th><th>Público</th><th>Status</th><th>Progresso</th><th>Data</th><th></th></tr></thead><tbody>${rows || '<tr><td colspan="6"><small>Nenhuma campanha ainda.</small></td></tr>'}</tbody></table></div></div>`);
  const body = () => ({ name: $('#mn').value, subject: $('#ms').value, audience: $('#ma').value, title: $('#mt2').value, body: $('#mb').value, banner: $('#mbn').value, coupon: $('#mc').value, button_text: $('#mbt').value, button_link: $('#mbl').value, products: $('#mp').value });
  const res = (m) => { $('#mres').textContent = m; };
  $('#mon').onchange = async (ev) => { try { await api('/admin/settings', { method: 'PUT', body: { marketing_enabled: ev.target.checked ? '1' : '0' } }); toast(ev.target.checked ? 'Envio de campanhas LIGADO.' : 'Envio de campanhas DESLIGADO.'); marketingPage(); } catch (er) { ev.target.checked = !ev.target.checked; toast(er.message, true); } };
  $('#mprev').onclick = async () => { try { const r = await api('/admin/marketing/preview', { method: 'POST', body: body() }); const f = $('#mfr'); f.style.display = 'block'; f.srcdoc = r.html; } catch (er) { res(er.message); } };
  $('#mtest').onclick = async () => { res('Enviando…'); try { const r = await api('/admin/marketing/test', { method: 'POST', body: body() }); res(r.sent ? `Teste enviado para ${r.to}.` : 'Não foi possível enviar o teste (verifique o envio de e-mails).'); } catch (er) { res(er.message); } };
  $('#msave').onclick = async () => { try { await api('/admin/marketing/campaigns', { method: 'POST', body: body() }); toast('Rascunho salvo.'); marketingPage(); } catch (er) { res(er.message); } };
  $$('[data-start]').forEach((b) => b.onclick = async () => {
    const c = camps.find((x) => x.id === +b.dataset.start); let n = '?';
    try { n = (await api('/admin/marketing/audience/' + c.audience)).count; } catch { /* segue */ }
    if (!confirm(`Iniciar o envio de "${c.name}" para ${n} pessoas? O envio sai em lotes ao longo dos dias, respeitando o limite diário.`)) return;
    try { const r = await api(`/admin/marketing/campaigns/${c.id}/start`, { method: 'POST', body: {} }); toast(`Envio iniciado: ${r.total} destinatários na fila.`); marketingPage(); } catch (er) { toast(er.message, true); }
  });
  $$('[data-cancel]').forEach((b) => b.onclick = async () => { if (!confirm('Cancelar esta campanha? O que ainda não foi enviado será descartado.')) return; try { await api(`/admin/marketing/campaigns/${b.dataset.cancel}/cancel`, { method: 'POST', body: {} }); toast('Campanha cancelada.'); marketingPage(); } catch (er) { toast(er.message, true); } });
}

/* ---------- Router + login ---------- */
async function router() {
  if (!S.user) return;
  const [, path = 'dashboard', arg] = location.hash.replace(/\?.*/, '').split('/'); const qs = location.hash.split('?')[1] || '';
  try {
    if (path === 'dashboard') await dashboard();
    else if (path === 'orders') arg ? await orderPage(arg) : await ordersList(qs);
    else if (path === 'manual-order') await manualOrder();
    else if (path === 'supplier-orders') await supplierOrders();
    else if (path === 'whatsapp') await whatsappPage();
    else if (path === 'prices') await pricesPage();
    else if (path === 'marketing') await marketingPage();
    else if (path === 'products') arg ? await productForm(arg) : await productsList(qs);
    else if (path === 'entities') arg ? await entityForm(arg, qs) : await entitiesList(qs);
    else if (path === 'size_guides') arg ? await guideForm(arg) : await guidesList();
    else if (path === 'pages') await pages(arg);
    else if (path === 'reviews') await reviews(qs);
    else if (path === 'settings') await settings();
    else if (path === 'users') await users();
    else if (path === 'audit') await audit();
    else if (RES[path]) arg ? await formPage(path, arg) : await listPage(path);
    else await dashboard();
  } catch (err) { shell(path, `<h1>Erro</h1><div class="card">${e(err.message)}</div>`); }
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', router);
function loginView(msg) {
  $('#root').innerHTML = `<form class="login" id="lf"><h1>Painel Sport Imperativo</h1>${msg ? `<p style="color:var(--bad);margin-bottom:10px">${e(msg)}</p>` : ''}<div class="f"><label>E-mail</label><input name="email" type="email" autocomplete="username" required></div><div class="f" style="margin-top:10px"><label>Senha</label><input name="password" type="password" autocomplete="current-password" required></div><button class="btn" style="margin-top:14px;width:100%">Entrar</button></form>`;
  $('#lf').onsubmit = async (ev) => { ev.preventDefault(); try { const r = await api('/auth/login', { method: 'POST', body: Object.fromEntries(new FormData(ev.target)) }); if (r.user.role !== 'admin') { await api('/auth/logout', { method: 'POST' }); return loginView('Esta conta não tem acesso administrativo.'); } boot(); } catch (err) { loginView(err.message); } };
}
async function boot() {
  const me = await api('/auth/me').catch(() => ({}));
  if (!me.user || me.user.role !== 'admin') return loginView();
  S.user = me.user; await loadRefs(); router();
}
boot();
