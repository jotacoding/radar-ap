/* Radar Águas Claras — site.
   Lê data/listings.json (gerado pelo radar a cada 15 min), mostra os anúncios
   e, com um token do GitHub guardado só neste aparelho, edita os critérios e os
   números de WhatsApp direto no repositório. */
(() => {
'use strict';

// ------------------------------------------------------------------ utilidades
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const brl = v => v == null || isNaN(v) ? '—' : 'R$ ' + Math.round(v).toLocaleString('pt-BR');
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const ago = iso => {
  if (!iso) return '';
  const m = Math.round((Date.now() - new Date(iso)) / 60000);
  if (m < 1) return 'agora mesmo';
  if (m < 60) return `há ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.round(h / 24);
  return `há ${plural(d, 'dia', 'dias')}`;
};
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* modo privado */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* */ } },
};

// Ícones (traço simples, 24x24)
const ICONS = {
  gear: '<path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  sliders: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
  bed: '<path d="M3 18V8M3 14h18v4M21 14v-2a3 3 0 0 0-3-3h-7v5"/><circle cx="7" cy="11" r="2"/>',
  area: '<path d="M4 4h16v16H4z"/><path d="M4 9h5V4M15 20v-5h5"/>',
  car: '<path d="M5 16h14M6 16l1.5-5h9L18 16M5 16v3M19 16v3"/><circle cx="8" cy="16" r="1"/><circle cx="16" cy="16" r="1"/>',
  pin: '<path d="M12 21s-7-6.1-7-11.5a7 7 0 0 1 14 0C19 14.9 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.5"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z"/>',
  hide: '<path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.4 5.2A9.7 9.7 0 0 1 12 5c5 0 9 5 9 7a11 11 0 0 1-2.4 3.2M6.2 6.2C4.1 7.6 3 9.6 3 12c0 2 4 7 9 7 1.6 0 3-.4 4.3-1"/>',
  show: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  alert: '<path d="M12 9v4M12 17h0"/><path d="M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  send: '<path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7Z"/>',
  refresh: '<path d="M21 12a9 9 0 0 1-15.5 6.2L3 16M3 12a9 9 0 0 1 15.5-6.2L21 8M21 3v5h-5M3 21v-5h5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
};
const icon = (name, extra = '') => `<span data-icon="${name}" ${extra}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg></span>`;
const hydrateIcons = (root = document) => $$('[data-icon]:empty', root).forEach(el => { el.outerHTML = icon(el.dataset.icon); });

// ------------------------------------------------------------------ estado
const SOURCE_NAMES = { dfimoveis: 'DF Imóveis', olx: 'OLX', quintoandar: 'QuintoAndar', zap: 'ZAP Imóveis', chavesnamao: 'Chaves na Mão', vivareal: 'Viva Real', imovelweb: 'Imóvelweb' };

// Datas sempre no horário de Brasília
const TZ = 'America/Sao_Paulo';
const dayKey = d => d.toLocaleDateString('pt-BR', { timeZone: TZ });
function whenLabel(iso, approx) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d)) return '';
  const now = new Date();
  const yest = new Date(now.getTime() - 864e5);
  const time = d.toLocaleTimeString('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
  const date = d.toLocaleDateString('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit' });
  if (approx) {
    if (dayKey(d) === dayKey(now)) return 'hoje';
    if (dayKey(d) === dayKey(yest)) return 'ontem';
    return `em ${date}`;
  }
  if (dayKey(d) === dayKey(now)) return `hoje às ${time}`;
  if (dayKey(d) === dayKey(yest)) return `ontem às ${time}`;
  return `em ${date} às ${time}`;
}
function publishedLine(it) {
  if (it.published_at) return { text: `Publicado ${whenLabel(it.published_at, it.published_approx)}`, known: true };
  return { text: `Sem data no anúncio. No radar desde ${whenLabel(it.first_seen).replace(/^em /, '')}`, known: false };
}
const SECTORS = ['Norte', 'Sul', 'Areal', 'Arniqueira', 'ADE', 'Sem setor'];
const DEFAULT_FILTERS = {
  maxTotal: null, minBeds: 0, minParking: 0, minArea: 0, status: 'all',
  sectors: [], sources: [], furnished: false, pets: false, photos: false,
  onlyNew: false, onlyFav: false, showHidden: false, q: '',
};
const prefs = Object.assign({ sort: 'recent', theme: 'auto' }, store.get('radar:prefs', {}));
prefs.filters = Object.assign({}, DEFAULT_FILTERS, prefs.filters || {});
const fav = new Set(store.get('radar:fav', []));
const hidden = new Set(store.get('radar:hidden', []));
const prevVisit = store.get('radar:lastVisit', null);
let DATA = { listings: [], sources: {}, config: { ideal: 2570, limite: 2600 } };
let byId = new Map();

const savePrefs = () => store.set('radar:prefs', prefs);
const isNew = it => prevVisit ? (it.first_seen || '') > prevVisit : (Date.now() - new Date(it.first_seen)) < 864e5;

function sectorOf(it) {
  const t = norm(`${it.neighborhood} ${it.address}`);
  if (/areal/.test(t)) return 'Areal';
  if (/arniqueira/.test(t)) return 'Arniqueira';
  if (/desenvolvimento econ|\bade\b/.test(t)) return 'ADE';
  if (/\bsul\b/.test(t)) return 'Sul';
  if (/\bnorte\b/.test(t)) return 'Norte';
  return 'Sem setor';
}
function textOf(it) { return norm(`${it.title} ${it.features} ${it.description} ${it.address} ${it.neighborhood}`); }
function enrich(it) {
  it._sector = sectorOf(it);
  const t = textOf(it);
  it._text = t;
  it._furnished = /mobiliad/.test(t);
  it._pets = /\bpets?\b|animais|aceita animal/.test(t);
  it._sqm = it.area && it.total ? it.total / it.area : null;
  it.images = (it.images || []).filter(Boolean);
  return it;
}
function placeOf(it) {
  const raw = (it.neighborhood || it.address || '').replace(/\s+/g, ' ').trim();
  // DF Imóveis vem em CAIXA ALTA: "Rua 33, SUL, AGUAS CLARAS" → "Rua 33, Sul, Águas Claras"
  return raw.split(',').map(p => p.trim()).filter(Boolean).map(p => p === p.toUpperCase()
    ? p.toLowerCase().replace(/(^|\s)\S/g, c => c.toUpperCase()).replace('Aguas Claras', 'Águas Claras')
    : p).join(', ');
}
function niceTitle(it) {
  const t = (it.title || '').replace(/\s+/g, ' ').trim();
  const letters = t.replace(/[^A-Za-zÀ-ú]/g, '');
  const upper = letters && letters === letters.toUpperCase();
  return upper ? t.charAt(0) + t.slice(1).toLowerCase() : t;
}

// ------------------------------------------------------------------ filtros
function applyFilters() {
  const f = prefs.filters;
  const q = norm(f.q).trim();
  let list = DATA.listings.filter(it => {
    if (!f.showHidden && hidden.has(it.id)) return false;
    if (f.onlyFav && !fav.has(it.id)) return false;
    if (f.onlyNew && !isNew(it)) return false;
    if (f.maxTotal && it.total > f.maxTotal) return false;
    if (f.minBeds && (it.bedrooms ?? 0) < f.minBeds) return false;
    if (f.minParking && (it.parking ?? 0) < f.minParking) return false;
    if (f.minArea && (it.area ?? 0) < f.minArea) return false;
    if (f.status !== 'all' && it.tier !== f.status) return false;
    if (f.sectors.length && !f.sectors.includes(it._sector)) return false;
    if (f.sources.length && !f.sources.includes(it.source)) return false;
    if (f.furnished && !it._furnished) return false;
    if (f.pets && !it._pets) return false;
    if (f.photos && !it.images.length) return false;
    if (q && !q.split(/\s+/).every(w => it._text.includes(w))) return false;
    return true;
  });
  const sorters = {
    recent: (a, b) => (b.first_seen || '').localeCompare(a.first_seen || ''),
    // com data primeiro (mais nova no topo); sem data depois, pela chegada no radar
    published: (a, b) => (!!b.published_at - !!a.published_at)
      || (b.published_at || b.first_seen || '').localeCompare(a.published_at || a.first_seen || ''),
    cheap: (a, b) => (a.total ?? 1e9) - (b.total ?? 1e9),
    sqm: (a, b) => (a._sqm ?? 1e9) - (b._sqm ?? 1e9),
    area: (a, b) => (b.area || 0) - (a.area || 0),
  };
  return list.sort(sorters[prefs.sort] || sorters.recent);
}
function activeFilterCount() {
  const f = prefs.filters; let n = 0;
  if (f.maxTotal && f.maxTotal < (DATA.config.limite || 2600)) n++;
  if (f.minBeds) n++; if (f.minParking) n++; if (f.minArea) n++;
  if (f.status !== 'all') n++; if (f.sectors.length) n++; if (f.sources.length) n++;
  if (f.furnished) n++; if (f.pets) n++; if (f.photos) n++;
  if (f.onlyNew) n++; if (f.onlyFav) n++; if (f.showHidden) n++;
  return n;
}

function syncFilterControls() {
  const f = prefs.filters;
  const lim = DATA.config.limite || 2600;
  const fMax = $('#fMax');
  fMax.max = String(lim);
  fMax.value = String(f.maxTotal || lim);
  $('#fMaxOut').textContent = 'até ' + brl(f.maxTotal || lim);
  $('#fArea').value = String(f.minArea || 0);
  $('#fAreaOut').textContent = f.minArea ? `${f.minArea} m² ou mais` : 'qualquer';
  $$('.segmented').forEach(seg => {
    const cur = String(f[seg.dataset.filter]);
    $$('button', seg).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === cur)));
  });
  $$('input[type="checkbox"][data-filter]').forEach(cb => { cb.checked = !!f[cb.dataset.filter]; });

  const counts = {}; DATA.listings.forEach(it => { counts[it._sector] = (counts[it._sector] || 0) + 1; });
  $('#fSectors').innerHTML = SECTORS.filter(s => counts[s]).map(s =>
    `<button type="button" class="chip" data-sector="${esc(s)}" aria-pressed="${f.sectors.includes(s)}">${esc(s)} <small>${counts[s]}</small></button>`).join('');
  const srcCounts = {}; DATA.listings.forEach(it => { srcCounts[it.source] = (srcCounts[it.source] || 0) + 1; });
  $('#fSources').innerHTML = Object.keys(srcCounts).map(s =>
    `<button type="button" class="chip" data-src="${esc(s)}" aria-pressed="${f.sources.includes(s)}">${esc(SOURCE_NAMES[s] || s)} <small>${srcCounts[s]}</small></button>`).join('');

  $('#q').value = f.q;
  $('#sort').value = prefs.sort;
  const n = activeFilterCount();
  const badge = $('#filterCount');
  badge.hidden = !n; badge.textContent = n;
}

// ------------------------------------------------------------------ cards
// Fotos: primeiro a cópia guardada pelo radar no próprio site; se faltar, a original.
function photoList(it, all) {
  const remote = it.images || [];
  const local = it.images_local || [];
  const list = local.length ? local.map((src, i) => ({ src, fallback: remote[i] || '' })) : remote.map(src => ({ src, fallback: '' }));
  if (all && local.length) remote.slice(local.length).forEach(src => list.push({ src, fallback: '' }));
  return all ? list : list.slice(0, 8);
}
const EMPTY_PHOTO = '<div class="empty-photo">Fotos disponíveis no anúncio original</div>';

function mediaHTML(it, { all = false, eager = false } = {}) {
  const imgs = photoList(it, all);
  if (!imgs.length) return `<div class="media">${EMPTY_PHOTO}</div>`;
  const pics = imgs.map((p, i) => `<img src="${esc(p.src)}" ${p.fallback ? `data-fallback="${esc(p.fallback)}"` : ''} alt="" ${eager && i === 0 ? '' : 'loading="lazy"'} decoding="async" referrerpolicy="no-referrer" draggable="false">`).join('');
  const dots = imgs.length > 1 && imgs.length <= 8 ? `<div class="dots">${imgs.map((_, i) => `<i class="${i ? '' : 'on'}"></i>`).join('')}</div>` : '';
  const counter = imgs.length > 8 ? `<span class="counter">1/${imgs.length}</span>` : '';
  const nav = imgs.length > 1
    ? `<button class="nav prev" type="button" data-nav="-1" aria-label="Foto anterior" disabled>${icon('left')}</button><button class="nav next" type="button" data-nav="1" aria-label="Próxima foto">${icon('right')}</button>`
    : '';
  return `<div class="media"><div class="track" tabindex="-1">${pics}</div>${nav}${dots}${counter}</div>`;
}

function rulerHTML(it) {
  const { ideal = 2570, limite = 2600 } = DATA.config;
  if (!it.rent) return `<div class="ruler"><div class="ruler-legend"><span class="over">O alerta não trouxe o preço. Confira no anúncio.</span></div></div>`;
  const scale = Math.max(limite * 1.06, (it.total || it.rent) * 1.02);
  const pct = v => `${Math.max(0, Math.min(100, (v / scale) * 100)).toFixed(2)}%`;
  const condoKnown = it.condo != null && it.condo > 0;
  const condoLabel = it.condo_includes_iptu ? 'cond. + IPTU' : 'condomínio';
  const segs = condoKnown
    ? `<span class="seg-rent" style="width:${pct(it.rent)}"></span><span class="seg-condo" style="width:${pct(it.condo)}"></span>`
    : `<span class="seg-rent" style="width:${pct(it.rent)}"></span><span class="seg-unknown" style="width:${pct(Math.max(0, ideal - it.rent))}"></span>`;
  const fillW = condoKnown ? pct(it.rent + it.condo) : pct(Math.max(it.rent, ideal));
  let right;
  if (!condoKnown) right = `<span class="over">Condomínio não informado</span>`;
  else if (it.total <= ideal) right = `Sobram <b>${brl(ideal - it.total)}</b> do ideal`;
  else right = `<span class="over"><b>${brl(it.total - ideal)}</b> acima do ideal</span>`;
  return `<div class="ruler" aria-label="Aluguel ${brl(it.rent)}, ${condoLabel} ${condoKnown ? brl(it.condo) : 'não informado'}, total ${brl(it.total)}; ideal ${brl(ideal)}, limite ${brl(limite)}">
    <div class="ruler-bar"><div class="ruler-fill" style="width:${fillW}">${segs}</div>
      <i class="tick" style="left:${pct(ideal)}" title="Ideal ${brl(ideal)}"></i><i class="tick limit" style="left:${pct(limite)}" title="Limite ${brl(limite)}"></i></div>
    <div class="ruler-legend"><span class="legend-keys"><span>${brl(it.rent)}</span>${condoKnown ? `<span class="k-condo">${brl(it.condo)}</span>` : ''}</span><span>${right}</span></div>
  </div>`;
}

function factsHTML(it) {
  const parts = [];
  if (it.bedrooms != null) parts.push(`<span>${icon('bed')}${it.bedrooms === 0 ? 'Studio' : plural(it.bedrooms, 'quarto', 'quartos')}</span>`);
  if (it.area) parts.push(`<span>${icon('area')}${it.area} m²</span>`);
  if (it.parking != null) parts.push(`<span>${icon('car')}${it.parking === 0 ? 'Sem vaga' : plural(it.parking, 'vaga', 'vagas')}</span>`);
  return parts.length ? `<div class="facts">${parts.join('')}</div>` : '';
}

function pubHTML(it) {
  const p = publishedLine(it);
  return `<div class="pubdate ${p.known ? '' : 'unknown'}">${icon('calendar')}<span>${esc(p.text)}</span></div>`;
}

function cardHTML(it) {
  const n = isNew(it);
  const isFav = fav.has(it.id);
  const isHid = hidden.has(it.id);
  const firstNote = (it.notes || []).find(x => it.tier === 'atencao') || '';
  return `<article class="card ${isHid ? 'is-hidden' : ''}" data-id="${esc(it.id)}">
    ${mediaHTML(it)}
    <div class="media-top">
      ${n ? '<span class="tag new">Novo</span>' : ''}
      <span class="tag">${esc(it.source_name || SOURCE_NAMES[it.source] || it.source)}</span>
      <button class="fav" type="button" data-act="fav" aria-pressed="${isFav}" aria-label="${isFav ? 'Remover dos favoritos' : 'Favoritar'}">${icon('star')}</button>
    </div>
    <div class="card-body">
      <div class="price-row"><span class="price">${brl(it.total)}</span><span class="per">por mês</span>
        <span class="status ${esc(it.tier)}">${it.tier === 'ok' ? 'No ideal' : 'Atenção'}</span></div>
      ${pubHTML(it)}
      ${rulerHTML(it)}
      ${factsHTML(it)}
      <div class="place">${icon('pin')}<span>${esc(placeOf(it) || 'Águas Claras')}</span></div>
      <p class="title">${esc(niceTitle(it))}</p>
      ${firstNote ? `<div class="note">${icon('alert')}<span>${esc(firstNote)}</span></div>` : ''}
    </div>
    <div class="card-actions">
      <button class="btn btn-quiet" type="button" data-act="detail">Detalhes</button>
      <a class="btn btn-primary" href="${esc(it.url)}" target="_blank" rel="noopener">Abrir no ${esc(it.source_name || SOURCE_NAMES[it.source] || 'site')}</a>
      <button class="icon-btn" type="button" data-act="hide" aria-label="${isHid ? 'Trazer de volta' : 'Descartar'}" title="${isHid ? 'Trazer de volta' : 'Descartar'}">${icon(isHid ? 'show' : 'hide')}</button>
    </div>
  </article>`;
}

// carrossel: atualiza pontos/setas conforme a rolagem
function wireCarousels(root) {
  $$('.media', root).forEach(media => {
    const track = $('.track', media);
    if (!track || media.dataset.wired) return;
    media.dataset.wired = '1';
    const imgs = $$('img', track);
    const dots = $$('.dots i', media);
    const counter = $('.counter', media);
    const prev = $('.nav.prev', media), next = $('.nav.next', media);
    let raf = 0;
    const update = () => {
      raf = 0;
      const i = Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
      dots.forEach((d, k) => d.classList.toggle('on', k === i));
      if (counter) counter.textContent = `${i + 1}/${imgs.length}`;
      if (prev) prev.disabled = i <= 0;
      if (next) next.disabled = i >= imgs.length - 1;
      media.dispatchEvent(new CustomEvent('slide', { detail: i, bubbles: true }));
    };
    track.addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(update); }, { passive: true });
    // setas do teclado quando a foto está em foco
    track.addEventListener('keydown', e => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); go(media, e.key === 'ArrowRight' ? 1 : -1); }
    });
  });
}
// Foto que não carrega: tenta a original; se ainda falhar, some do carrossel (nunca mostra o "?")
function onImgError(img) {
  const fb = img.dataset.fallback;
  if (fb && img.getAttribute('src') !== fb) { img.removeAttribute('data-fallback'); img.src = fb; return; }
  const media = img.closest('.media');
  if (!media) { img.remove(); return; }
  const track = $('.track', media);
  const idx = $$('img', track).indexOf(img);
  img.remove();
  const dots = $$('.dots i', media);
  if (dots[idx]) dots[idx].remove();
  const left = $$('img', track);
  if (!left.length) {
    media.innerHTML = EMPTY_PHOTO;
    return;
  }
  if (left.length < 2) $$('.nav, .dots', media).forEach(el => el.remove());
  const counter = $('.counter', media);
  if (counter) counter.textContent = `1/${left.length}`;
  track.dispatchEvent(new Event('scroll'));
}
document.addEventListener('error', e => { if (e.target && e.target.tagName === 'IMG' && e.target.closest('.media, .thumbs')) { if (e.target.closest('.thumbs')) e.target.closest('button')?.remove(); else onImgError(e.target); } }, true);

function go(media, dir) {
  const track = $('.track', media);
  if (!track) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  track.scrollBy({ left: dir * track.clientWidth, behavior: reduce ? 'auto' : 'smooth' });
}
function goTo(media, i) {
  const track = $('.track', media);
  if (track) track.scrollTo({ left: i * track.clientWidth, behavior: 'auto' });
}

function render() {
  const list = applyFilters();
  const grid = $('#grid');
  hidePeek();
  if (!list.length) {
    grid.innerHTML = DATA.listings.length
      ? `<div class="empty"><h3>Nenhum apartamento com esses filtros</h3><p>Afrouxe algum filtro ou limpe tudo para ver os ${DATA.listings.length} anúncios do radar.</p><button class="btn btn-primary" type="button" data-act="clear">Limpar filtros</button></div>`
      : `<div class="empty"><h3>Ainda não há anúncios</h3><p>O radar procura a cada 15 minutos. Assim que encontrar algo dentro do orçamento, aparece aqui e no seu WhatsApp.</p></div>`;
  } else {
    grid.innerHTML = list.map(cardHTML).join('');
    wireCarousels(grid);
  }
  const total = DATA.listings.length;
  const shown = list.length;
  $('#resultLine').textContent = shown === total
    ? `Mostrando todos os ${plural(total, 'apartamento', 'apartamentos')}.`
    : `Mostrando ${shown} de ${plural(total, 'apartamento', 'apartamentos')}.`;
  $('#applyFilters').textContent = shown ? `Ver ${plural(shown, 'apartamento', 'apartamentos')}` : 'Nenhum resultado';
  syncFilterControls();
}

function renderHeader() {
  const total = DATA.listings.length;
  const nNew = DATA.listings.filter(isNew).length;
  const ok = DATA.listings.filter(x => x.tier === 'ok').length;
  const { ideal = 2570, limite = 2600 } = DATA.config;
  let lede = total
    ? `<strong>${plural(total, 'apartamento', 'apartamentos')}</strong> no radar, ${ok} dentro do ideal de ${brl(ideal)} com condomínio.`
    : `Procurando apartamentos com aluguel e condomínio até ${brl(limite)}.`;
  if (nNew) lede += ` <span class="new-mark">${plural(nNew, 'novo', 'novos')}</span> desde a sua última visita.`;
  $('#lede').innerHTML = lede;
  const src = Object.values(DATA.sources || {});
  const upd = DATA.updated_at ? `Atualizado ${ago(DATA.updated_at)}` : '';
  $('#sources').innerHTML = (upd ? `<span>${esc(upd)}</span>` : '') + src.map(s =>
    `<span class="${s.status === 'ok' ? '' : 'down'}">${esc(s.name)}${s.status === 'ok' ? '' : ' sem resposta'}</span>`).join('');
}

function drawSkyline() {
  // silhueta das torres de Águas Claras (determinística)
  const svg = $('#skyline');
  const w = 1440, h = 64; let x = 0, seed = 7, out = '';
  const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  while (x < w) {
    const bw = 14 + Math.round(rnd() * 26);
    const bh = 14 + Math.round(rnd() ** 1.6 * 48);
    out += `<rect x="${x}" y="${h - bh}" width="${bw}" height="${bh}" rx="2"/>`;
    x += bw + 3 + Math.round(rnd() * 6);
  }
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  svg.innerHTML = `<g fill="currentColor">${out}</g>`;
}

// ------------------------------------------------------------------ painel de hover
let peekTimer = 0, peekFor = null;
function peekHTML(it) {
  const condoKnown = it.condo != null && it.condo > 0;
  const rows = [
    ['Aluguel', brl(it.rent)],
    [it.condo_includes_iptu ? 'Condomínio + IPTU' : 'Condomínio', condoKnown ? brl(it.condo) : 'não informado'],
  ];
  const feats = String(it.features || '').split(/[·,]/).map(s => s.trim()).filter(Boolean);
  const uniq = [...new Set(feats)].slice(0, 10);
  const desc = (it.description || '').replace(/\s+/g, ' ').trim();
  return `<h3>${esc(niceTitle(it))}</h3>
    ${pubHTML(it)}
    <table class="costs" style="margin-top:10px"><tbody>
      ${rows.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('')}
      ${it.iptu && !it.condo_includes_iptu ? `<tr class="muted"><td>IPTU (fora da conta)</td><td>${brl(it.iptu)}</td></tr>` : ''}
      <tr class="total"><td>Total por mês</td><td>${brl(it.total)}</td></tr>
    </tbody></table>
    ${(it.notes || []).map(n => `<div class="note" style="margin-bottom:8px">${icon('alert')}<span>${esc(n)}</span></div>`).join('')}
    ${it._sqm ? `<p>${brl(it._sqm)} por m², setor ${esc(it._sector)}.</p>` : ''}
    ${uniq.length ? `<div class="feat-tags">${uniq.map(f => `<span>${esc(f)}</span>`).join('')}</div>` : ''}
    ${desc ? `<p>${esc(desc.slice(0, 260))}${desc.length > 260 ? '…' : ''}</p>` : ''}`;
}
function showPeek(card) {
  const it = byId.get(card.dataset.id);
  const peek = $('#peek');
  if (!it || getComputedStyle(peek).display === 'none') return;
  peek.innerHTML = peekHTML(it);
  const r = card.getBoundingClientRect();
  const pw = peek.offsetWidth || 340;
  const gap = 14;
  let left = r.right + gap;
  if (left + pw > innerWidth - 12) left = r.left - pw - gap;
  if (left < 12) { hidePeek(); return; } // sem espaço lateral
  peek.style.left = `${left}px`;
  const ph = peek.offsetHeight;
  peek.style.top = `${Math.max(12, Math.min(r.top, innerHeight - ph - 12))}px`;
  peek.classList.add('show');
  peekFor = card;
}
function hidePeek() { clearTimeout(peekTimer); peekFor = null; $('#peek')?.classList.remove('show'); }

// ------------------------------------------------------------------ detalhes
function openDetail(id, startAt = 0) {
  const it = byId.get(id);
  if (!it) return;
  const dlg = $('#detail');
  const feats = [...new Set(String(it.features || '').split(/[·,]/).map(s => s.trim()).filter(Boolean))];
  const condoKnown = it.condo != null && it.condo > 0;
  dlg.innerHTML = `
    <div style="position:relative">${mediaHTML(it, { all: true, eager: true })}
      <button class="icon-btn close-float" data-close type="button" aria-label="Fechar">${icon('x')}</button></div>
    ${photoList(it, true).length > 1 ? `<div class="thumbs">${photoList(it, true).map((p, i) => `<button type="button" data-thumb="${i}" aria-label="Ver foto ${i + 1}"><img src="${esc(p.src)}" alt="" loading="lazy" referrerpolicy="no-referrer"></button>`).join('')}</div>` : ''}
    <div class="detail-grid">
      <div style="display:grid;gap:14px;align-content:start">
        <h3>${esc(niceTitle(it))}</h3>
        ${factsHTML(it)}
        <div class="place">${icon('pin')}<span>${esc(placeOf(it) || 'Águas Claras')}</span></div>
        ${it.description ? `<div class="desc">${esc(it.description)}</div>` : '<p class="hint">O anúncio não trouxe descrição. Veja o texto completo no site de origem.</p>'}
        ${feats.length ? `<div class="feat-tags">${feats.map(f => `<span>${esc(f)}</span>`).join('')}</div>` : ''}
      </div>
      <div class="side">
        <div class="price-row"><span class="price">${brl(it.total)}</span><span class="per">por mês</span>
          <span class="status ${esc(it.tier)}">${it.tier === 'ok' ? 'No ideal' : 'Atenção'}</span></div>
        ${rulerHTML(it)}
        <table class="costs"><tbody>
          <tr><td>Aluguel</td><td>${brl(it.rent)}</td></tr>
          <tr><td>${it.condo_includes_iptu ? 'Condomínio + IPTU' : 'Condomínio'}</td><td>${condoKnown ? brl(it.condo) : 'não informado'}</td></tr>
          ${it.iptu && !it.condo_includes_iptu ? `<tr class="muted"><td>IPTU (fora da conta)</td><td>${brl(it.iptu)}</td></tr>` : ''}
          <tr class="total"><td>Total por mês</td><td>${brl(it.total)}</td></tr>
        </tbody></table>
        ${(it.notes || []).map(n => `<div class="note">${icon('alert')}<span>${esc(n)}</span></div>`).join('')}
        <a class="btn btn-primary" href="${esc(it.url)}" target="_blank" rel="noopener">${icon('ext')}Abrir no ${esc(it.source_name || SOURCE_NAMES[it.source] || 'site')}</a>
        <div class="row">
          <button class="btn btn-quiet" style="flex:1" type="button" data-dact="fav">${icon('star')}${fav.has(it.id) ? 'Favorito' : 'Favoritar'}</button>
          <button class="btn btn-quiet" style="flex:1" type="button" data-dact="hide">${icon(hidden.has(it.id) ? 'show' : 'hide')}${hidden.has(it.id) ? 'Trazer de volta' : 'Descartar'}</button>
        </div>
        ${pubHTML(it)}
        <span class="found">O radar encontrou este anúncio ${esc(whenLabel(it.first_seen))}.</span>
      </div>
    </div>`;
  dlg.dataset.id = id;
  wireCarousels(dlg);
  if (!dlg.open) dlg.showModal();
  const media = $('.media', dlg);
  requestAnimationFrame(() => goTo(media, startAt));
  media?.addEventListener('slide', e => {
    $$('.thumbs button', dlg).forEach((b, i) => b.classList.toggle('on', i === e.detail));
    $(`.thumbs button[data-thumb="${e.detail}"]`, dlg)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });
  $('.thumbs button', dlg)?.classList.add('on');
}

// ------------------------------------------------------------------ ações
function toggleFav(id) {
  fav.has(id) ? fav.delete(id) : fav.add(id);
  store.set('radar:fav', [...fav]);
}
function toggleHidden(id) {
  const was = hidden.has(id);
  was ? hidden.delete(id) : hidden.add(id);
  store.set('radar:hidden', [...hidden]);
  toast(was ? 'Anúncio trazido de volta' : 'Anúncio descartado. Para ver de novo, ligue "Incluir descartados" nos filtros.');
}

let toastTimer = 0;
function toast(msg, isError = false) {
  const t = $('#toast');
  t.textContent = msg; t.classList.toggle('error', isError); t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, isError ? 6500 : 3600);
}

function openSheet() { $('#filters').classList.add('open'); $('#scrim').hidden = false; document.body.style.overflow = 'hidden'; }
function closeSheet() { $('#filters').classList.remove('open'); $('#scrim').hidden = true; document.body.style.overflow = ''; }

function bindUI() {
  const grid = $('#grid');
  grid.addEventListener('click', e => {
    const card = e.target.closest('.card');
    const nav = e.target.closest('[data-nav]');
    if (nav) { e.stopPropagation(); go(nav.closest('.media'), Number(nav.dataset.nav)); return; }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'clear') { prefs.filters = { ...DEFAULT_FILTERS }; savePrefs(); render(); return; }
    if (!card) return;
    const id = card.dataset.id;
    if (act === 'fav') { toggleFav(id); const b = e.target.closest('.fav'); b.setAttribute('aria-pressed', String(fav.has(id))); b.setAttribute('aria-label', fav.has(id) ? 'Remover dos favoritos' : 'Favoritar'); if (prefs.filters.onlyFav) render(); return; }
    if (act === 'hide') { toggleHidden(id); render(); return; }
    if (act === 'detail') { hidePeek(); openDetail(id); return; }
    // clique na foto abre os detalhes na foto atual
    if (e.target.closest('.track')) {
      const track = e.target.closest('.track');
      hidePeek(); openDetail(id, Math.round(track.scrollLeft / Math.max(1, track.clientWidth)));
    }
  });

  // hover (só com mouse)
  const fine = matchMedia('(hover: hover) and (pointer: fine)');
  grid.addEventListener('pointerover', e => {
    if (!fine.matches || e.pointerType !== 'mouse') return;
    const card = e.target.closest('.card');
    if (!card || card === peekFor) return;
    clearTimeout(peekTimer);
    $('#peek').classList.remove('show');
    peekTimer = setTimeout(() => showPeek(card), 380);
  });
  grid.addEventListener('pointerout', e => {
    const card = e.target.closest('.card');
    if (card && !card.contains(e.relatedTarget)) hidePeek();
  });
  addEventListener('scroll', hidePeek, { passive: true });

  // filtros
  const filters = $('#filters');
  filters.addEventListener('click', e => {
    const seg = e.target.closest('.segmented button');
    if (seg) {
      const key = seg.parentElement.dataset.filter;
      prefs.filters[key] = key === 'status' ? seg.dataset.v : Number(seg.dataset.v);
      savePrefs(); render(); return;
    }
    const sec = e.target.closest('[data-sector]');
    if (sec) { const s = sec.dataset.sector; const a = prefs.filters.sectors; a.includes(s) ? a.splice(a.indexOf(s), 1) : a.push(s); savePrefs(); render(); return; }
    const src = e.target.closest('[data-src]');
    if (src) { const s = src.dataset.src; const a = prefs.filters.sources; a.includes(s) ? a.splice(a.indexOf(s), 1) : a.push(s); savePrefs(); render(); }
  });
  filters.addEventListener('change', e => {
    const cb = e.target.closest('input[type="checkbox"][data-filter]');
    if (cb) { prefs.filters[cb.dataset.filter] = cb.checked; savePrefs(); render(); }
  });
  $('#fMax').addEventListener('input', e => {
    const v = Number(e.target.value); const lim = DATA.config.limite || 2600;
    prefs.filters.maxTotal = v >= lim ? null : v;
    $('#fMaxOut').textContent = 'até ' + brl(v);
  });
  $('#fMax').addEventListener('change', () => { savePrefs(); render(); });
  $('#fArea').addEventListener('input', e => {
    prefs.filters.minArea = Number(e.target.value);
    $('#fAreaOut').textContent = prefs.filters.minArea ? `${prefs.filters.minArea} m² ou mais` : 'qualquer';
  });
  $('#fArea').addEventListener('change', () => { savePrefs(); render(); });
  $('#clearFilters').addEventListener('click', () => { prefs.filters = { ...DEFAULT_FILTERS }; savePrefs(); render(); });
  $('#openFilters').addEventListener('click', openSheet);
  $('#closeFilters').addEventListener('click', closeSheet);
  $('#applyFilters').addEventListener('click', closeSheet);
  $('#scrim').addEventListener('click', closeSheet);

  let qTimer = 0;
  $('#q').addEventListener('input', e => { clearTimeout(qTimer); qTimer = setTimeout(() => { prefs.filters.q = e.target.value; savePrefs(); render(); }, 180); });
  $('#sort').addEventListener('change', e => { prefs.sort = e.target.value; savePrefs(); render(); });

  // detalhes
  const dlg = $('#detail');
  dlg.addEventListener('click', e => {
    if (e.target === dlg || e.target.closest('[data-close]')) { dlg.close(); return; }
    const nav = e.target.closest('[data-nav]');
    if (nav) { go(nav.closest('.media'), Number(nav.dataset.nav)); return; }
    const th = e.target.closest('[data-thumb]');
    if (th) { goTo($('.media', dlg), Number(th.dataset.thumb)); return; }
    const act = e.target.closest('[data-dact]')?.dataset.dact;
    const id = dlg.dataset.id;
    if (act === 'fav') { toggleFav(id); openDetail(id, currentSlide(dlg)); render(); }
    if (act === 'hide') { toggleHidden(id); dlg.close(); render(); }
  });
  dlg.addEventListener('keydown', e => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { const m = $('.media', dlg); if (m) { e.preventDefault(); go(m, e.key === 'ArrowRight' ? 1 : -1); } }
  });

  // tema
  const applyTheme = () => {
    if (prefs.theme === 'auto') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.dataset.theme = prefs.theme;
    const dark = prefs.theme === 'dark' || (prefs.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
    $('#themeBtn').innerHTML = icon(dark ? 'sun' : 'moon');
    $('#themeBtn').setAttribute('aria-label', dark ? 'Usar tema claro' : 'Usar tema escuro');
  };
  $('#themeBtn').addEventListener('click', () => {
    const dark = prefs.theme === 'dark' || (prefs.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
    prefs.theme = dark ? 'light' : 'dark'; savePrefs(); applyTheme();
  });
  applyTheme();

  $('#settingsBtn').addEventListener('click', () => Settings.open());
  addEventListener('keydown', e => { if (e.key === 'Escape') { closeSheet(); hidePeek(); } });
}
function currentSlide(root) { const t = $('.track', root); return t ? Math.round(t.scrollLeft / Math.max(1, t.clientWidth)) : 0; }

// ------------------------------------------------------------------ configurações (GitHub)
const REPO = (() => {
  const host = location.hostname;
  if (host.endsWith('.github.io')) {
    return { owner: host.split('.')[0], repo: location.pathname.split('/').filter(Boolean)[0] || 'radar-ap' };
  }
  return { owner: 'jotacoding', repo: 'radar-ap' }; // pré-visualização local
})();
const API = `https://api.github.com/repos/${REPO.owner}/${REPO.repo}`;

const Settings = (() => {
  let token = store.get('radar:token', '');
  let cfg = null, cfgSha = null, login = '';

  async function gh(path, { method = 'GET', body } = {}) {
    const r = await fetch(path.startsWith('http') ? path : API + path, {
      method,
      headers: {
        Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!r.ok) {
      const msg = {
        401: 'O token foi recusado pelo GitHub. Ele pode ter expirado ou sido copiado pela metade.',
        403: 'O token não tem permissão para isso. Confira se ele tem Contents, Secrets e Actions como "Read and write".',
        404: 'O GitHub não encontrou o repositório com esse token. Confira se o token tem acesso ao repositório radar-ap.',
        409: 'Outra alteração foi salva ao mesmo tempo. Tente de novo.',
        422: 'O GitHub não aceitou os dados enviados.',
      }[r.status] || `O GitHub respondeu com erro ${r.status}.`;
      const err = new Error(msg); err.status = r.status; throw err;
    }
    return r.status === 204 ? null : r.json().catch(() => null);
  }
  const b64encode = str => { const bytes = new TextEncoder().encode(str); let bin = ''; bytes.forEach(b => { bin += String.fromCharCode(b); }); return btoa(bin); };
  const b64decode = b64 => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), c => c.charCodeAt(0)));

  async function loadConfig() {
    if (token) {
      const f = await gh('/contents/config.json');
      cfgSha = f.sha; cfg = JSON.parse(b64decode(f.content));
    } else {
      const r = await fetch(`https://raw.githubusercontent.com/${REPO.owner}/${REPO.repo}/main/config.json?t=${Date.now()}`);
      cfg = await r.json(); cfgSha = null;
    }
    return cfg;
  }
  async function saveConfig(mutate, message) {
    for (let attempt = 0; attempt < 2; attempt++) {
      await loadConfig();
      mutate(cfg);
      try {
        const res = await gh('/contents/config.json', { method: 'PUT', body: { message, content: b64encode(JSON.stringify(cfg, null, 2) + '\n'), sha: cfgSha } });
        cfgSha = res?.content?.sha || cfgSha;
        return;
      } catch (e) { if (e.status !== 409 || attempt) throw e; }
    }
  }

  let sodiumReady = null;
  function loadSodium() {
    if (sodiumReady) return sodiumReady;
    const load = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Não consegui carregar a biblioteca de criptografia. Confira a internet e tente de novo.')); document.head.appendChild(s); });
    sodiumReady = load('https://cdn.jsdelivr.net/npm/libsodium@0.7.13/dist/modules/libsodium.js')
      .then(() => load('https://cdn.jsdelivr.net/npm/libsodium-wrappers@0.7.13/dist/modules/libsodium-wrappers.js'))
      .then(() => window.sodium.ready).then(() => window.sodium)
      .catch(e => { sodiumReady = null; throw e; });
    return sodiumReady;
  }
  async function setSecret(name, value) {
    const [sodium, key] = await Promise.all([loadSodium(), gh('/actions/secrets/public-key')]);
    const sealed = sodium.crypto_box_seal(sodium.from_string(value), sodium.from_base64(key.key, sodium.base64_variants.ORIGINAL));
    await gh(`/actions/secrets/${name}`, { method: 'PUT', body: { encrypted_value: sodium.to_base64(sealed, sodium.base64_variants.ORIGINAL), key_id: key.key_id } });
  }
  async function runWorkflow(test) {
    await gh('/actions/workflows/radar.yml/dispatches', { method: 'POST', body: { ref: 'main', inputs: { teste_whatsapp: test ? 'true' : 'false' } } });
  }

  // ---- interface
  const body = () => $('#settingsBody');
  const busy = async (btn, fn) => {
    const label = btn.innerHTML; btn.disabled = true; btn.textContent = 'Aguarde…';
    try { await fn(); } catch (e) { toast(e.message || 'Algo deu errado.', true); } finally { btn.disabled = false; btn.innerHTML = label; }
  };

  function connectSection() {
    if (token) {
      return `<section class="s-section"><h3>Conexão com o GitHub</h3>
        <div class="row"><span class="connected">Conectado${login ? ` como <b>&nbsp;${esc(login)}</b>` : ''} neste aparelho</span>
        <button class="link-btn" type="button" data-s="disconnect" style="margin-left:auto">Desconectar</button></div>
        <p class="hint">O token fica guardado só neste navegador. Em outro celular ou computador, conecte de novo.</p></section>`;
    }
    const newTokenUrl = `https://github.com/settings/personal-access-tokens/new`;
    return `<section class="s-section"><h3>Conecte ao GitHub para editar</h3>
      <p>Para mudar critérios e números daqui, o site precisa de uma chave de acesso do GitHub. Ela fica guardada só neste aparelho.</p>
      <ol class="steps">
        <li>Abra <a href="${newTokenUrl}" target="_blank" rel="noopener">a página de novo token do GitHub</a>.</li>
        <li>Dê um nome (ex.: <code>radar-ap</code>) e escolha a validade.</li>
        <li>Em <b>Repository access</b>, escolha <b>Only select repositories</b> e marque <code>${esc(REPO.repo)}</code>.</li>
        <li>Em <b>Permissions</b>, coloque <b>Contents</b>, <b>Secrets</b> e <b>Actions</b> como <b>Read and write</b>.</li>
        <li>Clique em <b>Generate token</b>, copie e cole abaixo.</li>
      </ol>
      <label class="field"><span>Token do GitHub</span><input type="password" id="sToken" autocomplete="off" spellcheck="false" placeholder="github_pat_…"></label>
      <button class="btn btn-primary" type="button" data-s="connect">Conectar</button></section>`;
  }

  function criteriaSection() {
    const c = cfg || {};
    const ex = (c.bairros_excluidos || []).map(norm);
    const src = c.fontes || {};
    const lock = token ? '' : 'disabled';
    const exChip = (key, label) => `<button type="button" class="chip" data-ex="${key}" aria-pressed="${!ex.includes(key)}" ${lock}>${label}</button>`;
    const srcChip = (key) => src[key] ? `<button type="button" class="chip" data-srcon="${key}" aria-pressed="${!!src[key].ativo}" ${lock}>${SOURCE_NAMES[key]}</button>` : '';
    return `<section class="s-section"><h3>Critérios dos avisos</h3>
      <p>Valem para o WhatsApp e para o que entra no site, a partir da próxima busca (até 15 minutos).</p>
      <div class="fields-2">
        <label class="field"><span>Ideal (aluguel + condomínio)</span><input type="number" inputmode="numeric" id="sIdeal" value="${esc(c.orcamento_ideal ?? 2570)}" ${lock}></label>
        <label class="field"><span>Limite com observação</span><input type="number" inputmode="numeric" id="sLimite" value="${esc(c.orcamento_limite ?? 2600)}" ${lock}></label>
        <label class="field"><span>Quartos no mínimo</span><input type="number" inputmode="numeric" min="0" id="sQuartos" value="${esc(c.quartos_minimo ?? '')}" placeholder="Qualquer" ${lock}></label>
        <label class="field"><span>Vagas no mínimo</span><input type="number" inputmode="numeric" min="0" id="sVagas" value="${esc(c.vagas_minimo ?? '')}" placeholder="Qualquer" ${lock}></label>
        <label class="field"><span>Área mínima (m²)</span><input type="number" inputmode="numeric" min="0" id="sArea" value="${esc(c.area_minima ?? '')}" placeholder="Qualquer" ${lock}></label>
      </div>
      <span class="f-label">Setores vizinhos que entram</span>
      <div class="chips">${exChip('areal', 'Areal')}${exChip('arniqueira', 'Arniqueira')}${exChip('desenvolvimento economico', 'ADE')}</div>
      <span class="f-label">Sites monitorados</span>
      <div class="chips">${srcChip('olx')}${srcChip('quintoandar')}${srcChip('zap')}${srcChip('chavesnamao')}${srcChip('dfimoveis')}</div>
      ${src.dfimoveis && !src.dfimoveis.ativo ? '<p class="hint">O DF Imóveis bloqueia acessos dos servidores do GitHub; ligado aqui, ele vai falhar. Use o "Criar Alerta" do próprio site.</p>' : ''}
      ${token ? '<button class="btn btn-primary" type="button" data-s="saveCriteria">Salvar critérios</button>' : '<p class="hint">Conecte ao GitHub acima para editar.</p>'}
    </section>`;
  }

  function whatsappSection() {
    const list = (cfg && cfg.contatos) || [];
    const contacts = list.length
      ? list.map(c => `<div class="contact"><span class="avatar">${esc((c.nome || '?').trim().charAt(0).toUpperCase())}</span>
          <span class="who"><b>${esc(c.nome || 'Sem nome')}</b><small>Final ${esc(c.final || '????')}</small></span>
          ${token ? `<button class="icon-btn" type="button" data-s="removeContact" data-id="${esc(c.id)}" aria-label="Remover ${esc(c.nome || 'número')}">${icon('trash')}</button>` : ''}</div>`).join('')
      : '<p class="hint">Nenhum número cadastrado por aqui ainda.</p>';
    const form = token ? `
      <div class="callout"><b>Antes de adicionar um número:</b> pelo WhatsApp desse número, envie
        <code>I allow callmebot to send me messages</code> para o contato do CallMeBot
        (<a href="https://www.callmebot.com/blog/free-api-whatsapp-messages/" target="_blank" rel="noopener">veja o número atual aqui</a>).
        Ele responde com uma apikey.</div>
      <div class="fields-2">
        <label class="field"><span>Nome (fica visível no repositório)</span><input id="cNome" maxlength="24" placeholder="Ex.: Meu celular"></label>
        <label class="field"><span>WhatsApp com DDD</span><input id="cFone" inputmode="tel" placeholder="(61) 99999-8888"></label>
        <label class="field"><span>apikey do CallMeBot</span><input id="cKey" inputmode="numeric" autocomplete="off" placeholder="1234567"></label>
      </div>
      <button class="btn btn-primary" type="button" data-s="addContact">${icon('plus')}Adicionar número</button>` : '<p class="hint">Conecte ao GitHub acima para adicionar ou remover números.</p>';
    return `<section class="s-section"><h3>WhatsApp</h3>
      <p>Todos os números abaixo recebem os avisos de anúncios novos. Cabem até 5.</p>
      ${contacts}${form}
      <p class="hint">O número completo e a apikey ficam guardados como segredo criptografado no GitHub; nem o site nem o repositório mostram esses dados.</p>
    </section>`;
  }

  function actionsSection() {
    if (!token) return '';
    return `<section class="s-section"><h3>Executar agora</h3>
      <p>Sem esperar os 15 minutos.</p>
      <div class="row">
        <button class="btn btn-quiet" type="button" data-s="test">${icon('send')}Enviar mensagem de teste</button>
        <button class="btn btn-quiet" type="button" data-s="run">${icon('refresh')}Buscar anúncios agora</button>
      </div>
      <p class="hint">Leva de 1 a 3 minutos. Acompanhe em <a href="https://github.com/${REPO.owner}/${REPO.repo}/actions" target="_blank" rel="noopener">Actions no GitHub</a>.</p>
    </section>`;
  }

  function draw() {
    body().innerHTML = connectSection() + criteriaSection() + whatsappSection() + actionsSection();
  }

  async function open() {
    const dlg = $('#settings');
    body().innerHTML = '<p class="hint" style="padding:20px 0">Carregando configurações…</p>';
    if (!dlg.open) dlg.showModal();
    try {
      await loadConfig();
      if (token && !login) { try { login = (await gh('https://api.github.com/user')).login; } catch { /* token sem escopo de perfil */ } }
    } catch (e) {
      if (e.status === 401) { token = ''; store.del('radar:token'); toast('O token salvo não funciona mais. Conecte de novo.', true); try { await loadConfig(); } catch { /* */ } }
      else toast(e.message, true);
    }
    draw();
  }

  function digits(s) { return String(s || '').replace(/\D/g, ''); }

  async function handle(e) {
    const btn = e.target.closest('[data-s], [data-ex], [data-srcon]');
    if (!btn) { if (e.target.closest('[data-close]') || e.target === $('#settings')) $('#settings').close(); return; }
    if (btn.dataset.ex || btn.dataset.srcon) { btn.setAttribute('aria-pressed', String(btn.getAttribute('aria-pressed') !== 'true')); return; }
    const act = btn.dataset.s;

    if (act === 'connect') {
      const val = $('#sToken').value.trim();
      if (!val) { toast('Cole o token do GitHub para conectar.', true); return; }
      await busy(btn, async () => {
        token = val;
        try { await gh('/actions/secrets/public-key'); await loadConfig(); }
        catch (err) { token = ''; throw err; }
        store.set('radar:token', token);
        try { login = (await gh('https://api.github.com/user')).login; } catch { /* */ }
        toast('Conectado ao GitHub');
        draw();
      });
    }
    if (act === 'disconnect') { token = ''; login = ''; store.del('radar:token'); await loadConfig().catch(() => {}); draw(); toast('Desconectado deste aparelho'); }

    if (act === 'saveCriteria') {
      const ideal = Number($('#sIdeal').value), limite = Number($('#sLimite').value);
      if (!(ideal > 0) || !(limite > 0)) { toast('Preencha o ideal e o limite com valores em reais.', true); return; }
      if (ideal > limite) { toast('O ideal precisa ser menor ou igual ao limite.', true); return; }
      const optNum = id => { const v = $(id).value.trim(); return v === '' ? null : Math.max(0, Number(v)); };
      const included = $$('[data-ex]', body()).filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.dataset.ex);
      const excluded = ['areal', 'arniqueira', 'desenvolvimento economico'].filter(k => !included.includes(k));
      const srcOn = Object.fromEntries($$('[data-srcon]', body()).map(b => [b.dataset.srcon, b.getAttribute('aria-pressed') === 'true']));
      await busy(btn, async () => {
        await saveConfig(c => {
          c.orcamento_ideal = ideal; c.orcamento_limite = limite;
          c.quartos_minimo = optNum('#sQuartos'); c.vagas_minimo = optNum('#sVagas'); c.area_minima = optNum('#sArea');
          c.bairros_excluidos = excluded;
          for (const [k, on] of Object.entries(srcOn)) if (c.fontes && c.fontes[k]) c.fontes[k].ativo = on;
        }, 'Critérios atualizados pelo site');
        toast('Critérios salvos. Valem a partir da próxima busca.');
        draw();
      });
    }

    if (act === 'addContact') {
      const nome = $('#cNome').value.trim() || `Celular ${((cfg && cfg.contatos) || []).length + 1}`;
      let fone = digits($('#cFone').value);
      const key = $('#cKey').value.trim();
      if (fone.length === 10 || fone.length === 11) fone = '55' + fone; // só DDD + número
      if (fone.length < 12 || fone.length > 13) { toast('Digite o WhatsApp com DDD, por exemplo (61) 99999-8888.', true); return; }
      if (!/^[A-Za-z0-9]{4,}$/.test(key)) { toast('Cole a apikey que o CallMeBot enviou (só números e letras).', true); return; }
      // cada número ocupa uma das 5 vagas fixas (o workflow só lê WHATSAPP_1 … WHATSAPP_5)
      const used = new Set(((cfg && cfg.contatos) || []).map(c => String(c.id)));
      const id = ['1', '2', '3', '4', '5'].find(s => !used.has(s));
      if (!id) { toast('Já são 5 números, o máximo. Remova um para adicionar outro.', true); return; }
      await busy(btn, async () => {
        await setSecret(`WHATSAPP_${id}`, `${fone}:${key}`);
        await saveConfig(c => { c.contatos = [...(c.contatos || []), { id, nome, final: fone.slice(-4) }]; }, `WhatsApp adicionado: ${nome}`);
        toast(`${nome} adicionado. Envie uma mensagem de teste para conferir.`);
        draw();
      });
    }
    if (act === 'removeContact') {
      const id = btn.dataset.id;
      const c = ((cfg && cfg.contatos) || []).find(x => x.id === id);
      if (!confirm(`Parar de enviar avisos para ${c ? c.nome : 'este número'}?`)) return;
      await busy(btn, async () => {
        try { await gh(`/actions/secrets/WHATSAPP_${id}`, { method: 'DELETE' }); } catch (err) { if (err.status !== 404) throw err; }
        await saveConfig(cf => { cf.contatos = (cf.contatos || []).filter(x => x.id !== id); }, 'WhatsApp removido');
        toast('Número removido');
        draw();
      });
    }
    if (act === 'test') await busy(btn, async () => { await runWorkflow(true); toast('Teste enviado. A mensagem chega em 1 a 3 minutos.'); });
    if (act === 'run') await busy(btn, async () => { await runWorkflow(false); toast('Busca iniciada. Recarregue a página em uns 3 minutos.'); });
  }

  $('#settings').addEventListener('click', handle);
  return { open };
})();

// ------------------------------------------------------------------ início
async function init() {
  hydrateIcons();
  drawSkyline();
  bindUI();
  try {
    const r = await fetch(`data/listings.json?t=${Date.now()}`);
    if (!r.ok) throw new Error(String(r.status));
    DATA = await r.json();
  } catch {
    DATA = { listings: [], sources: {}, config: { ideal: 2570, limite: 2600 } };
  }
  DATA.config = Object.assign({ ideal: 2570, limite: 2600 }, DATA.config || {});
  // anúncios que chegaram pelos alertas por e-mail (DF Imóveis, OLX, ZAP, Viva Real, Imóvelweb)
  try {
    const r2 = await fetch(`data/email_listings.json?t=${Date.now()}`);
    if (r2.ok) {
      const extra = (await r2.json()).listings || [];
      const have = new Set((DATA.listings || []).map(x => x.id));
      DATA.listings = (DATA.listings || []).concat(extra.filter(x => !have.has(x.id)));
    }
  } catch { /* ainda não há alertas */ }
  DATA.listings = (DATA.listings || []).map(enrich);
  byId = new Map(DATA.listings.map(it => [it.id, it]));
  renderHeader();
  render();
  // marca a visita depois de um tempo, para os "novos" não sumirem na hora
  setTimeout(() => store.set('radar:lastVisit', new Date().toISOString()), 8000);
}
init();
})();
