/* Tela e fontes de dados. Nada de dado operacional é gravado no repositório. */
const MM = 'https://mm.grlogapp.com.br', HUB = 'https://vital-ops-hub.vercel.app';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const hora = t => t === null ? '—' : new Date(t).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const dur = m => m === null ? '' : (m < 0 ? '-' : '') + Math.floor(Math.abs(m) / 60) + 'h' + String(Math.abs(m) % 60).padStart(2, '0');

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

function selos() {
  const min = t => Math.round((Date.now() - t) / 60000);
  const selo = (el, t, max, nome, vazio) => {
    el.className = 'pill ' + (t && min(t) < max ? 'ok' : 'ruim');
    el.textContent = nome + ': ' + (t ? (min(t) < 1 ? 'agora' : 'há ' + min(t) + ' min') : vazio);
  };
  selo($('#hub'), hubEm, 3, 'Hubs', 'desconectado');
  selo($('#mm'), mmEm, 3, 'MMRisk', 'desconectado');
  $('#aviso').hidden = !!hubEm;
}

let aba = 'geral', nomes = true, rastros = true, enquadrado = false;
let trilhas = JSON.parse(localStorage.getItem('ct-trilhas') || '{}');
const ponto = c => `<i class="dot" style="--c:${c}"></i>`;
const corDe = s => grupoDe(s).cor;
const corPlaca = p => `hsl(${[...p].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7)} 70% 38%)`;

function desenhar() {
  const agora = Date.now();
  lista = ordenar(conflitos(cargas.map(r => avaliar(r, veiculos, origens, agora, rota))));
  selos();
  const base = filtrar(lista, { ...filtro, status: '' });
  const vis = filtrar(lista, filtro).filter(x => !filtro.grupo || grupoDe(x.status).id === filtro.grupo);
  visiveis = vis;
  const r = resumo(base, agora);
  const cartao = (g, nome, valor, nota, cor, fixo) => `<button class="kpi ${!fixo && g && filtro.grupo === g ? 'sel' : ''}" data-g="${g}"><span>${cor ? ponto(cor) : ''}${nome}</span><b>${valor}</b><em>${nota}</em></button>`;
  const pct = n => r.total ? Math.round(n / r.total * 100) + '% das cargas' : '—';
  $('#kpis').innerHTML = cartao('', 'Cargas abertas', r.total, r.proximas24 + ' coletam em 24 h') +
    cartao('', 'Cobertura de sinal', r.cobertura + '%', r.comSinal + ' de ' + r.total + ' com posição', '', true) +
    ['critico', 'atencao', 'cego', 'ok'].map(id => GRUPOS.find(g => g.id === id)).map(g => cartao(g.id, g.nome, r.porGrupo[g.id], pct(r.porGrupo[g.id]), g.cor)).join('');

  $('#acoes').innerHTML = r.acoes.map(a => `<button class="acao" data-s="${a.status}">${ponto(corDe(a.status))}<span>${a.acao}</span><b>${a.n}</b><small>${a.horas === null ? '' : a.horas < 0 ? 'vencida' : 'em ' + a.horas + ' h'}</small></button>`).join('') ||
    '<p class="corpo">Nenhuma ação pendente.</p>';

  if (aba === 'geral') {
  const porCod = [...new Set(base.map(x => x.cod))].map(c => [c, base.filter(x => x.cod === c)]).sort((a, b) => b[1].length - a[1].length);
  const maior = porCod.length ? porCod[0][1].length : 1;
  $('#porOrigem').innerHTML = porCod.map(([c, l]) => `<div class="barra"><span>${esc(c)}</span><div class="pilha" style="width:${l.length / maior * 100}%">` +
    GRUPOS.map(g => { const n = l.filter(x => g.st.includes(x.status)).length; return n ? `<i style="flex:${n};--c:${g.cor}" title="${esc(c)} · ${g.nome}: ${n}"></i>` : ''; }).join('') +
    `</div><b>${l.length}</b></div>`).join('');
  $('#legenda').innerHTML = GRUPOS.map(g => `<span>${ponto(g.cor)}${g.nome}</span>`).join('');

  const horas = Array(24).fill(0);
  base.forEach(x => { if (x.programada !== null) horas[Number(new Date(x.programada).toLocaleString('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', hourCycle: 'h23' }))]++; });
  const pico = Math.max(1, ...horas);
  $('#porHora').innerHTML = horas.map((n, h) => `<div class="col" title="${h}h: ${n} coleta(s)">${n || ''}<i style="height:${n / pico * 85}%"></i></div>`).join('');
  $('#eixo').innerHTML = horas.map((_, h) => `<span>${h}</span>`).join('');

  }
  if (aba === 'mapa') $('#lista').innerHTML = vis.map(x => `<button class="mot ${x.id === sel ? 'sel' : ''}" data-id="${x.id}">${ponto(corDe(x.status))}<span><b>${esc(x.motorista || 'Sem motorista')}</b><small>${esc(x.placa || 'sem placa')} · ${esc(x.cod)} · ${x.status}</small></span><span>${x.km === null ? '' : x.km.toLocaleString('pt-BR') + ' km'}</span></button>`).join('') ||
    '<p class="corpo">Nenhuma carga para os filtros.</p>';

  if (aba === 'cargas') $('tbody').innerHTML = vis.map(x => `<tr data-id="${x.id}">
    <td><span class="st">${ponto(corDe(x.status))}${x.status}</span>${x.obs.map(o => `<small>${esc(o)}</small>`).join('')}</td>
    <td><b>${esc(x.placa || '—')}</b><small>${esc(x.lt)}</small></td>
    <td>${esc(x.motorista || '—')}</td>
    <td>${esc(x.cod)}<small>${hora(x.programada)}</small></td>
    <td>${x.km === null ? '—' : x.km.toLocaleString('pt-BR') + ' km'}<small>${x.estimado ? 'estimado em linha reta' : dur(x.min)}</small></td>
    <td>${hora(x.chegada)}<small>${x.folga === null ? '' : 'folga ' + dur(x.folga)}</small></td>
    <td>${x.sinal === null ? '—' : hora(x.sinal)}<small>${esc(x.local)}</small></td></tr>`).join('') ||
    '<tr><td colspan="7">Nenhuma carga para os filtros atuais.</td></tr>';
  desenharMapa(vis);
}

