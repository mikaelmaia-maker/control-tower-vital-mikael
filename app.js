/* Tela e fontes de dados. Nada de dado operacional é gravado no repositório. */
const MM = 'https://mm.grlogapp.com.br', HUB = 'https://vital-ops-hub.vercel.app';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const hora = t => t === null ? '—' : new Date(t).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const dur = m => m === null ? '' : (m < 0 ? '-' : '') + Math.floor(Math.abs(m) / 60) + 'h' + String(Math.abs(m) % 60).padStart(2, '0');

let visiveis = [], cargas = [], veiculos = new Map(), origens = {}, lista = [], filtro = {}, sel = null, cliente = 'SHOPEE', mapa, camada, hubEm = 0, mmEm = 0;

/* ---- rotas: fila de 1 por segundo com cache; só coordenadas saem do navegador ---- */
const cache = new Map(), fila = new Map(), pedidas = new Set();
const chave = (a, b) => [a.lat.toFixed(3), a.lng.toFixed(3), b.lat.toFixed(4), b.lng.toFixed(4)].join();
function rota(a, b) {
  const k = chave(a, b), c = cache.get(k);
  if (c && (!c.estimado || Date.now() - c.em < 120000)) return c;
  pedidas.add(k);
  if (!fila.has(k)) fila.set(k, [a, b]);
  if (c) return c;
  /* carro andou: mantém a rota do ponto mais próximo (até 10 km) enquanto recalcula, sem voltar para "Calculando" */
  let perto = null, menor = 10;
  for (const v of cache.values()) if (v.b && v.b.lat === b.lat && v.b.lng === b.lng) { const d = reta(v.a, a); if (d < menor) { menor = d; perto = v; } }
  fila.get(k)[2] = !perto;
  return perto;
}
/* Traçado das ruas. Em rota longa, pontos a menos de 40 m um do outro são descartados para o mapa não pesar. */
function tracado(pontos) {
  const l = pontos.map(p => [p[1], p[0]]);
  if (l.length < 1500) return l;
  const s = [l[0]];
  for (const p of l) { const u = s[s.length - 1]; if (reta({ lat: u[0], lng: u[1] }, { lat: p[0], lng: p[1] }) > 0.04) s.push(p); }
  return s;
}
async function proximaRota() {
  /* quem ainda não tem nenhuma distância passa na frente de quem só andou um pouco */
  const item = [...fila].find(([, v]) => v[2]) || fila.entries().next().value;
  if (item) {
    const [k, [a, b]] = item;
    try {
      const r = await fetch(`https://router.project-osrm.org/route/v1/driving/${a.lng},${a.lat};${b.lng},${b.lat}?overview=full&geometries=geojson`, { signal: AbortSignal.timeout(8000) });
      const j = await r.json();
      cache.set(k, { a, b, km: Math.round(j.routes[0].distance / 100) / 10, min: j.routes[0].duration / 60, linha: tracado(j.routes[0].geometry?.coordinates || []) });
    } catch {
      const km = reta(a, b) * 1.3;
      cache.set(k, { a, b, km: Math.round(km * 10) / 10, min: km / CFG.VEL_MEDIA_KMH * 60 / CFG.FATOR_CARRETA, estimado: true, em: Date.now() });
    }
    fila.delete(k);
    desenhar();
  }
  setTimeout(proximaRota, 1100);
}

/* Só toca na tela o que mudou: atualização sem piscar. */
const pintado = new Map();
function pintar(sel, html) {
  html = tx(html);
  if (pintado.get(sel) === html) return;
  pintado.set(sel, html);
  $(sel).innerHTML = html;
}
const nomeSt = s => (s.charAt(0) + s.slice(1).toLowerCase()).replace('mmrisk', 'MMRisk');
const relogio = t => new Date(t).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo' });

function selos() {
  for (const [id, nome, t] of [['#hub', 'Hubs', hubEm], ['#mm', 'MMRisk', mmEm]]) {
    const el = $(id), viva = t && Date.now() - t < 180000;
    el.classList.toggle('ok', !!viva);
    el.title = t ? nome + ': dados de ' + relogio(t) : nome + ' não conectado. Clique para abrir.';
  }
  /* O horário é o da fonte mais atrasada: nunca parece mais novo do que os dados são. */
  const fontes = [['Hubs', hubEm], ['MMRisk', mmEm]], ligadas = fontes.filter(f => f[1]);
  const paradas = fontes.filter(([, t]) => !t || Date.now() - t >= 180000);
  $('#atualizado').textContent = ligadas.length ? 'Atualizado às ' + relogio(Math.min(...ligadas.map(f => f[1]))) : 'Aguardando dados';
  const aviso = $('#aviso');
  aviso.hidden = !paradas.length;
  aviso.classList.toggle('alerta', ligadas.length > 0);
  aviso.textContent = ligadas.length
    ? 'Atenção: ' + paradas.map(([n, t]) => n + (t ? ' sem atualização desde ' + relogio(t) : ' não conectado')).join(' e ') + '. Os números podem estar desatualizados.'
    : 'Sem dados ainda. Clique em Hubs e em MMRisk, no alto à direita, e use o favorito em cada aba.';
}
const kmTxt = x => x.km === null ? 'distância indisponível' : x.km.toLocaleString('pt-BR') + ' km';
/* Resumo de viagem usado no mapa, na lista e nos alertas. */
const prazo = x => hora(x.programada) + (x.antes ? ' (alterado, antes ' + x.antes + ')' : '');
const viagem = x => x.status === 'SEM SINAL' && x.km !== null ? 'Faltavam ' + kmTxt(x) + ' no último sinal, ' + hora(x.sinal)
  : x.status === 'NA ORIGEM' || x.km === 0 ? 'Na origem' : x.km === null ? 'Sem previsão' : 'Faltam ' + kmTxt(x) + ' · chega ' + hora(x.chegada);
