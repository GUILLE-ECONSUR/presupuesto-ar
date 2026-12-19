'use client';
import { useEffect, useMemo, useState } from 'react';
import { BarChart, Bar, LineChart, Line, Legend, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';

const Y = [2026, 2025, 2024, 2023, 2022, 2021, 2020, 2019, 2018, 2017];
const COL = ['#0b2239', '#74acdf', '#f6b40e', '#c2410c', '#2f855a'];
const pc = (x) => (x == null ? '—' : (x > 0 ? '+' : '') + x.toFixed(1) + '%');
const isNum = (c, x) => !/(_id|ejercicio|anio|mes|trimestre)/.test(c) && x !== '' && x != null && !isNaN(x);
const G = ['credito_presupuestado', 'credito_vigente', 'credito_devengado'];
const R = ['recurso_inicial', 'recurso_vigente', 'recurso_ingresado_percibido'];
// Vistas: endpoint + columnas. La última columna numérica "main" alimenta el gráfico.
const VIEWS = {
  'Recursos por tipo': { ep: 'recurso', label: 'tipo_desc', cols: ['tipo_desc', ...R], main: R[2], plan: R[1] },
  'Recursos por concepto': { ep: 'recurso', label: 'concepto_desc', cols: ['tipo_desc', 'concepto_desc', ...R], main: R[2], plan: R[1] },
  'Recursos por fuente': { ep: 'recurso', label: 'fuente_financiamiento_desc', cols: ['fuente_financiamiento_desc', ...R], main: R[2], plan: R[1] },
  'Gasto por finalidad y función': { ep: 'credito', label: 'funcion_desc', cols: ['finalidad_desc', 'funcion_desc', ...G], main: G[2], plan: G[1] },
  'Gasto por jurisdicción': { ep: 'credito', label: 'jurisdiccion_desc', cols: ['jurisdiccion_desc', ...G], main: G[2], plan: G[1] },
  'Gasto por programa': { ep: 'credito', label: 'programa_desc', cols: ['jurisdiccion_desc', 'programa_desc', ...G], main: G[2], plan: G[1] },
  'Gasto por inciso': { ep: 'credito', label: 'inciso_desc', cols: ['inciso_desc', ...G], main: G[2], plan: G[1] },
  'Transversal (etiquetas)': { ep: 'transversal_financiero', label: 'etiqueta_desc', cols: ['etiqueta_id', 'etiqueta_desc', 'credito_inicial_ponderado', 'credito_vigente_ponderado', 'credito_ejecutado_ponderado'], main: 'credito_ejecutado_ponderado', plan: 'credito_vigente_ponderado' },
};
// La API devuelve CSV si no se pide JSON; este parser cubre ambos casos.
const csv = (t) => {
  const out = []; let row = [], f = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(f); f = ''; if (row.length > 1 || row[0]) out.push(row); row = []; }
    else f += c;
  }
  if (f || row.length) { row.push(f); out.push(row); }
  const [h, ...r] = out;
  return r.map((x) => Object.fromEntries(h.map((k, j) => [k, x[j]])));
};
const nf = (v) => Number(v).toLocaleString('es-AR', { maximumFractionDigits: 0 });
const mm = (v) => (Math.abs(v) >= 1e6 ? (v / 1e6).toLocaleString('es-AR', { maximumFractionDigits: 2 }) + ' B' : v.toLocaleString('es-AR', { maximumFractionDigits: 0 }) + ' M');
const call = async (ep, body) => {
  const r = await fetch('/api/' + ep, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const t = await r.text();
  let d; try { d = JSON.parse(t); } catch { if (!r.ok || !t.includes(',')) throw new Error(`HTTP ${r.status}: ${t.includes('<html') ? 'la API tardó demasiado en responder' : t.slice(0, 300)}`); d = csv(t); }
  if (!r.ok) throw new Error(d.error || d.message || `HTTP ${r.status}`);
  return Array.isArray(d) ? d : d.data || d.rows || d.result || [];
};

// Una consulta por ejercicio (3 en paralelo, con reintentos): evita los 504 de la API en consultas grandes.
const callYears = async (ep, body, years, tick) => {
  const rows = [], failed = []; let i = 0, done = 0, msg = '';
  const one = async (y) => {
    for (let a = 0; a < 3; a++) {
      try { return await call(ep, { ...body, ejercicios: [y] }); }
      catch (e) { msg = e.message; if (!/HTTP 50\d/.test(msg)) break; }
    }
    throw new Error(msg);
  };
  const worker = async () => {
    while (i < years.length) {
      const y = years[i++];
      try { rows.push(...(await one(y))); } catch { failed.push(y); }
      tick(++done);
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  return { rows, failed, msg };
};

export default function Home() {
  const [view, setView] = useState('Recursos por tipo');
  const [mode, setMode] = useState('Un año');
  const [year, setYear] = useState(2025);
  const [year2, setYear2] = useState(2024);
  const [from, setFrom] = useState(2019);
  const [adj, setAdj] = useState('Pesos corrientes');
  const [idxCode, setIdxCode] = useState('0');
  const [idxReg, setIdxReg] = useState('Nacional');
  const [baseYear, setBaseYear] = useState(2025);
  const [ipc, setIpc] = useState(null);
  const [warn, setWarn] = useState('');
  const [prog, setProg] = useState('');
  const [focus, setFocus] = useState('');
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [free, setFree] = useState(JSON.stringify({ ep: 'recurso', body: { ejercicios: [2025], columns: ['tipo_desc', 'recurso_ingresado_percibido'], order: [{ column: 'recurso_ingresado_percibido', order: 'desc' }] } }, null, 2));
  const custom = view === 'Consulta libre';
  const v = VIEWS[view] || VIEWS['Recursos por tipo'];
  const label = v.ep === 'recurso' ? 'Percibido' : 'Devengado';
  const ys = mode === 'Un año' ? [year] : mode === 'Comparar' ? [year, year2] : Array.from({ length: 2026 - from + 1 }, (_, i) => from + i);

  useEffect(() => { fetch('/ipc.json').then((r) => r.json()).then(setIpc).catch(() => setErr('No se pudo cargar el IPC (/ipc.json)')); }, []);
  const real = adj === 'Pesos constantes';
  // Promedio anual del índice elegido; factor = índice(base) / índice(año)
  const avg = (y) => {
    const s = ipc?.series[`${idxReg}|${idxCode}`]; if (!s) return null;
    const x = ipc.periods.map((q, i) => (q.startsWith(String(y)) ? s[i] : null)).filter((n) => n != null);
    return x.length ? x.reduce((a, b) => a + b, 0) / x.length : null;
  };
  const fac = (y) => { if (!real) return 1; const a = avg(y), b = avg(baseYear); return a && b ? b / a : NaN; };
  const unit = real ? `M$ de ${baseYear}` : 'M$ corrientes';
  useEffect(() => {
    if (custom) return;
    let off = false;
    setRows([]); setErr(''); setWarn(''); setProg('');
    if (mode === 'Mensual' && !['recurso', 'credito'].includes(v.ep)) { setErr('Esta vista no tiene detalle mensual en la API (solo recursos y gasto).'); return; }
    setBusy(true);
    const cols = mode === 'Un año' ? v.cols : mode === 'Mensual' ? ['impacto_presupuestario_anio', 'impacto_presupuestario_mes', v.label, v.main] : ['ejercicio_presupuestario', v.label, v.plan, v.main];
    callYears(v.ep, { title: view, columns: cols }, ys, (n) => !off && setProg(`${n}/${ys.length} ejercicios`))
      .then(({ rows, failed, msg }) => {
        if (off) return;
        setRows(rows);
        if (failed.length === ys.length) setErr(msg);
        else if (failed.length) setWarn(`No se pudieron cargar los ejercicios ${failed.sort().join(', ')} (${msg}). Se muestran los demás; reintentá cambiando de vista.`);
      })
      .finally(() => !off && setBusy(false));
    return () => { off = true; };
  }, [view, mode, year, year2, from]);

  // Agrega por categoría y ejercicio: by[nombre][año] = {main, plan}
  const { by, tot, names } = useMemo(() => {
    const by = {}, tot = {};
    if (mode === 'Mensual') return { by, tot, names: [] };
    rows.forEach((r) => {
      const k = r[v.label] ?? '—', y = String(r.ejercicio_presupuestario ?? year);
      const f = fac(y), m = (Number(r[v.main]) || 0) * f, p = (Number(r[v.plan]) || 0) * f;
      by[k] = by[k] || {}; by[k][y] = by[k][y] || { main: 0, plan: 0 };
      by[k][y].main += m; by[k][y].plan += p;
      tot[y] = tot[y] || { main: 0, plan: 0 }; tot[y].main += m; tot[y].plan += p;
    });
    
    const names = Object.keys(by).sort((a, b) => Math.max(...Object.values(by[b]).map((x) => x.main)) - Math.max(...Object.values(by[a]).map((x) => x.main)));
    return { by, tot, names };
  }, [rows, v, adj, idxCode, idxReg, baseYear, ipc]);

  // Serie mensual: factor = promedio anual del índice en el año base / índice del mes
  const mon = useMemo(() => {
    if (mode !== 'Mensual') return null;
    const s = ipc?.series[`${idxReg}|${idxCode}`], b = avg(baseYear), cat = {}, tot = {};
    rows.forEach((r) => {
      const q = `${r.impacto_presupuestario_anio}${String(r.impacto_presupuestario_mes).padStart(2, '0')}`;
      const iv = s?.[ipc.periods.indexOf(q)];
      if (ipc && iv == null) return; // mes sin IPC (p. ej. el último, aún no publicado)
      const n = Number(r[v.main]) || 0, rl = iv && b ? (n * b) / iv : 0, k = r[v.label] ?? '—';
      cat[k] = cat[k] || {}; cat[k][q] = cat[k][q] || { n: 0, r: 0 }; cat[k][q].n += n; cat[k][q].r += rl;
      tot[q] = tot[q] || { n: 0, r: 0 }; tot[q].n += n; tot[q].r += rl;
    });
    const periods = Object.keys(tot).sort();
    const cats = Object.keys(cat).sort((x, y) => Object.values(cat[y]).reduce((a, c) => a + c.n, 0) - Object.values(cat[x]).reduce((a, c) => a + c.n, 0));
    return { periods, cats, cat, tot };
  }, [rows, v, mode, idxCode, idxReg, baseYear, ipc]);
  const ql = (q) => `${q.slice(0, 4)}-${q.slice(4)}`;
  const rk = `Real (M$ de ${baseYear})`;

  const runFree = async () => {
    setBusy(true); setErr('');
    try { const j = JSON.parse(free); setRows(await call(j.ep, j.body)); setView('Consulta libre'); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  const A = String(year), B = String(year2);
  const cmp = names.map((n) => { const a = by[n][A]?.main || 0, b = by[n][B]?.main || 0; return { name: n, a, b, d: a - b, pct: b ? ((a - b) / b) * 100 : null }; });
  const Y0 = ys.map(String);
  const top5 = names.slice(0, 5);
  const serTot = Y0.map((y) => ({ y, Vigente: tot[y]?.plan || 0, [label]: tot[y]?.main || 0 }));
  const serCat = Y0.map((y) => Object.fromEntries([['y', y], ...top5.map((n) => [n.slice(0, 40), by[n]?.[y]?.main || 0])]));
  const ready = !custom && !busy && mode !== 'Mensual' && names.length > 0 && (!real || ipc);
  const readyM = !custom && !busy && mode === 'Mensual' && mon && mon.periods.length > 0 && ipc;
  const cols = rows[0] ? Object.keys(rows[0]) : [];
  const Sel = ({ val, set }) => <select value={val} onChange={(e) => set(+e.target.value)}>{Y.map((y) => <option key={y}>{y}</option>)}</select>;
  const axis = <><XAxis dataKey="y" /><YAxis tickFormatter={mm} width={70} /><Tooltip formatter={(x) => nf(x) + ' ' + unit} /><Legend /></>;

  return (<>
    <header><h1>Presupuesto Nacional Argentino</h1><p>Recursos y gastos según Presupuesto Abierto · M = millones, B = billones de pesos</p></header>
    <main>
      <div className="bar">
        {Object.keys(VIEWS).map((k) => <button key={k} className="tab" aria-pressed={k === view} onClick={() => setView(k)}>{k}</button>)}
        <button className="tab" aria-pressed={custom} onClick={() => setView('Consulta libre')}>Consulta libre</button>
      </div>
      {!custom && <div className="bar">
        {['Un año', 'Comparar', 'Serie histórica', 'Mensual'].map((m) => <button key={m} className="tab" aria-pressed={m === mode} onClick={() => { setMode(m); if (m === 'Mensual') setAdj('Pesos constantes'); }}>{m}</button>)}
        {!['Serie histórica', 'Mensual'].includes(mode) && <Sel val={year} set={setYear} />}
        {mode === 'Comparar' && <><span className="mute">vs</span><Sel val={year2} set={setYear2} /></>}
        {['Serie histórica', 'Mensual'].includes(mode) && <><span className="mute">desde</span><Sel val={from} set={setFrom} /></>}
      </div>}
      {!custom && <div className="bar">
        <select value={adj} onChange={(e) => setAdj(e.target.value)} aria-label="Ajuste por inflación"><option>Pesos corrientes</option><option>Pesos constantes</option></select>
        {real && <>
          <span className="mute">IPC</span>
          <select value={idxReg} onChange={(e) => setIdxReg(e.target.value)}>{ipc?.regions.map((g) => <option key={g}>{g}</option>)}</select>
          <select value={idxCode} onChange={(e) => setIdxCode(e.target.value)}>
            {[...new Set(ipc?.codes.map((c) => c.group))].map((g) => <optgroup key={g} label={g}>{ipc.codes.filter((c) => c.group === g).map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</optgroup>)}
          </select>
          <span className="mute">a precios de</span><Sel val={baseYear} set={setBaseYear} />
        </>}
      </div>}
      {!custom && <p className="mute">Montos en {unit}.{real && ipc && !ipc.periods.at(-1).endsWith('12') && ` El IPC llega a ${ipc.periods.at(-1).replace(/(\d{4})(\d\d)/, '$2/$1')}: el último año usa el promedio de los meses disponibles.`}</p>}
      {busy && <p className="mute">Cargando… {prog}</p>}
      {warn && <p className="err">{warn}</p>}
      {err && <p className="err">{err}</p>}

      {ready && mode === 'Un año' && <>
        <div className="kpis">
          <div className="card kpi"><b>{mm(tot[A]?.plan || 0)}</b><span>Vigente / presupuestado</span></div>
          <div className="card kpi"><b>{mm(tot[A]?.main || 0)}</b><span>{label}</span></div>
          <div className="card kpi"><b>{tot[A]?.plan ? ((tot[A].main / tot[A].plan) * 100).toFixed(1) + '%' : '—'}</b><span>Ejecución</span></div>
        </div>
        <div className="card"><div style={{ height: 420 }}><ResponsiveContainer>
          <BarChart data={names.slice(0, 12).map((n) => ({ name: n, plan: by[n][A]?.plan, main: by[n][A]?.main }))} layout="vertical" margin={{ left: 20 }}>
            <XAxis type="number" tickFormatter={mm} /><YAxis type="category" dataKey="name" width={220} tick={{ fontSize: 11 }} />
            <Tooltip formatter={(x) => nf(x) + ' ' + unit} />
            <Bar dataKey="plan" name="Vigente" fill="#c9d8e8" /><Bar dataKey="main" name={label} fill="#0b2239" />
          </BarChart></ResponsiveContainer></div></div>
      </>}

      {ready && mode === 'Comparar' && <>
        <div className="kpis">
          <div className="card kpi"><b>{mm(tot[A]?.main || 0)}</b><span>{label} {A}</span></div>
          <div className="card kpi"><b>{mm(tot[B]?.main || 0)}</b><span>{label} {B}</span></div>
          <div className="card kpi"><b>{pc(tot[B]?.main ? ((tot[A]?.main - tot[B].main) / tot[B].main) * 100 : null)}</b><span>Variación {real ? 'real' : 'nominal'} {A} vs {B}</span></div>
        </div>
        <div className="card"><div style={{ height: 420 }}><ResponsiveContainer>
          <BarChart data={cmp.slice(0, 12)} layout="vertical" margin={{ left: 20 }}>
            <XAxis type="number" tickFormatter={mm} /><YAxis type="category" dataKey="name" width={220} tick={{ fontSize: 11 }} />
            <Tooltip formatter={(x) => nf(x) + ' ' + unit} /><Legend />
            <Bar dataKey="b" name={B} fill="#74acdf" /><Bar dataKey="a" name={A} fill="#0b2239" />
          </BarChart></ResponsiveContainer></div></div>
        <div className="card scroll"><table><thead><tr><th>Categoría</th><th className="n">{B}</th><th className="n">{A}</th><th className="n">Δ M$</th><th className="n">Δ %</th></tr></thead>
          <tbody>{cmp.slice(0, 100).map((r) => <tr key={r.name}><td>{r.name}</td><td className="n">{nf(r.b)}</td><td className="n">{nf(r.a)}</td><td className="n">{nf(r.d)}</td><td className="n">{pc(r.pct)}</td></tr>)}</tbody></table></div>
      </>}

      {ready && mode === 'Serie histórica' && <>
        <div className="card"><b>Total por ejercicio</b><div style={{ height: 300 }}><ResponsiveContainer><LineChart data={serTot}>{axis}
          <Line dataKey="Vigente" stroke="#74acdf" strokeWidth={2} /><Line dataKey={label} stroke="#0b2239" strokeWidth={2} /></LineChart></ResponsiveContainer></div></div>
        <div className="card"><b>Cinco categorías principales ({label.toLowerCase()})</b><div style={{ height: 340 }}><ResponsiveContainer><LineChart data={serCat}>{axis}
          {top5.map((n, i) => <Line key={n} dataKey={n.slice(0, 40)} stroke={COL[i]} strokeWidth={2} />)}</LineChart></ResponsiveContainer></div></div>
        <div className="card scroll"><table><thead><tr><th>Categoría</th>{Y0.map((y) => <th key={y} className="n">{y}</th>)}</tr></thead>
          <tbody>{names.slice(0, 60).map((n) => <tr key={n}><td>{n}</td>{Y0.map((y) => <td key={y} className="n">{by[n][y] ? nf(by[n][y].main) : '—'}</td>)}</tr>)}</tbody></table></div>
      </>}

      {readyM && (() => {
        const sel = focus && mon.cat[focus] ? focus : '';
        const dTot = mon.periods.map((q) => ({ y: ql(q), Nominal: mon.tot[q].n, [rk]: mon.tot[q].r }));
        const top = mon.cats.slice(0, 5);
        const dCat = mon.periods.map((q) => sel
          ? { y: ql(q), Nominal: mon.cat[sel][q]?.n || 0, [rk]: mon.cat[sel][q]?.r || 0 }
          : Object.fromEntries([['y', ql(q)], ...top.map((n) => [n.slice(0, 40), mon.cat[n][q]?.[real ? 'r' : 'n'] || 0])]));
        return <>
          <div className="card"><b>Total mensual: {label.toLowerCase()} nominal vs. real</b><div style={{ height: 320 }}><ResponsiveContainer><LineChart data={dTot}>{axis}
            <Line dot={false} dataKey="Nominal" stroke="#74acdf" strokeWidth={2} /><Line dot={false} dataKey={rk} stroke="#0b2239" strokeWidth={2} /></LineChart></ResponsiveContainer></div></div>
          <div className="card"><div className="bar"><b>Por categoría</b>
            <select value={sel} onChange={(e) => setFocus(e.target.value)}><option value="">Cinco principales ({real ? 'real' : 'nominal'})</option>{mon.cats.map((n) => <option key={n}>{n}</option>)}</select></div>
            <div style={{ height: 340 }}><ResponsiveContainer><LineChart data={dCat}>{axis}
              {sel ? <><Line dot={false} dataKey="Nominal" stroke="#74acdf" strokeWidth={2} /><Line dot={false} dataKey={rk} stroke="#0b2239" strokeWidth={2} /></>
                : top.map((n, i) => <Line dot={false} key={n} dataKey={n.slice(0, 40)} stroke={COL[i]} strokeWidth={2} />)}</LineChart></ResponsiveContainer></div></div>
          <p className="mute">Flujo mensual según el mes de impacto presupuestario ({label.toLowerCase()}). Los meses sin IPC publicado se omiten.</p>
        </>;
      })()}

      {custom && <div className="card"><p className="mute">JSON con <code>ep</code> (recurso, credito, pef, transversal_financiero) y <code>body</code> (ver documentación de la API).</p>
        <textarea value={free} onChange={(e) => setFree(e.target.value)} /><p><button className="go" onClick={runFree}>Ejecutar</button></p></div>}
      {(custom || mode === 'Un año') && rows.length > 0 && <div className="card scroll"><table><thead><tr>{cols.map((c) => <th key={c} className={isNum(c, rows[0][c]) ? 'n' : ''}>{c}</th>)}</tr></thead>
        <tbody>{rows.slice(0, 300).map((r, i) => <tr key={i}>{cols.map((c) => <td key={c} className={isNum(c, r[c]) ? 'n' : ''}>{isNum(c, r[c]) ? nf(!custom && /^(credito|recurso)_/.test(c) ? r[c] * fac(year) : r[c]) : r[c]}</td>)}</tr>)}</tbody></table>
        <p className="mute">{rows.length} filas{rows.length > 300 && ' (se muestran 300)'}</p></div>}
    </main></>);
}
