"use strict";
//entrypoint compatible con hostings que obligan a un archivo llamado `app.js`
//intenta arrancar el servidor compilado en `server/dist/index.js`
//en entorno de desarrollo, intenta cargar `server/src/index.ts` usando ts-node (si está disponible)
const path = require('path');
const fs = require('fs');

function start() {
  const dist = path.join(__dirname, 'server', 'dist', 'index.js');
  if (fs.existsSync(dist)) {
    console.log('[app.js] Iniciando servidor desde:', dist);
    require(dist);
    return;
  }

  const src = path.join(__dirname, 'server', 'src', 'index.ts');
  if (fs.existsSync(src)) {
    console.warn('[app.js] No se encontró server/dist. Intentando cargar TypeScript fuente (desarrollo).');
    try {
      //intentar soportar ejecución directa en entornos de desarrollo si ts-node está instalado
      require('ts-node/register');
      require(src);
      return;
    } catch (err) {
      console.error('[app.js] Falló al cargar TypeScript en caliente. Por favor compile el servidor: `npm --prefix server run build`');
      console.error(err && err.stack ? err.stack : err);
      process.exit(1);
    }
  }

  console.error('[app.js] No se encontró entrada de servidor. Busqué:', dist, 'y', src);
  process.exit(1);
}

start();
