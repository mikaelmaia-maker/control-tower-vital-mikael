/* Visão DESTINO de todos os clientes. Usa as mesmas telas da origem, medindo até a entrega. As siglas da Shopee e do Mercado Livre estão em destinos.js.
   Pontos: endereços de destino informados pela operação em 29/12/2026 (Google Maps). */
const PEGAKI_DESTINOS = {
  'GUARULHOS 2': { lat: -23.4677768, lng: -46.4542293, end: 'R. Concretex, 800 - Cumbica, Guarulhos/SP', rotulo: 'GLP II' },
  'GUARULHOS 1': { lat: -23.4615668, lng: -46.4765851, end: 'Av. Justino de Maio, 365 - Cid. Ind. Satélite, Guarulhos/SP' },
  'CATANDUVA': { lat: -21.1407203, lng: -49.0023763, end: 'Av. Dona Engrácia, 1551 - Pq. José Curi, Catanduva/SP' },
  'CAMPINAS': { lat: -22.8560589, lng: -47.1132319, end: 'R. Sylvia da Silva Braga, 415 - Jd. Santa Mônica, Campinas/SP' },
  'JOINVILLE': { lat: -26.2340328, lng: -48.8100854, end: 'R. Aveiro, 1008 - Aventureiro, Joinville/SC' },
  'MARINGA': { lat: -23.4598796, lng: -51.9589478, end: 'Estr. São José, 756 - Jd. Espanha, Maringá/PR' },
  'FRANCA': { lat: -20.550318, lng: -47.4331758, end: 'R. Geraldo Garcia do Nascimento, 2270 - Distrito Industrial, Franca/SP' },
  'DIVINOPOLIS': { lat: -20.1498978, lng: -44.9040722, end: 'R. Anita Garibaldi, 651, Divinópolis/MG' },
  'BIRIGUI': { lat: -21.3021329, lng: -50.3311601, end: 'Av. José Agostinho Rossi, 1100, Birigui/SP' },
  'BELO HORIZONTE': { lat: -19.8737483, lng: -43.9565326, end: 'R. Padre Leopoldo Mertens, 533 - São Francisco, Belo Horizonte/MG' },
  'CURITIBA': { lat: -25.4182092, lng: -49.1939826, end: 'R. Paranavaí, 1339 - Emiliano Perneta, Pinhais/PR' },
  'RIO DE JANEIRO': { lat: -22.8050278, lng: -43.3349722, end: 'Av. Cel. Phidias Távora, 1105 - Pavuna, Rio de Janeiro/RJ' }
};
const semAcento = v => limpo(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
/* "GLP II", "XD PEGAKI - GLP II" e "GLPII" são o mesmo lugar: Guarulhos 2, na Concretex */
function destinoPegaki(r) {
  const t = semAcento((r.cod_destino || '') + ' ' + (r.cidade_destino || ''));
  if (/GLP|GUARULHOS 2/.test(t)) return 'GUARULHOS 2';
  if (/GUARULHOS 1/.test(t)) return 'GUARULHOS 1';
  if (/PINHAIS/.test(t)) return 'CURITIBA';
  return Object.keys(PEGAKI_DESTINOS).find(k => t.includes(k)) || null;
}
/* sem código de origem, a rota é identificada pela cidade; sem LT, pelo número que a Torre mostra */
const comOrigemPegaki = r => r.cliente === 'PEGAKI' ? { ...r, spx_lt: r.spx_lt || String(r.id), cod_origem: r.cod_origem || (r.cidade_origem ? 'PEGAKI ' + limpo(r.cidade_origem) : '') } : r;
const abertaDestino = r => !r.arquivada && !r.dt_entrega_real && !/CANCEL|FINALIZ|NO SHOW|INFRUT/i.test(r.status || '');

/* pontos de chegada com o nome que aparece na tela */
const PONTOS_DESTINO = { ...DESTINOS, ...Object.fromEntries(Object.entries(PEGAKI_DESTINOS).map(([k, d]) => [d.rotulo || k, d])) };
/* a Torre às vezes escreve duas siglas no mesmo campo: "FMH-SAO-31 | SOC-SP7" */
const siglas = v => limpo(v).split(/\s*\|\s*|\s+-\s+/).filter(Boolean);

/* Paradas depois da coleta, na ordem, com o previsto e o realizado da base do cliente. Coleta extra vem antes das entregas. */
function paradasDe(r) {
  if (r.cliente === 'PEGAKI') return null;
  const trechos = [...(r.andamento || [])].sort((a, b) => (a.seq || 0) - (b.seq || 0)), torre = siglas(r.cod_destino).filter((c, i, l) => !DESTINOS[c] || l.findIndex(o => DESTINOS[o]?.lat === DESTINOS[c].lat && DESTINOS[o].lng === DESTINOS[c].lng) === i);
  const lista = [...new Set([...trechos.map(t => limpo(t.origem)).filter(c => c && c !== limpo(r.cod_origem)), ...trechos.map(t => limpo(t.destino)).filter(Boolean)])];
  const codigos = torre.length && !torre.some(c => lista.includes(c)) ? torre : lista.length ? lista : torre;
  return codigos.map(cod => {
    /* com duas coletas, o "destino" do 1º trecho é na verdade a chegada na 2ª coleta: vale o último trecho que termina ali */
    const m = trechos.filter(t => limpo(t.destino) === cod).pop()?.marcos?.ETA_DESTINO || trechos.find(t => limpo(t.origem) === cod)?.marcos?.ETA_ORIGEM;
    const data = k => { const t = Date.parse(m?.[k] ?? ''); return Number.isNaN(t) ? null : t; };
    return { cod, previsto: data('previsto'), chegou: data('realizado') !== null };
  });
}
/* a próxima parada é a seguinte à última em que ele já chegou */
const paradaAtual = l => Math.min(l.reduce((u, p, i) => p.chegou ? i : u, -1) + 1, l.length - 1);

function prazoDestino(r) {
  if (!r.eta_destino) return null;
  if (r.dt_eta_destino) return dataBR(String(r.dt_eta_destino).slice(0, 10), r.eta_destino);
  const saida = dataBR(r.data_carregamento, r.eta_origem), t = dataBR(r.data_carregamento, r.eta_destino);
  return t !== null && saida !== null && t <= saida ? t + 864e5 : t;
}
/* Mesmo formato de avaliar(): "origem", "cod" e "programada" passam a ser o ponto, o nome e o prazo do destino. */
function avaliarDestino(r, idx, origens, agora, rota) {
  const doPegaki = r.cliente === 'PEGAKI', k = doPegaki ? destinoPegaki(r) : null, n = r.paradas?.length ? paradaAtual(r.paradas) : -1, p = r.paradas?.[n];
  const nomeD = doPegaki ? (k ? PEGAKI_DESTINOS[k].rotulo || k : limpo(r.cidade_destino) || 'SEM DESTINO') : p?.cod || 'SEM DESTINO';
  const t = p?.previsto ?? prazoDestino(r), br = t === null ? '' : new Date(t - 3 * 36e5).toISOString(), hub = r.status || '';
  const carga = { ...r, cod_origem: nomeD, cidade_origem: r.cidade_destino, uf_origem: r.uf_destino, status: 'PROGRAMADA', eta_antes: '', confirmacao: '',
    data_carregamento: br ? br.slice(0, 10) : r.data_carregamento, eta_origem: br ? br.slice(11, 19) : null };
  /* sem pedir rota: antes de sair, a distância até o destino não diz nada */
  let x = avaliar(carga, idx, PONTOS_DESTINO, agora, () => null);
  const fresco = !!x.pos && x.idade !== null && x.idade <= CFG.SINAL_MAX_MIN;
  const coleta = doPegaki ? PEGAKI_DESTINOS[semAcento(r.cidade_origem)] : DESTINOS[limpo(r.cod_origem)] || origens[r.cod_origem];
  /* a Torre ainda diz que está na coleta, mas o caminhão já se afastou dela */
  const saiu = !!coleta && fresco && /CHEGADA NA COLETA|AGUARDANDO CARREG|COLETANDO/i.test(hub) && reta(x.pos, coleta) > 10;
  const descarga = /DESCAR/i.test(hub), emRota = saiu || descarga || /VIAGEM/i.test(hub);
  if (emRota) x = avaliar(carga, idx, PONTOS_DESTINO, agora, rota);
  const longe = descarga && fresco && !!x.origem && reta(x.pos, x.origem) > 10;
  /* a base do cliente já registrou a última chegada e o caminhão foi embora: falta só finalizar na Torre */
  const entregue = !!r.paradas?.length && r.paradas[r.paradas.length - 1].chegou && fresco && !!x.origem && reta(x.pos, x.origem) > 10;
  /* galpões grandes: parado a até 1 km do ponto conta como chegada */
  const chegou = emRota && fresco && x.vel === 0 && !!x.origem && reta(x.pos, x.origem) <= 1;
  /* id negativo: aviso limpo ou carga aberta no destino não mexe com a mesma rota na origem */
  Object.assign(x, { id: -r.id, hub, emRota: emRota && !entregue, de: doPegaki ? limpo(r.cidade_origem) : limpo(r.cod_origem), end: PONTOS_DESTINO[nomeD]?.end || '',
    parada: r.paradas?.length > 1 ? 'parada ' + (n + 1) + ' de ' + r.paradas.length + (n + 1 < r.paradas.length ? ', depois ' + r.paradas.slice(n + 1).map(q => q.cod).join(' e ') : '') : '',
    aviso: entregue ? 'Já entregou: finalizar na Torre' : saiu ? 'Já saiu: atualizar a Torre' : longe ? 'Torre diz descarga, mas está longe' : '' });
  if (saiu) x.obs.push('A Torre ainda mostra "' + hub + '", mas o caminhão já saiu da coleta');
  if (longe) x.obs.push('A Torre mostra "' + hub + '", mas o caminhão está a mais de 10 km do destino');
  if (entregue) { x.status = 'NA ORIGEM'; x.km = x.chegada = x.folga = x.min = null; x.obs.push('O cliente já registrou a chegada no destino, mas a Torre ainda mostra "' + hub + '"'); }
  else if (chegou) { x.status = 'NA ORIGEM'; x.km = x.min = 0; x.chegada = x.folga = null; }
  else if (descarga && !longe) x.status = 'NA ORIGEM';
  else if (!emRota && !['SEM PLACA', 'SEM ORIGEM'].includes(x.status)) { x.status = 'AGUARDANDO SAÍDA'; x.km = x.chegada = x.folga = x.min = null; x.naOrigem = false; }
  return x;
}
