// Roda DENTRO da página de busca do DF Imóveis. Lê os cards de anúncio.
() => {
  const num = s => {
    if (s == null) return null;
    const m = String(s).replace(/\./g, '').match(/(\d+)/);
    return m ? Number(m[1]) : null;
  };
  const out = [];
  const seen = new Set();
  for (const a of document.querySelectorAll('a.imovel-card[href*="/imovel/"]')) {
    const href = a.getAttribute('href');
    const idm = href.match(/-(\d+)\/?$/);
    if (!idm || seen.has(idm[1])) continue;
    seen.add(idm[1]);
    const priceEl = a.querySelector('[itemprop="price"]');
    const pills = [...a.querySelectorAll('.imovel-feature .rounded-pill')].map(p => p.innerText.trim());
    const pill = re => { const p = pills.find(x => re.test(x)); return p ? num(p) : null; };
    const img = a.querySelector('img');
    out.push({
      source: 'dfimoveis',
      id: 'dfimoveis-' + idm[1],
      url: new URL(href, location.origin).href,
      title: (img && img.getAttribute('alt')) || (a.querySelector('h3') || {}).innerText || '',
      rent: num(priceEl && (priceEl.getAttribute('content') || priceEl.innerText)),
      condo: null,
      iptu: null,
      area: pill(/m²/),
      bedrooms: pill(/quarto/i),
      parking: pill(/vaga/i),
      neighborhood: ((a.querySelector('h2') || {}).innerText || '').trim(),
      address: ((a.querySelector('h2') || {}).innerText || '').trim(),
      images: img && img.getAttribute('src') ? [img.getAttribute('src')] : [],
      description: '',
      features: '',
      published_at: null,
    });
  }
  return out;
}
