//helpers de config cliente centralizados
//exporta BASE_PATH normalizado a partir de BASE_URL de vite y helpers

const rawBase = (import.meta as any)?.env?.BASE_URL || '/';

//normalizar asegurar slash inicial y quitar slash final (root -> '')
function normalizeBase(b: string) {
  if (!b) return '';
  let s = String(b);
  if (!s.startsWith('/')) s = '/' + s;
  if (s.endsWith('/')) s = s.slice(0, -1);
  if (s === '/') return '';
  return s;
}

export const BASE_PATH = normalizeBase(rawBase); //'' en dev, '/app' en build prod

//withBase('/educador') => '/app/educador' (en dev si base='/app')
export function withBase(path: string) {
  if (!path) return BASE_PATH || '/';
  let p = String(path);
  if (!p.startsWith('/')) p = '/' + p;
  return (BASE_PATH || '') + p;
}

export default {
  BASE_PATH,
  withBase
};
