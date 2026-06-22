import express from 'express';
import cors from 'cors';
import compression from 'compression';
import dotenv from 'dotenv';
import path from 'path';
import sesionesRouter from './routes/sesiones';
import videosRouter from './routes/videos';
import sessionInfoRouter from './routes/session_info';
import dashboardRouter from './routes/dashboard_counts';
import recentNinosRouter from './routes/recent_ninos';
import recentLogrosRouter from './routes/recent_logros';
import recentSesionesRouter from './routes/recent_sesiones';
import compatRouter from './routes/compat';
import authRouter from './routes/auth';
import ninosRouter from './routes/ninos';
import indicadoresRouter from './routes/indicadores_maestros';
import lookupRouter from './routes/lookup';
import registroLogrosRouter from './routes/registro_logros';
import debugRouter from './routes/debug';
import apoderadoRouter from './routes/apoderado';

dotenv.config({ path: process.cwd().includes('server') ? path.resolve('../.env') : path.resolve('.env') });

const app = express();

//analizador de cookies (sin dependencia adicionales)
app.use((req, _res, next) => {
  const raw = req.headers?.cookie;
  (req as any).cookies = {};
  if (raw) {
    raw.split(';').forEach((pair) => {
      const idx = pair.indexOf('=');
      if (idx > -1) {
        const key = pair.substring(0, idx).trim();
        const val = decodeURIComponent(pair.substring(idx + 1).trim());
        (req as any).cookies[key] = val;
      }
    });
  }
  next();
});

//registrador simple de solicitudes para ayudar a depurar las solicitudes proxy
app.use((req, _res, next) => {
  try {
    const cookies = (req as any).cookies || {};
    console.log('[server] incoming', req.method, req.path, 'cookies keys:', Object.keys(cookies));
  } catch (e) {
    //ignorar errores
  }
  next();
});

app.use(cors({ origin: process.env.ALLOWED_ORIGINS?.split(',') || '*', credentials: true }));
// Enable gzip/brotli compression for responses (helps serve JS/CSS faster)
app.use(compression());
app.use(express.json());

//prevenir bfcache y vistas de roles obsoletas deshabilitando el almacenamiento en caché para páginas HTML
app.use((req, res, next) => {
  const accept = String(req.headers['accept'] || '');
  if (accept.includes('text/html')) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
  }
  next();
});

//errror handlers globales para capturar excepciones/rechazos no capturados
process.on('uncaughtException', (err) => {
  console.error('UNCAUGHT EXCEPTION', err);
});
process.on('unhandledRejection', (reason) => {
  console.error('UNHANDLED REJECTION', reason);
});

//assets estaticos de frontend
const PUBLIC_DIR = path.resolve(__dirname, '../public');
const APP_DIR = path.resolve(PUBLIC_DIR, 'app'); //salida de compilación de React
// Serve the SPA build with long-lived cache for fingerprinted assets
app.use('/app', express.static(APP_DIR, { extensions: ['html'], maxAge: '1y', immutable: true }));
// Serve public files with cache for assets; HTML will still be no-store by the middleware above
app.use(express.static(PUBLIC_DIR, { extensions: ['html'], maxAge: '1y', immutable: true }));
//hoja de estilos raíz utilizada por las paginas heredadas
app.get('/styles.css', (_req, res) => {
  res.sendFile(path.resolve(__dirname, '../../styles.css'));
});

//favicon: servir favicon.ico si existe, o el SVG optimizado creado en el cliente,
//o devolver 204 si no hay archivo (evita respuesta 204 silenciosa por defecto)
import fs from 'fs';

app.get('/favicon.ico', (_req, res) => {
  try {
    const favIco = path.resolve(__dirname, '../public/favicon.ico');
    const favSvg = path.resolve(__dirname, '../public/playcast-favicon.svg');
    if (fs.existsSync(favIco)) return res.sendFile(favIco);
    if (fs.existsSync(favSvg)) return res.sendFile(favSvg);
    // también revisar si hay favicon en la carpeta /app (build de la SPA)
    const appFavIco = path.resolve(__dirname, '../public/app/favicon.ico');
    const appFavSvg = path.resolve(__dirname, '../public/app/playcast-favicon.svg');
    if (fs.existsSync(appFavIco)) return res.sendFile(appFavIco);
    if (fs.existsSync(appFavSvg)) return res.sendFile(appFavSvg);
  } catch (e) {
    //ignorar errores y caer al 204
  }
  return res.status(204).end();
});

app.get('/api/health', (_req, res) => res.json({ ok: true, status: 'up' }));

app.use('/api/sesiones', sesionesRouter);
app.use('/api/videos', videosRouter);
app.use('/api/indicadores', indicadoresRouter);
app.use('/api/lookup', lookupRouter);
app.use('/api/registro_logros', registroLogrosRouter);
app.use('/api/debug', debugRouter);
app.use('/api/apoderado', apoderadoRouter);
app.use('/api/session_info', sessionInfoRouter);
app.use('/api/dashboard_counts', dashboardRouter);
app.use('/api/recent_ninos', recentNinosRouter);
app.use('/api/recent_logros', recentLogrosRouter);
app.use('/api/recent_sesiones', recentSesionesRouter);
app.use('/api/ninos', ninosRouter);
app.use('/api/compat', compatRouter);
app.use('/api/auth', authRouter);

//ruta raiz redirige a la base de la SPA 
//redirigir evita servir la página heredada y guia a los usuarios hacia la SPA.
app.get('/', (_req, res) => {
  try {
    const rawBase = (process.env.CLIENT_BASE_PATH || '/app').trim();
    let base = String(rawBase);
    if (!base.startsWith('/')) base = '/' + base;
    if (base.endsWith('/')) base = base.slice(0, -1);
    return res.redirect(base + '/');
  } catch (e) {
    return res.redirect('/app/');
  }
});

//fallback estilo SPA para la aplicación React bajo /app
app.get('/app/*', (_req, res) => {
  res.sendFile(path.join(APP_DIR, 'index.html'));
});

//fallback para otros rutas no API desconocidas -> indice heredado/publico
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  //evitar interceptar las rutas de React manejadas arriba
  if (req.path.startsWith('/app/')) return next();
  res.sendFile(path.join(APP_DIR, 'index.html'));
});

//setear default puerto a 5000 para coincidir con la documentacion existente y las reescrituras del cliente
const PORT = Number(process.env.PORT || '5000');
app.listen(PORT, () => {
  console.log(`Playcast TypeScript server listening on http://localhost:${PORT}`);
});


//en algunos entornos de desarrollo el proceso puede salir inesperadamente después del inicio
//mantener un temporizador mínimo activo en desarrollo para ayudar a la depuración.
if (process.env.NODE_ENV !== 'production') {
  setInterval(() => {}, 1_000_000);
}
