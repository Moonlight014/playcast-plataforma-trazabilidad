#!/usr/bin/env node
//servidor estático simple + proxy de API usando solo módulos core de Node
//uso: node scripts/serve-proxy.js [--port 3000] [--target http://localhost:5000]

const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');

const args = process.argv.slice(2);
let PORT = 3000;
let TARGET = 'http://localhost:5000';
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--port' && args[i+1]) { PORT = Number(args[i+1]); i++; }
  if (args[i] === '--target' && args[i+1]) { TARGET = args[i+1]; i++; }
}

const PUBLIC_ROOT = path.resolve(__dirname, '..', 'server', 'public');
const APP_ROOT = path.join(PUBLIC_ROOT, 'app');

const mime = {
  '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf'
};

function proxyRequest(req, res) {
  const parsedTarget = url.parse(TARGET);
  try {
    const pth = req.url || '';
    if (pth.startsWith('/api') || pth === '/api' || pth.startsWith('/auth')) {
      //log headers proxied para confirmar reenvío de cookies/autorización
      console.log('[proxy] proxying request for', pth, 'request headers:', req.headers);
    }
  } catch (e) { /*ignorar errores de logging*/ }
  const options = {
    protocol: parsedTarget.protocol,
    hostname: parsedTarget.hostname,
    port: parsedTarget.port,
    path: req.url,
    method: req.method,
    //construir objeto de headers limpio para la petición upstream
    headers: (() => {
      const h = Object.assign({}, req.headers);
      //eliminar headers hop-by-hop de la petición
      delete h['connection'];
      delete h['keep-alive'];
      delete h['transfer-encoding'];
      delete h['upgrade'];
      delete h['proxy-authenticate'];
      delete h['proxy-authorization'];
      delete h['te'];
      delete h['sec-websocket-key'];
      //asegurar header host upstream apunte al target
      h['host'] = parsedTarget.host || parsedTarget.hostname;
      //evitar solicitar contenido comprimido que no decodificamos aquí
      h['accept-encoding'] = 'identity';
      return h;
    })()
  };
  const proxy = http.request(options, (pres) => {
    //debug: registrar headers de respuesta proxied para ayudar a depurar Set-Cookie
    try {
      const pth = req.url || '';
      if (pth.startsWith('/api') || pth === '/api' || pth.startsWith('/auth')) {
        console.log('[proxy] response headers for', pth, pres.statusCode, pres.headers);
      }
    } catch (e) {
      //ignorar errores de logging
    }
    try {
      //preservar Set-Cookie explícitamente (importante para cookies HttpOnly)
      if (pres.headers && pres.headers['set-cookie']) {
        res.setHeader('Set-Cookie', pres.headers['set-cookie']);
      }

      //eliminar headers hop-by-hop que no deben reenviarse al navegador
      const filtered = Object.assign({}, pres.headers);
      delete filtered['connection'];
      delete filtered['keep-alive'];
      delete filtered['transfer-encoding'];
      delete filtered['upgrade'];
      delete filtered['proxy-authenticate'];
      delete filtered['proxy-authorization'];
      delete filtered['te'];

      //si ya seteamos Set-Cookie con res.setHeader, quitarlo del objeto de
      //headers pasado a writeHead para evitar duplicados
      if (filtered['set-cookie']) delete filtered['set-cookie'];

      res.writeHead(pres.statusCode || 200, filtered);
    } catch (e) {
      //alternativa: writeHead simple
      res.writeHead(pres.statusCode || 200);
    }
    pres.pipe(res, { end: true });
  });
  proxy.on('error', (err) => {
    //log error del proxy para depuración
    try { console.error('[proxy] upstream request error for', req.url, err); } catch (e) { console.error('[proxy] upstream request error', err); }
    res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, message: 'Proxy error', detail: String(err) }));
  });
  //timeout para evitar requests colgados
  proxy.setTimeout(10_000, () => {
    try { console.error('[proxy] upstream request timed out for', req.url); } catch (e) {}
    proxy.abort();
  });
  req.pipe(proxy, { end: true });
}

