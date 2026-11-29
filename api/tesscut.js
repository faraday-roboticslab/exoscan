// Découpe d'images plein champ TESS (service TESScut de MAST) : liste des secteurs ou petit carré d'images autour d'une position.
export const config = { runtime: 'edge' };

const reply = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' } });
const num = (v, lo, hi) => { const x = Number(v); return v !== null && v !== '' && isFinite(x) && x >= lo && x <= hi ? x : null; };

export default async function handler(req) {
  if (req.method !== 'GET') return reply({ error: 'GET uniquement' }, 405);
  const q = new URL(req.url).searchParams, kind = q.get('kind');
  const ra = num(q.get('ra'), 0, 360), dec = num(q.get('dec'), -90, 90);
  if (ra === null || dec === null) return reply({ error: 'position invalide' }, 400);
  let url;
  if (kind === 'sector') url = 'https://mast.stsci.edu/tesscut/api/v0.1/sector?ra=' + ra + '&dec=' + dec + '&radius=0m';
  else if (kind === 'cut') {
    const sector = num(q.get('sector'), 1, 400), size = num(q.get('size'), 5, 15);
    if (sector === null || size === null || sector % 1 || size % 1) return reply({ error: 'paramètres invalides' }, 400);
    url = 'https://mast.stsci.edu/tesscut/api/v0.1/astrocut?ra=' + ra + '&dec=' + dec + '&y=' + size + '&x=' + size + '&units=px&sector=' + sector;
  } else return reply({ error: 'demande inconnue' }, 400);
  try {
    const up = await fetch(url);
    if (!up.ok || !up.body) return reply({ error: 'images indisponibles (' + up.status + ')' }, up.status === 404 ? 404 : 502);
    return new Response(up.body, {
      status: 200,
      headers: { 'Content-Type': kind === 'cut' ? 'application/zip' : 'application/json', 'Cache-Control': kind === 'cut' ? 'public, s-maxage=86400' : 'public, s-maxage=3600', 'Access-Control-Allow-Origin': '*' },
    });
  } catch {
    return reply({ error: 'archive NASA injoignable' }, 502);
  }
}
