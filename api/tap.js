// Relais vers NASA Exoplanet Archive (TAP). Requêtes de lecture simples sur deux tables.
export const config = { runtime: 'edge' };

const SAFE = /^\s*select\s+[a-z0-9_,\s]+\s+from\s+(toi|pscomppars|cumulative|k2pandc)\s+where\s+[a-z_]+\s*=\s*('[A-Za-z0-9 .\-]{1,40}'|[0-9]{1,12})\s*$/i;

const reply = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' } });

export default async function handler(req) {
  if (req.method !== 'GET') return reply({ error: 'GET uniquement' }, 405);
  const query = new URL(req.url).searchParams.get('query') || '';
  if (query.length > 400 || !SAFE.test(query)) return reply({ error: 'requête non autorisée' }, 403);
  try {
    const up = await fetch(
      'https://exoplanetarchive.ipac.caltech.edu/TAP/sync?format=json&query=' + encodeURIComponent(query)
    );
    return new Response(await up.text(), {
      status: up.status,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, s-maxage=3600', 'Access-Control-Allow-Origin': '*' },
    });
  } catch {
    return reply({ error: 'catalogue NASA injoignable' }, 502);
  }
}
