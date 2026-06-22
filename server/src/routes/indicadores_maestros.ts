import type { Router } from 'express';
import { Router as ExpressRouter } from 'express';
import { anonClient, serviceClient } from '../supabase';
import { toUserMessage } from '../utils/errors';
import { requireAuth, AuthedRequest } from '../middleware/auth';

const router: Router = ExpressRouter();

//helper para verificar si el usuario es educador o admin
async function isEducatorOrAdmin(userId?: string): Promise<boolean> {
  if (!userId) return false;
  const { data, error } = await serviceClient.from('profiles').select('role').eq('id', userId).maybeSingle();
  if (error) return false;
  const role = ((data as any)?.role || '').toString().toLowerCase();
  return ['educador', 'administrador', 'admin', 'educator', 'teacher'].includes(role);
}

//GET /api/indicadores?area=&sesion_aplicacion=&q=
router.get('/', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const token = req.supabaseToken as string;
    const userId = (req.supabaseUser as any)?.id as string | undefined;
    const canElevate = await isEducatorOrAdmin(userId);
    //usar cliente anonimo por default, elevar a service client para educador/admin para evitar políticas restrictivas.
    const client = canElevate ? serviceClient : anonClient;
    if (!canElevate) await client.auth.setSession({ access_token: token, refresh_token: '' } as any);

    const { area = '', sesion_aplicacion = '', q = '' } = req.query as Record<string, string>;

    //seleccionar solo los campos requeridos por la UI para evitar problemas de deriva de esquema
    let query = client
      .from('indicadores_maestros')
      .select('id,codigo,descripcion,resultado_esperado_general,sesion_aplicacion,area')
      .order('codigo', { ascending: true });

    if (area) query = query.eq('area', area);
    if (sesion_aplicacion) query = query.eq('sesion_aplicacion', Number(sesion_aplicacion));
    if (q) query = query.or(`codigo.ilike.%${q}%,descripcion.ilike.%${q}%`);

    const { data, error } = await query;
    if (error) return res.status(400).json({ ok: false, message: toUserMessage(error) });
    res.json({ ok: true, data: data || [] });
  } catch (err: any) {
    console.error('[GET /api/indicadores] error', err);
    res.status(500).json({ ok: false, message: 'Error del servidor. Intenta nuevamente.' });
  }
});

//GET /api/indicadores/unique
//retornar valores distintos para 'area' y 'resultado_esperado_general' para ser usados por la UI
router.get('/unique', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const token = req.supabaseToken as string;
    const userId = (req.supabaseUser as any)?.id as string | undefined;
    const canElevate = await isEducatorOrAdmin(userId);
    const client = canElevate ? serviceClient : anonClient;
    //solo para cliente anon
    if (!canElevate) await client.auth.setSession({ access_token: token, refresh_token: '' } as any);

    const { data, error } = await client
      .from('indicadores_maestros')
      .select('area,resultado_esperado_general');
    if (error) return res.status(400).json({ ok: false, message: toUserMessage(error) });

    const rows = (data || []) as any[];
    const areas = Array.from(new Set(rows.map(r => (r.area || '').toString()).filter(Boolean))).sort();
    const resultados = Array.from(new Set(rows.map(r => (r.resultado_esperado_general || '').toString()).filter(Boolean))).sort();
    res.json({ ok: true, areas, resultados });
  } catch (err: any) {
    console.error('[GET /api/indicadores/unique] error', err);
    res.status(500).json({ ok: false, message: 'Error del servidor. Intenta nuevamente.' });
  }
});

