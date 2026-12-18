// Dev-only: saves inline stills posted from the browser into src/client/stills.
// Usage: see "Inline stills" in docs/CODEBASE_MAP.md.
import { createServer } from 'node:http';
import { writeFileSync } from 'node:fs';
const dir = new URL('../src/client/stills', import.meta.url).pathname;
createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', 'http://127.0.0.1:5178');
  res.setHeader('Access-Control-Allow-Headers', 'content-type');
  if (req.method === 'OPTIONS') return res.end();
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const { name, url } = JSON.parse(body);
    if (
      !/^puzzle-\d+\.webp$/.test(name) ||
      !url.startsWith('data:image/webp;base64,')
    ) {
      res.statusCode = 400;
      return res.end('bad');
    }
    const buf = Buffer.from(url.split(',')[1], 'base64');
    writeFileSync(`${dir}/${name}`, buf);
    res.end(String(buf.length));
  });
}).listen(5179, '127.0.0.1');