/* origem: caminho até a coleta; destino: caminho até a entrega. As telas são as mesmas. ?visao=destino abre direto */
let visao = 'origem';
const noDestino = () => visao === 'destino';
const TROCAS = [[/Cadastrar coordenada da origem/g, 'Cadastrar endereço do destino'], [/Confirmar saída do motorista/g, 'Acompanhar o motorista de perto'], [/Sem origem/g, 'Destino sem endereço'], [/sem origem/g, 'destino sem endereço'], [/ETA origem/g, 'prazo no destino'],
  [/coletam em/g, 'chegam em'], [/Coletas (por|do)/g, 'Chegadas $1'], [/Sem coletas/g, 'Sem chegadas'], [/a caminho da coleta/g, 'a caminho do destino'], [/Local de carregamento/g, 'Destino'], [/Cargas por origem/g, 'Cargas por destino'], [/<dt>Coleta<\/dt>/g, '<dt>Destino</dt>'],
  [/\bna origem\b/g, 'no destino'], [/\bNa origem\b/g, 'No destino'], [/\bda origem\b/g, 'do destino'], [/ · coleta /g, ' · prazo ']];
/* mesmo texto das telas da origem, dito para o destino */
const tx = s => noDestino() ? TROCAS.reduce((t, [de, para]) => t.replace(de, para), String(s)) : String(s);
/* quem conta no mapa e nos alertas: na origem, o que está programado; no destino, quem já está na estrada */
const conta = x => noDestino() ? x.emRota : programada(x);
function trocarVisao(v) {
  if (v === visao) return;
  visao = v; sel = null; boletim = null; enquadrado = false; verImportantes = false;
  $('#nAlertas').textContent = ''; $('#toast').hidden = true;
  for (const b of $('#visoes').children) b.classList.toggle('sel', b.dataset.visao === v);
  const d = noDestino();
  LISTAS.cod[0] = d ? 'Destino' : 'Origem';
  $('#f-cod input').placeholder = d ? 'Pesquisar destino' : 'Pesquisar origem';
  $('#busca').placeholder = 'Buscar LT, placa, motorista, ' + (d ? 'destino' : 'origem') + ' ou local';
  $('#tOrigem').textContent = d ? 'Cargas por destino' : 'Cargas por origem';
  $('#cOrigem').textContent = d ? 'Destino' : 'Origem';
  $('#cColeta').textContent = d ? 'Prazo' : 'Coleta';
  limparFiltros(); emitirAlerta(true);
}
let aba = 'geral', nomes = true, rastros = false, enquadrado = false;
let trilhas = {};
localStorage.removeItem('ct-trilhas'); localStorage.removeItem('ct-script'); // apaga o que versões antigas gravaram
const ponto = c => `<i class="dot" style="--c:${c}"></i>`;
const corDe = s => grupoDe(s).cor;
const corPlaca = p => `hsl(${[...p].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7)} 70% 38%)`;

