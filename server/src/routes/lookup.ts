import type { Router } from 'express';
import { Router as ExpressRouter } from 'express';
import fs from 'fs/promises';
import path from 'path';
import { requireAuth, AuthedRequest } from '../middleware/auth';
import { serviceClient } from '../supabase';

const router: Router = ExpressRouter();

//log requests del router para depurar deletes faltantes/404
router.use((req, _res, next) => {
  try {
    console.log('[lookup router] incoming', req.method, req.path, 'query:', req.query);
  } catch (e) {
    //ignorar
  }
  next();
});

const DATA_FILE = path.resolve(__dirname, '../../data/lookup_values.json');

async function readStore(): Promise<Record<string, string[]>> {
  try {
    const raw = await fs.readFile(DATA_FILE, 'utf-8');
    return JSON.parse(raw || '{}');
  } catch (e) {
    return {};
  }
}

async function writeStore(obj: Record<string, string[]>) {
  try {
    await fs.mkdir(path.dirname(DATA_FILE), { recursive: true });
    await fs.writeFile(DATA_FILE, JSON.stringify(obj, null, 2), 'utf-8');
  } catch (e) {
    console.error('Could not write lookup store', e);
    throw e;
  }
}

async function isEducatorOrAdmin(userId?: string): Promise<boolean> {
  if (!userId) return false;
  try {
    const { data } = await serviceClient.from('profiles').select('role').eq('id', userId).limit(1).maybeSingle();
    const role = (data as any)?.role || '';
    const rl = String(role).toLowerCase();
    return ['educador', 'educator', 'administrador', 'admin'].includes(rl);
  } catch (e) {
    return false;
  }
}

//get /api/lookup?ns=namespace
router.get('/', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const ns = String((req.query.ns as string) || 'default');
    const store = await readStore();
    const values = Array.isArray(store[ns]) ? store[ns] : [];
    res.json({ ok: true, values });
  } catch (err) {
    console.error('[GET /api/lookup] error', err);
    res.status(500).json({ ok: false, message: 'Error del servidor' });
  }
});

//post /api/lookup { ns, value }
router.post('/', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const userId = (req.supabaseUser as any)?.id as string | undefined;
    if (!(await isEducatorOrAdmin(userId))) return res.status(403).json({ ok: false, message: 'Solo educador/administrador' });
    const { ns = 'default', value } = req.body || {};
    if (!value || String(value).trim() === '') return res.status(400).json({ ok: false, message: 'Valor inválido' });
    const v = String(value).trim();
    const store = await readStore();
    const arr = Array.isArray(store[ns]) ? store[ns] : [];
    if (!arr.map((x) => x.toLowerCase()).includes(v.toLowerCase())) {
      arr.unshift(v);
      store[ns] = arr;
      await writeStore(store);
    }
    res.json({ ok: true, value: v });
  } catch (err) {
    console.error('[POST /api/lookup] error', err);
    res.status(500).json({ ok: false, message: 'Error del servidor' });
  }
});

//delete /api/lookup { ns, value }
router.delete('/', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const userId = (req.supabaseUser as any)?.id as string | undefined;
    if (!(await isEducatorOrAdmin(userId))) return res.status(403).json({ ok: false, message: 'Solo educador/administrador' });
    const { ns = 'default', value } = req.body || {};
    if (!value || String(value).trim() === '') return res.status(400).json({ ok: false, message: 'Valor inválido' });
    const v = String(value).trim();
    const store = await readStore();
    const arr = Array.isArray(store[ns]) ? store[ns] : [];
    const idx = arr.findIndex((x) => String(x).toLowerCase() === v.toLowerCase());
    if (idx === -1) return res.status(404).json({ ok: false, message: 'Valor no encontrado' });
    arr.splice(idx, 1);
    store[ns] = arr;
    await writeStore(store);
    res.json({ ok: true, message: 'Valor eliminado', value: v });
  } catch (err) {
    console.error('[DELETE /api/lookup] error', err);
    res.status(500).json({ ok: false, message: 'Error del servidor' });
  }
});

//algunos clientes (p.ej. PowerShell Invoke-RestMethod) o entornos que no permiten cuerpos DELETE pueden fallar
//proporcionar endpoint POST de fallback con la misma semántica de eliminación para mayor compatibilidad
//post /api/lookup/delete { ns, value }
router.post('/delete', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const userId = (req.supabaseUser as any)?.id as string | undefined;
    if (!(await isEducatorOrAdmin(userId))) return res.status(403).json({ ok: false, message: 'Solo educador/administrador' });
    const { ns = 'default', value } = req.body || {};
    if (!value || String(value).trim() === '') return res.status(400).json({ ok: false, message: 'Valor inválido' });
    const v = String(value).trim();
    const store = await readStore();
    const arr = Array.isArray(store[ns]) ? store[ns] : [];
    const idx = arr.findIndex((x) => String(x).toLowerCase() === v.toLowerCase());
    if (idx === -1) return res.status(404).json({ ok: false, message: 'Valor no encontrado' });
    arr.splice(idx, 1);
    store[ns] = arr;
    await writeStore(store);
    res.json({ ok: true, message: 'Valor eliminado', value: v });
  } catch (err) {
    console.error('[POST /api/lookup/delete] error', err);
    res.status(500).json({ ok: false, message: 'Error del servidor' });
  }
});

export default router;
