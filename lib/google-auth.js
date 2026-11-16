import { createHash, randomBytes } from 'node:crypto';

const digest = value => createHash('sha256').update(value).digest('hex');
const randomToken = () => randomBytes(32).toString('hex');
const tokenPattern = /^[a-f0-9]{64}$/;
const pendingLifetime = 10 * 60 * 1000;
const sessionLifetime = 14 * 24 * 60 * 60 * 1000;

export const authSchema = `
CREATE TABLE IF NOT EXISTS oauth_attempts (
  state_hash TEXT PRIMARY KEY, browser_hash TEXT NOT NULL, verifier TEXT NOT NULL,
  invite_hash TEXT, expires BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS editor_sessions (
  token_hash TEXT PRIMARY KEY, google_sub TEXT NOT NULL, expires BIGINT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS christmas_lists_google_sub ON christmas_lists (google_sub)`;

function cookie(req, name) {
  return String(req.headers.cookie ?? '').split(';').map(part => part.trim())
    .find(part => part.startsWith(name + '='))?.slice(name.length + 1) ?? '';
}

function setCookie(res, name, value, seconds, secure) {
  const entry = `${name}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;
  res.setHeader('Set-Cookie', [...(res.getHeader('Set-Cookie') ?? []), entry]);
}

export async function editorIdentity(req, query) {
  const session = cookie(req, 'christmas_editor');
  if (!tokenPattern.test(session)) return;
  const [list] = await query(
    `SELECT lists.slug, lists.name FROM editor_sessions AS sessions
    JOIN christmas_lists AS lists ON lists.google_sub = sessions.google_sub
    WHERE sessions.token_hash = $1 AND sessions.expires > $2`, [digest(session), Date.now()]);
  return list;
}

export function oauthHandler(query, fetchGoogle = fetch) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    function send(code, data) {
      res.setHeader('Content-Type', 'application/json');
      res.statusCode = code;
      res.end(JSON.stringify(data));
    }
    function redirect(path) {
      res.writeHead(303, {Location: path}).end();
    }
    const params = new URL(req.url, 'http://localhost').searchParams;
    const callback = req.method === 'GET' && (params.has('code') || params.has('error') || params.has('state'));
    const {action, invite} = req.body ?? {};
    try {
      if (req.method === 'GET' && !callback) {
        return send(200, {list: await editorIdentity(req, query) ?? null});
      }
      if (!callback && (req.method !== 'POST' || !req.headers['content-type']?.startsWith('application/json'))) {
        return send(405, {error: 'Unsupported request.'});
      }
      if (action === 'logout') {
        const session = cookie(req, 'christmas_editor');
        if (tokenPattern.test(session)) {
          await query('DELETE FROM editor_sessions WHERE token_hash = $1', [digest(session)]);
        }
        setCookie(res, 'christmas_editor', '', 0, process.env.APP_ORIGIN?.startsWith('https:'));
        return send(200, {});
      }
      const {GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret, APP_ORIGIN: origin} = process.env;
      if (!clientId || !clientSecret || !origin) return send(503, {error: 'Google sign-in has not been configured.'});
      const redirectUri = new URL('/api/oauth', origin).href;
      const secure = redirectUri.startsWith('https:');
      if (!callback) {
        if (action !== 'start') return send(400, {error: 'Choose a sign-in action.'});
        if (req.headers.origin !== new URL(origin).origin) {
          return send(400, {error: 'Open the site at ' + new URL(origin).origin + ' to sign in.'});
        }
        let inviteHash = null;
        if (invite !== undefined) {
          if (typeof invite !== 'string' || !tokenPattern.test(invite)) return send(400, {error: 'Open the full invite link.'});
          inviteHash = digest(invite);
          const [pending] = await query('SELECT slug FROM christmas_lists WHERE token_hash = $1 AND token_expires > $2',
            [inviteHash, Date.now()]);
          if (!pending) return send(410, {error: 'This link is no longer active. Ask for a new one.'});
        }
        const state = randomToken();
        const browser = randomToken();
        const verifier = randomToken();
        await query('DELETE FROM oauth_attempts WHERE expires <= $1', [Date.now()]);
        await query('INSERT INTO oauth_attempts (state_hash, browser_hash, verifier, invite_hash, expires) VALUES ($1, $2, $3, $4, $5)',
          [digest(state), digest(browser), verifier, inviteHash, Date.now() + pendingLifetime]);
        setCookie(res, 'christmas_oauth', browser, pendingLifetime / 1000, secure);
        const google = new URL('https://accounts.google.com/o/oauth2/v2/auth');
        google.search = new URLSearchParams({
          client_id: clientId, redirect_uri: redirectUri, response_type: 'code', scope: 'openid',
          state, code_challenge: createHash('sha256').update(verifier).digest('base64url'),
          code_challenge_method: 'S256', prompt: 'select_account'
        });
        return send(200, {url: google.href});
      }

      const state = params.get('state') ?? '';
      const browser = cookie(req, 'christmas_oauth');
      if (!tokenPattern.test(state) || !tokenPattern.test(browser)) return redirect('/owner?signin=expired');
      const [attempt] = await query(
        'DELETE FROM oauth_attempts WHERE state_hash = $1 AND browser_hash = $2 AND expires > $3 RETURNING verifier, invite_hash',
        [digest(state), digest(browser), Date.now()]);
      if (!attempt) return redirect('/owner?signin=expired');
      setCookie(res, 'christmas_oauth', '', 0, secure);
      const code = params.get('code');
      if (!code || params.has('error')) return redirect('/owner?signin=cancelled');
      const tokenResponse = await fetchGoogle('https://oauth2.googleapis.com/token', {
        method: 'POST', signal: AbortSignal.timeout(10000),
        body: new URLSearchParams({code, client_id: clientId, client_secret: clientSecret,
          redirect_uri: redirectUri, grant_type: 'authorization_code', code_verifier: attempt.verifier})
      });
      if (!tokenResponse.ok) throw new Error('Google token exchange failed');
      const {access_token: accessToken} = await tokenResponse.json();
      if (typeof accessToken !== 'string' || !accessToken) throw new Error('Missing Google access token');
      const profile = await fetchGoogle('https://openidconnect.googleapis.com/v1/userinfo', {
        headers: {Authorization: 'Bearer ' + accessToken}, signal: AbortSignal.timeout(10000)
      });
      if (!profile.ok) throw new Error('Google profile request failed');
      const {sub} = await profile.json();
      if (typeof sub !== 'string' || !sub || sub.length > 255) throw new Error('Missing Google account ID');
      const previous = cookie(req, 'christmas_editor');
      if (tokenPattern.test(previous)) await query('DELETE FROM editor_sessions WHERE token_hash = $1', [digest(previous)]);
      if (attempt.invite_hash) {
        let linked;
        try {
          [linked] = await query(
            'UPDATE christmas_lists SET google_sub = $1, token_hash = NULL, token_expires = NULL WHERE token_hash = $2 AND token_expires > $3 RETURNING slug',
            [sub, attempt.invite_hash, Date.now()]);
        } catch (error) {
          if (error.code === '23505' || (error.code === 'ERR_SQLITE_ERROR' && error.errcode === 2067)) {
            return redirect('/owner?signin=linked');
          }
          throw error;
        }
        if (!linked) return redirect('/owner?signin=invite');
      }
      const [list] = await query('SELECT slug FROM christmas_lists WHERE google_sub = $1', [sub]);
      if (!list) return redirect('/owner?signin=unlinked');
      const session = randomToken();
      await query('DELETE FROM editor_sessions WHERE expires <= $1', [Date.now()]);
      await query('INSERT INTO editor_sessions (token_hash, google_sub, expires) VALUES ($1, $2, $3)',
        [digest(session), sub, Date.now() + sessionLifetime]);
      setCookie(res, 'christmas_editor', session, sessionLifetime / 1000, secure);
      return redirect('/owner');
    } catch (error) {
      console.error('Google sign-in failed', error.code ?? error.name);
      if (callback) return redirect('/owner?signin=failed');
      return send(500, {error: 'Sign-in could not be completed. Try again.'});
    }
  };
}