function desenhar() {
  const agora = Date.now();
  pedidas.clear();
  /* cada visão calcula só as próprias rotas */
  const daVisao = ordenar(noDestino() ? destinos.map(r => avaliarDestino(r, veiculos, origens, agora, rota)) : conflitos(cargas.map(r => avaliar(r, veiculos, origens, agora, rota))));
  geral = marcarParada(daVisao, paradoDesde, agora);
  /* posição que já mudou não precisa mais de rota */
  for (const k of fila.keys()) if (!pedidas.has(k)) fila.delete(k);
  vigiar();
  mostrarDisponiveis(agora);
  lista = doCliente(daVisao, cliente);
  pintar('#clientes', Object.entries(CLIENTES).map(([k, v]) => `<button data-c="${k}" class="${k === cliente ? 'sel' : ''}">${v}<small>${doCliente(daVisao, k).length}</small></button>`).join(''));
  selos();
  const base = filtrar(lista, { ...filtro, status: '' });
  const vis = filtrar(lista, filtro).filter(x => !filtro.grupo || grupoDe(x.status).id === filtro.grupo);
  visiveis = vis;
  const marca = filtro.status ? nomeSt(filtro.status) : filtro.grupo ? GRUPOS.find(g => g.id === filtro.grupo).nome : '';
  $('#marca').hidden = !marca;
  $('#marca').textContent = marca + '  ✕';
  const r = resumo(base, agora);
  const cartao = (g, nome, valor, nota, cor, fixo) => `<button class="kpi ${!fixo && g && filtro.grupo === g ? 'sel' : ''}" data-g="${g}"><span>${cor ? ponto(cor) : ''}${nome}</span><b>${valor}</b><em>${nota}</em></button>`;
  const pct = n => r.total ? Math.round(n / r.total * 100) + '% das cargas' : '—';
  pintar('#kpis', cartao('', 'Cargas abertas', r.total, r.proximas24 + ' coletam em 24 h') +
    cartao('', 'Com localização', r.cobertura + '%', r.comSinal + ' de ' + r.total + ' com posição', '', true) +
    ['critico', 'atencao', 'cego', 'veiculo', 'ok'].map(id => GRUPOS.find(g => g.id === id)).map(g => cartao(g.id, g.nome, r.porGrupo[g.id], pct(r.porGrupo[g.id]), g.cor)).join(''));

  pintar('#acoes', r.acoes.map(a => `<button class="acao" data-s="${a.status}">${ponto(corDe(a.status))}<span>${a.acao}</span><b>${a.n}</b><small>${a.vencidas ? a.vencidas + (a.vencidas > 1 ? ' vencidas' : ' vencida') : a.horas === null ? '' : 'em ' + a.horas + ' h'}</small></button>`).join('') ||
    '<p class="corpo">Nenhuma ação pendente.</p>');

  if (aba === 'geral') {
  pintar('#mix', GRUPOS.filter(g => r.porGrupo[g.id]).map(g => `<button data-g="${g.id}" class="${filtro.grupo === g.id ? 'sel' : ''}" style="flex-grow:${r.porGrupo[g.id]};--c:${g.cor}" title="${g.nome}: ${r.porGrupo[g.id]}. Clique para ver"><i></i><span>${g.nome} <b>${r.porGrupo[g.id]}</b></span></button>`).join(''));
  const porCod = [...new Set(base.map(x => x.cod))].map(c => [c, base.filter(x => x.cod === c)]).sort((a, b) => b[1].length - a[1].length);
  const maior = porCod.length ? porCod[0][1].length : 1;
  pintar('#porOrigem', porCod.map(([c, l]) => `<button class="barra" data-cod="${esc(c)}" title="Ver cargas de ${esc(c)}"><span>${esc(c.replace(/^PEGAKI /, ''))}</span><div class="pilha" style="width:${l.length / maior * 100}%">` +
    GRUPOS.map(g => { const n = l.filter(x => g.st.includes(x.status)).length; return n ? `<i style="flex:${n};--c:${g.cor}" title="${esc(c)} · ${g.nome}: ${n}"></i>` : ''; }).join('') +
    `</div><b>${l.length}</b></button>`).join(''));
  pintar('#legenda', GRUPOS.map(g => `<span>${ponto(g.cor)}${g.nome}</span>`).join(''));

  grafico(base);
  }
  if (aba === 'alertas') pintar('#alertas', boletim ? '<p class="corpo topo-avisos">' + esc(boletim.titulo) + '<button data-limpar>Limpar avisos</button></p>' + boletim.linhas.map(l => `<div class="alerta ${l.nivel}"><b>${esc(l.titulo)}</b><span>${esc(l.texto)}</span></div>`).join('') : '<p class="corpo">O primeiro relatório sai assim que o Hubs e o MMRisk estiverem atualizados.</p>');
  /* lateral do mapa: quem ainda tem de chegar, pela hora do ETA origem (até 2 h de atraso); alertas só no botão */
  const imp = aba === 'mapa' ? urgentes().filter(i => i.x.cliente === cliente) : [];
  const motivo = new Map(imp.map(i => [i.x.id, i.texto]));
  const lado = verImportantes ? vis.filter(x => motivo.has(x.id)) : vis.filter(x => conta(x) && x.motorista && (noDestino() || x.programada >= Date.now() - 2 * 36e5));
  lado.sort((a, b) => (a.programada ?? 8e15) - (b.programada ?? 8e15));
  if (aba === 'mapa') pintar('#bImp', verImportantes ? '← Voltar para as chegadas' : 'Alertas importantes <b>' + imp.length + '</b>');
  if (aba === 'mapa') pintar('#lista', lado.map(x => `<button class="mot ${x.id === sel ? 'sel' : ''}" data-id="${x.id}">${ponto(corDe(x.status))}<span><b>${esc(x.motorista || 'Sem motorista')}</b><small>${esc(x.placa || 'sem placa')} · ${esc(x.cod)} · ${nomeSt(x.status)}</small></span><span class="viagem"><b>${hora(x.programada)}</b>${verImportantes ? '<small class="motivo">' + motivo.get(x.id) + '</small>' : ''}${x.naOrigem || x.status === 'NA ORIGEM' ? '<small class="naorigem">Na origem' + (x.sinal ? ' · última atualização ' + hora(x.sinal) : '') + '</small>' : '<small>' + viagem(x) + '</small>'}<small>${movimento(x)}</small><small>${x.antes ? 'alterado, antes ' + x.antes + ' · ' : ''}ignição ${x.ign || 'sem informação'}</small></span></button>`).join('') ||
    '<p class="corpo">' + (verImportantes ? 'Nenhum alerta importante agora.' : 'Nenhum motorista para chegar nos filtros.') + '</p>');

  if (aba === 'cargas') pintar('#view-cargas tbody', vis.map(x => `<tr data-id="${x.id}">
    <td title="${esc(x.obs.join(' | '))}"><span class="st">${ponto(corDe(x.status))}${nomeSt(x.status)}</span>${x.aviso ? '<small class="nota">' + esc(x.aviso) + '</small>' : ''}</td>
    <td><b>${esc(x.placa || '—')}</b></td><td>${esc(x.lt)}</td><td>${esc(x.motorista || '—')}</td><td title="${esc(x.end || '')}">${esc(x.cod)}${x.de ? '<small class="nota">vem de ' + esc(x.de) + (x.parada ? ' · ' + esc(x.parada) : '') + '</small>' : ''}</td><td title="${esc(prazo(x))}">${hora(x.programada)}${x.antes ? ' *' : ''}</td>
    <td>${x.km === null ? '—' : x.km.toLocaleString('pt-BR') + (x.estimado ? ' km*' : ' km')}</td><td>${dur(x.min) || '—'}</td><td>${hora(x.chegada)}</td>
    <td>${dur(x.folga) || '—'}</td><td>${x.sinal === null ? '—' : hora(x.sinal)}</td><td class="local" title="${esc(x.local)}">${esc(x.local)}</td></tr>`).join('') ||
    '<tr><td colspan="12">Nenhuma carga para os filtros atuais.</td></tr>');
  desenharMapa(vis.filter(conta));
}

