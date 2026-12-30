/* PegaKi: distância de cada motorista até o DESTINO, recalculada a cada 10 minutos.
   Pontos: endereços de destino informados pela operação em 29/12/2026 (Google Maps). */
const PEGAKI_MIN = 10;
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
/* sem código de origem, a rota é identificada pela cidade */
const comOrigemPegaki = r => r.cliente === 'PEGAKI' && !r.cod_origem && r.cidade_origem ? { ...r, cod_origem: 'PEGAKI ' + limpo(r.cidade_origem) } : r;
const abertaPegaki = r => r.cliente === 'PEGAKI' && !r.arquivada && !r.dt_entrega_real && !/CANCEL|FINALIZ|NO SHOW|INFRUT/i.test(r.status || '');

/* a posição usada na conta só muda a cada 10 minutos */
const fotos = new Map();
let pegakiEm = 0;
function avaliarPegaki(rotas, idx, agora, rota) {
  if (idx.size && agora - pegakiEm >= PEGAKI_MIN * 60000) { fotos.clear(); pegakiEm = agora; }
  const peso = s => /VIAGEM/i.test(s) ? 0 : /DESCAR/i.test(s) ? 1 : /PROGRAMAD/i.test(s) ? 3 : 2;
  return rotas.map(r => {
    const p = placa(r.cavalo), cod = destinoPegaki(r), d = cod && PEGAKI_DESTINOS[cod];
    const saida = dataBR(r.data_carregamento, r.eta_origem);
    let prazo = r.dt_eta_destino && r.eta_destino ? dataBR(String(r.dt_eta_destino).slice(0, 10), r.eta_destino) : null;
    if (prazo === null && r.eta_destino && saida !== null) { prazo = dataBR(r.data_carregamento, r.eta_destino); if (prazo !== null && prazo <= saida) prazo += 864e5; }
    const x = { id: r.id, motorista: nome(r.motorista), placa: p, hub: r.status || '', origem: limpo(r.cidade_origem), destino: d ? d.rotulo || cod : limpo(r.cidade_destino), end: d ? d.end : '', saida, prazo, km: null, estimado: false, chegada: null, sinal: null, situacao: '' };
    const v = p && idx.get(p);
    if (!d) x.situacao = 'Destino sem endereço';
    else if (!p) x.situacao = 'Sem placa';
    else if (!v) x.situacao = idx.size ? 'Placa fora do MMRisk' : 'Aguardando MMRisk';
    else if (!Number(v[1]) || !Number(v[2])) x.situacao = 'Sem posição';
    else {
      if (!fotos.has(p)) fotos.set(p, { pos: { lat: Number(v[1]), lng: Number(v[2]) }, sinal: dataBR(v[3]), em: agora });
      const f = fotos.get(p), velho = f.sinal === null || f.em - f.sinal > CFG.SINAL_MAX_MIN * 60000;
      x.sinal = f.sinal;
      /* a Torre ainda diz que está na coleta, mas o caminhão já se afastou dela */
      const coleta = PEGAKI_DESTINOS[semAcento(r.cidade_origem)];
      const naEstrada = !!coleta && /CHEGADA NA COLETA|AGUARDANDO CARREG|COLETANDO/i.test(x.hub) && reta(f.pos, coleta) > 10;
      if (reta(f.pos, d) <= CFG.RAIO_ORIGEM_KM) { x.km = 0; x.situacao = velho ? 'No destino (sinal antigo)' : 'No destino'; }
      else {
        const t = rota(f.pos, d);
        if (!t) x.situacao = 'Calculando';
        else {
          x.km = t.km; x.estimado = !!t.estimado;
          if (velho) x.situacao = 'Sinal antigo';
          else if (/VIAGEM/i.test(x.hub) || naEstrada) { x.chegada = f.em + t.min * CFG.FATOR_CARRETA * 60000; x.situacao = (naEstrada ? 'Já saiu (atualizar a Torre) · ' : '') + (prazo === null ? 'A caminho' : x.chegada > prazo ? 'Vai atrasar' : 'No prazo'); }
          else x.situacao = /PROGRAMAD/i.test(x.hub) ? 'Programada' : 'Na coleta';
        }
      }
    }
    return x;
  }).sort((a, b) => peso(a.hub) - peso(b.hub) || (a.saida ?? 0) - (b.saida ?? 0));
}
const CORES_PEGAKI = { 'No prazo': '#0ca30c', 'No destino': '#0ca30c', 'A caminho': '#2563eb', 'Vai atrasar': '#d03b3b', 'Programada': '#64707d', 'Na coleta': '#64707d', 'Calculando': '#64707d' };
function quadroPegaki(l) {
  const linha = x => `<tr><td><span class="st">${ponto(CORES_PEGAKI[x.situacao.split(' · ').pop()] || '#ec835a')}${esc(x.situacao)}</span></td><td><b>${esc(x.motorista || '—')}</b></td><td>${esc(x.placa || '—')}</td><td>${esc(nomeSt(x.hub))}</td><td>${esc(x.origem || '—')}</td>
    <td title="${esc(x.end)}"><b>${esc(x.destino || '—')}</b><small>${esc(x.end || 'endereço não cadastrado')}</small></td><td><b>${x.km === null ? '—' : x.km === 0 ? 'no local' : x.km.toLocaleString('pt-BR') + (x.estimado ? ' km*' : ' km')}</b></td><td>${hora(x.chegada)}</td><td>${hora(x.prazo)}</td><td>${hora(x.sinal)}</td></tr>`;
  return `<h2>Distância até o destino<small>${pegakiEm ? 'calculado às ' + relogio(pegakiEm).slice(0, 5) + ' · próxima às ' + relogio(pegakiEm + PEGAKI_MIN * 60000).slice(0, 5) : 'aguardando MMRisk'}</small></h2>
    <div class="rolar"><table><thead><tr><th>Situação</th><th>Motorista</th><th>Placa</th><th>Status</th><th>Origem</th><th>Destino</th><th>Faltam</th><th>Chegada prevista</th><th>Prazo no destino</th><th>Sinal</th></tr></thead><tbody>${l.map(linha).join('') || '<tr><td colspan="10">Nenhuma rota da PegaKi em aberto.</td></tr>'}</tbody></table></div>`;
}
function resumoDestino(l) {
  const fim = x => x.situacao.split(' · ').pop(), n = f => l.filter(f).length;
  const cartao = (nome, valor, cor) => `<div class="n"><span>${cor ? ponto(cor) : ''}${nome}</span><b>${valor}</b></div>`;
  return '<h1>Destino · PegaKi<small>em teste</small></h1><div>' + cartao('Rotas em aberto', l.length) +
    cartao('Na estrada', n(x => ['A caminho', 'No prazo', 'Vai atrasar'].includes(fim(x))), '#2563eb') +
    cartao('No prazo', n(x => fim(x) === 'No prazo'), '#0ca30c') + cartao('Vão atrasar', n(x => fim(x) === 'Vai atrasar'), '#d03b3b') +
    cartao('Sem sinal recente', n(x => /sinal antigo|Sem posição|fora do MMRisk/i.test(x.situacao)), '#ec835a') + '</div>';
}
