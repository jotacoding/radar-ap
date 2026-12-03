/**
 * Radar Águas Claras — leitor dos alertas por e-mail
 * ==================================================
 * Roda na sua conta Google (Google Apps Script), de graça, 24 horas.
 * A cada 5 minutos lê os e-mails de alerta que o DF Imóveis, a OLX, o ZAP, o Imóvelweb e o
 * Viva Real mandam para você, aplica a regra de preço (aluguel + condomínio,
 * IPTU fora), avisa no WhatsApp e coloca o anúncio no site do radar.
 *
 * Ele NÃO acessa os sites dos anúncios: usa só o que vem no e-mail que o próprio
 * site te mandou. Por isso nada é bloqueado.
 *
 * Configuração (Projeto → Configurações → Propriedades do script):
 *   GITHUB_TOKEN  token do GitHub com "Contents: Read and write" no repositório radar-ap
 *   WHATSAPP      números que recebem aviso, separados por vírgula, no formato
 *                 5561999998888:APIKEY,5561988887777:APIKEY
 * Depois rode a função "instalar" uma vez.
 */

const REPO = 'jotacoding/radar-ap';
const ARQUIVO_SITE = 'docs/data/email_listings.json';
const URL_SITE = 'https://jotacoding.github.io/radar-ap/';
const ETIQUETA = 'radar-processado';

// Remetentes dos alertas. Se algum alerta chegar de outro endereço, acrescente aqui.
const BUSCA = '(from:dfimoveis.com.br OR from:olx.com.br OR from:zapimoveis.com.br OR from:vivareal.com.br OR from:grupozap.com OR from:olxbrasil.com.br OR from:imovelweb.com.br OR from:navent.com) newer_than:3d -label:' + ETIQUETA;

