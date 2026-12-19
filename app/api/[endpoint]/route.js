// Proxy servidor: el token nunca llega al navegador.
export const maxDuration = 60;
const OK = ['credito', 'recurso', 'pef', 'transversal_financiero'];
const BASE = 'https://www.presupuestoabierto.gob.ar/api/v1';

export async function POST(req, { params }) {
  const { endpoint } = params;
  if (!OK.includes(endpoint)) return Response.json({ error: 'Endpoint no permitido' }, { status: 404 });
  if (!process.env.PRESUPUESTO_TOKEN) return Response.json({ error: 'Falta PRESUPUESTO_TOKEN' }, { status: 500 });
  // "format" es parámetro de query (json|csv|zip), no del cuerpo.
  let payload = {};
  try { payload = await req.json(); } catch {}
  const format = ['json', 'csv', 'zip'].includes(payload.format) ? payload.format : 'json';
  delete payload.format;
  const body = JSON.stringify(payload);
  const r = await fetch(`${BASE}/${endpoint}?format=${format}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: process.env.PRESUPUESTO_TOKEN },
    body,
    cache: 'no-store',
  });
  const text = await r.text();
  return new Response(text, {
    status: r.status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400' },
  });
}
