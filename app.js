/* Tela e fontes de dados. Nada de dado operacional é gravado no repositório. */
const MM = 'https://mm.grlogapp.com.br';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const hora = t => t === null ? '—' : new Date(t).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const dur = m => m === null ? '' : (m < 0 ? '-' : '') + Math.floor(Math.abs(m) / 60) + 'h' + String(Math.abs(m) % 60).padStart(2, '0');

const sb = supabase.createClient(window.VITAL_CONFIG.SUPABASE_URL, window.VITAL_CONFIG.SUPABASE_ANON_KEY);
let visiveis = [], cargas = [], veiculos = new Map(), origens = {}, lista = [], filtro = {}, sel = null, mapa, camada, hubEm = 0, mmEm = 0;

/* ---- rotas: fila de 1 por segundo com cache; só coordenadas saem do navegador ---- */
const cache = new Map(), fila = new Map();
const chave = (a, b) => [a.lat.toFixed(3), a.lng.toFixed(3), b.lat.toFixed(4), b.lng.toFixed(4)].join();
function rota(a, b) {
  const k = chave(a, b), c = cache.get(k);
  if (c && (!c.estimado || Date.now() - c.em < 120000)) return c;
  fila.set(k, [a, b]);
  return c || null;
}
async function proximaRota() {
  const item = fila.entries().next().value;
  if (item) {
    const [k, [a, b]] = item;
    try {
      const r = await fetch(`https://router.project-osrm.org/route/v1/driving/${a.lng},${a.lat};${b.lng},${b.lat}?overview=false`, { signal: AbortSignal.timeout(8000) });
      const j = await r.json();
      cache.set(k, { km: Math.round(j.routes[0].distance / 100) / 10, min: j.routes[0].duration / 60 });
    } catch {
      const km = reta(a, b) * 1.3;
      cache.set(k, { km: Math.round(km * 10) / 10, min: km / CFG.VEL_MEDIA_KMH * 60 / CFG.FATOR_CARRETA, estimado: true, em: Date.now() });
    }
    fila.delete(k);
    desenhar();
  }
  setTimeout(proximaRota, 1100);
}

async function lerHub() {
  const dia = n => new Date(Date.now() + n * 864e5).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  const { data, error } = await sb.from('vw_programacao_andamento')
    .select('id,spx_lt,data_carregamento,cod_origem,eta_origem,uf_origem,motorista,cavalo,dt_coleta_real,status,arquivada')
    .ilike('cliente', '%shopee%').gte('data_carregamento', dia(-1)).lte('data_carregamento', dia(7)).order('id').limit(1000);
  if (!error) { cargas = data.filter(monitorar); hubEm = Date.now(); }
  desenhar();
}

function selos() {
  const min = t => Math.round((Date.now() - t) / 60000);
  const selo = (el, t, max, nome, vazio) => {
    el.className = 'pill ' + (t && min(t) < max ? 'ok' : 'ruim');
    el.textContent = nome + ': ' + (t ? (min(t) < 1 ? 'agora' : 'há ' + min(t) + ' min') : vazio);
  };
  selo($('#hub'), hubEm, 3, 'Hubs', 'sem dados');
  selo($('#mm'), mmEm, 3, 'MMRisk', 'sem coletor');
}

function opcoes(el, valores, todos, rotulo = v => v) {
  const atual = el.value;
  const html = `<option value="">${todos}</option>` + valores.map(v => `<option value="${esc(v)}">${esc(rotulo(v))}</option>`).join('');
  if (el.innerHTML !== html) { el.innerHTML = html; el.value = valores.includes(atual) ? atual : ''; }
}

