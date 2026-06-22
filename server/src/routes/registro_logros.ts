import type { Router } from 'express';
import { Router as ExpressRouter } from 'express';
import { anonClient, serviceClient } from '../supabase';
import { toUserMessage } from '../utils/errors';
import { requireAuth, AuthedRequest } from '../middleware/auth';

//chekear educator/admin rol
async function isEducatorOrAdmin(userId?: string): Promise<boolean> {
  if (!userId) return false;
  const { data } = await serviceClient.from('profiles').select('role').eq('id', userId).maybeSingle();
  const role = ((data as any)?.role || '').toString().trim().toLowerCase();
  return ['educador', 'administrador', 'admin', 'educator', 'teacher'].includes(role);
}

const router: Router = ExpressRouter();

//GET /api/registro_logros?sesion_id=...&nino_id=...
//retorna registros para una sesión (opcionalmente filtrado por niño) y el catálogo de indicadores para conveniencia
router.get('/', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const token = req.supabaseToken as string;
    const userId = (req.supabaseUser as any)?.id as string | undefined;
    let role: string | null = null;
    let profileRut: string | null = null;
    if (userId) {
      const { data: prof } = await serviceClient.from('profiles').select('role,rut_apoderado').eq('id', userId).maybeSingle();
      role = (prof as any)?.role || null;
      profileRut = (prof as any)?.rut_apoderado || null;
    }
    const roleNorm = (role || '').toString().trim().toLowerCase();
    const isEducator = ['educador', 'administrador', 'admin', 'educator', 'teacher'].includes(roleNorm);
    const isApoderado = roleNorm === 'apoderado';

    //elegir cliente: anon con RLS por defecto; elevar a service para apoderado una vez validada la propiedad
    let client = anonClient;
    try { await client.auth.setSession({ access_token: token, refresh_token: '' } as any); } catch {}

    const sesion_id = (req.query.sesion_id as string) || '';
    const nino_id = (req.query.nino_id as string) || '';
    if (!sesion_id) return res.status(400).json({ ok: false, message: 'sesion_id es requerido' });

    //si es apoderado, requerir nino_id y asegurar que el niño pertenece a este apoderado; luego usar serviceClient para lectura
    if (isApoderado) {
      if (!nino_id) return res.json({ ok: true, data: { registros: [], indicadores: [] } });
      if (!profileRut) return res.json({ ok: true, data: { registros: [], indicadores: [] } });
      const { data: ownership, error: ownErr } = await serviceClient
        .from('ninos')
        .select('id')
        .eq('id', nino_id)
        .eq('rut_apoderado', profileRut)
        .maybeSingle();
      if (ownErr) return res.status(400).json({ ok: false, message: toUserMessage(ownErr) });
      if (!ownership) return res.json({ ok: true, data: { registros: [], indicadores: [] } });
      client = serviceClient;
    }


    //preferir creado_el pero fallback a created_at
    //nota: la tabla guarda la referencia de sesión planificada como sesion_planificada_id (UUID que referencia sesiones.id).
    //aceptar un parámetro de consulta llamado `sesion_id` (UUID de sesiones.id) y mapearlo a sesion_planificada_id en la consulta.
    let rQuery = client
      .from('registro_logros')
      .select('id,nino_id,sesion_id:sesion_planificada_id,indicador_id,logro_obtenido,observacion,creado_el')
      .eq('sesion_planificada_id', sesion_id)
      .order('indicador_id', { ascending: true });
    if (nino_id) rQuery = rQuery.eq('nino_id', nino_id);

    //ejecutar rQuery y fallback a created_at si es necesario
    let registros: any = null;
    let rErr: any = null;
    try {
      const rResp = await rQuery;
      registros = rResp.data;
      rErr = rResp.error;
    } catch (e: any) {
      const msg = (e?.message || '').toString().toLowerCase();
      if (msg.includes('column') && msg.includes('creado_el')) {
        const alt = client
          .from('registro_logros')
          .select('id,nino_id,sesion_id:sesion_planificada_id,indicador_id,logro_obtenido,observacion,created_at')
          .eq('sesion_planificada_id', sesion_id)
          .order('indicador_id', { ascending: true });
        if (nino_id) alt.eq('nino_id', nino_id);
        const r2 = await alt;
        registros = r2.data;
        rErr = r2.error;
      } else {
        rErr = e;
      }
    }
    //si obtuvimos un error sin excepción, intentar fallback basado en el mensaje también
    if (rErr) {
      try {
        const msg = (rErr?.message || '').toString().toLowerCase();
        if (String(rErr?.code) === '42703' || msg.includes('creado_el')) {
          const alt = client
            .from('registro_logros')
            .select('id,nino_id,sesion_id:sesion_planificada_id,indicador_id,logro_obtenido,observacion,created_at')
            .eq('sesion_planificada_id', sesion_id)
            .order('indicador_id', { ascending: true });
          if (nino_id) alt.eq('nino_id', nino_id);
          const r2 = await alt;
          registros = r2.data;
          rErr = r2.error;
        }
      } catch {}
    }

    const [{ data: indicadores, error: iErr }] = await Promise.all([
      client
        .from('indicadores_maestros')
        .select('id,codigo,descripcion,area,sesion_aplicacion,resultado_esperado_general')
        .order('id', { ascending: true }),
    ]);

    if (rErr) {
      try { console.error('[GET /api/registro_logros] query error', { sesion_id, nino_id, code: rErr?.code, message: rErr?.message }); } catch {}
      return res.status(400).json({ ok: false, message: toUserMessage(rErr) });
    }
    if (iErr) {
      try { console.error('[GET /api/registro_logros] indicadores error', { code: iErr?.code, message: iErr?.message }); } catch {}
      return res.status(400).json({ ok: false, message: toUserMessage(iErr) });
    }
    res.json({ ok: true, data: { registros: registros || [], indicadores: indicadores || [] } });
  } catch (err: any) {
    console.error('[GET /api/registro_logros] error', err);
    res.status(500).json({ ok: false, message: 'Error del servidor. Intenta nuevamente.' });
  }
});

