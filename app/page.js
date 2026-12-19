'use client';
import { useEffect, useMemo, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';

const Y = [2026, 2025, 2024, 2023, 2022, 2021, 2020];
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
  const r = await fetch('/api/' + ep, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ format: 'json', ...body }) });
  const t = await r.text();
  let d; try { d = JSON.parse(t); } catch { if (!r.ok || !t.includes(',')) throw new Error(`HTTP ${r.status}: ${t.slice(0, 300)}`); d = csv(t); }
  if (!r.ok) throw new Error(d.error || d.message || `HTTP ${r.status}`);
  return Array.isArray(d) ? d : d.data || d.rows || d.result || [];
};

export default function Home() {
  const [view, setView] = useState('Recursos por tipo');
  const [year, setYear] = useState(2025);
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [free, setFree] = useState(JSON.stringify({ ep: 'recurso', body: { ejercicios: [2025], columns: ['tipo_desc', 'recurso_ingresado_percibido'], order: [{ column: 'recurso_ingresado_percibido', order: 'desc' }] } }, null, 2));
  const v = VIEWS[view];

  useEffect(() => {
    let off = false;
    setBusy(true); setErr('');
    call(v.ep, { title: view, ejercicios: [year], columns: v.cols })
      .then((d) => !off && setRows(d))
      .catch((e) => !off && (setErr(e.message), setRows([])))
      .finally(() => !off && setBusy(false));
    return () => { off = true; };
  }, [view, year]);

  const { data, tot } = useMemo(() => {
    const agg = {};
    rows.forEach((r) => {
      const k = r[v.label] ?? '—';
      agg[k] = agg[k] || { name: k, main: 0, plan: 0 };
      agg[k].main += Number(r[v.main]) || 0; agg[k].plan += Number(r[v.plan]) || 0;
    });
    const data = Object.values(agg).sort((a, b) => b.main - a.main);
    return { data, tot: data.reduce((s, d) => ({ main: s.main + d.main, plan: s.plan + d.plan }), { main: 0, plan: 0 }) };
  }, [rows, v]);

  const runFree = async () => {
    setBusy(true); setErr('');
    try { const j = JSON.parse(free); setRows(await call(j.ep, j.body)); setView('Consulta libre'); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const cols = rows[0] ? Object.keys(rows[0]) : [];
  const custom = view === 'Consulta libre';

  return (<>
    <header><h1>Presupuesto Nacional Argentino</h1><p>Recursos y gastos según Presupuesto Abierto · montos en pesos corrientes (M = millones, B = billones; la API los informa en millones)</p></header>
    <main>
      <div className="bar">
        {Object.keys(VIEWS).map((k) => <button key={k} className="tab" aria-pressed={k === view} onClick={() => setView(k)}>{k}</button>)}
        <button className="tab" aria-pressed={custom} onClick={() => setView('Consulta libre')}>Consulta libre</button>
        {!custom && <select value={year} onChange={(e) => setYear(+e.target.value)} aria-label="Ejercicio">{Y.map((y) => <option key={y}>{y}</option>)}</select>}
      </div>
      {busy && <p className="mute">Cargando…</p>}
      {err && <p className="err">{err}</p>}
      {!custom && !busy && data.length > 0 && <>
        <div className="kpis">
          <div className="card kpi"><b>{mm(tot.plan)}</b><span>Vigente / presupuestado</span></div>
          <div className="card kpi"><b>{mm(tot.main)}</b><span>{v.ep === 'recurso' ? 'Percibido' : 'Devengado'}</span></div>
          <div className="card kpi"><b>{tot.plan ? ((tot.main / tot.plan) * 100).toFixed(1) + '%' : '—'}</b><span>Ejecución</span></div>
        </div>
        <div className="card"><div style={{ height: 420 }}><ResponsiveContainer>
          <BarChart data={data.slice(0, 12)} layout="vertical" margin={{ left: 20 }}>
            <XAxis type="number" tickFormatter={mm} /><YAxis type="category" dataKey="name" width={220} tick={{ fontSize: 11 }} />
            <Tooltip formatter={(x) => '$ ' + nf(x) + ' M'} />
            <Bar dataKey="plan" name="Vigente" fill="#c9d8e8" /><Bar dataKey="main" name={v.ep === 'recurso' ? 'Percibido' : 'Devengado'} fill="#0b2239" />
          </BarChart></ResponsiveContainer></div></div>
      </>}
      {custom && <div className="card"><p className="mute">JSON con <code>ep</code> (recurso, credito, pef, transversal_financiero) y <code>body</code> (ver documentación de la API).</p>
        <textarea value={free} onChange={(e) => setFree(e.target.value)} /><p><button className="go" onClick={runFree}>Ejecutar</button></p></div>}
      {rows.length > 0 && <div className="card scroll"><table><thead><tr>{cols.map((c) => <th key={c} className={isNaN(rows[0][c]) ? '' : 'n'}>{c}</th>)}</tr></thead>
        <tbody>{rows.slice(0, 300).map((r, i) => <tr key={i}>{cols.map((c) => <td key={c} className={isNaN(r[c]) || r[c] === '' ? '' : 'n'}>{isNaN(r[c]) || r[c] === '' ? r[c] : nf(r[c])}</td>)}</tr>)}</tbody></table>
        <p className="mute">{rows.length} filas{rows.length > 300 && ' (se muestran 300)'}</p></div>}
    </main></>);
}
