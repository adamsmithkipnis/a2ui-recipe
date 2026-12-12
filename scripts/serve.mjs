// Tiny static server for dist/. `npm run dev` then open http://localhost:5173
import http from 'http'; import fs from 'fs'; import path from 'path';
const root = path.resolve('dist');
const types = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css'};
export function serve(port = 0) {
  return http.createServer((req, res) => {
    const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname.replace(/\/$/, '/index.html')));
    if (!p.startsWith(root) || !fs.existsSync(p)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, {'content-type': types[path.extname(p)] || 'application/octet-stream'});
    fs.createReadStream(p).pipe(res);
  }).listen(port);
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.env.PORT || 5173);
  serve(port); console.log(`Serving dist/ at http://localhost:${port}`);
}
