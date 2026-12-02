// Roda DENTRO da página de busca do ZAP Imóveis. Lê os cards (data-cy).
() => {
  const num = s => { if (s == null) return null; const m = String(s).replace(/\./g, '').match(/(\d+)/); return m ? Number(m[1]) : null; };
  const txt = (el, cy) => { const e = el.querySelector(`[data-cy="${cy}"]`); return e ? e.textContent.replace(/\s+/g, ' ').trim() : ''; };
  const out = [];
  const seen = new Set();
  for (const li of document.querySelectorAll('[data-cy="rp-property-cd"]')) {
    const a = li.querySelector('a[href*="/imovel/"]');
    if (!a) continue;
    const idm = a.href.match(/id-(\d+)/);
    if (!idm || seen.has(idm[1])) continue;
    seen.add(idm[1]);
    const price = txt(li, 'rp-cardProperty-price-txt');           // "R$ 2.600/mêsCond. R$ 475 • IPTU R$ 55"
    const rentM = price.match(/R\$\s*([\d.]+)/);
    const condoM = price.match(/Cond\.?\s*R\$\s*([\d.]+)/i);
    const iptuM = price.match(/IPTU\s*R\$\s*([\d.]+)/i);
    const loc = txt(li, 'rp-cardProperty-location-txt');          // "Sul, Brasília"
    const street = txt(li, 'rp-cardProperty-street-txt');
    const imgs = [...li.querySelectorAll('img')].map(i => i.getAttribute('src') || '').filter(s => s.startsWith('http'));
    const img = li.querySelector('img');
    out.push({
      source: 'zap',
      id: 'zap-' + idm[1],
      url: a.href.split('?')[0],
      title: (img && img.getAttribute('alt')) || a.getAttribute('title') || street,
      rent: rentM ? num(rentM[1]) : null,
      condo: condoM ? num(condoM[1]) : null,
      iptu: iptuM ? num(iptuM[1]) : null,
      area: num(txt(li, 'rp-cardProperty-propertyArea-txt')),
      bedrooms: num(txt(li, 'rp-cardProperty-bedroomQuantity-txt')),
      parking: num(txt(li, 'rp-cardProperty-parkingSpacesQuantity-txt')),
      // o ZAP só já filtra Águas Claras na própria busca; o setor vem como "Sul, Brasília"
      neighborhood: [loc.split(',')[0], 'Águas Claras'].filter(Boolean).join(', '),
      address: street,
      images: [...new Set(imgs)].slice(0, 8),
      description: '',
      features: '',
      published_at: null,
    });
  }
  return out;
}
