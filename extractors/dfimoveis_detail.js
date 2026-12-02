// Roda DENTRO da página de um anúncio do DF Imóveis. Pega condomínio, IPTU, fotos e descrição.
() => {
  const t = document.body.innerText || '';
  const num = s => {
    if (s == null) return null;
    const m = String(s).replace(/\./g, '').match(/(\d+)/);
    return m ? Number(m[1]) : null;
  };
  const grab = re => { const m = t.match(re); return m ? m[1] : null; };

  const condo = num(grab(/Condom[ií]nio\s*\n?\s*R\$\s*([\d.]+)/i));
  const iptu = num(grab(/IPTU\s*R\$:?\s*([\d.]+)/i));
  const bedrooms = num(grab(/(\d+)\s*quartos?/i));
  const parking = num(grab(/(\d+)\s*vagas?/i));
  const published = grab(/Publicado h[áa]:\s*([^\n]+)/i);

  let description = '';
  const di = t.search(/\nDescri[çc][ãa]o\n/);
  if (di >= 0) {
    description = t.slice(di).replace(/^\nDescri[çc][ãa]o\n/, '')
      .replace(/^(Criticar o An[úu]ncio|Folder do Im[óo]vel)\n/gm, '');
    const stop = description.search(/\n[^\n]*Ligue Agora|\nSomente WhatsApp|\nSolicitar Visita|\nCaracter[íi]sticas\n|\nLocaliza[çc][ãa]o\n/);
    if (stop > 0) description = description.slice(0, stop);
    description = description.trim().slice(0, 2500);
  }

  let features = '';
  const fm = t.match(/\nCaracter[íi]sticas\n([\s\S]*?)\n(Ver Mais|Localiza[çc][ãa]o)\n/);
  if (fm) features = fm[1].split('\n').map(s => s.trim()).filter(Boolean).slice(0, 20).join(' · ');

  const idm = location.pathname.match(/-(\d+)\/?$/);
  const id = idm ? idm[1] : '';
  const images = [...new Set([...document.querySelectorAll('img')]
    .map(i => i.getAttribute('src') || i.getAttribute('data-src') || '')
    .filter(s => s.includes('img.dfimoveis.com.br/fotos/' + id)))].slice(0, 8);

  return { condo, iptu, bedrooms, parking, description, features, images, published_text: published };
}
