// Roda DENTRO da página de um anúncio da OLX. Pega a descrição completa.
() => {
  const clean = s => (s || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/\n{3,}/g, '\n\n').trim();
  let description = '';
  for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      const j = JSON.parse(s.textContent);
      const d = (j.Object && j.Object.description) || j.description;
      if (d) { description = d; break; }
    } catch (e) { /* ignora */ }
  }
  if (!description) {
    const og = document.querySelector('meta[property="og:description"]');
    description = og ? og.content : '';
  }
  return { description: clean(description) };
}
