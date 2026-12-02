// Roda DENTRO da página de um anúncio (OLX, QuintoAndar, ZAP, Chaves na Mão).
// Pega a descrição completa, mais fotos e, quando existir, a data de publicação.
() => {
  const clean = s => (s || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/\n{3,}/g, '\n\n').trim();
  let description = '';
  const images = [];
  let published_at = null;

  for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
    let j;
    try { j = JSON.parse(s.textContent); } catch (e) { continue; }
    const nodes = [].concat(j, j['@graph'] || [], j.Object || [], j.mainEntity || []);
    for (const n of nodes) {
      if (!n || typeof n !== 'object') continue;
      const d = n.description || (n.Object && n.Object.description);
      if (d && !description && d.length > 40) description = d;
      const img = n.image;
      if (img) [].concat(img).forEach(x => { const u = typeof x === 'string' ? x : x && x.url; if (u) images.push(u); });
      const dt = n.datePosted || n.datePublished || n.dateCreated;
      if (dt && !published_at) published_at = dt;
    }
  }
  if (!description) {
    const og = document.querySelector('meta[property="og:description"]');
    description = og ? og.content : '';
  }

  // QuintoAndar: datas dentro do __NEXT_DATA__
  const nd = document.getElementById('__NEXT_DATA__');
  if (nd && !published_at) {
    const t = nd.textContent;
    const m = t.match(/"lastPublishedDate":"([^"]+)"/) || t.match(/"lastPublicationDate":"([^"]+)"/) || t.match(/"firstPublicationDate":"([^"]+)"/);
    if (m) published_at = m[1].replace(/\+0000$/, 'Z');
  }

  // Texto como "Publicado em 02/12/2026" ou "Publicado há 3 dias"
  let published_text = null;
  const body = document.body ? document.body.textContent.replace(/\s+/g, ' ') : '';
  const pm = body.match(/(?:Publicado|Anunciado|Criado)\s+(?:em|h[áa])\s*:?\s*(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?(?:\s+(?:às\s+)?\d{1,2}:\d{2})?|\d+\s+(?:minutos?|horas?|dias?|semanas?|m[eê]s(?:es)?))/i);
  if (pm) published_text = pm[1];

  // Anúncio que já saiu do ar (alugado ou removido)
  const unavailable = /indisponivel|removido|expirado|nao-encontrado|not-found/i.test(location.pathname)
    || /indispon[ií]vel|n[ãa]o est[áa] mais dispon[ií]vel|an[úu]ncio (foi )?(removido|desativado|expirado)|an[úu]ncio n[ãa]o encontrado|p[áa]gina n[ãa]o encontrada/i.test(document.title);

  return { description: clean(description), images: [...new Set(images)].slice(0, 12), published_at, published_text, unavailable };
}
