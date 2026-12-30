/* Filtros inteligentes e exportação. Usa o estado definido em app.js. */
const LISTAS = { cod: ['Origem', 'cod'], sit: ['Situação', 'status'], mot: ['Motorista', 'motorista'], placa: ['Placa', 'placa'] };
const hojeBR = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const br = d => d.split('-').reverse().join('/');
let calendario, atalho = '', urlScript = '';
const texto = (k, v) => k === 'sit' ? tx(nomeSt(v)) : v;

function rotulos() {
  $('#fData summary').textContent = 'Período: ' + (atalho ? PERIODOS[atalho] : filtro.de ? (filtro.de === filtro.ate ? br(filtro.de) : br(filtro.de).slice(0, 5) + ' a ' + br(filtro.ate).slice(0, 5)) : 'todo');
  for (const [k, [nome]] of Object.entries(LISTAS)) {
    const v = filtro[k] || [], el = $('#f-' + k);
    el.querySelector('summary').textContent = nome + (v.length === 1 ? ': ' + texto(k, v[0]) : v.length ? ' (' + v.length + ')' : '');
    el.classList.toggle('ativo', v.length > 0);
  }
  $('#fData').classList.toggle('ativo', !!filtro.de);
  for (const b of $('#atalhos').children) b.classList.toggle('sel', b.dataset.p === atalho);
}

function itens(k) {
  const el = $('#f-' + k), q = el.querySelector('input[type=search]').value.toUpperCase(), marcados = filtro[k] || [];
  const conta = new Map();
  for (const x of filtrar(lista, { ...filtro, [k]: [] })) { const v = x[LISTAS[k][1]]; if (v) conta.set(v, (conta.get(v) || 0) + 1); }
  for (const v of marcados) if (!conta.has(v)) conta.set(v, 0);
  el.querySelector('.itens').innerHTML = [...conta].filter(([v]) => texto(k, v).toUpperCase().includes(q)).sort((a, b) => a[0].localeCompare(b[0], 'pt-BR'))
    .map(([v, n]) => `<label><input type="checkbox" value="${esc(v)}" ${marcados.includes(v) ? 'checked' : ''}><span>${esc(texto(k, v))}</span><small>${n}</small></label>`).join('') || '<p>Nada encontrado.</p>';
}

function aplicarPeriodo(de, ate, nome) {
  filtro.de = de; filtro.ate = ate; atalho = nome;
  $('#fData').open = false;
  rotulos(); desenhar();
}

function limparFiltros() {
  filtro = {}; atalho = ''; sel = null; $('#busca').value = '';
  document.querySelectorAll('.menu input[type=search]').forEach(i => i.value = '');
  calendario?.clear(false);
  rotulos(); desenhar();
}

/* ---- exportação ---- */
function tabela() {
  return [['Situação', 'Placa', 'LT', 'Motorista', noDestino() ? 'Destino' : 'Origem', noDestino() ? 'Prazo' : 'Coleta', 'Distância km', 'Chegada', 'Folga min', 'Último sinal', 'Local'],
    ...visiveis.map(x => [tx(nomeSt(x.status)), x.placa, x.lt, x.motorista, x.cod, hora(x.programada), x.km ?? '', hora(x.chegada), x.folga ?? '', hora(x.sinal), x.local])];
}
const nomeArquivo = () => 'control-tower-' + (noDestino() ? 'destino-' : '') + cliente.toLowerCase().replace(/ /g, '-') + '-' + hojeBR();

/* PDF pela impressão do navegador ("Salvar como PDF"): sem biblioteca. Respeita os filtros da tela. */
function resumoPdf() {
  const l = aChegar(visiveis);
  $('#impressao').innerHTML = tx(`<h1>${CLIENTES[cliente]} · Carros a caminho da coleta</h1><p>Vital Transporte · gerado em ${hora(Date.now())} · posição do MMRisk de ${mmEm ? hora(mmEm) : '—'} · ${l.length} carro(s)</p>
    <table><thead><tr><th>Motorista</th><th>Placa</th><th>Local de carregamento</th><th>Faltam</th><th>Previsão</th><th>Prazo</th></tr></thead><tbody>` +
    (l.map(x => `<tr><td>${esc(x.motorista || 'Sem motorista')}</td><td>${esc(x.placa)}</td><td>${esc(x.cod)}${x.cidade ? ' · ' + esc(x.cidade) + '/' + esc(x.uf) : ''}</td><td>${kmTxt(x)}</td><td>${hora(x.chegada)}</td><td>${hora(x.programada)}</td></tr>`).join('') ||
      '<tr><td colspan="6">Nenhum carro a caminho com previsão.</td></tr>') + '</tbody></table>');
  window.print();
}

function carregar(src) {
  return new Promise((ok, erro) => {
    const s = document.createElement('script');
    s.src = src; s.onload = ok; s.onerror = () => { s.remove(); erro(new Error('sem rede')); };
    document.head.appendChild(s);
  });
}

