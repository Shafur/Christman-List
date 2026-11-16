
import { randomUUID, createHash } from 'node:crypto';
import { listSchema, findList, handleLists } from '../lib/lists.js';
import { authSchema, editorIdentity } from '../lib/google-auth.js';

export const schema = `CREATE TABLE IF NOT EXISTS gifts (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, url TEXT NOT NULL, notes TEXT NOT NULL,
  photo TEXT NOT NULL DEFAULT '', bought INTEGER NOT NULL DEFAULT 0, created BIGINT NOT NULL
)`;
let pool;
let ready;
export async function postgres(sql, args) {
  if (!process.env.DATABASE_URL) throw new Error('Missing database connection');
  const {Pool} = await import('pg');
  pool ??= new Pool({connectionString: process.env.DATABASE_URL, max: 3});
  ready ??= pool.query('SELECT pg_advisory_xact_lock(12703481); ' + schema + `; ALTER TABLE gifts
    ADD COLUMN IF NOT EXISTS undo_hash TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS list_slug TEXT NOT NULL DEFAULT 'kristian',
    ADD COLUMN IF NOT EXISTS repeatable INTEGER NOT NULL DEFAULT 0; ` + listSchema +
    '; ALTER TABLE christmas_lists ADD COLUMN IF NOT EXISTS google_sub TEXT; ' + authSchema)
    .catch(error => { ready = undefined; throw error; });
  await ready;
  return (await pool.query(sql, args)).rows;
}

function validPhotos(value) {
  if (value === undefined || value === '') return true;
  if (typeof value !== 'string' || value.length > 2800020) return false;
  let photos = [value];
  if (value.startsWith('[')) {
    try { photos = JSON.parse(value); } catch { return false; }
  }
  return photos.length >= 1 && photos.length <= 4 && photos.every(photo =>
    typeof photo === 'string' && photo.length <= 700000 &&
    /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(photo));
}

export function handler(query = postgres) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    function send(code, data) {
      res.statusCode = code;
      res.end(JSON.stringify(data));
    }
    const params = new URL(req.url, 'http://localhost').searchParams;
    const mode = params.get('mode');
    const owner = mode === 'owner';
    try {
      if (mode === 'lists') return await handleLists(req, send, query, params);
      if (!owner && mode !== 'shop') return send(400, {error: 'Invalid view.'});
      const requested = params.get('list');
      const identity = owner ? await editorIdentity(req, query) : null;
      if (owner && !identity) return send(401, {error: 'Sign in with Google to open your editor.'});
      if (owner && requested !== null && requested !== identity.slug) {
        return send(403, {error: 'This account can only edit its own list.'});
      }
      if (owner && req.method === 'POST' && !req.headers['content-type']?.startsWith('application/json')) {
        return send(415, {error: 'Expected a JSON request.'});
      }
      const list = identity?.slug ?? requested ?? 'kristian';
      if (!owner && !await findList(query, list)) return send(404, {error: 'Christmas list not found.'});
      if (req.method === 'GET') {
        const filter = owner ? '' : ' AND bought = 0';
        const gifts = await query('SELECT id, title, url, notes, photo, repeatable FROM gifts WHERE list_slug = $1' + filter + ' ORDER BY created DESC, id', [list]);
        return send(200, {gifts});
      }
      if (req.method !== 'POST') return send(405, {error: 'Unsupported request.'});
      const { action, id, title, url, notes, photo, undoToken, repeatable } = req.body ?? {};
      if (!owner && ['buy', 'undo'].includes(action) && typeof id === 'string') {
        if (typeof undoToken !== 'string' || !/^[a-f0-9]{64}$/.test(undoToken)) {
          return send(400, {error: 'Refresh the page and try again.'});
        }
        const hash = createHash('sha256').update(undoToken).digest('hex');
        if (action === 'undo') {
          const updated = await query("UPDATE gifts SET bought = 0, undo_hash = '' WHERE id = $1 AND bought = 1 AND undo_hash = $2 AND list_slug = $3 RETURNING id", [id, hash, list]);
          return updated.length ? send(200, {}) : send(409, {error: 'This purchase can no longer be undone from this device.'});
        }
        const updated = await query('UPDATE gifts SET bought = 1, undo_hash = $1 WHERE id = $2 AND bought = 0 AND list_slug = $3 AND repeatable = 0 RETURNING id', [hash, id, list]);
        return updated.length ? send(200, {}) : send(409, {error: 'That gift is no longer available.'});
      }
      if (!owner) return send(403, {error: 'Editor access is required.'});
      if (action === 'remove' && typeof id === 'string') {
        await query('DELETE FROM gifts WHERE id = $1 AND list_slug = $2', [id, list]);
        return send(200, {});
      }
      if (action !== 'save' || typeof title !== 'string' || !title.trim() || title.length > 120 ||
          typeof notes !== 'string' || notes.length > 2000 || typeof url !== 'string' || url.length > 2048 ||
          !validPhotos(photo) || (repeatable !== undefined && typeof repeatable !== 'boolean')) {
        return send(400, {error: 'Check the gift name, link, notes, and photo.'});
      }
      let productUrl = '';
      if (url.trim()) {
        let link;
        try { link = new URL(url); } catch { return send(400, {error: 'Enter a full product URL.'}); }
        if (!['http:', 'https:'].includes(link.protocol) || link.username || link.password) {
          return send(400, {error: 'Use an HTTP or HTTPS product URL.'});
        }
        productUrl = link.href;
      }
      if (!id && !productUrl && !notes.trim() && !photo) return send(400, {error: 'Add a link, photo, or note.'});
      const repeatableFlag = repeatable === undefined ? null : Number(repeatable);
      if (typeof id === 'string' && id) {
        const updated = await query(`UPDATE gifts SET title = $1, url = $2, notes = $3, photo = COALESCE($4, photo),
          repeatable = COALESCE($5, repeatable), bought = CASE WHEN $5 = 1 THEN 0 ELSE bought END,
          undo_hash = CASE WHEN $5 = 1 THEN '' ELSE undo_hash END
          WHERE id = $6 AND list_slug = $7 RETURNING id`,
          [title.trim(), productUrl, notes.trim(), photo ?? null, repeatableFlag, id, list]);
        if (!updated.length) return send(404, {error: 'That gift was removed.'});
      } else {
        await query('INSERT INTO gifts (id, title, url, notes, photo, created, list_slug, repeatable) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
          [randomUUID(), title.trim(), productUrl, notes.trim(), photo ?? '', Date.now(), list, repeatableFlag ?? 0]);
      }
      return send(200, {});
    } catch (error) {
      console.error('Gift operation failed', error.code ?? error.name);
      return send(500, {error: 'The list could not be reached. Try again.'});
    }
  };
}
export default handler();