//POST /api/registro_logros/bulk_upsert
//Body: { sesion_id: uuid, nino_id: uuid, items: [{ indicador_id, logro_obtenido, observacion? }] }
router.post('/bulk_upsert', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const token = req.supabaseToken as string;
    const client = anonClient;
    //@ts-ignore
    await client.auth.setSession({ access_token: token, refresh_token: '' } as any);

    const { sesion_id, nino_id, items } = req.body || {};
    if (!sesion_id || !nino_id || !Array.isArray(items)) {
      return res.status(400).json({ ok: false, message: 'sesion_id, nino_id e items son requeridos' });
    }

    //requerir educador/administrador para realizar bulk upsert
    const userId = (req.supabaseUser as any)?.id as string | undefined;
    if (!(await isEducatorOrAdmin(userId))) return res.status(403).json({ ok: false, message: 'Solo educador/administrador' });

    //el nuevo esquema usa sesion_planificada_id (UUID) para referenciar sesiones.id.
    //usar el sesion_id proporcionado (UUID de sesiones.id) como sesion_planificada_id.
    const resolved_sesion_planificada_id = sesion_id;

    const now = new Date().toISOString();
    const rows = (items as any[])
      .filter((x) => x && typeof x.indicador_id === 'number')
      .map((x) => ({
        nino_id,
        indicador_id: x.indicador_id,
        logro_obtenido: !!x.logro_obtenido,
        observacion: x.observacion ?? null,
        sesion_planificada_id: resolved_sesion_planificada_id,
        creado_por: userId || null,
        creado_el: now,
      }));

    if (rows.length === 0) return res.json({ ok: true, data: [] });

    //upsert usando la restricción UNIQUE: (nino_id, indicador_id, sesion_planificada_id)
    //usar serviceClient para escritura privilegiada para poder establecer creado_por/creado_el de manera confiable
    const { data, error } = await serviceClient
      .from('registro_logros')
      .upsert(rows, { onConflict: 'nino_id,indicador_id,sesion_planificada_id' })
      .select();
    if (error) return res.status(400).json({ ok: false, message: toUserMessage(error) });
    res.json({ ok: true, data: data || [] });
  } catch (err: any) {
    console.error('[POST /api/registro_logros/bulk_upsert] error', err);
    res.status(500).json({ ok: false, message: 'Error del servidor. Intenta nuevamente.' });
  }
});

//DELETE /api/registro_logros/:id
router.delete('/:id', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const token = req.supabaseToken as string;
    const client = anonClient;
    //@ts-ignore
    await client.auth.setSession({ access_token: token, refresh_token: '' } as any);

    const id = Number(req.params.id);
    if (!Number.isFinite(id)) return res.status(400).json({ ok: false, message: 'id inválido' });
    const { error } = await client.from('registro_logros').delete().eq('id', id);
    if (error) return res.status(400).json({ ok: false, message: toUserMessage(error) });
    res.json({ ok: true, data: { id } });
  } catch (err: any) {
    console.error('[DELETE /api/registro_logros/:id] error', err);
    res.status(500).json({ ok: false, message: 'Error del servidor. Intenta nuevamente.' });
  }
});

export default router;
