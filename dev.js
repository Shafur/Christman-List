import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { readFile } from 'node:fs/promises';
import { handler, schema } from './api/gifts.js';
import { listSchema } from './lib/lists.js';
import { authSchema, oauthHandler } from './lib/google-auth.js';

process.env.OWNER_KEY ??= 'local-editor';
process.env.SHOPPER_KEY ??= 'local-shopper';
const db = new DatabaseSync('christmas.sqlite');
db.exec(schema);
db.exec(listSchema);
if (!db.prepare('PRAGMA table_info(christmas_lists)').all().some(column => column.name === 'google_sub')) {
  db.exec('ALTER TABLE christmas_lists ADD COLUMN google_sub TEXT');
}
db.exec(authSchema);
const columns = db.prepare('PRAGMA table_info(gifts)').all().map(column => column.name);
if (!columns.includes('undo_hash')) {
  db.exec("ALTER TABLE gifts ADD COLUMN undo_hash TEXT NOT NULL DEFAULT ''");
}
if (!columns.includes('list_slug')) {
  db.exec("ALTER TABLE gifts ADD COLUMN list_slug TEXT NOT NULL DEFAULT 'kristian'");
}
if (!columns.includes('repeatable')) {
  db.exec('ALTER TABLE gifts ADD COLUMN repeatable INTEGER NOT NULL DEFAULT 0');
}
function query(sql, args = []) {
  const bindings = [];
  const statement = sql.replace(/\$(\d+)/g, (_, number) => {
    bindings.push(args[Number(number) - 1]);
    return '?';
  });
  return db.prepare(statement).all(...bindings);
}
const api = handler(query);
const oauth = oauthHandler(query);
const assets = new Map([
  ['/', ['index.html', 'text/html']], ['/owner', ['list.html', 'text/html']],
  ['/shop', ['list.html', 'text/html']], ['/app.js', ['app.js', 'text/javascript']],
  ['/style.css', ['style.css', 'text/css']],
  ['/manage.html', ['manage.html', 'text/html']],
  ['/setup.html', ['setup.html', 'text/html']],
  ['/lists.js', ['lists.js', 'text/javascript']],
  ['/welcome.js', ['welcome.js', 'text/javascript']]
]);
createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  if (pathname === '/api/gifts' || pathname === '/api/oauth') {
    if (req.method === 'POST') {
      let body = '';
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 2900000) return res.writeHead(413).end();
      }
      try { req.body = JSON.parse(body); } catch { return res.writeHead(400).end(); }
    }
    return (pathname === '/api/oauth' ? oauth : api)(req, res);
  }
  const asset = assets.get(pathname);
  if (!asset) return res.writeHead(404).end();
  const content = await readFile(new URL('./public/' + asset[0], import.meta.url));
  res.setHeader('Cache-Control', 'no-store');
  res.writeHead(200, {'Content-Type': asset[1] + '; charset=utf-8'}).end(content);
}).listen(4173, '127.0.0.1', () => console.log('http://127.0.0.1:4173/owner'));
