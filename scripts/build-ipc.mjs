// Convierte data/serie_ipc_divisiones_app_ppto_nac.csv (cp1252, separador ";", coma decimal) en public/ipc.json
import fs from 'fs';
const txt = new TextDecoder('windows-1252').decode(fs.readFileSync('data/serie_ipc_divisiones_app_ppto_nac.csv'));
const [head, ...lines] = txt.split(/\r?\n/).filter(Boolean).map((l) => l.split(';'));
const ix = Object.fromEntries(head.map((h, i) => [h, i]));
const periods = [...new Set(lines.map((r) => r[ix.Periodo]))].sort();
const pos = Object.fromEntries(periods.map((p, i) => [p, i]));
const series = {}, codes = {}, regions = new Set();
for (const r of lines) {
  const code = r[ix.Codigo], reg = r[ix.Region], k = `${reg}|${code}`;
  const nom = { 0: 'Nivel general', S: 'Servicios', B: 'Bienes' }[code] || r[ix.Descripcion] || code;
  codes[code] = { code, name: nom, group: r[ix.Clasificador] };
  regions.add(reg);
  series[k] = series[k] || Array(periods.length).fill(null);
  const v = parseFloat(r[ix.Indice_IPC].replace(',', '.'));
  if (!isNaN(v)) series[k][pos[r[ix.Periodo]]] = v;
}
fs.writeFileSync('public/ipc.json', JSON.stringify({ periods, regions: [...regions].sort(), codes: Object.values(codes), series }));
console.log('ipc.json', periods[0], periods.at(-1), Object.keys(series).length, 'series');