function desenharMapa(vis) {
  if (!mapa || aba !== 'mapa') return;
  camada.clearLayers();
  const feitas = new Set(), pontos = [];
  for (const x of vis) {
    if (x.origem && !feitas.has(x.cod)) {
      feitas.add(x.cod);
      pontos.push(x.origem);
      L.circleMarker(x.origem, { radius: 6, color: '#111827', weight: 3, fillColor: '#fff', fillOpacity: 1 }).bindTooltip(esc(x.cod)).addTo(camada);
    }
    const t = trilhas[x.placa] || [];
    if (rastros && t.length > 1) {
      const linha = t.map(p => [p[0], p[1]]);
      L.polyline(linha, { color: corPlaca(x.placa), weight: x.id === sel ? 6 : 3, opacity: x.id === sel ? 1 : .7 }).bindTooltip(esc(x.placa) + ' · desde ' + hora(t[0][2])).addTo(camada);
      L.circleMarker(linha[0], { radius: 3, color: corPlaca(x.placa), fillOpacity: 1 }).bindTooltip('Início do trajeto ' + hora(t[0][2])).addTo(camada);
    }
    if (x.pos) {
      pontos.push(x.pos);
      L.circleMarker(x.pos, { radius: x.id === sel ? 11 : 8, color: '#fff', weight: 2, fillColor: corDe(x.status), fillOpacity: x.status === 'SEM SINAL' ? .55 : 1 })
        .bindTooltip(esc((x.motorista || x.placa).split(' ')[0]) + ' · ' + esc(x.placa), { permanent: nomes, direction: 'right', offset: [8, 0], className: 'rotulo' })
        .bindPopup(`<b>${esc(x.motorista || 'Sem motorista')}</b><br>${esc(x.placa)} · ${x.status}<br>Destino da coleta: ${esc(x.cod)} (${hora(x.programada)})<br>Sinal: ${hora(x.sinal)}<br>${esc(x.local)}`)
        .on('click', () => { sel = x.id; }).addTo(camada);
    }
    if (x.id === sel && x.pos && x.origem) L.polyline([x.pos, x.origem], { color: '#111827', weight: 2, dashArray: '6 6' }).addTo(camada);
  }
  if (!enquadrado && pontos.length) { mapa.fitBounds(L.latLngBounds(pontos), { padding: [40, 40] }); enquadrado = true; }
}

function mostrar(v) {
  aba = v;
  for (const b of $('#abas').children) b.classList.toggle('sel', b.dataset.v === v);
  for (const n of ['geral', 'mapa', 'cargas']) $('#view-' + n).hidden = n !== v;
  if (v === 'mapa') mapa?.invalidateSize();
  desenhar();
}

function focar(id) {
  sel = id;
  mostrar('mapa');
  const x = lista.find(y => y.id === id);
  const pts = [x?.pos, x?.origem].filter(Boolean);
  if (pts.length && mapa) mapa.fitBounds(L.latLngBounds(pts), { padding: [60, 60], maxZoom: 13 });
}
/* ---- coletores: o painel só aceita mensagens vindas do Hubs e do MMRisk ---- */
const abas = {};
addEventListener('message', e => {
  if (e.origin === HUB && e.data?.tipo === 'cargas') {
    cargas = e.data.cargas.filter(monitorar);
    hubEm = Date.now();
    desenhar();
  } else if (e.origin === MM && e.data?.tipo === 'kms') {
    veiculos = indexar(e.data.veiculos);
    origens = e.data.origens || {};
    mmEm = Date.now();
    rastrear(trilhas, veiculos, cargas.map(r => placa(r.cavalo)).filter(Boolean), mmEm);
    localStorage.setItem('ct-trilhas', JSON.stringify(trilhas));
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
  }
  $('#abas').onclick = e => { const b = e.target.closest('button'); if (b) mostrar(b.dataset.v); };
  $('#kpis').onclick = e => { const b = e.target.closest('button'); if (!b) return; filtro.grupo = b.dataset.g; filtro.status = ''; b.dataset.g ? mostrar('cargas') : desenhar(); };
  $('#acoes').onclick = e => { const b = e.target.closest('button'); if (b) { filtro.status = b.dataset.s; filtro.grupo = ''; mostrar('cargas'); } };
  $('tbody').onclick = e => { const tr = e.target.closest('tr[data-id]'); if (tr) focar(Number(tr.dataset.id)); };
  $('#lista').onclick = e => { const b = e.target.closest('button'); if (b) focar(Number(b.dataset.id)); };
  $('#bNomes').onclick = e => { nomes = !nomes; e.target.classList.toggle('on', nomes); desenhar(); };
  $('#bRastro').onclick = e => { rastros = !rastros; e.target.classList.toggle('on', rastros); desenhar(); };
  $('#bTodos').onclick = () => { sel = null; enquadrado = false; desenhar(); };
  $('#hub').onclick = () => conectar('hub', HUB + '/#torre');
  $('#mm').onclick = () => conectar('mm', MM + '/GridPrincipal/Index');
  desenhar();
  setInterval(desenhar, 60000);
  pedirDados(); setInterval(pedirDados, 15000);
  proximaRota();
}
iniciar();