/* Mapa: cada ponto é criado uma vez e depois só movido. Popup e zoom não se perdem. */
const marcas = new Map();
let vistaFiltro = '';
function marca(chave, assinatura, criar, mover) {
  let m = marcas.get(chave);
  if (m && m.assinatura !== assinatura) { camada.removeLayer(m.camada); m = null; }
  if (!m) { m = { assinatura, camada: criar().addTo(camada) }; marcas.set(chave, m); }
  else mover?.(m.camada);
  m.viva = true;
}
function fichaDe(x) {
  const cor = corDe(x.status);
  const linhaDado = (rotulo, valor) => `<dt>${rotulo}</dt><dd>${valor}</dd>`;
  return `<div class="ficha" style="--c:${cor}"><header><b>${esc(x.motorista || 'Sem motorista')}</b><small>${esc(x.placa || 'sem placa')} · ${nomeSt(x.status)}</small></header>
      <div class="destaque"><p><b>${x.km === null ? '—' : esc(kmTxt(x))}</b>faltam</p><p><b>${x.status === 'NA ORIGEM' ? 'na origem' : hora(x.chegada)}</b>chegada prevista</p><p><b>${hora(x.programada)}</b>${x.antes ? 'ETA origem · antes ' + x.antes : 'ETA origem'}</p></div>
      <dl>${linhaDado('Coleta', esc(x.cod))}${x.end ? linhaDado('Endereço', esc(x.end)) : ''}${x.parada ? linhaDado('Rota', esc(x.parada)) : ''}${linhaDado('Folga', dur(x.folga) || '—')}${linhaDado('Movimento', movimento(x))}${linhaDado('Ignição', x.ign || 'sem informação')}${linhaDado('Sinal', hora(x.sinal))}${linhaDado('Local', esc(x.local) || '—')}</dl></div>`;
}
/* Traçado pelas ruas a partir de onde o caminhão está: o trecho já percorrido sai da linha. Sem traçado, volta a reta. */
function caminho(x) {
  const l = x.linha || [], fim = [x.origem.lat, x.origem.lng], aqui = [x.pos.lat, x.pos.lng];
  if (l.length < 2) return [aqui, fim];
  const c = Math.cos(x.pos.lat * Math.PI / 180);
  let i = 0, menor = Infinity;
  for (let n = 0; n < l.length; n++) { const d = (l[n][0] - x.pos.lat) ** 2 + ((l[n][1] - x.pos.lng) * c) ** 2; if (d < menor) { menor = d; i = n; } }
  return [aqui, ...l.slice(i), fim];
}
function desenharMapa(vis) {
  if (!mapa || aba !== 'mapa') return;
  const agoraFiltro = JSON.stringify(filtro);
  if (agoraFiltro !== vistaFiltro) { vistaFiltro = agoraFiltro; enquadrado = false; }
  for (const m of marcas.values()) m.viva = false;
  const pontos = [], feitas = new Set();
  const porPlaca = [...vis].sort((a, b) => (b.id === sel) - (a.id === sel));
  const icone = (html, classe) => L.divIcon({ html, className: classe, iconSize: [0, 0] });
  for (const x of porPlaca) {
    if (x.origem && !feitas.has('o' + x.cod)) {
      feitas.add('o' + x.cod);
      pontos.push(x.origem);
      const daqui = vis.filter(y => y.cod === x.cod), indo = new Set(daqui.filter(y => y.pos).map(y => y.placa)).size;
      const html = `<div class="origem"><b>${esc(x.cod.replace(/^PEGAKI /, ''))}</b><small>${indo} de ${daqui.length} com posição</small></div>`;
      marca('o' + x.cod, html, () => L.marker(x.origem, { icon: icone(html, 'pino'), zIndexOffset: 500 }));
    }
    if (!x.placa || feitas.has('p' + x.placa)) continue;
    feitas.add('p' + x.placa);
    const t = trilhas[x.placa] || [], forte = x.id === sel, cor = corDe(x.status);
    if ((rastros || forte) && t.length > 1) {
      const linha = t.map(p => [p[0], p[1]]);
      marca('t' + x.placa, String(forte), () => L.polyline(linha, { color: corPlaca(x.placa), weight: forte ? 4 : 2, opacity: forte ? 1 : .6 }).bindTooltip(esc(x.placa) + ' · desde ' + hora(t[0][2])), l => l.setLatLngs(linha));
    }
    if (!x.pos) continue;
    pontos.push(x.pos);
    /* ligação caminhão → coleta, na cor da situação: mostra quem vai para onde */
    if (x.origem && x.km > 0) {
      const via = caminho(x), pelasRuas = via.length > 2;
      if (forte && pelasRuas) marca('c' + x.placa, '', () => L.polyline(via, { color: '#fff', weight: 9, opacity: .9, lineJoin: 'round', lineCap: 'round', interactive: false }), l => l.setLatLngs(via));
      marca('d' + x.placa, [forte, cor, sel !== null, pelasRuas].join(),
        () => L.polyline(via, { color: cor, weight: forte ? 5 : 2.5, opacity: forte ? 1 : sel !== null ? .15 : .6, dashArray: pelasRuas ? null : '4 6', lineJoin: 'round', lineCap: 'round', interactive: false }),
        l => l.setLatLngs(via));
    }
    const quem = (x.motorista || x.placa).split(' ')[0];
    const onde = x.status === 'NA ORIGEM' ? tx('na origem') : x.km === null ? tx(nomeSt(x.status).toLowerCase()) : Math.round(x.km).toLocaleString('pt-BR') + ' km';
    const html = `<div class="truck ${forte ? 'forte' : ''}" style="--c:${cor}"><i class="${x.vel > 0 ? 'anda' : ''}">${x.vel > 0 ? x.vel : x.vel === 0 ? 'P' : '?'}</i>${nomes || forte ? `<span><b>${esc(quem)}</b> ${esc(onde)}</span>` : ''}</div>`;
    marca('v' + x.placa, '', () => {
      const m = L.marker(x.pos, { icon: icone(html, 'pino'), zIndexOffset: forte ? 1000 : 0 }).on('click', () => { sel = m.carga; desenhar(); });
      m.carga = x.id; m.html = html; return m;
    }, m => {
      m.carga = x.id; m.setLatLng(x.pos); m.setZIndexOffset(forte ? 1000 : 0);
      if (m.html !== html) { m.html = html; m.setIcon(icone(html, 'pino')); }
    });
  }
  const escolhido = lista.find(x => x.id === sel);
  $('#ficha').hidden = !escolhido;
  if (escolhido) pintar('#ficha', '<button data-fechar aria-label="Fechar">×</button>' + fichaDe(escolhido));
  for (const [k, m] of marcas) if (!m.viva) { camada.removeLayer(m.camada); marcas.delete(k); }
  if (!enquadrado && pontos.length) { mapa.fitBounds(L.latLngBounds(pontos), { padding: [40, 40], maxZoom: 12 }); enquadrado = true; }
}
/* Colunas empilhadas pela situação: por dia; com um único dia filtrado, por faixa de 3 horas. */
function grafico(base) {
  const umDia = filtro.de && filtro.de === filtro.ate;
  const horaDe = x => Number(new Date(x.programada).toLocaleString('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', hourCycle: 'h23' }));
  const semana = d => new Date(d + 'T12:00:00Z').toLocaleDateString('pt-BR', { weekday: 'short', timeZone: 'UTC' }).replace('.', '');
  const grupos = umDia
    ? Array.from({ length: 8 }, (_, i) => ({ d: '', nome: String(i * 3).padStart(2, '0') + 'h', sub: 'às ' + String(i * 3 + 3).padStart(2, '0') + 'h', l: base.filter(x => x.programada !== null && Math.floor(horaDe(x) / 3) === i) }))
    : [...new Set(base.map(x => x.data).filter(Boolean))].sort().slice(-14).map(d => ({ d, nome: d.slice(8) + '/' + d.slice(5, 7), sub: d === hojeBR() ? 'hoje' : semana(d), hoje: d === hojeBR(), l: base.filter(x => x.data === d) }));
  const pico = Math.max(1, ...grupos.map(g => g.l.length));
  $('#tGraf').textContent = tx(umDia ? 'Coletas do dia por horário' : 'Coletas por dia');
  pintar('#graf', !base.length ? '<p>Sem coletas para mostrar.</p>' : grupos.map(c => `<button class="col ${c.hoje ? 'hoje' : ''}" data-d="${c.d}" ${c.d ? 'title="Ver este dia"' : ''}>
    <b>${c.l.length || ''}</b><span class="area-col"><span style="height:${c.l.length / pico * 100}%">${GRUPOS.map(g => { const n = c.l.filter(x => g.st.includes(x.status)).length; return n ? `<i style="flex:${n};--c:${g.cor}" title="${g.nome}: ${n}"></i>` : ''; }).join('')}</span></span>
    <span>${c.nome}</span><small>${c.sub}</small></button>`).join(''));
}