function desenhar() {
  const agora = Date.now();
  lista = ordenar(conflitos(cargas.map(r => avaliar(r, veiculos, origens, agora, rota))));
  selos();
  opcoes($('#data'), [...new Set(lista.map(x => x.data))].sort(), 'Todas as datas', d => d.split('-').reverse().join('/'));
  opcoes($('#cod'), [...new Set(lista.map(x => x.cod))].sort(), 'Todas as origens');
  const base = filtrar(lista, { ...filtro, status: '', grupo: '' });
  const vis = filtrar(lista, filtro).filter(x => !filtro.grupo || grupoDe(x.status).id === filtro.grupo);
  const r = resumo(base, agora);

  const cartao = (g, nome, valor, nota, cor, fixo) => `<button class="card kpi ${!fixo && (filtro.grupo || '') === g && !filtro.status ? 'sel' : ''}" data-g="${g}" style="--c:${cor}"><span>${nome}</span><b>${valor}</b><em>${nota}</em></button>`;
  const pct = n => r.total ? Math.round(n / r.total * 100) + '% das cargas' : '—';
  $('#kpis').innerHTML = cartao('', 'Cargas abertas', r.total, r.proximas24 + ' coletam nas próximas 24 h', '#123c2e') +
    cartao('', 'Cobertura de sinal', r.cobertura + '%', r.comSinal + ' de ' + r.total + ' com posição recente', '#2a78d6', true) +
    GRUPOS.filter(g => g.id !== 'espera' || r.porGrupo.espera).map(g => cartao(g.id, g.icone + ' ' + g.nome, r.porGrupo[g.id], pct(r.porGrupo[g.id]), g.cor)).join('');

  $('#acoes').innerHTML = r.acoes.map(a => `<button class="card acao" data-s="${a.status}" style="--c:${grupoDe(a.status).cor}"><b>${a.n}</b><span>${a.acao}<small>${a.status}</small></span><small>${a.horas === null ? '' : a.horas < 0 ? 'vencida' : '1ª em ' + a.horas + ' h'}</small></button>`).join('') ||
    '<p>Nenhuma ação pendente.</p>';

  const porCod = [...new Set(base.map(x => x.cod))].map(c => [c, base.filter(x => x.cod === c)]).sort((a, b) => b[1].length - a[1].length);
  const maior = porCod.length ? porCod[0][1].length : 1;
  $('#porOrigem').innerHTML = porCod.map(([c, l]) => `<div class="barra"><span>${esc(c)}</span><div class="pilha" style="width:${l.length / maior * 100}%">` +
    GRUPOS.map(g => { const n = l.filter(x => g.st.includes(x.status)).length; return n ? `<i style="flex:${n};--c:${g.cor}" title="${esc(c)} · ${g.nome}: ${n}"></i>` : ''; }).join('') +
    `</div><b>${l.length}</b></div>`).join('');
  $('#legenda').innerHTML = GRUPOS.map(g => `<span><i style="--c:${g.cor}"></i>${g.nome}</span>`).join('');

  const horas = Array(24).fill(0);
  base.forEach(x => { if (x.programada !== null) horas[Number(new Date(x.programada).toLocaleString('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', hourCycle: 'h23' }))]++; });
  const pico = Math.max(1, ...horas);
  $('#porHora').innerHTML = horas.map((n, h) => `<div class="col" title="${h}h: ${n} coleta(s)">${n || ''}<i style="height:${n / pico * 85}%"></i></div>`).join('');
  $('#eixo').innerHTML = horas.map((_, h) => `<span>${h}</span>`).join('');

  $('tbody').innerHTML = vis.map(x => `<tr data-id="${x.id}" class="${x.id === sel ? 'sel' : ''}">
    <td><span class="st" style="--c:${grupoDe(x.status).cor}">${grupoDe(x.status).icone} ${x.status}</span>${x.obs.map(o => `<small>${esc(o)}</small>`).join('')}</td>
    <td><b>${esc(x.placa || '—')}</b><small>${esc(x.lt)}<br>${esc(x.motorista)}</small></td>
    <td>${esc(x.cod)}<small>${hora(x.programada)}</small></td>
    <td>${x.km === null ? '—' : x.km.toLocaleString('pt-BR') + ' km'}<small>${x.estimado ? 'estimado em linha reta' : dur(x.min)}</small></td>
    <td>${hora(x.chegada)}<small>${x.folga === null ? '' : 'folga ' + dur(x.folga)}</small></td>
    <td>${x.sinal === null ? '—' : hora(x.sinal)}<small>${esc(x.local)}</small></td></tr>`).join('') ||
    '<tr><td colspan="6">Nenhuma carga para os filtros atuais.</td></tr>';
  visiveis = vis;
  desenharMapa(vis);
}

