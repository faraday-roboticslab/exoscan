// Téléchargement d'une courbe de lumière TESS, Kepler ou K2 (fichier FITS) depuis MAST, en flux.
export const config = { runtime: 'edge' };

const OK = /^mast:(TESS\/product|HLSP\/tess-spoc|HLSP\/qlp|KEPLER\/url\/missions\/kepler\/lightcurves|K2\/url\/missions\/k2\/lightcurves)\/[A-Za-z0-9_\-./]+_(lc|llc)\.fits$/i;

const reply = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' } });

export default async function handler(req) {
  if (req.method !== 'GET') return reply({ error: 'GET uniquement' }, 405);
  const uri = new URL(req.url).searchParams.get('uri') || '';
  if (uri.length > 300 || uri.includes('..') || !OK.test(uri)) return reply({ error: 'fichier non autorisé' }, 403);
  try {
    const up = await fetch('https://mast.stsci.edu/api/v0.1/Download/file?uri=' + encodeURIComponent(uri));
    if (!up.ok || !up.body) return reply({ error: 'fichier introuvable (' + up.status + ')' }, up.status === 404 ? 404 : 502);
    return new Response(up.body, {
      status: 200,
      headers: { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'public, s-maxage=86400, immutable', 'Access-Control-Allow-Origin': '*' },
    });
  } catch {
    return reply({ error: 'archive NASA injoignable' }, 502);
  }
}
