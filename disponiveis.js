/* Motoristas disponíveis: chegaram ao destino nas últimas 4 h. Os dados vêm da extensão e ficam só no navegador. */
const DISP_HORAS = 4, DISP_RAIO_KM = 100;
function disponiveis(chegadas, cargas, veiculos, agora, pontoDe) {
  const mal = /CANCEL|INFRUT|NO SHOW/i, vistos = new Set();
  return (chegadas || []).map(r => ({ r, t: dataBR(r.dt_entrega_real, r.hr_entrega_real) }))
    .filter(({ r, t }) => t !== null && t <= agora && agora - t <= DISP_HORAS * 3600000 && !mal.test(r.status || ''))
    .sort((a, b) => b.t - a.t)
    .filter(({ r }) => { const k = nome(r.motorista) || placa(r.cavalo); return k && !vistos.has(k) && vistos.add(k); })
    .map(({ r, t }) => {
      const p = placa(r.cavalo), m = nome(r.motorista), v = veiculos.get(p), ponto = pontoDe(r);
      const sinal = v && Number(v[1]) ? dataBR(v[3]) : null;
      const km = ponto && sinal !== null && agora - sinal <= CFG.SINAL_MAX_MIN * 60000 ? Math.round(reta({ lat: Number(v[1]), lng: Number(v[2]) }, ponto)) : null;
      const prox = (cargas || []).filter(c => c.id !== r.id && !c.dt_entrega_real && !mal.test(c.status || '') && !/FINALIZ/i.test(c.status || '') &&
        c.data_carregamento >= r.dt_entrega_real && ((m && nome(c.motorista) === m) || (p && placa(c.cavalo) === p)))
        .sort((a, b) => (a.data_carregamento + a.eta_origem).localeCompare(b.data_carregamento + b.eta_origem))[0] || null;
      return { cliente: r.cliente, motorista: m, placa: p, tipo: r.veiculo || '', regiao: [r.cidade_destino, r.uf_destino].filter(Boolean).join('/'), chegou: t,
        descarregando: /DESCAR/i.test(r.status || ''), km, naRegiao: km === null ? null : km <= DISP_RAIO_KM, local: v ? v[4] : '', prox };
    }).sort((a, b) => a.cliente.localeCompare(b.cliente) || b.chegou - a.chegou);
}
if (typeof module !== 'undefined') module.exports = { disponiveis };
