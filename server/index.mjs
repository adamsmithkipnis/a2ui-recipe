// Serves the built app from dist/ and the agent at POST /agent.
// Request:  {event: {version: "1.0", action: {...}}, dataModel: {...}}
// Response: {messages: [A2UI messages]}
import http from 'http'; import fs from 'fs'; import path from 'path';
import {createSession} from './agent.mjs';

const root = path.resolve('dist');
const types = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css'};
const sessions = new Map();

export function start(port = 0) {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    if (req.method === 'POST' && url.pathname === '/agent') {
      let body = ''; for await (const chunk of req) body += chunk;
      try {
        const {event, dataModel, session = 'default'} = JSON.parse(body);
        if (event.action.name === 'start' || !sessions.has(session)) sessions.set(session, createSession());
        const handle = sessions.get(session);
        const messages = await handle(event.action, dataModel);
        const notes = [...handle.notes];
        if (process.env.LOG) console.log(`← ${event.action.name}  → ${messages.length} message(s)${notes.length ? '\n  ' + notes.join('\n  ') : ''}`);
        res.writeHead(200, {'content-type': 'application/json'}); res.end(JSON.stringify({messages, notes}));
      } catch (e) {
        console.error(e); res.writeHead(500, {'content-type': 'application/json'}); res.end(JSON.stringify({error: String(e.message)}));
      }
      return;
    }
    const p = path.join(root, decodeURIComponent(url.pathname.replace(/\/$/, '/index.html')));
    if (!p.startsWith(root) || !fs.existsSync(p)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, {'content-type': types[path.extname(p)] || 'application/octet-stream'});
    fs.createReadStream(p).pipe(res);
  }).listen(port);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.env.PORT || 5173);
  start(port); console.log(`App and agent at http://localhost:${port}  (layouts: ${process.env.UI_SOURCE || 'templates'})`);
}