//realizar petición upstream con reintentos para métodos idempotentes
function proxyWithRetries(req, res, maxAttempts = 3, delayMs = 200) {
  const method = (req.method || 'GET').toUpperCase();
  //reintentar solo métodos seguros/idempotentes para evitar reenviar cuerpos
  const canRetry = method === 'GET' || method === 'HEAD' || method === 'OPTIONS';
  let attempts = 0;

  function attempt() {
    attempts++;
    try {
      const parsedTarget = url.parse(TARGET);
      const options = {
        protocol: parsedTarget.protocol,
        hostname: parsedTarget.hostname,
        port: parsedTarget.port,
        path: req.url,
        method: req.method,
        headers: (() => {
          const h = Object.assign({}, req.headers);
          delete h['connection']; delete h['keep-alive']; delete h['transfer-encoding']; delete h['upgrade']; delete h['proxy-authenticate']; delete h['proxy-authorization']; delete h['te']; delete h['sec-websocket-key'];
          h['host'] = parsedTarget.host || parsedTarget.hostname;
          h['accept-encoding'] = 'identity';
          return h;
        })()
      };

      const p = http.request(options, (pres) => {
        try {
          if (pres.headers && pres.headers['set-cookie']) {
            res.setHeader('Set-Cookie', pres.headers['set-cookie']);
          }
          const filtered = Object.assign({}, pres.headers);
          delete filtered['connection']; delete filtered['keep-alive']; delete filtered['transfer-encoding']; delete filtered['upgrade']; delete filtered['proxy-authenticate']; delete filtered['proxy-authorization']; delete filtered['te'];
          if (filtered['set-cookie']) delete filtered['set-cookie'];
          res.writeHead(pres.statusCode || 200, filtered);
        } catch (e) { res.writeHead(pres.statusCode || 200); }
        pres.pipe(res, { end: true });
      });

      p.on('error', (err) => {
        const isConnRefused = err && (err.code === 'ECONNREFUSED' || (err.message && err.message.includes('ECONNREFUSED')));
        console.error('[proxy] upstream attempt error', attempts, 'of', maxAttempts, req.url, err.code || err.message || err);
        if (canRetry && isConnRefused && attempts < maxAttempts) {
          setTimeout(attempt, delayMs);
          return;
        }
        try { console.error('[proxy] upstream request error for', req.url, err); } catch (e) {}
        res.writeHead(502, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, message: 'Proxy error', detail: String(err) }));
      });

      p.setTimeout(10_000, () => { try { console.error('[proxy] upstream request timed out for', req.url); } catch (e) {} ; p.abort(); });

      //para métodos idempotentes pipe directo; para otros, fallback a solicitud única
      req.pipe(p, { end: true });
    } catch (e) {
      console.error('[proxy] unexpected error while attempting upstream request', e);
      res.writeHead(502, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, message: 'Proxy error', detail: String(e) }));
    }
  }

  attempt();
}

function serveStatic(req, res) {
  let reqPath = url.parse(req.url).pathname || '/';
  //redirigir root a /app/ para consistencia con la base de build
  if (reqPath === '/' || reqPath === '') {
    res.writeHead(302, { Location: '/app/' });
    res.end();
    return;
  }

  //si la ruta comienza con /app, servir desde APP_ROOT
  let filePath;
  if (reqPath.startsWith('/app/')) {
    filePath = path.join(APP_ROOT, reqPath.replace('/app/', ''));
    if (reqPath.endsWith('/')) filePath = path.join(APP_ROOT, reqPath.replace('/app/', ''), 'index.html');
  } else {
    //servir desde PUBLIC_ROOT para otros archivos estáticos legacy
    filePath = path.join(PUBLIC_ROOT, reqPath);
  }

  //prevenir traversal de directorios
  if (!filePath.startsWith(PUBLIC_ROOT)) {
    res.writeHead(403); res.end('Forbidden'); return;
  }

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      //fallback al index de la app (SPA)
      const indexFile = path.join(APP_ROOT, 'index.html');
      fs.readFile(indexFile, (e, data) => {
        if (e) { res.writeHead(404); res.end('Not found'); return; }
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(data);
      });
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const type = mime[ext] || 'application/octet-stream';
    fs.createReadStream(filePath).pipe(res);
    res.setHeader('Content-Type', type);
  });
}

const server = http.createServer((req, res) => {
  try {
    const p = url.parse(req.url).pathname || '/';
    if (p.startsWith('/api/')) {
      //para métodos idempotentes (GET/HEAD/OPTIONS) usar reintentos y evitar ECONNREFUSED transitorio
      return proxyWithRetries(req, res);
    }
    //también proxear endpoints de auth sin prefijo /api (por si acaso)
    if (p === '/api' || p === '/auth' || p.startsWith('/auth/')) return proxyRequest(req, res);
    if (p === '/styles.css') {
      const filePath = path.join(PUBLIC_ROOT, 'styles.css');
      fs.readFile(filePath, (e, data) => {
        if (e) { res.writeHead(404); res.end('Not found'); return; }
        res.writeHead(200, { 'Content-Type': 'text/css' });
        res.end(data);
      });
      return;
    }
    serveStatic(req, res);
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, message: 'Server error', detail: String(err) }));
  }
});

server.listen(PORT, () => {
  console.log(`Static+Proxy server listening on http://127.0.0.1:${PORT} -> proxy target ${TARGET}`);
});