function exportar() {
  const celula = v => '"' + String(v ?? '').replace(/^([=+\-@])/, "'$1").replace(/"/g, '""') + '"';
  const linhas = [['Situação', 'Placa', 'LT', 'Motorista', 'Origem', 'Coleta', 'Distância km', 'Chegada', 'Folga min', 'Último sinal', 'Local'],
    ...visiveis.map(x => [x.status, x.placa, x.lt, x.motorista, x.cod, hora(x.programada), x.km === null ? '' : String(x.km).replace('.', ','), hora(x.chegada), x.folga, hora(x.sinal), x.local])];
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + linhas.map(l => l.map(celula).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  a.download = 'control-tower.csv';
  a.click();
}
function desenharMapa(vis) {
  if (!mapa) return;
  camada.clearLayers();
  const feitas = new Set();
  for (const x of vis) {
    if (x.origem && !feitas.has(x.cod)) {
      feitas.add(x.cod);
      L.circleMarker(x.origem, { radius: 7, color: '#111', weight: 2, fillColor: '#fff', fillOpacity: 1 }).bindTooltip(esc(x.cod)).addTo(camada);
    }
    if (x.pos) L.circleMarker(x.pos, { radius: x.id === sel ? 11 : 7, color: '#111', weight: 2, fillColor: grupoDe(x.status).cor, fillOpacity: x.status === 'SEM SINAL' ? .5 : 1 })
      .bindTooltip(`<b>${esc(x.placa)}</b><br>${x.status}<br>${esc(x.cod)}`).on('click', () => focar(x.id)).addTo(camada);
    if (x.id === sel && x.pos && x.origem) L.polyline([x.pos, x.origem], { color: grupoDe(x.status).cor, dashArray: '6 6' }).addTo(camada);
  }
}

function focar(id) {
  sel = id;
  desenhar();
  const x = lista.find(y => y.id === id);
  const pts = [x?.pos, x?.origem].filter(Boolean);
  if (pts.length) mapa.fitBounds(L.latLngBounds(pts), { padding: [50, 50], maxZoom: 12 });
}

/* ---- coletor do MMRisk: só aceita mensagens da janela do MMRisk que abriu o painel ---- */
addEventListener('message', e => {
  if (e.origin !== MM || e.data?.tipo !== 'kms') return;
  veiculos = indexar(e.data.veiculos);
  origens = e.data.origens || {};
  mmEm = Date.now();
  if (cargas.length) desenhar();
});
const pedirColetor = () => window.opener && window.opener.postMessage({ tipo: 'kms-pronto' }, MM);

let iniciado = false;
function iniciar() {
  if (iniciado) return;
  iniciado = true;
  $('#login').hidden = true;
  $('#app').hidden = false;
  mapa = L.map('mapa', { preferCanvas: true }).setView([-20, -48], 5);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© OpenStreetMap' }).addTo(mapa);
  camada = L.layerGroup().addTo(mapa);
  $('#kpis').onclick = e => { const b = e.target.closest('button'); if (b) { filtro.grupo = b.dataset.g; filtro.status = ''; desenhar(); } };
  $('#acoes').onclick = e => { const b = e.target.closest('button'); if (b) { filtro.status = b.dataset.s; filtro.grupo = ''; desenhar(); } };
  $('#exportar').onclick = exportar;
  $('tbody').onclick = e => { const tr = e.target.closest('tr[data-id]'); if (tr) focar(Number(tr.dataset.id)); };
  $('#busca').oninput = e => { filtro.busca = e.target.value; desenhar(); };
  $('#data').onchange = e => { filtro.data = e.target.value; desenhar(); };
  $('#cod').onchange = e => { filtro.cod = e.target.value; desenhar(); };
  $('#limpar').onclick = () => { filtro = {}; sel = null; $('#busca').value = $('#data').value = $('#cod').value = ''; desenhar(); };
  $('#sair').onclick = async () => { await sb.auth.signOut(); location.reload(); };
  lerHub(); setInterval(lerHub, 30000);
  setInterval(desenhar, 60000);
  pedirColetor(); setInterval(pedirColetor, 15000);
  proximaRota();
}

$('#login').onsubmit = async e => {
  e.preventDefault();
  const { error } = await sb.auth.signInWithPassword({ email: $('#email').value, password: $('#senha').value });
  if (error) { $('#erro').textContent = 'E-mail ou senha não conferem.'; $('#erro').hidden = false; }
  else iniciar();
};
sb.auth.getSession().then(({ data }) => data.session ? iniciar() : ($('#login').hidden = false));
