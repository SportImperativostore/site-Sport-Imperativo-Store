import { $, $$, e, brl, api, state, addToCart, track, toast, modal, closeModal, icon, starsHtml, productCard, setMeta, maskCEP, toggleFav } from '../lib.js';
import { openCartDrawer, go } from '../app.js';
import { storiesStrip } from './stories.js';
import { openGuide } from './guide.js';

const ytEmbed = (u) => { const m = String(u).match(/(?:youtu\.be\/|v=|embed\/)([\w-]{11})/); return m ? `https://www.youtube.com/embed/${m[1]}` : null; };

export default async function product({ params }) {
  $('#app').innerHTML = '<div class="wrap"><div class="skeleton" style="height:520px;margin-top:24px"></div></div>';
  const { product: p, feedbacks, reviews, related, ratingDist, crumbPath, options } = await api('/products/' + params[0]);
  setMeta(p.meta.title || `${p.name} | Sport Imperativo Store`, p.meta.description || p.description);
  track('view_product');
  const pr = p.pricing, imp = p.fulfillment === 'import', BIG = 1500;   // acréscimo p/ tamanhos acima de 2XG (igual ao servidor)
  const media = [...p.images.filter((i) => i.kind === 'image').map((i) => ({ t: 'img', url: i.url })), ...p.images.filter((i) => i.kind === 'video').map((i) => ({ t: 'vid', url: i.url }))];
  if (p.video) media.push({ t: 'vid', url: p.video });
  const sel = { size: null, qty: 1, custom: false };
  const fav = state.favorites.has(p.id);
  const sport = p.entities.find((x) => x.type === 'sport'), club = p.entities.find((x) => x.type === 'club' || x.type === 'national_team');
  const crumbs = [sport && [sport.name, '/' + sport.slug], club && sport && [club.name, '/' + sport.slug + '/' + club.slug]].filter(Boolean);

  const mediaView = (m) => {
    if (m.t === 'img') return `<img src="${e(m.url)}" alt="${e(p.name)}" width="800" height="832"><div class="zoom" style="background-image:url('${e(m.url)}')"></div>`;
    const y = ytEmbed(m.url);
    return y ? `<iframe src="${y}" title="Vídeo do produto" allowfullscreen loading="lazy"></iframe>` : `<video src="${e(m.url)}" controls playsinline></video>`;
  };
  $('#app').innerHTML = `<div class="wrap pdp-wrap">
  <nav class="crumbs"><a href="/">Início</a>${crumbs.map(([n, h]) => `<i>›</i><a href="${e(h)}">${e(n)}</a>`).join('')}<i>›</i><span>${e(p.name)}</span></nav>
  <div class="pdp">
    <div class="gallery"><div class="thumbs">${media.map((m, i) => `<button class="${i ? '' : 'on'}" data-m="${i}" aria-label="Mídia ${i + 1}">${m.t === 'img' ? `<img src="${e(m.url)}" alt="" loading="lazy">` : '<span style="display:grid;place-items:center;height:100%;font-size:22px">▶</span>'}</button>`).join('')}</div>
      <div class="mainimg" id="mainimg">${mediaView(media[0])}</div></div>
    <div>
      <div class="row" style="justify-content:space-between"><span class="meta" style="color:var(--mut);font-size:12px;letter-spacing:.7px;text-transform:uppercase;font-weight:700">${e(p.category)}${p.club ? ' • ' + e(p.club) : ''}</span>
        <div class="share"><button data-share aria-label="Compartilhar">${icon.share}</button><button class="fav ${fav ? 'on' : ''}" style="position:static;box-shadow:none;border:1.5px solid var(--line)" data-action="fav" data-id="${p.id}" aria-label="Favoritar">${icon.heart}</button></div></div>
      <h1>${e(p.name)}</h1>
      <div class="row" style="margin:6px 0">${starsHtml(p.rating.avg, p.rating.count)} ${p.badge ? `<span class="badge" style="position:static">${e(p.badge)}</span>` : ''}<span class="avail ${p.availability.code}">${e(p.availability.label)}</span></div>
      <div class="pbox">${pr.onSale ? `<div class="price-old">${brl(pr.original)}</div>` : ''}<div><span class="price">${brl(pr.final)}</span>${pr.discountPct ? `<span class="pct">-${pr.discountPct}%</span>` : ''}</div>
        <div class="pix"><b>${brl(pr.pix)}</b> no Pix (${pr.pixPct}% de desconto)</div><div class="inst">ou em <b>até ${pr.installments.n}x</b> no cartão <small>(juros conforme o meio de pagamento)</small></div>
        <div id="custom-total" class="inst" style="margin-top:6px" hidden></div></div>
      ${options && options.length > 1 ? `<div class="optlabel"><span>Modelo</span></div><div class="model-opts" style="display:flex;gap:10px;flex-wrap:wrap;margin:6px 0 12px">${options.map((o) => `<a href="/produto/${e(o.slug)}" class="model-opt${o.current ? ' on' : ''}" aria-current="${o.current ? 'true' : 'false'}" style="display:flex;align-items:center;gap:8px;padding:6px 14px 6px 6px;border:2px solid ${o.current ? 'var(--blue)' : 'var(--line)'};border-radius:12px;font-weight:800;font-size:14px;${o.current ? 'background:rgba(11,92,255,.07);' : ''}"><img src="${e(o.image)}" alt="" width="44" height="44" style="object-fit:cover;border-radius:8px;background:#eee">${e(o.label)}</a>`).join('')}</div>` : ''}
      ${imp ? `<div class="info-box import">${icon.globe}<div><b>Produto importado / sob encomenda</b><br>Enviado do exterior (${e(p.shipping.origin)}). Prazo estimado: <b>${p.shipping.leadMin || 15}–${p.shipping.leadMax || 30} dias úteis</b>. ${p.shipping.rule === 'free' ? '<b>Frete grátis/promocional.</b> ' : ''}<br><small>${e(p.shipping.importNotice || '')}</small></div></div>`
        : `<div class="info-box stock">${icon.truck}<div><b>Pronta entrega</b> — enviado do Brasil. Frete calculado pelo CEP.${p.shipping.rule === 'free' ? ' <b>Frete grátis.</b>' : ''}</div></div>`}
      ${p.variants.some((v) => /^[3-9]XG$/i.test(v.size)) ? `<div class="inst" style="margin:10px 0 0;font-size:13px">Tamanhos acima de 2XG (3XG ou maiores): <b>+ ${brl(BIG)}</b> por peça.</div>` : ''}
      ${p.variants.length ? `<div class="optlabel"><span>Tamanho <span id="size-sel" style="color:var(--blue)"></span></span><button data-guide>TABELA DE MEDIDAS</button></div>
        <div class="sizes" id="sizes">${p.variants.map((v) => { const off = !imp && v.stock <= 0; return `<button class="size ${off ? 'off' : ''}" ${off ? 'disabled' : ''} data-size="${e(v.size)}" title="${off ? 'Esgotado' : !imp && v.stock <= 3 ? 'Últimas unidades' : ''}">${e(v.size)}</button>`; }).join('')}</div><div class="err" id="size-err" style="color:var(--bad);font-size:13px;margin-top:6px" hidden>Selecione um tamanho.</div>` : ''}
      ${p.customization ? `<div class="optlabel">Personalização</div><div class="custom-box"><label class="check" style="margin:0"><input type="checkbox" id="cust-on"><span><b>PERSONALIZAR CAMISA</b> — ${p.customization.priceCents ? `custo da personalização: <b>${brl(p.customization.priceCents)}</b>` : '<b style="color:var(--bad)">GRÁTIS só hoje</b> (nome e número)'}</span></label>
        <div class="two" id="cust-fields" hidden><div class="field"><label for="c-name">Nome</label><input id="c-name" maxlength="14" placeholder="Ex.: NEYMAR" autocomplete="off" style="text-transform:uppercase"></div><div class="field"><label for="c-num">Número</label><input id="c-num" inputmode="numeric" maxlength="2" placeholder="10" autocomplete="off"></div></div>
        <small style="color:var(--mut);display:block;margin-top:6px" id="cust-note" hidden>Produtos personalizados não podem ser trocados, exceto por defeito.</small></div>
      ${sport && sport.slug === 'nba' ? '' : `<div class="optlabel">Opcionais</div><div class="custom-box">
        <label class="check" style="margin:0"><input type="checkbox" id="patch-on"><span><b>PATCH</b> (aplicação no braço ou no peito) — <b>+${brl(p.customization.patchCents)}</b> cada</span></label>
        <div class="field" id="patch-f" hidden style="margin-top:8px"><label for="patch-t">Quais patches? <small>(separe por vírgula e diga o local: braço ou peito — cada patch a mais: +${brl(p.customization.patchCents)})</small></label><input id="patch-t" maxlength="60" placeholder="Ex.: Libertadores (braço), Mundial (peito)" autocomplete="off"></div>
        <label class="check" style="margin:10px 0 0"><input type="checkbox" id="spons-on"><span><b>PATROCINADOR</b> — <b>+${brl(p.customization.sponsorCents)}</b></span></label>
        <div class="field" id="spons-f" hidden style="margin-top:8px"><label for="spons-t">Qual patrocinador?</label><input id="spons-t" maxlength="40" placeholder="Ex.: Nome do patrocinador" autocomplete="off"></div></div>`}` : ''}
      <div class="buy"><div class="qty"><button data-q="-1" aria-label="Menos">−</button><span id="qty">1</span><button data-q="1" aria-label="Mais">+</button></div>
        <button class="btn" id="add" ${p.availability.code === 'out' ? 'disabled' : ''}>${p.availability.code === 'out' ? 'ESGOTADO' : 'ADICIONAR AO CARRINHO'}</button></div>
      <button class="btn dark block" id="buy-now" style="margin-top:10px" ${p.availability.code === 'out' ? 'disabled' : ''}>COMPRAR AGORA</button>
      <button class="btn block" id="buy-wa" style="margin-top:10px;background:#25d366;color:#fff" ${p.availability.code === 'out' ? 'disabled' : ''}>COMPRAR PELO WHATSAPP</button>
      <div class="optlabel">Calcular frete e prazo</div>
      <div class="ship-calc field"><input id="cep" inputmode="numeric" placeholder="00000-000" maxlength="9" autocomplete="postal-code"><button class="btn sm ghost" id="calc" style="height:42px">CALCULAR</button></div><div class="ship-res" id="ship-res"></div>
    </div></div>
  <div class="tabsx"><h2 class="sec-h" style="margin:22px 0 8px;font-size:20px;font-weight:900">Descrição</h2><p style="max-width:780px;white-space:pre-line">${e(p.description || '')}</p>
    <ul style="margin-top:10px;color:var(--mut);font-size:14px"><li>Origem: ${e(p.shipping.origin)}</li>${p.sku ? `<li>SKU: ${e(p.sku)}</li>` : ''}</ul></div>
  ${feedbacks.length ? `<section class="tabsx"><h2 class="sec-h" style="margin:22px 0 8px;font-size:20px;font-weight:900">Relatos de clientes</h2>${storiesStrip('pdp', feedbacks)}</section>` : ''}
  <section class="tabsx" id="reviews"><h2 class="sec-h" style="margin:22px 0 8px;font-size:20px;font-weight:900">Avaliações</h2>
    <div class="row" style="display:flex;gap:18px;align-items:center;flex-wrap:wrap"><div style="font-size:42px;font-weight:900">${p.rating.avg || '–'}</div><div>${starsHtml(p.rating.avg)}<div class="inst">${p.rating.count} avaliação(ões)</div></div>
      <div style="flex:1;min-width:200px;max-width:320px">${[5, 4, 3, 2, 1].map((s) => { const n = (ratingDist.find((x) => x.stars === s) || {}).n || 0; return `<div style="display:flex;gap:8px;align-items:center;font-size:12px"><span>${s}★</span><div style="flex:1;height:6px;background:#e8edf6;border-radius:3px"><div style="width:${p.rating.count ? (n / p.rating.count) * 100 : 0}%;height:100%;background:#f5a623;border-radius:3px"></div></div><span>${n}</span></div>`; }).join('')}</div></div>
    ${reviews.map((r) => `<div class="rev">${starsHtml(r.stars)} ${r.featured ? '<span class="pill">Destaque</span>' : ''}<p>${e(r.body || '')}</p>${r.photos.length ? `<div style="display:flex;gap:8px;margin-top:6px">${r.photos.map((u) => `<img src="${e(u)}" alt="" style="width:74px;height:74px;object-fit:cover;border-radius:8px">`).join('')}</div>` : ''}<small>${e(r.author || 'Cliente')} • ${new Date(r.created_at.replace(' ', 'T') + 'Z').toLocaleDateString('pt-BR')}</small></div>`).join('') || '<p class="inst" style="padding:12px 0">Seja o primeiro a avaliar este produto após a compra.</p>'}
    ${state.user ? `<details style="margin-top:14px"><summary style="cursor:pointer;font-weight:700;color:var(--blue)">Avaliar este produto</summary><form id="rev-form" class="field" style="max-width:480px;margin-top:10px"><label>Nota</label><select name="stars"><option value="5">★★★★★ Excelente</option><option value="4">★★★★ Bom</option><option value="3">★★★ Regular</option><option value="2">★★ Ruim</option><option value="1">★ Péssimo</option></select><label style="margin-top:8px">Comentário</label><textarea name="body" rows="3" maxlength="1500"></textarea><button class="btn sm" style="margin-top:10px">ENVIAR AVALIAÇÃO</button></form></details>` : ''}</section>
  ${related.length ? `<section class="block"><div class="sec-h"><h2>Você também <span>pode gostar</span></h2></div><div class="grid">${related.slice(0, 4).map(productCard).join('')}</div></section>` : ''}</div>
  <div class="mbar"><div class="p">${brl(pr.final)}<small>${brl(pr.pix)} no Pix</small></div><button class="btn" id="add-m" ${p.availability.code === 'out' ? 'disabled' : ''}>ADICIONAR</button></div>`;

  /* ---- interações ---- */
  const main = $('#mainimg');
  $('.thumbs').addEventListener('click', (ev) => { const b = ev.target.closest('[data-m]'); if (!b) return; $$('.thumbs button').forEach((x) => x.classList.toggle('on', x === b)); main.innerHTML = mediaView(media[+b.dataset.m]); });
  main.addEventListener('pointerleave', () => main.classList.remove('hz'));
  main.addEventListener('pointermove', (ev) => { if (ev.pointerType !== 'mouse') { main.classList.remove('hz'); return; } main.classList.add('hz'); const z = $('.zoom', main); if (!z) return; const r = main.getBoundingClientRect(); z.style.backgroundPosition = `${((ev.clientX - r.left) / r.width) * 100}% ${((ev.clientY - r.top) / r.height) * 100}%`; });
  /* lightbox com zoom: pinça/duplo toque/arrastar (celular), roda do mouse (PC), setas e deslize para trocar de foto */
  const lightbox = (start, z0) => {
    const urls = media.filter((m) => m.t === 'img').map((m) => m.url); if (!urls.length) return;
    let i = Math.max(0, Math.min(start, urls.length - 1)), s = 1, tx = 0, ty = 0;
    const noGest = (ev) => ev.preventDefault(); document.addEventListener('gesturestart', noGest); document.addEventListener('gesturechange', noGest);
    const ov = document.createElement('div'); ov.className = 'lb'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', 'Foto ampliada');
    ov.innerHTML = `<button class="lb-x" aria-label="Fechar">${icon.x}</button><div class="lb-n"></div><div class="lb-st"><img alt="${e(p.name)}" draggable="false"></div>${urls.length > 1 ? '<button class="lb-a lb-p" aria-label="Anterior">‹</button><button class="lb-a lb-nx" aria-label="Próxima">›</button>' : ''}<div class="lb-h">Toque duas vezes ou use pinça para ampliar</div>`;
    document.body.appendChild(ov); document.body.classList.add('lb-open');
    const im = $('img', ov), st = $('.lb-st', ov), cnt = $('.lb-n', ov);
    const clamp = () => { const r = st.getBoundingClientRect(), w = im.offsetWidth * s, h = im.offsetHeight * s, mx = Math.max(0, (w - r.width) / 2), my = Math.max(0, (h - r.height) / 2); tx = Math.max(-mx, Math.min(mx, tx)); ty = Math.max(-my, Math.min(my, ty)); };
    const apply = () => { if (s <= 1) { s = 1; tx = ty = 0; } clamp(); im.style.transform = `translate(${tx}px,${ty}px) scale(${s})`; ov.classList.toggle('zoomed', s > 1); };
    const show = (k) => { i = (k + urls.length) % urls.length; s = 1; tx = ty = 0; im.src = urls[i]; cnt.textContent = urls.length > 1 ? `${i + 1} / ${urls.length}` : ''; apply(); };
    const close = () => { ov.remove(); document.body.classList.remove('lb-open'); document.removeEventListener('keydown', key); document.removeEventListener('gesturestart', noGest); document.removeEventListener('gesturechange', noGest); };
    const key = (ev) => { if (ev.key === 'Escape') close(); else if (ev.key === 'ArrowLeft' && s === 1) show(i - 1); else if (ev.key === 'ArrowRight' && s === 1) show(i + 1); };
    document.addEventListener('keydown', key);
    $('.lb-x', ov).onclick = close; const pv = $('.lb-p', ov), nx = $('.lb-nx', ov); if (pv) { pv.onclick = () => show(i - 1); nx.onclick = () => show(i + 1); }
    const zoomAt = (ns, cx, cy) => { const r = st.getBoundingClientRect(), ox = cx - (r.left + r.width / 2), oy = cy - (r.top + r.height / 2); const k = ns / s; tx = ox - (ox - tx) * k; ty = oy - (oy - ty) * k; s = Math.max(1, Math.min(5, ns)); apply(); };
    const pts = new Map(); let d0 = 0, s0 = 1, sx = 0, sy = 0, moved = false, lastTap = 0, tStart = 0;
    st.addEventListener('pointerdown', (ev) => { st.setPointerCapture(ev.pointerId); pts.set(ev.pointerId, [ev.clientX, ev.clientY]); moved = false; tStart = Date.now(); if (pts.size === 2) { const [a, b] = [...pts.values()]; d0 = Math.hypot(a[0] - b[0], a[1] - b[1]); s0 = s; } sx = ev.clientX; sy = ev.clientY; });
    st.addEventListener('pointermove', (ev) => {
      if (!pts.has(ev.pointerId)) return; const prev = pts.get(ev.pointerId); pts.set(ev.pointerId, [ev.clientX, ev.clientY]);
      if (pts.size === 2) { const [a, b] = [...pts.values()]; zoomAt(s0 * Math.hypot(a[0] - b[0], a[1] - b[1]) / (d0 || 1), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); moved = true; }
      else if (s > 1) { tx += ev.clientX - prev[0]; ty += ev.clientY - prev[1]; apply(); if (Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) > 6) moved = true; }
      else if (Math.abs(ev.clientX - sx) > 6) moved = true;
    });
    const up = (ev) => {
      if (!pts.has(ev.pointerId)) return; const was = pts.size; pts.delete(ev.pointerId); if (was > 1) return;
      const dx = ev.clientX - sx, dy = ev.clientY - sy;
      if (s === 1 && urls.length > 1 && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) { show(i + (dx < 0 ? 1 : -1)); return; }
      if (s === 1 && dy > 110 && Math.abs(dy) > Math.abs(dx) * 1.5) { close(); return; }
      if (!moved && Date.now() - tStart < 300) { const now = Date.now(); if (now - lastTap < 320) { lastTap = 0; s > 1 ? (s = 1, apply()) : zoomAt(2.6, ev.clientX, ev.clientY); } else lastTap = now; }
    };
    st.addEventListener('pointerup', up); st.addEventListener('pointercancel', (ev) => pts.delete(ev.pointerId));
    st.addEventListener('wheel', (ev) => { ev.preventDefault(); zoomAt(s * (ev.deltaY < 0 ? 1.2 : 1 / 1.2), ev.clientX, ev.clientY); }, { passive: false });
    ov.addEventListener('click', (ev) => { if (ev.target === ov || ev.target === st) { if (s === 1 && !moved) close(); } });
    show(i); if (z0) { s = z0; apply(); }
  };
  /* pinça sobre a foto: em vez de ampliar a página inteira, abre a foto em tela cheia já com zoom */
  { const act = new Set(); const openZoom = () => { const img = $('img', main); if (!img || $('.lb')) return; const cur = media.filter((m) => m.t === 'img').findIndex((m) => m.url === img.getAttribute('src')); lightbox(Math.max(0, cur), 2); };
    main.addEventListener('pointerdown', (ev) => { if (ev.pointerType !== 'touch') return; act.add(ev.pointerId); if (act.size === 2) openZoom(); });
    const off = (ev) => act.delete(ev.pointerId); main.addEventListener('pointerup', off); main.addEventListener('pointercancel', off);
    main.addEventListener('gesturestart', (ev) => ev.preventDefault());
    const tch = (ev) => { if (ev.touches.length >= 2) { ev.preventDefault(); openZoom(); } };
    main.addEventListener('touchstart', tch, { passive: false }); main.addEventListener('touchmove', tch, { passive: false });
    /* iOS Safari: bloqueia o zoom da página inteira com pinça sobre a foto / tela cheia (vale para a loja toda, instalado uma vez) */
    if (!window.__pdpGest) { window.__pdpGest = true; const zone = (t) => t && t.closest && t.closest('#mainimg, .lb');
      ['gesturestart', 'gesturechange', 'gestureend'].forEach((n) => document.addEventListener(n, (ev) => { if (zone(ev.target)) ev.preventDefault(); }, { passive: false }));
      document.addEventListener('touchmove', (ev) => { if (ev.touches.length > 1 && zone(ev.target)) ev.preventDefault(); }, { passive: false }); }
    /* se a página ficou "encolhida" por uma pinça anterior (o iPhone mantém o zoom entre telas da loja), volta ao tamanho normal */
    if (window.visualViewport && window.visualViewport.scale < 0.98) { const mv = document.querySelector('meta[name=viewport]'); if (mv) { const c = mv.content; mv.content = c + ',minimum-scale=1,maximum-scale=1'; setTimeout(() => { mv.content = c; }, 400); } } }
  main.addEventListener('click', () => { const img = $('img', main); if (!img) return; const cur = media.filter((m) => m.t === 'img').findIndex((m) => img.src.endsWith(m.url) || m.url === img.getAttribute('src')); lightbox(Math.max(0, cur)); });
  $('#sizes') && $('#sizes').addEventListener('click', (ev) => { const b = ev.target.closest('.size'); if (!b || b.disabled) return; $$('#sizes .size').forEach((x) => x.classList.toggle('on', x === b)); sel.size = b.dataset.size; $('#size-sel').textContent = '• ' + sel.size; $('#size-err').hidden = true;
    const big = /^[3-9]XG$/i.test(sel.size) ? BIG : 0; const pe = $('.pbox .price'), px = $('.pbox .pix b');   // preço exibido acompanha o acréscimo do tamanho
    if (pe) pe.textContent = brl(pr.final + big); if (px) px.textContent = brl(Math.round((pr.final + big) * (1 - pr.pixPct / 100))); });
  $('[data-guide]') && $('[data-guide]').addEventListener('click', () => openGuide(p.sizeGuide ? p.sizeGuide.name : 'Torcedor'));
  $$('[data-q]').forEach((b) => b.addEventListener('click', () => { sel.qty = Math.max(1, Math.min(20, sel.qty + +b.dataset.q)); $('#qty').textContent = sel.qty; }));
  const custom = () => {
    const c = { name: '', number: '', patch: '', sponsor: '' };
    if (sel.custom) { c.name = ($('#c-name').value || '').trim().toUpperCase(); c.number = ($('#c-num').value || '').replace(/\D/g, ''); }
    if ($('#patch-on') && $('#patch-on').checked) c.patch = ($('#patch-t').value || '').trim() || 'A definir';
    if ($('#spons-on') && $('#spons-on').checked) c.sponsor = ($('#spons-t').value || '').trim() || 'A definir';
    return c.name || c.number || c.patch || c.sponsor ? c : null;
  };
  const updateTotal = () => {
    const t = $('#custom-total'); if (!t || !p.customization) return;
    const add = (sel.custom ? p.customization.priceCents : 0) + ($('#patch-on') && $('#patch-on').checked ? p.customization.patchCents * Math.min(6, Math.max(1, ($('#patch-t').value || '').split(/[,;/+]/).map((x) => x.trim()).filter(Boolean).length)) : 0) + ($('#spons-on') && $('#spons-on').checked ? p.customization.sponsorCents : 0);
    t.hidden = !add; if (add) t.innerHTML = `Com opcionais: <b>${brl(pr.final + add)}</b> por unidade`;
  };
  $('#patch-on') && $('#patch-on').addEventListener('change', (ev) => { $('#patch-f').hidden = !ev.target.checked; updateTotal(); });
  $('#patch-t') && $('#patch-t').addEventListener('input', updateTotal);
  $('#spons-on') && $('#spons-on').addEventListener('change', (ev) => { $('#spons-f').hidden = !ev.target.checked; updateTotal(); });
  $('#cust-on') && $('#cust-on').addEventListener('change', (ev) => { sel.custom = ev.target.checked; $('#cust-fields').hidden = $('#cust-note').hidden = !sel.custom; updateTotal(); });
  $('#c-num') && $('#c-num').addEventListener('input', (ev) => { ev.target.value = ev.target.value.replace(/\D/g, '').slice(0, 2); });
  function addItem() {
    if (p.variants.length && !sel.size) { $('#size-err').hidden = false; $('#sizes').scrollIntoView({ behavior: 'smooth', block: 'center' }); return false; }
    const c = custom();
    if (sel.custom && !(c && (c.name || c.number))) { toast('Informe nome e/ou número da personalização.', { err: true }); return false; }
    addToCart({ productId: p.id, size: sel.size, qty: sel.qty, custom: c, m: { name: p.name, image: p.images[0].url, slug: p.slug } });
    return true;
  }
  const flash = (b) => { const t = b.textContent; b.classList.add('ok'); b.textContent = '✓ ADICIONADO'; setTimeout(() => { b.classList.remove('ok'); b.textContent = t; }, 1500); };
  const onAdd = (ev) => { if (addItem()) { flash(ev.currentTarget); openCartDrawer(); } };
  $('#add').addEventListener('click', onAdd); $('#add-m').addEventListener('click', onAdd);
  $('#buy-wa') && $('#buy-wa').addEventListener('click', () => {
    if (p.variants.length && !sel.size) { $('#size-err').hidden = false; $('#sizes').scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
    const s = state.config.settings, num = String(s.whatsapp || '5511917765409').replace(/\D/g, ''); const c = custom();
    const msg = ['Olá! Quero comprar:', p.name, sel.size ? 'Tamanho: ' + sel.size : '', 'Quantidade: ' + sel.qty, c && (c.name || c.number) ? 'Personalização: ' + (c.name || '') + ' ' + (c.number || '') : '', c && c.patch ? 'Patch: ' + c.patch : '', c && c.sponsor ? 'Patrocinador: ' + c.sponsor : '', location.origin + '/produto/' + p.slug].filter(Boolean).join('\n');
    track('whatsapp_buy'); window.open('https://wa.me/' + (num.startsWith('55') ? num : '55' + num) + '?text=' + encodeURIComponent(msg), '_blank', 'noopener');
  });
  $('#buy-now').addEventListener('click', () => { if (addItem()) go('/checkout'); });
  $('[data-share]').addEventListener('click', async () => { try { if (navigator.share) await navigator.share({ title: p.name, url: location.href }); else { await navigator.clipboard.writeText(location.href); toast('Link copiado!'); } } catch { /* cancelado */ } });
  $('#cep').addEventListener('input', (ev) => { ev.target.value = maskCEP(ev.target.value); });
  const calc = async () => {
    const cep = $('#cep').value.replace(/\D/g, ''); const out = $('#ship-res');
    if (cep.length !== 8) { out.innerHTML = '<span style="color:var(--bad)">Informe um CEP válido.</span>'; return; }
    out.textContent = 'Calculando...';
    try {
      const r = await api('/cart/price', { method: 'POST', body: { items: [{ productId: p.id, size: sel.size || (p.variants[0] && p.variants[0].size), qty: sel.qty }], cep } });
      out.innerHTML = r.groups.map((g) => g.options.map((o) => `<div><span>${e(o.carrier)} <small style="color:var(--mut)">• ${o.daysMin === o.daysMax ? o.daysMax : o.daysMin + '–' + o.daysMax} ${o.unit || 'dias úteis'}</small></span><b>${o.price ? brl(o.price) : 'GRÁTIS'}</b></div>`).join('')).join('');
    } catch (err) { out.innerHTML = `<span style="color:var(--bad)">${e(err.message)}</span>`; }
  };
  $('#calc').addEventListener('click', calc);
  $('#cep').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') calc(); });
  const rf = $('#rev-form');
  if (rf) rf.addEventListener('submit', async (ev) => { ev.preventDefault(); const d = Object.fromEntries(new FormData(rf)); try { const r = await api(`/products/${p.id}/reviews`, { method: 'POST', body: d }); toast(r.message); rf.reset(); } catch (err) { toast(err.message, { err: true }); } });
}