function mostrar(v) {
  aba = v;
  for (const b of $('#abas').children) b.classList.toggle('sel', b.dataset.v === v);
  for (const n of ['geral', 'mapa', 'cargas', 'alertas', 'disp']) $('#view-' + n).hidden = n !== v;
  if (v === 'mapa') mapa?.invalidateSize();
  desenhar();
}

function focar(id) {
  sel = id;
  enquadrado = true;
  vistaFiltro = JSON.stringify(filtro);
  mostrar('mapa');
  const x = lista.find(y => y.id === id);
  const pts = [x?.pos, x?.origem].filter(Boolean);
  if (pts.length && mapa) mapa.fitBounds(L.latLngBounds(pts), { paddingTopLeft: [60, 80], paddingBottomRight: [360, 90], maxZoom: 13 });
}
/* ---- alertas a cada 15 minutos, mostrados aqui e dentro do Hubs ---- */
const INTERVALO_ALERTA = 15 * 60000;
let verImportantes = false;
let destinos = [], viagens = [], geral = [], ultimoAuto = 0;
const paradoDesde = new Map(), sabidos = new Set();
const urgentes = () => importantes(geral.filter(conta), paradoDesde, Date.now()).filter(i => !limpos.has(i.x.id));
const linhaViagem = ({ x, v, nivel, folga, quem }) => ({ nivel,
  titulo: (nivel === 'ruim' ? 'CONFLITO: ainda em viagem' : nivel === 'atencao' ? 'Risco: viagem termina em cima da coleta' : 'Em viagem, não dá para confirmar') + ' · ' + (x.motorista || 'Sem motorista') + ' · ' + (x.placa || 'sem placa'),
  texto: 'Viagem ' + v.lt + ' (' + v.status.toLowerCase() + ') até ' + (v.cidade || v.cod) + ', término previsto ' + hora(v.fim) + ' · coleta ' + x.lt + ' em ' + x.cod + ' às ' + hora(x.programada) +
    (folga === null ? ' · sem horário de término' : folga < 0 ? ' · atraso estimado ' + dur(-folga) : ' · folga ' + dur(folga)) + ' · mesmo(a) ' + quem });