const SITES = [
  { fonte: 'dfimoveis', nome: 'DF Imóveis', re: /https?:\/\/(?:www\.)?dfimoveis\.com\.br\/imovel\/[^\s"'<>?#]+?-(\d+)(?=[\/?#"'<\s]|$)/i },
  { fonte: 'olx', nome: 'OLX', re: /https?:\/\/[a-z]{2}\.olx\.com\.br\/[^\s"'<>?#]+?-(\d{8,})(?=[\/?#"'<\s]|$)/i },
  { fonte: 'zap', nome: 'ZAP Imóveis', re: /https?:\/\/(?:www\.)?zapimoveis\.com\.br\/imovel\/[^\s"'<>?#]*?id-(\d+)/i },
  { fonte: 'vivareal', nome: 'Viva Real', re: /https?:\/\/(?:www\.)?vivareal\.com\.br\/imovel\/[^\s"'<>?#]*?id-(\d+)/i },
  { fonte: 'imovelweb', nome: 'Imóvelweb', re: /https?:\/\/(?:www\.)?imovelweb\.com\.br\/propriedades\/[^\s"'<>?#]+?-(\d{6,})\.html/i },
];

// ------------------------------------------------------------------ instalação

/** Rode uma vez: cria a etiqueta, agenda a leitura dos alertas (5 min) e o radar (15 min). */
function instalar() {
  GmailApp.getUserLabelByName(ETIQUETA) || GmailApp.createLabel(ETIQUETA);
  ScriptApp.getProjectTriggers().forEach(t => {
    if (['verificarAlertas', 'dispararRadar'].indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('verificarAlertas').timeBased().everyMinutes(5).create();
  ScriptApp.newTrigger('dispararRadar').timeBased().everyMinutes(15).create();
  verificarAlertas();
  dispararRadar();
  Logger.log('Pronto: alertas lidos a cada 5 minutos e radar acionado a cada 15.');
}

/**
 * Aciona o radar do GitHub (QuintoAndar, Chaves na Mão e os outros) a cada 15 minutos.
 * O agendador do próprio GitHub atrasa ou nem dispara em repositórios novos; este é o "relógio"
 * confiável. Precisa que o GITHUB_TOKEN tenha também "Actions: Read and write".
 */
function dispararRadar() {
  const token = PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN');
  if (!token) { Logger.log('Sem GITHUB_TOKEN: radar não foi acionado.'); return; }
  const r = UrlFetchApp.fetch('https://api.github.com/repos/' + REPO + '/actions/workflows/radar.yml/dispatches', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json' },
    payload: JSON.stringify({ ref: 'main', inputs: { teste_whatsapp: 'false' } }),
  });
  if (r.getResponseCode() !== 204) Logger.log('GitHub não acionou o radar (' + r.getResponseCode() + '): ' + r.getContentText().slice(0, 200));
}

/** Mostra no registro o que o script lê dos alertas (sem salvar nem avisar). */
function diagnostico() {
  const c = lerCriterios();
  GmailApp.search(BUSCA.replace(/ -label:\S+/, '').replace('newer_than:3d', 'newer_than:7d'), 0, 5).forEach(t => {
    const msg = t.getMessages().pop();
    Logger.log('== ' + msg.getFrom() + ' | ' + msg.getSubject());
    extrairAnuncios(msg).slice(0, 8).forEach(a => {
      const v = classificar(a, c);
      Logger.log([v ? v.tier : 'descartado', a.rent, a.condo, a.title, a.address || '(sem endereço)', a.images.length + ' foto(s)'].join(' | '));
    });
  });
}

/** Lê de novo os alertas dos últimos 3 dias (por exemplo, depois de colocar o token ou os números). */
function reprocessar() {
  PropertiesService.getScriptProperties().deleteProperty('VISTOS');
  const etiqueta = GmailApp.getUserLabelByName(ETIQUETA);
  if (etiqueta) GmailApp.search('label:' + ETIQUETA + ' newer_than:3d', 0, 50).forEach(t => t.removeLabel(etiqueta));
  verificarAlertas();
}

/** Manda uma mensagem de teste para os números configurados. */
function testarWhatsApp() {
  enviarWhatsApp('🏠 Teste do leitor de alertas do Radar Águas Claras: funcionando!');
}

// ------------------------------------------------------------------ principal

function verificarAlertas() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return;
  try {
    const etiqueta = GmailApp.getUserLabelByName(ETIQUETA) || GmailApp.createLabel(ETIQUETA);
    const criterios = lerCriterios();
    const vistos = lerVistos();
    const novos = [];

    GmailApp.search(BUSCA, 0, 30).forEach(thread => {
      thread.getMessages().forEach(msg => {
        extrairAnuncios(msg).forEach(a => {
          if (vistos[a.id]) return;
          vistos[a.id] = Date.now();
          const v = classificar(a, criterios);
          if (v) novos.push(Object.assign(a, v));
        });
      });
      thread.addLabel(etiqueta);
    });

    salvarVistos(vistos);
    if (!novos.length) return;
    Logger.log(novos.length + ' anúncios novos dos alertas');
    salvarNoSite(novos);
    enviarWhatsApp(montarMensagem(novos));
  } finally {
    lock.releaseLock();
  }
}

// ------------------------------------------------------------------ leitura do e-mail

function extrairAnuncios(msg) {
  const html = msg.getBody() || '';
  const recebido = msg.getDate().toISOString();
  const encontrados = {};
  const links = [];

  // 1) links diretos para o anúncio
  // 2) links de rastreamento do e-mail: segue os redirecionamentos só até chegar no endereço
  //    do anúncio (sem abrir a página do anúncio em si)
  const hrefRe = /href\s*=\s*["']([^"']+)["']/gi;
  let m;
  while ((m = hrefRe.exec(html)) !== null) {
    const href = m[1].replace(/&amp;/g, '&');
    links.push({ href: href, pos: m.index });
  }
  // Descobre, em ordem, a que anúncio cada link leva
  const ocorrencias = [];
  links.forEach(l => {
    let url = l.href;
    let site = casarSite(url);
    if (!site && /^https?:/i.test(url) && !/unsubscribe|descadastr|privacidade|politica|ajuda|facebook|instagram|twitter|youtube|apple\.com|google\.com\/store/i.test(url)) {
      url = resolverRedirecionamento(url);
      site = url && casarSite(url);
    }
    if (site) ocorrencias.push({ site: site, id: site.fonte + '-' + site.id, pos: l.pos });
  });

  // Agrupa: cada anúncio vai da 1ª à última menção dele no e-mail
  const ordem = [];
  ocorrencias.forEach(o => {
    if (!encontrados[o.id]) { encontrados[o.id] = { site: o.site, ini: o.pos, fim: o.pos }; ordem.push(o.id); }
    else encontrados[o.id].fim = o.pos;
  });

  // O bloco de cada anúncio vai do fim do anterior até o começo do próximo,
  // para o preço e a foto de um não se misturarem com os do vizinho
  return ordem.map((id, k) => {
    const e = encontrados[id];
    const ant = k > 0 ? encontrados[ordem[k - 1]].fim : Math.max(0, e.ini - 2500);
    const prox = k < ordem.length - 1 ? encontrados[ordem[k + 1]].ini : Math.min(html.length, e.fim + 12000);
    // começa depois do fechamento da tag <a ...> (senão o endereço do link vira "texto")
    const fimTag = html.indexOf('>', e.ini);
    const depois = limparHtml(html.slice(fimTag > 0 && fimTag < prox ? fimTag + 1 : e.ini, prox));
    const bloco = limparHtml(html.slice(ant, prox));
    return montarAnuncio(e.site, e.site.url, depois, bloco, html.slice(ant, prox), recebido);
  });
}

function limparHtml(s) {
  return s
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/^[^<]*?>/, ' ').replace(/<[^>]*$/, ' ') // pedaços de tag cortados nas pontas
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#36;/g, '$')
    .replace(/\s+/g, ' ').trim();
}

function casarSite(url) {
  for (const s of SITES) {
    const m = String(url).match(s.re);
    if (m) return { fonte: s.fonte, nome: s.nome, id: m[1], url: m[0] };
  }
  return null;
}

function resolverRedirecionamento(url) {
  const cache = CacheService.getScriptCache();
  const chave = 'r:' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, url));
  const salvo = cache.get(chave);
  if (salvo !== null) return salvo || null;
  let atual = url;
  try {
    for (let i = 0; i < 4; i++) {
      if (casarSite(atual)) break;
      // nunca segue um link que possa descadastrar você do alerta ou mudar preferências
      if (/unsub|descadastr|opt-?out|cancelar|preferenc|remover|sair-da-lista/i.test(atual)) { atual = ''; break; }
      const r = UrlFetchApp.fetch(atual, { followRedirects: false, muteHttpExceptions: true });
      const h = r.getHeaders();
      const loc = h.Location || h.location;
      if (!loc) break;
      atual = /^https?:/i.test(loc) ? loc : atual.replace(/^(https?:\/\/[^/]+).*$/, '$1') + loc;
    }
  } catch (e) { /* link de rastreamento fora do ar */ }
  const ok = casarSite(atual) ? atual : '';
  cache.put(chave, ok, 21600);
  return ok || null;
}

function numero(s) {
  if (!s) return null;
  const n = Number(String(s).replace(/\./g, '').replace(/,\d{1,2}$/, '').replace(/\D/g, ''));
  return isNaN(n) || !n ? null : n;
}

function montarAnuncio(site, url, depois, bloco, blocoHtml, recebido) {
  // Os dados do anúncio vêm depois do link dele; o bloco inteiro (que pode ter sobras do
  // anúncio anterior) só é usado para o aluguel, quando nada aparece depois do link.
  const achar = re => depois.match(re);
  // condomínio: "Condomínio R$ 450", "Cond. R$ 450" ou (Imóvelweb) "R$ 2.000 + 450 condomínio"
  const condo = achar(/cond(?:om[ií]nio|\.)?\s*:?\s*R\$\s*([\d.,]+)/i) ||
                achar(/\+\s*(?:R\$\s*)?([\d.,]+)\s*(?:de\s+)?cond/i);
  const iptu = achar(/IPTU\s*:?\s*R\$\s*([\d.,]+)/i);
  // aluguel: o primeiro R$ que não é condomínio nem IPTU
  const tira = s => s.replace(/(cond(?:om[ií]nio|\.)?|IPTU)\s*:?\s*R\$\s*[\d.,]+/gi, ' ');
  const aluguel = tira(depois).match(/R\$\s*([\d.,]+)/) || tira(bloco).match(/R\$\s*([\d.,]+)/);
  const quartos = achar(/(\d+)\s*(?:quartos?|qtos?|dorm)/i);
  const vagas = achar(/(\d+)\s*vagas?/i);
  const area = achar(/(\d{2,3})\s*m(?:²|2\b|\s+2\b)/i);
  // endereço: depois do preço vem "Rua/Quadra Bairro, Cidade" e logo em seguida a área ou os quartos.
  // Ex.: "R$ 2.400 + 621 condominio C 6 Taguatinga Centro, Taguatinga 62 m 2 2 dorm."
  const semPreco = depois.replace(/R\$\s*[\d.,]+(?:\s*\+\s*(?:R\$\s*)?[\d.,]+\s*(?:de\s+)?condom[ií]nio)?\s*\+?/gi, '|');
  const loc = semPreco.match(/\|\s*([^|,]{2,80}?(?:,[^|,]{2,60}?)?),\s*([A-Za-zÀ-ÿ'. ]{3,40}?)\s*(?=\d+\s*(?:m\s*2\b|m²|dorm|quartos?|ban|vagas?)|Veja|Ver an|$)/i);
  const rua = loc ? loc[1].replace(/n[ãa]o especificado/i, '').replace(/\s+/g, ' ').trim() : '';
  const cidade = loc ? loc[2].trim() : '';
  const endereco = loc ? [rua, cidade].filter(Boolean).join(', ') : '';
  const ehAguasClaras = /[áa]guas claras/i.test(loc ? loc[0] : depois);
  // foto: imagens do bloco do anúncio, ignorando logos e ícones
  const imgs = [];
  const imgRe = /<img[^>]+src\s*=\s*["']([^"']+)["'][^>]*>/gi;
  let im;
  while ((im = imgRe.exec(blocoHtml)) !== null) {
    const src = im[1].replace(/&amp;/g, '&');
    if (/logo|icon|pixel|tracking|spacer|badge|app-?store|google-?play|1x1/i.test(src)) continue;
    if (/width\s*=\s*["']?(\d+)/i.test(im[0]) && Number(RegExp.$1) < 80) continue;
    imgs.push(src);
  }
  // título montado com o que se sabe: tipo, quartos, área
  const tipo = (depois.match(/\b(Apartamento|Apto|Kitnet|Kitinete|Studio|Cobertura|Flat|Casa)\b/i) || [])[1];
  const partes = [(tipo ? tipo.replace(/^apto$/i, 'Apartamento') : 'Imóvel')];
  if (quartos) partes.push(quartos[1] + (quartos[1] === '1' ? ' quarto' : ' quartos'));
  if (area) partes.push(area[1] + ' m²');
  const titulo = partes.join(' · ');
  return {
    source: site.fonte,
    source_name: site.nome,
    id: site.fonte + '-' + site.id,
    url: site.url,
    title: titulo,
    rent: aluguel ? numero(aluguel[1]) : null,
    condo: condo ? numero(condo[1]) : null,
    iptu: iptu ? numero(iptu[1]) : null,
    bedrooms: quartos ? Number(quartos[1]) : null,
    parking: vagas ? Number(vagas[1]) : null,
    area: area ? Number(area[1]) : null,
    neighborhood: ehAguasClaras ? 'Águas Claras' : cidade,
    address: endereco,
    em_aguas_claras: ehAguasClaras,
    local_conhecido: !!cidade,
    images: imgs.slice(0, 3),
    description: '',
    features: '',
    published_at: recebido,
    published_approx: true,
    via: 'alerta',
  };
}

// ------------------------------------------------------------------ regra de preço (igual à do radar)

function lerCriterios() {
  try {
    const r = UrlFetchApp.fetch('https://raw.githubusercontent.com/' + REPO + '/main/config.json', { muteHttpExceptions: true });
    const c = JSON.parse(r.getContentText());
    return { ideal: c.orcamento_ideal || 2570, limite: c.orcamento_limite || 2600 };
  } catch (e) {
    return { ideal: 2570, limite: 2600 };
  }
}

function brl(v) { return v == null ? '?' : 'R$ ' + Math.round(v).toLocaleString('pt-BR'); }

function classificar(a, c) {
  const notas = [];
  // Fora de Águas Claras: descarta. (Alguns e-mails, como os do Imóvelweb, trazem sugestões de outros bairros.)
  if (!a.em_aguas_claras && a.local_conhecido) return null;
  if (!a.em_aguas_claras) notas.push('O alerta não mostrou o bairro. Confira se é em Águas Claras.');
  if (!a.rent) {
    // O e-mail não trouxe o preço: avisa mesmo assim, porque o alerta já veio filtrado pelo site.
    return { tier: 'atencao', total: null, notes: ['O e-mail do alerta não mostrou o preço. Confira no anúncio.'].concat(notas) };
  }
  if (a.rent > c.limite) return null;
  if (!a.condo) {
    notas.push('Condomínio não informado no alerta. Confirme o valor antes.');
    return { tier: 'atencao', total: a.rent, notes: notas };
  }
  const total = a.rent + a.condo;
  if (total > c.limite) return null;
  if (total > c.ideal) {
    notas.push('Total ' + brl(total) + ': acima do ideal (' + brl(c.ideal) + '), mas dentro do limite de ' + brl(c.limite) + '.');
    return { tier: 'atencao', total: total, notes: notas };
  }
  return { tier: notas.length ? 'atencao' : 'ok', total: total, notes: notas };
}

// ------------------------------------------------------------------ memória dos anúncios já vistos

function lerVistos() {
  const p = PropertiesService.getScriptProperties().getProperty('VISTOS');
  const v = p ? JSON.parse(p) : {};
  const limite = Date.now() - 60 * 24 * 3600 * 1000; // esquece depois de 60 dias
  Object.keys(v).forEach(k => { if (v[k] < limite) delete v[k]; });
  return v;
}
function salvarVistos(v) {
  PropertiesService.getScriptProperties().setProperty('VISTOS', JSON.stringify(v));
}

// ------------------------------------------------------------------ site (GitHub)

function salvarNoSite(novos) {
  const token = PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN');
  if (!token) { Logger.log('Sem GITHUB_TOKEN: anúncios não foram para o site.'); return; }
  const api = 'https://api.github.com/repos/' + REPO + '/contents/' + ARQUIVO_SITE;
  const headers = { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json' };
  for (let tentativa = 0; tentativa < 3; tentativa++) {
    let sha = null, dados = { listings: [] };
    const atual = UrlFetchApp.fetch(api, { headers: headers, muteHttpExceptions: true });
    if (atual.getResponseCode() === 200) {
      const j = JSON.parse(atual.getContentText());
      sha = j.sha;
      dados = JSON.parse(Utilities.newBlob(Utilities.base64Decode(j.content.replace(/\s/g, ''))).getDataAsString('UTF-8'));
    }
    const agora = new Date().toISOString();
    const limite = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();
    const porId = {};
    (dados.listings || []).filter(x => (x.first_seen || '') >= limite).forEach(x => { porId[x.id] = x; });
    novos.forEach(n => { const v = porId[n.id]; porId[n.id] = Object.assign({ first_seen: v ? v.first_seen : agora, last_seen: agora }, n); });
    dados.listings = Object.keys(porId).map(k => porId[k]).sort((a, b) => (b.first_seen || '').localeCompare(a.first_seen || ''));
    dados.updated_at = agora;
    const corpo = { message: 'alertas por e-mail: ' + novos.length + ' anúncio(s)', content: Utilities.base64Encode(JSON.stringify(dados, null, 1), Utilities.Charset.UTF_8) };
    if (sha) corpo.sha = sha;
    const r = UrlFetchApp.fetch(api, { method: 'put', headers: headers, contentType: 'application/json', payload: JSON.stringify(corpo), muteHttpExceptions: true });
    if (r.getResponseCode() < 300) return;
    if (r.getResponseCode() !== 409) { Logger.log('GitHub respondeu ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 200)); return; }
    Utilities.sleep(1500); // outra gravação ao mesmo tempo: tenta de novo
  }
}

// ------------------------------------------------------------------ WhatsApp

function montarMensagem(novos) {
  const porSite = {};
  novos.forEach(n => { porSite[n.source_name] = (porSite[n.source_name] || 0) + 1; });
  const resumo = Object.keys(porSite).map(k => porSite[k] + ' no ' + k).join(', ');
  const linhas = ['🏠 *' + novos.length + (novos.length === 1 ? ' novo anúncio' : ' novos anúncios') + '* em Águas Claras (' + resumo + ')', ''];
  novos.slice(0, 6).forEach(n => {
    const icone = n.tier === 'ok' ? '✅' : '⚠️';
    let l = icone + ' *' + (n.total ? brl(n.total) : 'preço no anúncio') + '*';
    if (n.condo) l += ' (' + brl(n.rent) + ' + cond. ' + brl(n.condo) + ')';
    linhas.push(l);
    const d = [];
    if (n.bedrooms != null) d.push(n.bedrooms + ' qto');
    if (n.area) d.push(n.area + ' m²');
    d.push(n.source_name);
    linhas.push('   ' + d.join(' · '));
    if (n.tier !== 'ok' && n.notes && n.notes[0]) linhas.push('   _' + n.notes[0] + '_');
    linhas.push('   ' + n.url);
  });
  if (novos.length > 6) linhas.push('…e mais ' + (novos.length - 6) + '.');
  linhas.push('', '👉 Ver todos: ' + URL_SITE);
  return linhas.join('\n');
}

function enviarWhatsApp(texto) {
  const conf = PropertiesService.getScriptProperties().getProperty('WHATSAPP') || '';
  conf.split(',').map(s => s.trim()).filter(Boolean).forEach(par => {
    const i = par.indexOf(':');
    if (i < 0) return;
    const fone = par.slice(0, i).replace(/\D/g, '');
    const chave = par.slice(i + 1).trim();
    const url = 'https://api.callmebot.com/whatsapp.php?phone=' + fone + '&text=' + encodeURIComponent(texto) + '&apikey=' + encodeURIComponent(chave);
    try { UrlFetchApp.fetch(url, { muteHttpExceptions: true }); } catch (e) { Logger.log('WhatsApp falhou para final ' + fone.slice(-4)); }
    Utilities.sleep(2000);
  });
}
