// Roda DENTRO da página de busca do Chaves na Mão. Lê os cards (div#rc-<id>).
() => {
  const num = s => { if (s == null) return null; const m = String(s).replace(/\./g, '').match(/(\d+)/); return m ? Number(m[1]) : null; };
  const out = [];
  for (const card of document.querySelectorAll('div[id^="rc-"]')) {
    const id = card.id.replace('rc-', '');
    const a = card.querySelector('a[href*="/imovel/"]');
    if (!a || !id) continue;
    const labels = [...card.querySelectorAll('[aria-label]')].map(e => e.getAttribute('aria-label') || '');
    const pick = re => { const l = labels.find(x => re.test(x)); return l ? num(l) : null; };
    const text = card.textContent.replace(/\s+/g, ' ');
    const condoM = text.match(/Condom[ií]nio\s*R\$\s*([\d.]+)/i);
    const iptuM = text.match(/IPTU\s*R\$\s*([\d.]+)/i);
    // o aluguel é o primeiro "R$" que não vem logo depois de Condomínio/IPTU
    const rentM = text.replace(/(Condom[ií]nio|IPTU)\s*R\$\s*[\d.]+/gi, '').match(/R\$\s*([\d.]+)/);
    const street = (card.querySelector('[class*="addressStreet"]') || {}).textContent || '';
    const city = (card.querySelector('[class*="addressCity"]') || {}).textContent || '';
    const imgs = [...card.querySelectorAll('img')].map(i => i.getAttribute('src') || i.getAttribute('data-src') || '').filter(s => s.startsWith('http'));
    out.push({
      source: 'chavesnamao',
      id: 'chavesnamao-' + id,
      url: new URL(a.getAttribute('href'), location.origin).href,
      title: a.getAttribute('title') || (card.querySelector('h2') || {}).textContent || '',
      rent: rentM ? num(rentM[1]) : null,
      condo: condoM ? num(condoM[1]) : null,
      iptu: iptuM ? num(iptuM[1]) : null,
      area: pick(/m²/),
      bedrooms: pick(/quarto/i),
      parking: pick(/vaga/i),
      neighborhood: city.replace(/\/DF$/, '').trim(),
      address: street.trim(),
      images: [...new Set(imgs)].slice(0, 8),
      description: '',
      features: '',
      published_at: null,
    });
  }
  return out;
}
