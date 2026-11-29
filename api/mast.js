// Relais vers l'API MAST de la NASA. Seuls quelques services de lecture sont autorisés.
export const config = { runtime: 'edge' };

const SERVICES = new Set(['Mast.Caom.Filtered', 'Mast.Caom.Filtered.Position', 'Mast.Caom.Products', 'Mast.Name.Lookup', 'Mast.Catalogs.Tic.Cone', 'Mast.Catalogs.Filtered.Tic']);

const reply = (obj, status = 200) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' },
  });

export default async function handler(req) {
  if (req.method !== 'POST') return reply({ error: 'POST uniquement' }, 405);
  const body = await req.text();
  if (body.length > 20000) return reply({ error: 'requête trop grande' }, 413);

  let request;
  try {
    request = JSON.parse(new URLSearchParams(body).get('request') || '');
  } catch {
    return reply({ error: 'requête invalide' }, 400);
  }
  if (!request || typeof request !== 'object' || !SERVICES.has(request.service)) {
    return reply({ error: 'service non autorisé' }, 403);
  }

  try {
    const up = await fetch('https://mast.stsci.edu/api/v0/invoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'request=' + encodeURIComponent(JSON.stringify(request)),
    });
    return new Response(await up.text(), {
      status: up.status,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' },
    });
  } catch {
    return reply({ error: 'archive NASA injoignable' }, 502);
  }
}
