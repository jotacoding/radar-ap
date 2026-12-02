// Roda DENTRO da página de busca da OLX. Lê os anúncios do payload do Next.js.
() => {
  // O conteúdo vem em vários <script>self.__next_f.push([1,"..."])</script>.
  // Decodificamos cada string literal e juntamos tudo.
  let src = '';
  for (const s of document.scripts) {
    const t = s.textContent || '';
    const p = t.indexOf('self.__next_f.push(');
    if (p < 0) continue;
    const body = t.slice(p + 'self.__next_f.push('.length, t.lastIndexOf(')'));
    try {
      const arr = JSON.parse(body);
      if (typeof arr[1] === 'string') src += arr[1];
    } catch (e) { /* ignora */ }
  }

  // Acha cada objeto JSON que começa com {"subject": e fecha as chaves certinho.
  const objs = [];
  let from = 0;
  while (true) {
    const start = src.indexOf('{"subject":', from);
    if (start < 0) break;
    let depth = 0, inStr = false, esc = false, end = -1;
    for (let i = start; i < src.length; i++) {
      const ch = src[i];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === '"') inStr = false;
      } else if (ch === '"') inStr = true;
      else if (ch === '{') depth++;
      else if (ch === '}') { depth--; if (depth === 0) { end = i; break; } }
    }
    if (end < 0) break;
    try { objs.push(JSON.parse(src.slice(start, end + 1))); } catch (e) { /* ignora */ }
    from = end + 1;
  }

  const money = v => {
    if (v == null) return null;
    const m = String(v).replace(/\./g, '').match(/(\d+)/);
    return m ? Number(m[1]) : null;
  };
  const seen = new Set();
  const out = [];
  for (const a of objs) {
    if (!a.listId || seen.has(a.listId)) continue;
    seen.add(a.listId);
    const props = {};
    for (const p of (a.properties || [])) props[p.name] = p.value;
    const loc = a.locationDetails || {};
    out.push({
      source: 'olx',
      id: 'olx-' + a.listId,
      url: a.url,
      title: a.subject,
      rent: money(a.priceValue || a.price),
      condo: money(props.condominio),
      iptu: money(props.iptu),
      area: money(props.size),
      bedrooms: money(props.rooms),
      parking: money(props.garage_spaces),
      neighborhood: loc.neighbourhood || a.location || '',
      address: a.location || '',
      images: (a.images || []).slice(0, 8).map(i => i.originalWebp || i.original).filter(Boolean),
      description: '',
      features: [props.re_features, props.re_complex_features].filter(Boolean).join(' · '),
      published_at: a.date ? new Date(a.date * 1000).toISOString() : null,
      professional: !!a.professionalAd,
    });
  }
  return out;
}
