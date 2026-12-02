// Roda DENTRO da página de busca do QuintoAndar. Lê os imóveis do __NEXT_DATA__.
() => {
  const el = document.getElementById('__NEXT_DATA__');
  if (!el) return [];
  const st = JSON.parse(el.textContent).props.pageProps.initialState || {};
  const houses = st.houses || {};
  const pages = (((st.search || {}).visibleHouses || {}).pages) || {};
  let ids = [].concat(...Object.values(pages));
  if (!ids.length) ids = Object.keys(houses);
  const out = [];
  for (const id of [...new Set(ids)]) {
    const h = houses[id];
    if (!h || !h.forRent) continue;
    const photos = (h.photos || []).map(p => p.url).filter(Boolean);
    if (!photos.length && h.banner) photos.push(h.banner);
    out.push({
      source: 'quintoandar',
      id: 'quintoandar-' + id,
      url: 'https://www.quintoandar.com.br/imovel/' + id + '/alugar',
      title: [h.type || 'Imóvel', h.address && h.address.address].filter(Boolean).join(' — '),
      rent: h.rentPrice || null,
      condo: h.condoIptu != null ? h.condoIptu : null,
      condo_includes_iptu: true,
      iptu: null,
      total_site: h.totalCost || null,
      area: h.area || null,
      bedrooms: h.bedrooms != null ? h.bedrooms : null,
      parking: h.parkingSpots != null ? h.parkingSpots : null,
      // o bairro do QuintoAndar vem bagunçado ("0", "Asa Sul" para rua de Águas Claras...);
      // a região (regionName) é mais confiável, então guardamos as duas
      neighborhood: [h.regionName, (h.neighbourhood || '').trim()]
        .filter(s => s && s !== '0').filter((s, i, a) => a.indexOf(s) === i).join(' · '),
      region: h.regionName || '',
      address: (h.address && h.address.address) || '',
      images: photos.slice(0, 8).map(p => 'https://www.quintoandar.com.br/img/crop/landscape/540x360/' + p),
      description: '',
      features: [].concat(h.isFurnished ? ['Mobiliado'] : [], h.amenities || [], h.installations || [])
        .slice(0, 15)
        .map(f => { const s = String(f).replace(/_/g, ' ').toLowerCase(); return s.charAt(0).toUpperCase() + s.slice(1); })
        .join(' · '),
      published_at: null,
      tags: h.listingTags || [],
    });
  }
  return out;
}
