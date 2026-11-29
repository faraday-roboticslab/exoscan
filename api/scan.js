// Scan en masse côté serveur : analyse un secteur TESS par tranches, sans navigateur ouvert.
// Chaque tranche traite quelques étoiles, enregistre l'état, puis relance la suivante.
import { put, list } from '@vercel/blob';
import { waitUntil } from '@vercel/functions';
import { parseFits, prepare, blsRun, blsVet } from './_engine.js';

const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' } });
const MAST = 'https://mast.stsci.edu/api/v0/invoke', DL = 'https://mast.stsci.edu/api/v0.1/Download/file?uri=';
const TAP = 'https://exoplanetarchive.ipac.caltech.edu/TAP/sync?format=json&query=';
// La plateforme coupe les chaînes d'appels à soi-même au bout de quelques maillons : chaque tranche travaille donc longtemps (4 minutes) et enregistre un point d'étape toutes les 40 secondes.
const BUDGET = 240000, MAXGOAL = 300, STALE = 100000, CHECKPOINT = 40000;
const okId = s => typeof s === 'string' && /^[a-z0-9]{12,24}$/.test(s);

// Chaque état est un fichier neuf, jamais réécrit : pas de lecture périmée, et deux tranches ne peuvent pas écrire le même numéro.
const pad = n => String(n).padStart(5, '0'), jp = (id, seq) => 'scan/job-' + id + '/s' + pad(seq) + '.json';
async function read(url) { const x = await fetch(url, { cache: 'no-store' }); return x.ok ? x.json() : null; }
async function load(path) { const r = await list({ prefix: path, limit: 1 }); return r.blobs.length ? read(r.blobs[0].url) : null; }
async function latest(id) { const r = await list({ prefix: 'scan/job-' + id + '/s', limit: 1000 }); if (!r.blobs.length) return null; const b = r.blobs.sort((a, c) => a.pathname < c.pathname ? 1 : -1)[0]; return read(b.url); }
const save = (path, o, over) => put(path, JSON.stringify(o), { access: 'public', contentType: 'application/json', addRandomSuffix: false, allowOverwrite: !!over });
async function mast(req) { const r = await fetch(MAST, { method: 'POST', signal: AbortSignal.timeout(15000), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'request=' + encodeURIComponent(JSON.stringify(req)) }); if (!r.ok) throw new Error('archive ' + r.status); return r.json(); }
async function known() {
  const c = await load('scan/toi.json'); if (c && Date.now() - c.t < 7 * 864e5) return c.m;
  const m = {}; for (const d of ['PC', 'CP', 'KP', 'FP', 'APC', 'FA']) { try { const L = await (await fetch(TAP + encodeURIComponent("select tid,toi from toi where tfopwg_disp='" + d + "'"), { signal: AbortSignal.timeout(8000) })).json(); for (const x of L) if (!m[x.tid]) m[x.tid] = x.toi + '|' + d; } catch { /* une liste manquante n'empêche pas le scan */ } }
  if (Object.keys(m).length > 500) await save('scan/toi.json', { t: Date.now(), m }, true).catch(() => {}); return m;
}

async function step(id, seq) {
  const job = await load(jp(id, seq)); if (!job || job.status !== 'run') return job;
  const t0 = Date.now(); let cur = seq, lastSave = t0, cat = null; try { cat = await known(); } catch { cat = {}; }
  while (Date.now() - t0 < BUDGET && job.done < job.goal) {
    let rows; try { const r = await mast({ service: 'Mast.Caom.Filtered', format: 'json', pagesize: 100, page: job.page, params: { columns: 'obs_collection,target_name,sequence_number,t_exptime,dataURL', filters: [{ paramName: 'obs_collection', values: ['TESS'] }, { paramName: 'dataproduct_type', values: ['timeseries'] }, { paramName: 'provenance_name', values: ['SPOC'] }, { paramName: 'sequence_number', values: [job.sector] }, { paramName: 't_exptime', values: [{ min: 100, max: 130 }] }] } }); rows = (r.data || []).filter(x => /-s_lc\.fits$/.test(String(x.dataURL || ''))); }
    catch (e) { job.msg = 'Archive NASA injoignable, nouvelle tentative au prochain passage.'; break; }
    if (!rows.length) { job.goal = job.done; job.msg = 'Tout le secteur a été parcouru.'; break; }
    for (; job.idx < rows.length && Date.now() - t0 < BUDGET && job.done < job.goal; job.idx++) {
      const row = rows[job.idx], tic = String(row.target_name);
      try {
        const f = await fetch(DL + encodeURIComponent(row.dataURL), { signal: AbortSignal.timeout(15000) }); if (!f.ok) throw new Error('fichier ' + f.status);
        const lc = parseFits(await f.arrayBuffer(), String(row.dataURL).split('/').pop()), p = prepare(lc, 'standard'), b = await blsRun(p.tG, p.fG);
        job.done++;
        if (b.ok) { const V = blsVet(b, lc, p); if (V.faux) job.rej[V.code] = (job.rej[V.code] || 0) + 1; else { const k = cat[tic]; job.hits.unshift({ tic, sector: job.sector, type: 'periode', P: +b.P.toFixed(4), depth: V.depth, nTr: b.nTr, snr: +b.snr.toFixed(1), rj: V.m.rj || null, ok: V.nOk, fragile: V.fragile, connu: k ? 'TOI-' + k.split('|')[0] + ' (' + k.split('|')[1] + ')' : null }); } }
      } catch (e) { job.errs++; }
      if (Date.now() - lastSave > CHECKPOINT) { lastSave = Date.now(); job.updated = lastSave; job.seq = cur + 1; try { await save(jp(id, cur + 1), Object.assign({}, job, { idx: job.idx + 1 })); cur++; } catch { return null; } }
    }
    if (job.idx >= rows.length) { job.page++; job.idx = 0; }
  }
  job.updated = Date.now(); job.seq = cur + 1; if (job.done >= job.goal) { job.status = 'done'; job.msg = job.msg || 'Terminé.'; }
  try { await save(jp(id, cur + 1), job); } catch { try { await new Promise(r => setTimeout(r, 800)); await save(jp(id, cur + 1), job); } catch { return null; } }      // une autre tranche a déjà écrit cet état : on s'efface
  return job;
}
// lance la tranche suivante sans attendre sa fin : elle vit sa vie dans sa propre exécution
const kick = (req, id, seq) => { const u = new URL(req.url); return fetch(u.origin + '/api/scan?step=' + id + '&seq=' + seq, { method: 'POST', signal: AbortSignal.timeout(3000) }).catch(() => {}); };

