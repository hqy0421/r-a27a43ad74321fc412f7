import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';

const folder = fileURLToPath(new URL('.', import.meta.url));
const types = { html: 'text/html', css: 'text/css', mjs: 'text/javascript',
  webmanifest: 'application/manifest+json', svg: 'image/svg+xml' };
const rootAssets = new Set(['index.html', 'styles.css', 'workshop.css', 'worker.mjs', 'manifest.webmanifest', 'icon.svg']);

createServer(async (request, response) => {
  const path = request.url.split('?')[0];
  const asset = path === '/' ? 'index.html' : path.slice(1);
  if (!['GET', 'HEAD'].includes(request.method)) {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }
  if (!rootAssets.has(asset)
      && !/^src\/[a-z]+\/[a-z-]+\.mjs$/.test(asset)) {
    response.writeHead(404).end();
    return;
  }
  let body;
  try {
    body = await readFile(folder + asset);
  } catch (error) {
    response.writeHead(error.code === 'ENOENT' ? 404 : 500).end();
    return;
  }
  const kind = types[asset.split('.').at(-1)];
  response.writeHead(200, { 'Content-Type': kind + '; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(request.method === 'HEAD' ? undefined : body);
}).listen(Number(process.env.PORT ?? 4173), process.env.HOST ?? '127.0.0.1', () => {
  console.log('Foldtone is listening');
});
