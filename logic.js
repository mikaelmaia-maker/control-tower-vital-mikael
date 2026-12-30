/* Regras do painel. Funções puras: sem tela e sem rede. */
const CFG = { SINAL_MAX_MIN: 60, FOLGA_RISCO_MIN: 60, FATOR_CARRETA: 1.25, RAIO_ORIGEM_KM: 0.5, ANTECEDENCIA_MIN: 30, VEL_MEDIA_KMH: 55 };
const ORDEM = ['CONFLITO', 'ATRASADO', 'EM RISCO', 'SEM SINAL', 'PLACA NÃO ENCONTRADA', 'SEM PLACA', 'SEM ORIGEM', 'AGUARDANDO MMRISK', 'CALCULANDO', 'SEM HORÁRIO', 'NO PRAZO', 'NA ORIGEM', 'AGUARDANDO SAÍDA'];

/* Visão gerencial: cinco grupos e a ação que cada situação pede. */
const GRUPOS = [
  { id: 'critico', nome: 'Críticas', icone: '▲', cor: '#d03b3b', st: ['CONFLITO', 'ATRASADO'] },
  { id: 'atencao', nome: 'Podem atrasar', icone: '◆', cor: '#fab219', st: ['EM RISCO'] },
  { id: 'cego', nome: 'Sem localização', icone: '●', cor: '#ec835a', st: ['SEM SINAL', 'PLACA NÃO ENCONTRADA', 'SEM ORIGEM'] },
  { id: 'veiculo', nome: 'Sem veículo', icone: '■', cor: '#7c6bc4', st: ['SEM PLACA'] },
  { id: 'espera', nome: 'Aguardando dado', icone: '○', cor: '#9aa3a0', st: ['AGUARDANDO MMRISK', 'CALCULANDO', 'SEM HORÁRIO', 'AGUARDANDO SAÍDA'] },
  { id: 'ok', nome: 'No prazo', icone: '✔', cor: '#0ca30c', st: ['NO PRAZO', 'NA ORIGEM'] }
];
const grupoDe = s => GRUPOS.find(g => g.st.includes(s));
const ACOES = { 'CONFLITO': 'Trocar o veículo de uma das cargas', 'ATRASADO': 'Acionar motorista e avisar o cliente', 'EM RISCO': 'Confirmar saída do motorista',
  'SEM PLACA': 'Alocar veículo', 'SEM SINAL': 'Cobrar sinal do rastreador', 'PLACA NÃO ENCONTRADA': 'Conferir placa no MMRisk', 'SEM ORIGEM': 'Cadastrar coordenada da origem' };

function resumo(lista, agora) {
  const porGrupo = Object.fromEntries(GRUPOS.map(g => [g.id, lista.filter(x => g.st.includes(x.status)).length]));
  const comSinal = lista.filter(x => x.pos && x.idade !== null && x.idade <= CFG.SINAL_MAX_MIN).length;
  const acoes = Object.keys(ACOES).map(s => {
    const l = lista.filter(x => x.status === s), prazos = l.map(x => x.programada).filter(t => t !== null), futuros = prazos.filter(t => t >= agora);
    return { status: s, acao: ACOES[s], n: l.length, vencidas: prazos.filter(t => t < agora).length, horas: futuros.length ? Math.floor((Math.min(...futuros) - agora) / 3600000) : null };
  }).filter(a => a.n).sort((a, b) => ORDEM.indexOf(a.status) - ORDEM.indexOf(b.status));
  return { total: lista.length, porGrupo, comSinal, cobertura: lista.length ? Math.round(comSinal / lista.length * 100) : 0,
    semPlaca: lista.filter(x => !x.placa).length, proximas24: lista.filter(x => x.programada !== null && x.programada >= agora && x.programada - agora < 864e5).length, acoes };
}

