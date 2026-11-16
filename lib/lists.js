import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const deriveKey = promisify(scrypt);
const digest = value => createHash('sha256').update(value).digest('hex');
const tokenLifetime = 24 * 60 * 60 * 1000;

export const listSchema = `
CREATE TABLE IF NOT EXISTS christmas_lists (
  slug TEXT PRIMARY KEY, name TEXT NOT NULL, key_hash TEXT,
  token_hash TEXT UNIQUE, token_expires BIGINT
);
INSERT INTO christmas_lists (slug, name) VALUES ('kristian', 'Kristian')
ON CONFLICT (slug) DO NOTHING`;

export async function findList(query, slug) {
  const [list] = await query(
    "SELECT name, key_hash FROM christmas_lists WHERE slug = $1 AND (key_hash IS NOT NULL OR slug = 'kristian')",
    [slug]);
  return list;
}

export function authorized(header, key) {
  if (!key || typeof header !== 'string') return false;
  return timingSafeEqual(Buffer.from(digest(header)), Buffer.from(digest('Bearer ' + key)));
}

export async function editorAuthorized(header, list, slug) {
  if (!list.key_hash) return slug === 'kristian' && authorized(header, process.env.OWNER_KEY);
  if (typeof header !== 'string' || !header.startsWith('Bearer ') || header.length > 519) return false;
  const [salt, hash] = list.key_hash.split(':');
  const supplied = await deriveKey(header.slice(7), salt, 32);
  return timingSafeEqual(supplied, Buffer.from(hash, 'hex'));
}

export async function handleLists(req, send, query, params) {
  if (req.method === 'GET' && params.get('admin') !== '1') {
    const lists = await query(
      "SELECT slug, name FROM christmas_lists WHERE key_hash IS NOT NULL OR slug = 'kristian' ORDER BY LOWER(name), slug");
    return send(200, {lists});
  }
  const {action, name, slug, token, key} = req.body ?? {};
  if (req.method === 'POST' && ['inspect', 'set-key'].includes(action)) {
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) {
      return send(400, {error: 'Open the full setup link you were sent.'});
    }
    const tokenHash = digest(token);
    const [pending] = await query(
      'SELECT name FROM christmas_lists WHERE token_hash = $1 AND token_expires > $2',
      [tokenHash, Date.now()]);
    if (!pending) return send(410, {error: 'This link has expired or already been used. Ask Kristian for a new one.'});
    if (action === 'inspect') return send(200, {name: pending.name});
    if (typeof key !== 'string' || !/^[\x21-\x7e]{12,128}$/.test(key)) {
      return send(400, {error: 'Use 12–128 characters without spaces.'});
    }
    const salt = randomBytes(16).toString('hex');
    const hash = (await deriveKey(key, salt, 32)).toString('hex');
    const [updated] = await query(
      'UPDATE christmas_lists SET key_hash = $1, token_hash = NULL, token_expires = NULL WHERE token_hash = $2 AND token_expires > $3 RETURNING slug',
      [salt + ':' + hash, tokenHash, Date.now()]);
    return updated ? send(200, {slug: updated.slug})
      : send(410, {error: 'This link has expired or already been used. Ask Kristian for a new one.'});
  }
  if (!authorized(req.headers.authorization, process.env.OWNER_KEY)) {
    return send(401, {error: 'Check your admin key.'});
  }
  if (req.method === 'GET') {
    const lists = await query(
      `SELECT slug, name, token_expires,
        CASE WHEN key_hash IS NOT NULL OR slug = 'kristian' THEN 1 ELSE 0 END AS active
        FROM christmas_lists ORDER BY LOWER(name), slug`);
    return send(200, {lists});
  }
  if (req.method !== 'POST') return send(405, {error: 'Unsupported request.'});

  if (action === 'revoke' && typeof slug === 'string') {
    await query('UPDATE christmas_lists SET token_hash = NULL, token_expires = NULL WHERE slug = $1', [slug]);
    return send(200, {});
  }
  const invite = randomBytes(32).toString('hex');
  const expires = Date.now() + tokenLifetime;
  let issuedSlug;
  if (action === 'invite') {
    const displayName = typeof name === 'string' ? name.trim().replace(/\s+/g, ' ') : '';
    if (!displayName || displayName.length > 60) return send(400, {error: 'Enter a name of up to 60 characters.'});
    const normalizedName = displayName.normalize('NFKC').toLowerCase();
    const listSlug = ['jaime', 'kristian'].includes(normalizedName)
      ? normalizedName : digest(normalizedName).slice(0, 24);
    const [created] = await query(
      'INSERT INTO christmas_lists (slug, name, token_hash, token_expires) VALUES ($1, $2, $3, $4) ON CONFLICT (slug) DO NOTHING RETURNING slug',
      [listSlug, displayName, digest(invite), expires]);
    if (!created) return send(409, {error: 'That list already exists. Generate a new link from its row.'});
    issuedSlug = created.slug;
  } else if (action === 'renew' && typeof slug === 'string') {
    const [updated] = await query(
      'UPDATE christmas_lists SET token_hash = $1, token_expires = $2 WHERE slug = $3 RETURNING slug',
      [digest(invite), expires, slug]);
    if (!updated) return send(404, {error: 'List not found.'});
    issuedSlug = updated.slug;
  } else {
    return send(400, {error: 'Choose a list action.'});
  }
  return send(200, {token: invite, slug: issuedSlug});
}
