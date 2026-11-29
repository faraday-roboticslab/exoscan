// Communauté Exoscan : partage public de signaux, confirmations croisées et certificat de priorité.
// Stockage : Vercel Blob (un fichier JSON par publication, un par confirmation : pas de conflit d'écriture).
import { put, list } from '@vercel/blob';


const reply = (obj, status = 200, cache = 'no-store') =>
  new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': cache } });

const str = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, max) : '');
const num = (v, lo, hi) => (typeof v === 'number' && isFinite(v) && v >= lo && v <= hi ? v : null);
const id36 = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const VERD = ['planete', 'transit', 'baisse', 'variation', 'insuffisant', 'artefact', 'fauxpos'];
const CAT = ['rien', 'connu', 'inconnu'];

async function sha256(text) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function listAll(prefix, cap) {
  const out = [];
  let cursor;
  do {
    const r = await list({ prefix, cursor, limit: 1000 });
    out.push(...r.blobs);
    cursor = r.hasMore ? r.cursor : undefined;
  } while (cursor && out.length < cap);
  return out;
}

async function feed() {
  const [posts, confs] = await Promise.all([listAll('posts/', 3000), listAll('conf/', 20000)]);
  posts.sort((a, b) => String(b.pathname).localeCompare(String(a.pathname)));
  const take = posts.slice(0, 120);
  const items = (await Promise.all(take.map((b) => fetch(b.url).then((r) => (r.ok ? r.json() : null)).catch(() => null)))).filter(Boolean);
  const byId = {};
  confs.forEach((b) => {
    const m = /^conf\/([a-z0-9]+)\/([a-z0-9]+)-(oui|non)\.json$/.exec(b.pathname);
    if (!m) return;
    const c = (byId[m[1]] = byId[m[1]] || { oui: 0, non: 0 });
    c[m[3]]++;
  });
  items.forEach((p) => (p.confirmations = byId[p.id] || { oui: 0, non: 0 }));
  return { total: posts.length, posts: items };
}

async function handler(req) {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return reply({ error: 'stockage communautaire non configuré' }, 503);
  try {
    if (req.method === 'GET') {
      const u = new URL(req.url);
      const one = u.searchParams.get('id');
      if (one) {
        if (!/^[a-z0-9]{8,20}$/.test(one)) return reply({ error: 'identifiant invalide' }, 400);
        const r = await list({ prefix: 'posts/' + one + '.json', limit: 1 });
        if (!r.blobs.length) return reply({ error: 'publication introuvable' }, 404);
        return reply(await (await fetch(r.blobs[0].url)).json(), 200, 'public, s-maxage=300');
      }
      return reply(await feed(), 200, 'public, s-maxage=15, stale-while-revalidate=60');
    }
    if (req.method !== 'POST') return reply({ error: 'méthode non autorisée' }, 405);
    const raw = await req.text();
    if (raw.length > 6000) return reply({ error: 'message trop long' }, 413);
    let b;
    try { b = JSON.parse(raw); } catch (e) { return reply({ error: 'JSON invalide' }, 400); }
    if (b.website) return reply({ ok: true }); // piège à robots

    if (b.action === 'post') {
      const d = b.data || {};
      const pseudo = str(d.pseudo, 30);
      const tic = String(d.tic || '').replace(/\D/g, '').slice(0, 12);
      if (pseudo.length < 2) return reply({ error: 'choisis un pseudo (2 caractères minimum)' }, 400);
      if (!tic) return reply({ error: 'numéro TIC manquant' }, 400);
      const rec = {
        id: id36(),
        date: new Date().toISOString(),
        pseudo,
        tic,
        secteur: num(d.secteur, 1, 999),
        verdict: VERD.includes(d.verdict) ? d.verdict : 'baisse',
        verdict_label: str(d.verdict_label, 60),
        t_btjd: num(d.t_btjd, 0, 20000),
        duree_h: num(d.duree_h, 0, 200),
        profondeur: num(d.profondeur, 0, 1),
        periode_j: num(d.periode_j, 0.1, 2000),
        rayon_jup: num(d.rayon_jup, 0, 50),
        catalogue: CAT.includes(d.catalogue) ? d.catalogue : 'inconnu',
        catalogue_noms: Array.isArray(d.catalogue_noms) ? d.catalogue_noms.slice(0, 5).map((x) => str(x, 40)) : [],
        note: str(d.note, 600),
        version: str(d.version, 12),
      };
      rec.empreinte = await sha256(JSON.stringify([rec.id, rec.date, rec.pseudo, rec.tic, rec.secteur, rec.t_btjd, rec.duree_h, rec.profondeur, rec.periode_j, rec.note]));
      await put('posts/' + rec.id + '.json', JSON.stringify(rec), { access: 'public', contentType: 'application/json', addRandomSuffix: false });
      return reply({ ok: true, id: rec.id, date: rec.date, empreinte: rec.empreinte });
    }

    if (b.action === 'confirm') {
      const id = String(b.id || '');
      if (!/^[a-z0-9]{8,20}$/.test(id)) return reply({ error: 'identifiant invalide' }, 400);
      const vote = b.vote === 'non' ? 'non' : 'oui';
      const exists = await list({ prefix: 'posts/' + id + '.json', limit: 1 });
      if (!exists.blobs.length) return reply({ error: 'publication introuvable' }, 404);
      const c = { id, vote, pseudo: str(b.pseudo, 30), note: str(b.note, 300), date: new Date().toISOString() };
      await put('conf/' + id + '/' + id36() + '-' + vote + '.json', JSON.stringify(c), { access: 'public', contentType: 'application/json', addRandomSuffix: false });
      return reply({ ok: true });
    }
    return reply({ error: 'action inconnue' }, 400);
  } catch (err) {
    return reply({ error: 'service communautaire indisponible : ' + String((err && err.message) || err).slice(0, 120) }, 502);
  }
}

export const GET = handler;
export const POST = handler;