//POST /api/indicadores
router.post('/', requireAuth, async (req: AuthedRequest, res) => {
  try {
  const userId = (req.supabaseUser as any)?.id as string | undefined;
  if (!(await isEducatorOrAdmin(userId))) return res.status(403).json({ ok: false, message: 'Solo educador/administrador' });

    const { codigo, descripcion, resultado_esperado_general, sesion_aplicacion, area } = req.body || {};
    if (!codigo || !descripcion || !resultado_esperado_general || !sesion_aplicacion || !area) {
      return res.status(400).json({ ok: false, message: 'Faltan campos requeridos.' });
    }

    const creado_el = new Date().toISOString();
    //validar normalizacion: verificar valores distintos existentes de resultado_esperado_general
    let warning: string | undefined = undefined;
    try {
      const { data: existing } = await serviceClient.from('indicadores_maestros').select('resultado_esperado_general');
      const uniq = Array.from(new Set((existing || []).map((r: any) => (r?.resultado_esperado_general || '').toString()).filter(Boolean)));
      if (uniq.length === 1 && uniq[0] !== resultado_esperado_general) {
        warning = `Advertencia: valor existente único para "resultado_esperado_general" difiere del ingresado (existente: "${uniq[0]}")`;
      }
    } catch (e) {
      //proceder con el insert pero registrar para depuracion
      console.warn('Could not compute existing resultado_esperado_general values', e);
    }

    //usar servicio cliente para insert privilegiado y setear creado_por/creado_el explicitamente
    const { data, error } = await serviceClient
      .from('indicadores_maestros')
      .insert([{ codigo, descripcion, resultado_esperado_general, sesion_aplicacion, area, creado_por: userId || null, creado_el }])
      .select()
      .single();
    if (error) return res.status(400).json({ ok: false, message: toUserMessage(error) });
    const resp: any = { ok: true, data };
    if (warning) resp.warning = warning;
    res.json(resp);
  } catch (err: any) {
    console.error('[POST /api/indicadores] error', err);
    res.status(500).json({ ok: false, message: 'Error del servidor. Intenta nuevamente.' });
  }
});

//PUT /api/indicadores/:id
router.put('/:id', requireAuth, async (req: AuthedRequest, res) => {
  try {
  const userId = (req.supabaseUser as any)?.id as string | undefined;
  if (!(await isEducatorOrAdmin(userId))) return res.status(403).json({ ok: false, message: 'Solo educador/administrador' });
    const token = req.supabaseToken as string;
    const canElevate = await isEducatorOrAdmin(userId);
    const client = canElevate ? serviceClient : anonClient;
    //solo para cliente anon
    if (!canElevate) await client.auth.setSession({ access_token: token, refresh_token: '' } as any);

    const id = Number(req.params.id);
    const payload = req.body || {};
    const allowed: any = {};
  if (payload.codigo !== undefined) allowed.codigo = payload.codigo;
  if (payload.descripcion !== undefined) allowed.descripcion = payload.descripcion;
  if (payload.resultado_esperado_general !== undefined) allowed.resultado_esperado_general = payload.resultado_esperado_general;
    if (payload.sesion_aplicacion !== undefined) allowed.sesion_aplicacion = payload.sesion_aplicacion;
    if (payload.area !== undefined) allowed.area = payload.area;

    const { data, error } = await client
      .from('indicadores_maestros')
      .update(allowed)
      .eq('id', id)
      .select()
      .maybeSingle();
    if (error) return res.status(400).json({ ok: false, message: toUserMessage(error) });
    if (!data) return res.status(404).json({ ok: false, message: 'Indicador no encontrado.' });
    res.json({ ok: true, data });
  } catch (err: any) {
    console.error('[PUT /api/indicadores/:id] error', err);
    res.status(500).json({ ok: false, message: 'Error del servidor. Intenta nuevamente.' });
  }
});

//DELETE /api/indicadores/:id
router.delete('/:id', requireAuth, async (req: AuthedRequest, res) => {
  try {
  const userId = (req.supabaseUser as any)?.id as string | undefined;
  if (!(await isEducatorOrAdmin(userId))) return res.status(403).json({ ok: false, message: 'Solo educador/administrador' });
    const token = req.supabaseToken as string;
    const canElevate = await isEducatorOrAdmin(userId);
    const client = canElevate ? serviceClient : anonClient;
    //solo para cliente anon
    if (!canElevate) await client.auth.setSession({ access_token: token, refresh_token: '' } as any);

    const id = Number(req.params.id);
    const { data, error } = await client
      .from('indicadores_maestros')
      .delete()
      .eq('id', id)
      .select('id')
      .maybeSingle();
    if (error) return res.status(400).json({ ok: false, message: toUserMessage(error) });
    if (!data) return res.status(404).json({ ok: false, message: 'Indicador no encontrado.' });
    res.json({ ok: true, data: { id: data.id } });
  } catch (err: any) {
    console.error('[DELETE /api/indicadores/:id] error', err);
    res.status(500).json({ ok: false, message: 'Error del servidor. Intenta nuevamente.' });
  }
});

export default router;
