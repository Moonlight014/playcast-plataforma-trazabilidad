import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'

//https://vitejs.dev/config/
export default defineConfig(({ command }) => ({
  plugins: [react()],
  server: {
    //se usará el puerto 3000 para el frontend
    port: 3000,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://localhost:5000',
        changeOrigin: true,
        secure: false
      }
    }
  },
  build: {
    outDir: resolve(__dirname, '../server/public/app'),
    emptyOutDir: true
  },
  //en desarrollo se sirve desde la raíz ('/') para que visitar /educador funcione directamente
  //sin la advertencia de URL base de vite
  //en producción, la aplicación se sirve bajo '/app/'.
  base: command === 'build' ? '/app/' : '/'
}))
