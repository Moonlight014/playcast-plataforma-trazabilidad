//envoltorio de entrada para conveniencia.
//uso: node index.js (desde la raíz del repo)
//carga variables de entorno y arranca el servidor compilado en server/dist/index.js.

require('dotenv').config();

function start() {
  try {
  //permitir establecer PORT vía env de CLI o config de npm (npm start -- --port=5001 no funcionará aquí; usar $env:PORT)
    const path = require('path');
    const dist = path.resolve(__dirname, 'server', 'dist', 'index.js');
    require(dist);
  } catch (err) {
    console.error('[root index] no se pudo iniciar server/dist/index.js');
    console.error('razón:', err && err.message ? err.message : err);
    console.error('\nsi falta dist, compilar primero:');
    console.error('  npm --prefix ./server run build');
    process.exit(1);
  }
}

start();
