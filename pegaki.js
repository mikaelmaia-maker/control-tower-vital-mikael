/* PegaKi: visão DESTINO, em teste. Usa as mesmas telas da origem, medindo até a entrega.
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
const abertaPegaki = r => r.cliente === 'PEGAKI' && !r.arquivada && !r.dt_entrega_real && !/CANCEL|FINALIZ|NO SHOW|INFRUT/i.test(r.status || '');

/* pontos de chegada com o nome que aparece na tela */
const PONTOS_DESTINO = Object.fromEntries(Object.entries(PEGAKI_DESTINOS).map(([k, d]) => [d.rotulo || k, d]));
function prazoDestino(r) {
  if (!r.eta_destino) return null;
  if (r.dt_eta_destino) return dataBR(String(r.dt_eta_destino).slice(0, 10), r.eta_destino);
  const saida = dataBR(r.data_carregamento, r.eta_origem), t = dataBR(r.data_carregamento, r.eta_destino);
  return t !== null && saida !== null && t <= saida ? t + 864e5 : t;
}
/* Mesmo formato de avaliar(): "origem", "cod" e "programada" passam a ser o ponto, o nome e o prazo do destino. */
function avaliarDestino(r, idx, agora, rota) {
  const k = destinoPegaki(r), nomeD = k ? PEGAKI_DESTINOS[k].rotulo || k : limpo(r.cidade_destino) || 'SEM DESTINO';
  const t = prazoDestino(r), br = t === null ? '' : new Date(t - 3 * 36e5).toISOString();
  const x = avaliar({ ...r, cod_origem: nomeD, cidade_origem: r.cidade_destino, uf_origem: r.uf_destino, status: 'PROGRAMADA', eta_antes: '', confirmacao: '',
    data_carregamento: br ? br.slice(0, 10) : r.data_carregamento, eta_origem: br ? br.slice(11, 19) : null }, idx, PONTOS_DESTINO, agora, rota);
  const coleta = PEGAKI_DESTINOS[semAcento(r.cidade_origem)], hub = r.status || '';
  /* a Torre ainda diz que está na coleta, mas o caminhão já se afastou dela */
  const saiu = !!(coleta && x.pos && x.idade !== null && x.idade <= CFG.SINAL_MAX_MIN) && /CHEGADA NA COLETA|AGUARDANDO CARREG|COLETANDO/i.test(hub) && reta(x.pos, coleta) > 10;
  /* id negativo: aviso limpo ou carga aberta no destino não mexe com a mesma rota na origem */
  Object.assign(x, { id: -r.id, hub, de: limpo(r.cidade_origem), end: k ? PEGAKI_DESTINOS[k].end : '', emRota: saiu || /VIAGEM|DESCAR/i.test(hub), aviso: saiu ? 'Já saiu: atualizar a Torre' : '' });
  if (saiu) x.obs.push('A Torre ainda mostra "' + hub + '", mas o caminhão já saiu da coleta');
  if (/DESCAR/i.test(hub)) x.status = 'NA ORIGEM';
  else if (!x.emRota && !['SEM PLACA', 'SEM ORIGEM'].includes(x.status)) { x.status = 'AGUARDANDO SAÍDA'; x.chegada = x.folga = x.min = null; x.naOrigem = false; }
  return x;
}