let boletim = null, hubJanela = null, prazoAviso;
const fecharAviso = () => { $('#toast').hidden = true; };
/* clicar em qualquer lugar fora do aviso também fecha */
addEventListener('click', e => { if (!$('#toast').contains(e.target)) fecharAviso(); }, true);
function emitirAlerta(forcar) {
  const agora = Date.now(), fresco = t => t && agora - t < 180000;
  if (!hubEm || (!forcar && boletim && agora - boletim.em < INTERVALO_ALERTA)) return;
  const parado = !fresco(hubEm) || !fresco(mmEm);
  /* sem as duas fontes em dia não há previsão; o primeiro relatório espera as rotas */
  if (!parado && lista.some(x => x.status === 'CALCULANDO')) return;
  if (parado && !boletim && (!mmEm && performance.now() < 90000)) return;
  /* coleta vencida há mais de um dia e aviso já limpo não voltam */
  const vale = x => !limpos.has(x.id) && (x.programada === null || x.programada > agora - 864e5);
  const itens = parado ? [] : relatorio(lista.filter(conta)).filter(i => vale(i.x));
  const n = v => itens.filter(i => i.nivel === v).length;
  const emViagem = parado || noDestino() ? [] : conflitosViagem(lista.filter(programada), viagens, origens, veiculos, agora).filter(i => !limpos.has(i.x.id));
  const imp = parado ? [] : urgentes(), novos = imp.filter(i => !sabidos.has(i.chave));
  imp.forEach(i => sabidos.add(i.chave));
  /* abre sozinho só com caso importante novo ou na volta dos 15 minutos */
  const abrir = novos.length > 0 || agora - ultimoAuto >= INTERVALO_ALERTA;
  const linhas = parado
    ? [{ nivel: 'ruim', titulo: 'Sem previsão: ' + (!fresco(mmEm) ? 'MMRisk' : 'Hubs') + ' desatualizado', texto: 'Entre no sistema e clique no favorito KMS Coletor para voltar a atualizar.' }]
    : imp.map(({ x, tipo, texto }) => ({ nivel: tipo === 'confirmar' ? 'atencao' : 'ruim', titulo: 'IMPORTANTE: ' + texto + ' · ' + (x.motorista || 'Sem motorista') + ' · ' + (x.placa || 'sem placa'), texto: CLIENTES[x.cliente] + ' · ' + x.cod + ' · LT ' + x.lt + ' · ETA origem ' + prazo(x) + ' · ' + viagem(x) })).concat(emViagem.map(linhaViagem),itens.map(({ x, nivel, veredito, maisPerto }) => ({ nivel,
      titulo: veredito + ' · ' + (x.motorista || 'Sem motorista') + ' · ' + x.placa + (maisPerto ? ' · mais próximo de ' + x.cod : ''),
      texto: x.cod + ' · LT ' + x.lt + ' · ETA origem ' + prazo(x) + ' · ' + viagem(x) + ' · ' + movimento(x) + ' · ignição ' + (x.ign || 'sem informação') })));
  boletim = { em: agora, parado, linhas, abrir, chaves: imp.map(i => i.chave), ids: emViagem.concat(itens).map(i => i.x.id), graves: parado ? 1 : n('ruim') + n('atencao') + emViagem.length,
    titulo: CLIENTES[cliente] + (noDestino() ? ' · Destino' : '') + ' · Relatório das ' + relogio(agora) + (parado ? '' : ': ' + emViagem.length + ' afetadas por viagem em andamento, ' + n('ruim') + ' não chegam, ' + n('atencao') + ' no limite, ' + n('cego') + ' sem previsão, ' + n('ok') + ' com folga') };
  $('#nAlertas').textContent = boletim.graves || '';
  if (abrir) {
    ultimoAuto = agora;
    $('#toast').textContent = tx(novos.length ? novos.length + ' aviso(s) importante(s): ' + novos[0].texto + ' · ' + (novos[0].x.motorista || novos[0].x.placa) : boletim.titulo);
    $('#toast').hidden = false;
    clearTimeout(prazoAviso); prazoAviso = setTimeout(fecharAviso, 30000);
  }
  enviarBoletim();
  desenhar();
}
/* vale enquanto a página estiver aberta: nada é gravado no navegador */
const limpos = new Set();
function limparAvisos() {
  if (!boletim) return;
  boletim.ids?.forEach(id => limpos.add(id));
  Object.assign(boletim, { em: Date.now(), ids: [], linhas: [], graves: 0, titulo: 'Avisos limpos às ' + relogio(Date.now()) + '. Só aparecem avisos novos.' });
  $('#nAlertas').textContent = '';
  fecharAviso(); enviarBoletim(); desenhar();
}
addEventListener('click', e => { if (e.target.closest?.('[data-limpar]')) limparAvisos(); });
function enviarBoletim() {
  if (boletim && hubJanela && !hubJanela.closed) hubJanela.postMessage({ tipo: 'alertas', boletim }, HUB);
}
/* se as fontes voltam depois de um aviso de parada, o relatório sai na hora */
const conferirAlerta = () => emitirAlerta((boletim && urgentes().some(i => !sabidos.has(i.chave))) || boletim?.parado && Date.now() - hubEm < 180000 && Date.now() - mmEm < 180000);