const placa = p => String(p || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

function dataBR(data, hora) {
  if (!data) return null;
  const s = hora ? data + 'T' + hora : String(data);
  if (!s.includes('T')) return null;
  const t = Date.parse(s.slice(0, 19) + '-03:00');
  return Number.isNaN(t) ? null : t;
}

const monitorar = r => !r.arquivada && !r.dt_coleta_real && !/CANCEL|FINALIZ|VIAGEM|DESCARG|NO SHOW|INFRUT/i.test(r.status || '');

function reta(a, b) {
  const g = x => x * Math.PI / 180;
  const h = Math.sin(g(b.lat - a.lat) / 2) ** 2 + Math.cos(g(a.lat)) * Math.cos(g(b.lat)) * Math.sin(g(b.lng - a.lng) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/* Mesmo nome escrito de formas diferentes vira um só; anotações no lugar do nome ficam vazias. */
const limpo = v => String(v || '').replace(/\s+/g, ' ').trim().toUpperCase();
const nome = v => { const n = limpo(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\./g, ' ').replace(/\s+/g, ' ').trim(); return /^CANCELAD|VALIDAR|PEGAR DADOS/.test(n) || /VALIDAR DADOS/.test(n) ? '' : n; };

/* veiculos: [placa, lat, lng, horarioDoSinal, descricao] */
function indexar(veiculos) {
  const m = new Map();
  for (const v of veiculos || []) {
    const k = placa(v[0]), atual = m.get(k);
    if (k && (!atual || String(v[3]) > String(atual[3]))) m.set(k, v);
  }
  return m;
}

/* O MMRisk escreve a ignição de formas diferentes; valor desconhecido nunca vira "ligada". */
function ignicao(v) {
  const t = String(v ?? '').replace(/<[^>]*(title|alt)=["']([^"']*)["'][^>]*>/gi, ' $2 ').replace(/<[^>]*>/g, ' ').trim().toUpperCase();
  if (/DESLIG|\bOFF\b|^(D|0|N|NAO|NÃO|FALSE)$/.test(t)) return 'desligada';
  if (/LIGAD|\bON\b|^(L|1|S|SIM|TRUE)$/.test(t)) return 'ligada';
  return 'sem informação';
}

/* Relatório de chegada: quem chega com a antecedência pedida, com a ignição e o mais próximo de cada origem. */
function relatorio(lista) {
  const perto = new Map();
  for (const x of lista) if (x.placa && x.km !== null && (!perto.has(x.cod) || x.km < perto.get(x.cod).km)) perto.set(x.cod, x);
  return lista.filter(x => x.placa).map(x => {
    const nivel = x.status === 'NA ORIGEM' ? 'ok' : x.status === 'CONFLITO' ? 'ruim' : x.folga === null ? 'cego'
      : x.folga < 0 ? 'ruim' : x.folga < CFG.ANTECEDENCIA_MIN ? 'atencao' : 'ok';
    const veredito = x.status === 'NA ORIGEM' ? 'Já está na origem' : x.status === 'CONFLITO' ? 'Conflito de placa: não atende as duas cargas'
      : x.folga === null ? 'Sem previsão (' + x.status.toLowerCase() + ')' : x.folga < 0 ? 'NÃO chega a tempo'
      : x.folga < CFG.ANTECEDENCIA_MIN ? 'Chega, mas com menos de 30 min de antecedência' : 'Chega com 30 min ou mais de antecedência';
    return { x, nivel, veredito, maisPerto: perto.get(x.cod) === x };
  }).sort((a, b) => ['ruim', 'atencao', 'cego', 'ok'].indexOf(a.nivel) - ['ruim', 'atencao', 'cego', 'ok'].indexOf(b.nivel) || (a.x.programada ?? 8e15) - (b.x.programada ?? 8e15));
}

/* um cliente por vez na tela, sem misturar; os conflitos de placa são calculados antes, entre todos */
/* A base do cliente pode alterar o ETA origem depois da programação: vale o previsto do marco, igual à Torre do Hubs. CPT não é usado. */
function etaVigente(r) {
  const t = r.andamento || [];
  const p = t.find(q => q.origem === r.cod_origem && q.destino === r.cod_destino) || [...t].sort((a, b) => (a.seq || 0) - (b.seq || 0))[0];
  const ms = Date.parse(p?.marcos?.ETA_ORIGEM?.previsto ?? '');
  const { andamento, ...c } = r;
  if (Number.isNaN(ms)) return c;
  const s = new Date(ms - 3 * 3600000).toISOString(), dia = s.slice(0, 10), h = s.slice(11, 16) + ':00';
  const antes = String(r.eta_origem || ''), diaAntes = String(r.data_carregamento || '').slice(0, 10);
  if (h.slice(0, 5) === antes.slice(0, 5) && dia === diaAntes) return c;
  return { ...c, data_carregamento: dia, eta_origem: h, eta_antes: diaAntes.slice(8) + '/' + diaAntes.slice(5, 7) + ' ' + antes.slice(0, 5) };
}

/* Só o que pede ação agora abre o aviso na tela. paradoDesde: placa -> desde quando está a 0 km/h. */
const PARADO_MIN = 60, CONFIRMAR_H = 3;
function importantes(lista, paradoDesde, agora) {
  const saida = [];
  for (const x of lista) {
    if (x.status === 'NA ORIGEM' || x.programada === null || x.programada < agora - 864e5) continue;
    const falta = (x.programada - agora) / 3600000, desde = paradoDesde.get(x.placa);
    const add = (tipo, texto) => saida.push({ chave: x.id + '|' + tipo + '|' + x.programada, x, tipo, texto });
    if (x.status === 'ATRASADO' || x.status === 'CONFLITO') add('atraso', x.status === 'CONFLITO' ? 'Conflito de placa' : 'Não vai chegar a tempo');
    if (x.km > 0 && x.vel === 0 && desde !== undefined && agora - desde >= PARADO_MIN * 60000 && falta < 24) add('parado', 'Parado há ' + Math.floor((agora - desde) / 60000) + ' min antes da origem');
    if (x.motorista && /^N[ÃA]O/i.test(x.confirmacao) && falta > 0 && falta <= CONFIRMAR_H) add('confirmar', 'Motorista não confirmou');
  }
  return saida;
}

/* Mapa e alertas: só o que o Hubs ainda marca como programada. */
const programada = x => /^PROGRAMAD/i.test(x.hub);

const CLIENTES = { SHOPEE: 'Shopee', 'MERCADO LIVRE': 'Mercado Livre', PEGAKI: 'PegaKi' };
const doCliente = (lista, c) => lista.filter(x => x.cliente === c);

/* paradoMin conta desde que o painel viu o caminhão a 0 km/h (some ao recarregar), por isso "pelo menos" */
const movimento = x => x.vel === null ? 'velocidade sem informação' : x.vel > 0 ? 'em movimento a ' + x.vel + ' km/h'
  : x.paradoMin >= 1 ? 'parado há pelo menos ' + (x.paradoMin < 60 ? x.paradoMin + ' min' : Math.floor(x.paradoMin / 60) + 'h' + String(x.paradoMin % 60).padStart(2, '0')) + ' (0 km/h)' : 'parado (0 km/h)';
/* só quem está a caminho da origem (ainda faltam km) ganha o tempo parado */
const marcarParada = (lista, paradoDesde, agora) => {
  for (const x of lista) x.paradoMin = x.km > 0 && x.vel === 0 && paradoDesde.has(x.placa) ? Math.floor((agora - paradoDesde.get(x.placa)) / 60000) : 0;
  return lista;
};

/* Viagens vigiadas (pela LT) paradas a caminho da origem; 5 min para não avisar em pedágio. */
const paradosVigiados = (lista, lts) => lista.filter(x => lts.includes(String(x.lt)) && x.km > 0 && x.vel === 0 && x.paradoMin >= 5);

/* Carros a caminho da coleta, do que chega primeiro ao último. */
const aChegar = lista => lista.filter(x => x.km > 0 && x.chegada !== null).sort((a, b) => a.chegada - b.chegada);

/* Motorista (ou placa) ainda em viagem com coleta marcada: a viagem atual termina a tempo de chegar na próxima? */
function conflitosViagem(lista, viagens, origens, idx, agora) {
  const horas = (a, b) => reta(a, b) * 1.3 / CFG.VEL_MEDIA_KMH * 3600000;
  const ocupadas = (viagens || []).map(v => {
    const saida = dataBR(v.data_carregamento, v.eta_origem || '00:00:00');
    let fim = v.dt_eta_destino && v.eta_destino ? dataBR(String(v.dt_eta_destino).slice(0, 10), v.eta_destino) : null;
    if (fim === null && v.eta_destino && saida !== null) { fim = dataBR(v.data_carregamento, v.eta_destino); if (fim !== null && fim <= saida) fim += 864e5; }
    const cod = limpo(v.cod_destino), destino = origens[cod] || origens[cod.replace(/-EX$/, '')] || null;
    const p = placa(v.cavalo), pos = idx.get(p);
    if (fim !== null) {
      /* quem está rodando não termina antes do tempo de estrada que ainda falta, nem no passado */
      const estrada = /VIAGEM/i.test(v.status) && destino && pos && Number(pos[1]) && agora - dataBR(pos[3]) <= CFG.SINAL_MAX_MIN * 60000 ? horas({ lat: Number(pos[1]), lng: Number(pos[2]) }, destino) : 0;
      fim = Math.max(fim, agora + estrada);
    }
    return { id: v.id, lt: v.spx_lt || '', status: v.status, placa: p, motorista: nome(v.motorista), cod, cidade: limpo(v.cidade_destino), destino, fim };
  });
  const saida = [];
  for (const x of lista) {
    if (x.programada === null || x.programada < agora - 864e5 || x.status === 'NA ORIGEM') continue;
    let pior = null;
    for (const v of ocupadas) {
      const mesmaPlaca = x.placa && x.placa === v.placa, mesmoMot = x.motorista && x.motorista === v.motorista;
      if (v.id === x.id || (!mesmaPlaca && !mesmoMot)) continue;
      const desloca = v.cod === x.cod || (v.cidade && v.cidade === x.cidade) ? 0 : v.destino && x.origem ? horas(v.destino, x.origem) : null;
      const folga = v.fim === null ? null : Math.round((x.programada - v.fim - (desloca || 0)) / 60000);
      const nivel = folga === null ? 'cego' : folga < 0 ? 'ruim' : desloca === null ? 'cego' : folga < CFG.ANTECEDENCIA_MIN ? 'atencao' : null;
      const peso = { ruim: 3, cego: 2, atencao: 1 }[nivel] || 0;
      if (peso && (!pior || peso > pior.peso)) pior = { x, v, nivel, folga, peso, quem: mesmaPlaca && mesmoMot ? 'motorista e placa' : mesmaPlaca ? 'placa' : 'motorista' };
    }
    if (pior) saida.push(pior);
  }
  return saida.sort((a, b) => b.peso - a.peso || a.x.programada - b.x.programada);
}

/* rota(de, para) devolve {km, min, estimado} ou null enquanto não calculada */
function avaliar(r, idx, origens, agora, rota) {
  const p = placa(r.cavalo), o = origens[limpo(r.cod_origem)] || null;
  const x = { confirmacao: r.confirmacao || '', antes: r.eta_antes || '', id: r.id, cliente: r.cliente || 'SHOPEE', lt: r.spx_lt || '', placa: p, motorista: nome(r.motorista), cod: limpo(r.cod_origem) || 'SEM CÓDIGO', uf: limpo(r.uf_origem), cidade: limpo(r.cidade_origem),
    data: r.data_carregamento || '', programada: dataBR(r.data_carregamento, r.eta_origem), hub: r.status || '',
    origem: o, pos: null, local: '', sinal: null, idade: null, km: null, min: null, chegada: null, folga: null, estimado: false, obs: [], status: '', ign: '', vel: null };
  const v = p ? idx.get(p) : null;
  if (v) {
    x.local = v[4] || '';
    x.ign = ignicao(v[5]);
    x.sinal = dataBR(v[3]);
    if (x.sinal !== null) x.idade = Math.max(0, Math.round((agora - x.sinal) / 60000));
    if (Number(v[1]) && Number(v[2])) x.pos = { lat: Number(v[1]), lng: Number(v[2]) };
  }
  /* -1 é sem leitura no MMRisk; posição velha não diz se está andando */
  if (v && x.idade !== null && x.idade <= CFG.SINAL_MAX_MIN && Number(v[6] ?? -1) >= 0) x.vel = Number(v[6]);
  /* último ponto (até 24 h) dentro do raio da coleta: aparece na lateral mesmo com o sinal velho, sem mudar a situação */
  x.naOrigem = !!(x.pos && o && x.idade !== null && x.idade <= 1440 && reta(x.pos, o) <= CFG.RAIO_ORIGEM_KM);
  const fim = s => (x.status = s, x);
  if (/CHEGADA NA COLETA|AGUARDANDO CARREG|COLETANDO/i.test(x.hub)) return fim('NA ORIGEM');
  if (!p) return fim('SEM PLACA');
  if (!idx.size) return fim('AGUARDANDO MMRISK');
  if (!v) return fim('PLACA NÃO ENCONTRADA');
  if (!x.pos || x.idade === null || x.idade > CFG.SINAL_MAX_MIN) {
    /* último ponto (até 24 h) ainda dá a distância; sem chegada nem folga, porque pode já ter andado */
    if (x.pos && o && x.idade !== null && x.idade <= 1440) {
      const u = reta(x.pos, o) <= CFG.RAIO_ORIGEM_KM ? { km: 0 } : rota(x.pos, o);
      if (u) { x.km = u.km; x.estimado = !!u.estimado; x.linha = u.linha; }
    }
    return fim('SEM SINAL');
  }
  if (!o) return fim('SEM ORIGEM');
  if (reta(x.pos, o) <= CFG.RAIO_ORIGEM_KM) { x.km = 0; x.min = 0; return fim('NA ORIGEM'); }
  const rt = rota(x.pos, o);
  if (!rt) return fim('CALCULANDO');
  x.km = rt.km; x.estimado = !!rt.estimado; x.linha = rt.linha;
  x.min = Math.round(rt.min * CFG.FATOR_CARRETA);
  x.chegada = agora + x.min * 60000;
  if (x.programada === null) return fim('SEM HORÁRIO');
  x.folga = Math.round((x.programada - x.chegada) / 60000);
  return fim(x.folga < 0 ? 'ATRASADO' : x.folga < CFG.FOLGA_RISCO_MIN ? 'EM RISCO' : 'NO PRAZO');
}

/* Mesma placa em duas origens sem tempo de estrada entre elas. */
function conflitos(lista) {
  const porPlaca = new Map();
  for (const x of lista) if (x.placa && x.origem && x.programada !== null)
    porPlaca.set(x.placa, [...(porPlaca.get(x.placa) || []), x]);
  for (const cargas of porPlaca.values()) {
    cargas.sort((a, b) => a.programada - b.programada);
    for (let i = 1; i < cargas.length; i++) {
      const a = cargas[i - 1], b = cargas[i];
      const km = reta(a.origem, b.origem), horas = (b.programada - a.programada) / 3600000;
      if (km > 5 && km / CFG.VEL_MEDIA_KMH > horas) for (const [y, outro] of [[a, b], [b, a]]) {
        y.status = 'CONFLITO';
        y.obs.push('Mesma placa em ' + outro.cod + ' (' + outro.lt + '), a ' + Math.round(km) + ' km em linha reta, com ' + Math.round(horas) + ' h de diferença');
      }
    }
  }
  return lista;
}

const ordenar = l => l.sort((a, b) => ORDEM.indexOf(a.status) - ORDEM.indexOf(b.status) || (a.programada ?? 8e15) - (b.programada ?? 8e15));

function filtrar(lista, f) {
  const q = (f.busca || '').trim().toUpperCase();
  const em = (v, valor) => !v || !v.length || [].concat(v).includes(valor);
  return lista.filter(x => (!f.status || x.status === f.status) && (!f.data || x.data === f.data) &&
    (!f.de || x.data >= f.de) && (!f.ate || x.data <= f.ate) &&
    em(f.cod, x.cod) && em(f.sit, x.status) && em(f.mot, x.motorista) && em(f.placa, x.placa) &&
    (!q || [x.lt, x.placa, x.motorista, x.cod, x.local].join(' ').toUpperCase().includes(q)));
}

/* Atalhos de período a partir de hoje (AAAA-MM-DD). Semana de segunda a domingo. */
const PERIODOS = { hoje: 'Hoje', ontem: 'Ontem', amanha: 'Amanhã', semana: 'Esta semana', prox7: 'Próximos 7 dias', mes: 'Este mês' };
function periodo(nome, hoje) {
  const d = new Date(hoje + 'T12:00:00Z');
  const mais = n => new Date(d.getTime() + n * 864e5).toISOString().slice(0, 10);
  const seg = -((d.getUTCDay() + 6) % 7);
  const fimMes = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
  return { hoje: [hoje, hoje], ontem: [mais(-1), mais(-1)], amanha: [mais(1), mais(1)], semana: [mais(seg), mais(seg + 6)],
    prox7: [hoje, mais(6)], mes: [hoje.slice(0, 8) + '01', fimMes] }[nome] || ['', ''];
}

/* Trajeto: guarda só pontos novos com deslocamento real, das últimas 24 h. */
function rastrear(trilhas, idx, placas, agora) {
  for (const p of placas) {
    const v = idx.get(p), t = v && dataBR(v[3]);
    if (!v || !Number(v[1]) || !Number(v[2]) || !t) continue;
    const l = (trilhas[p] || []).filter(x => agora - x[2] < 864e5);
    const u = l[l.length - 1], novo = [Number(v[1]), Number(v[2]), t];
    if (agora - t < 864e5 && (!u || (t > u[2] && reta({ lat: u[0], lng: u[1] }, { lat: novo[0], lng: novo[1] }) > 0.05))) l.push(novo);
    trilhas[p] = l.slice(-500);
  }
  return trilhas;
}