async function handler(req) {
  const u = new URL(req.url);
  try {
    if (req.method === 'GET' && u.searchParams.get('cron')) {             // filet de sécurité quotidien : relance les scans arrêtés
      const r = await list({ prefix: 'scan/job-', limit: 1000 }), ids = [...new Set(r.blobs.filter(b => Date.now() - new Date(b.uploadedAt).getTime() < 3 * 864e5).map(b => b.pathname.split('/')[1].slice(4)))]; let n = 0;
      for (const id of ids.slice(0, 20)) { const j = await latest(id); if (j && j.status === 'run' && Date.now() - (j.updated || 0) > STALE) { waitUntil(kick(req, id, j.seq)); n++; } }
      return J({ relances: n });
    }
    if (req.method === 'GET') { const id = u.searchParams.get('id'); if (!okId(id)) return J({ error: 'identifiant invalide' }, 400); const job = await latest(id); if (!job) return J({ error: 'scan introuvable' }, 404);
      if (job.status === 'run' && Date.now() - (job.updated || 0) > STALE) waitUntil(kick(req, id, job.seq));   // relance si la chaîne s'est interrompue
      return J(job); }
    if (req.method === 'POST' && u.searchParams.get('step')) { const id = u.searchParams.get('step'), seq = parseInt(u.searchParams.get('seq'), 10); if (!okId(id) || !(seq >= 0 && seq < 5000)) return J({ error: 'identifiant invalide' }, 400); const job = await step(id, seq); if (job && job.status === 'run') await kick(req, id, job.seq);   // on attend que la relance soit partie avant de rendre la main
      return J({ ok: true, done: job ? job.done : 0 }); }
    if (req.method === 'POST') {
      const body = await req.json().catch(() => ({})), sector = parseInt(body.sector, 10), goal = Math.min(MAXGOAL, parseInt(body.goal, 10) || 0);
      if (!(sector >= 1 && sector <= 200) || !(goal >= 10)) return J({ error: 'secteur ou nombre d\'étoiles invalide' }, 400);
      const r = await list({ prefix: 'scan/job-', limit: 1000 }), act = new Set(); for (const b of r.blobs) if (Date.now() - new Date(b.uploadedAt).getTime() < 120000) act.add(b.pathname.split('/')[1]);
      if (act.size >= 3) return J({ error: 'Trois scans tournent déjà sur le serveur. Réessaie dans quelques minutes.' }, 429);
      const id = Array.from(crypto.getRandomValues(new Uint8Array(12)), x => 'abcdefghijklmnopqrstuvwxyz0123456789'[x % 36]).join('');
      const job = { id, seq: 0, sector, page: 1 + Math.floor(Math.random() * 40), idx: 0, done: 0, goal, errs: 0, hits: [], rej: {}, status: 'run', msg: null, start: Date.now(), updated: Date.now() };
      await save(jp(id, 0), job); await kick(req, id, 0); return J({ id });
    }
    return J({ error: 'méthode non prise en charge' }, 405);
  } catch (e) { return J({ error: 'erreur du serveur de scan' }, 500); }
}
export const GET = handler;
export const POST = handler;