/* ---- disponíveis na região: todos os clientes, recalculado a cada atualização ---- */
let chegadas = null, proximas = [];
const pontoChegada = r => r.cliente === 'PEGAKI' ? PEGAKI_DESTINOS[destinoPegaki(r)] : DESTINOS[siglas(r.cod_destino).at(-1)];
function mostrarDisponiveis(agora) {
  const l = disponiveis(chegadas, proximas, veiculos, agora, pontoChegada);
  $('#nDisp').textContent = chegadas ? l.length : '';
  const situacao = x => (x.naRegiao === null ? 'Sem sinal para conferir' : x.naRegiao ? 'Na região (' + x.km + ' km)' : 'Saiu da região (' + x.km + ' km)') + (x.descarregando ? ' · aguardando descarga' : '');
  const proxima = c => c ? hora(dataBR(c.data_carregamento, c.eta_origem)) + ' · ' + (c.cod_origem || '') : 'Sem carga';
  pintar('#view-disp tbody', !chegadas ? '<tr><td colspan="8">Aguardando a extensão atualizada enviar as chegadas.</td></tr>'
    : !l.length ? '<tr><td colspan="8">Nenhuma chegada nas últimas ' + DISP_HORAS + ' horas.</td></tr>'
    : l.map(x => '<tr>' + [CLIENTES[x.cliente] || x.cliente, x.motorista || x.placa, x.tipo, x.regiao, hora(x.chegou), situacao(x), proxima(x.prox), x.local || ''].map(v => '<td>' + esc(v) + '</td>').join('') + '</tr>').join(''));
}

/* ---- vigia de parada: #vigiar=LT1,LT2 no endereço; a LT fica só no navegador ---- */
const vistos = new Set(), notificados = new Set();
const chaveParada = x => x.id + '|' + paradoDesde.get(x.placa);
function vigiar() {
  const lts = (location.hash.match(/vigiar=([\w,]+)/)?.[1] || '').split(',').filter(Boolean);
  const paradas = paradosVigiados(geral, lts).filter(x => !vistos.has(chaveParada(x)));
  const textos = paradas.map(x => (x.motorista || x.placa) + ' está ' + movimento(x) + ' · faltam ' + kmTxt(x) + ' · coleta ' + hora(x.programada) + ' · ' + (x.local || 'local sem informação'));
  $('#vigia').hidden = !paradas.length;
  if (!paradas.length) return;
  pintar('#vigia', '<b>MOTORISTA PARADO</b>' + textos.map(esc).join('<br>') + '<button data-visto>Entendi</button>');
  paradas.forEach((x, i) => {
    if (window.Notification?.permission !== 'granted' || notificados.has(chaveParada(x))) return;
    notificados.add(chaveParada(x));
    new Notification('Motorista parado', { body: textos[i], requireInteraction: true });
  });
}
addEventListener('click', e => {
  if (location.hash.includes('vigiar=') && window.Notification?.permission === 'default') Notification.requestPermission();
  if (e.target.closest?.('[data-visto]')) { paradosVigiados(geral, geral.map(x => String(x.lt))).forEach(x => vistos.add(chaveParada(x))); $('#vigia').hidden = true; }
});
addEventListener('hashchange', desenhar);