async function baixarXlsx() {
  if (!window.XLSX) await carregar('https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js');
  const aba = XLSX.utils.aoa_to_sheet(tabela());
  aba['!cols'] = [22, 10, 18, 30, 12, 13, 12, 13, 10, 13, 50].map(wch => ({ wch }));
  aba['!autofilter'] = { ref: aba['!ref'] };
  const livro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(livro, aba, 'Cargas');
  XLSX.writeFile(livro, nomeArquivo() + '.xlsx');
}

function baixarCsv() {
  const celula = v => '"' + String(v).replace(/^([=+\-@])(?!\d)/, "'$1").replace(/"/g, '""') + '"';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + tabela().map(l => l.map(celula).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  a.download = nomeArquivo() + '.csv';
  a.click();
}

const URL_SCRIPT = /^https:\/\/script\.google\.com\/(a\/)?(macros\/|[\w.-]+\/macros\/)[\w\/.-]+\/exec$/;
function enviarSheets() {
  const url = urlScript;
  if (!URL_SCRIPT.test(url)) { $('#cfgUrl').value = url; $('#cfg').showModal(); return; }
  const f = document.createElement('form');
  f.method = 'post'; f.action = url; f.target = '_blank';
  const campo = document.createElement('input');
  campo.type = 'hidden'; campo.name = 'dados';
  campo.value = JSON.stringify({ nome: nomeArquivo(), linhas: tabela() });
  f.appendChild(campo); document.body.appendChild(f); f.submit(); f.remove();
}

function iniciarFiltros() {
  if (window.flatpickr) calendario = flatpickr('#calendario', { mode: 'range', inline: true, locale: flatpickr.l10ns.pt ? 'pt' : 'default', dateFormat: 'Y-m-d',
    onChange: (d, s, i) => { if (d.length === 2) aplicarPeriodo(i.formatDate(d[0], 'Y-m-d'), i.formatDate(d[1], 'Y-m-d'), ''); } });
  else {
    $('#calendario').parentNode.innerHTML = '<label>Início <input type="date" id="dIni"></label><label>Fim <input type="date" id="dFim"></label>';
    for (const id of ['#dIni', '#dFim']) $(id).onchange = () => { const de = $('#dIni').value, ate = $('#dFim').value || de; if (de) aplicarPeriodo(de, ate < de ? de : ate, ''); };
  }
  $('#atalhos').innerHTML = Object.entries(PERIODOS).map(([k, v]) => `<button data-p="${k}">${v}</button>`).join('') + '<button data-p="">Todo o período</button>';
  $('#atalhos').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    const [de, ate] = periodo(b.dataset.p, hojeBR());
    if (de) calendario?.setDate([de, ate], false); else calendario?.clear(false);
    aplicarPeriodo(de, ate, b.dataset.p);
    $('#fData').open = false;
  };
  for (const [k, [nome]] of Object.entries(LISTAS)) {
    const el = $('#f-' + k);
    el.innerHTML = `<summary>${nome}</summary><div class="pop"><input type="search" placeholder="Pesquisar ${nome.toLowerCase()}"><div class="itens"></div><button>Limpar seleção</button></div>`;
    el.addEventListener('toggle', () => el.open && itens(k));
    el.querySelector('input').oninput = () => itens(k);
    el.querySelector('.itens').onchange = e => {
      const s = new Set(filtro[k] || []);
      e.target.checked ? s.add(e.target.value) : s.delete(e.target.value);
      filtro[k] = [...s]; filtro.status = ''; filtro.grupo = ''; rotulos(); desenhar();
    };
    el.querySelector('button').onclick = () => { filtro[k] = []; itens(k); rotulos(); desenhar(); };
  }
  document.addEventListener('click', e => document.querySelectorAll('details.menu[open]').forEach(d => { if (!d.contains(e.target) && e.target.isConnected) d.open = false; }));
  document.addEventListener('keydown', e => e.key === 'Escape' && document.querySelectorAll('details.menu[open]').forEach(d => d.open = false));
  let espera;
  $('#busca').oninput = e => { clearTimeout(espera); espera = setTimeout(() => { filtro.busca = e.target.value; desenhar(); }, 150); };
  $('#limpar').onclick = limparFiltros;
  $('#exportar').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    $('#exportar').open = false;
    if (b.dataset.x === 'xlsx') baixarXlsx().catch(() => alert('Não foi possível gerar o XLSX. Verifique a internet ou use CSV.'));
    if (b.dataset.x === 'csv') baixarCsv();
    if (b.dataset.x === 'pdf') resumoPdf();
    if (b.dataset.x === 'sheets') enviarSheets();
    if (b.dataset.x === 'cfg') { $('#cfgUrl').value = urlScript; $('#cfg').showModal(); }
  };
  $('#cfg').onclose = () => {
    if ($('#cfg').returnValue !== 'ok') return;
    const u = $('#cfgUrl').value.trim();
    if (URL_SCRIPT.test(u)) urlScript = u; else alert('Endereço inválido. Use a URL do app da Web que termina em /exec.');
  };
  rotulos();
}