/* ---- coletores: o painel só aceita mensagens vindas do Hubs e do MMRisk ---- */
const abas = {};
/* Mensagens chegam direto das abas (favorito) ou pela extensão, repassadas na própria página. */
function lerMensagem(e) {
  if (e.origin !== location.origin || e.source !== window || e.data?.ct !== 'entra') return e;
  return { origin: e.data.de === 'hub' ? HUB : MM, data: e.data.dado, source: { closed: false, postMessage: m => window.postMessage({ ct: 'sai', dado: m }, location.origin) } };
}
/* um coletor antigo ainda aberto não pode apagar o que o novo trouxe (só Shopee, sem velocidade) */
const novo = { cargas: 0, kms: 0 };
const antigo = d => {
  const atual = d.tipo === 'cargas' ? d.v === 2 : d.veiculos[0]?.length > 6 && !!d.origens?.['PEGAKI CAMPINAS'];
  if (atual) novo[d.tipo] = Date.now();
  /* carga antiga traria o prazo errado: depois do coletor novo ela nunca volta (o painel avisa que o Hubs parou) */
  return !atual && (d.tipo === 'cargas' ? novo.cargas > 0 : Date.now() - novo.kms < 180000);
};
addEventListener('message', evento => {
  const e = lerMensagem(evento);
  if (e.origin === HUB && e.data?.tipo === 'cargas' && !antigo(e.data)) {
    const prazos = new Map(cargas.map(r => [r.id, r.data_carregamento + r.eta_origem + r.status]));
    const rotas = e.data.cargas.map(r => ({ ...comOrigemPegaki(etaVigente(r)), paradas: paradasDe(r) }));
    cargas = rotas.filter(monitorar);
    destinos = rotas.filter(abertaDestino);
    /* prazo mudou no Hubs: o relatório sai de novo na hora e o aviso limpo volta a valer */
    const mudou = cargas.filter(r => prazos.has(r.id) && prazos.get(r.id) !== r.data_carregamento + r.eta_origem + r.status);
    mudou.forEach(r => limpos.delete(r.id));
    viagens = e.data.viagens || [];
    chegadas = e.data.chegadas || null; proximas = rotas;
    hubEm = e.data.em || Date.now();
    hubJanela = e.source;
    desenhar();
    if (mudou.length) emitirAlerta(true);
    enviarBoletim();
  } else if (e.origin === MM && e.data?.tipo === 'kms' && !antigo(e.data)) {
    veiculos = indexar(e.data.veiculos);
    origens = e.data.origens || {};
    mmEm = e.data.em || Date.now();
    for (const [p, v] of veiculos) if (Number(v[6]) === 0 && v.length > 6) { if (!paradoDesde.has(p)) paradoDesde.set(p, mmEm); } else paradoDesde.delete(p);
    rastrear(trilhas, veiculos, cargas.concat(destinos).map(r => placa(r.cavalo)).filter(Boolean), mmEm);
    desenhar();
  }
});
function pedirDados() {
  for (const [janela, origem] of [[abas.hub || window.opener, HUB], [abas.mm || window.opener, MM]])
    if (janela && !janela.closed) janela.postMessage({ tipo: 'kms-pronto' }, origem);
}
function conectar(qual, url) {
  abas[qual] = window.open(url, 'ct-' + qual);
  if (!abas[qual]) alert('Libere pop-ups para este painel e clique de novo.');
}

function iniciar() {
  iniciarFiltros();
  if (window.L) {
  mapa = L.map('mapa', { preferCanvas: true }).setView([-20, -48], 5);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© OpenStreetMap' }).addTo(mapa);
  camada = L.layerGroup().addTo(mapa);
  /* de longe os nomes se amontoam: ficam só os marcadores */
  const zoom = () => $('#mapa').classList.toggle('longe', mapa.getZoom() < 7);
  mapa.on('zoomend', zoom); zoom();
  }
  $('#visoes').onclick = e => { const b = e.target.closest('button'); if (b) trocarVisao(b.dataset.visao); };
  if (new URLSearchParams(location.search).get('visao') === 'destino') trocarVisao('destino');
  $('#abas').onclick = e => { const b = e.target.closest('button'); if (b) mostrar(b.dataset.v); };
  $('#kpis').onclick = e => { const b = e.target.closest('button'); if (!b) return; filtro.grupo = b.dataset.g; filtro.status = ''; b.dataset.g ? mostrar('cargas') : desenhar(); };
  $('#acoes').onclick = e => { const b = e.target.closest('button'); if (b) { filtro.status = b.dataset.s; filtro.grupo = ''; mostrar('cargas'); } };
  $('#view-cargas tbody').onclick = e => { const tr = e.target.closest('tr[data-id]'); if (tr) focar(Number(tr.dataset.id)); };
  $('#ficha').onclick = e => { if (e.target.closest('[data-fechar]')) { sel = null; desenhar(); } };
  $('#bImp').onclick = () => { verImportantes = !verImportantes; desenhar(); };
  $('#lista').onclick = e => { const b = e.target.closest('button'); if (b) focar(Number(b.dataset.id)); };
  $('#porOrigem').onclick = e => { const b = e.target.closest('button'); if (b) { filtro.cod = [b.dataset.cod]; rotulos(); mostrar('cargas'); } };
  $('#mix').onclick = e => { const b = e.target.closest('button'); if (b) { filtro.grupo = b.dataset.g; filtro.status = ''; mostrar('cargas'); } };
  $('#clientes').onclick = e => {
    const b = e.target.closest('button'); if (!b || !b.dataset.c || b.dataset.c === cliente) return;
    cliente = b.dataset.c; boletim = null; enquadrado = false; $('#nAlertas').textContent = ''; $('#toast').hidden = true;
    limparFiltros(); emitirAlerta(true);
  };
  $('#bNomes').onclick = e => { nomes = !nomes; e.target.classList.toggle('on', nomes); desenhar(); };
  $('#bRastro').onclick = e => { rastros = !rastros; e.target.classList.toggle('on', rastros); desenhar(); };
  $('#bTodos').onclick = () => { sel = null; enquadrado = false; desenhar(); };
  $('#graf').onclick = e => { const d = e.target.closest('button')?.dataset.d; if (d) { calendario?.setDate([d, d], false); aplicarPeriodo(d, d, ''); } };
  $('#marca').onclick = () => { filtro.status = ''; filtro.grupo = ''; desenhar(); };
  $('#hub').onclick = () => conectar('hub', HUB + '/#torre');
  $('#mm').onclick = () => conectar('mm', MM + '/GridPrincipal/Index');
  desenhar();
  setInterval(desenhar, 60000);
  setInterval(conferirAlerta, 10000);
  $('#toast').onclick = () => { $('#toast').hidden = true; mostrar('alertas'); };
  setInterval(selos, 5000);
  pedirDados(); setInterval(pedirDados, 15000);
  proximaRota();
}
iniciar();
