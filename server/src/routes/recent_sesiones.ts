import type { Router } from 'express';
import { Router as ExpressRouter } from 'express';
import { anonClient, serviceClient } from '../supabase';
import { requireAuth, AuthedRequest } from '../middleware/auth';

const router: Router = ExpressRouter();

//GET /api/recent_sesiones?limit=10
router.get('/', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const token = req.supabaseToken as string;
    const client = anonClient;
    //@ts-ignore
    await client.auth.setSession({ access_token: token, refresh_token: '' } as any);
    const userId = (req.supabaseUser as any)?.id as string | undefined;
    const limitRaw = (req.query.limit as string) || '10';
    const limit = Math.max(1, Math.min(50, Number.isFinite(Number(limitRaw)) ? Number(limitRaw) : 10));

    //detectar rol con service client
    let role: string | null = null;
    if (userId) {
      const { data: prof } = await serviceClient.from('profiles').select('role').eq('id', userId).maybeSingle();
      role = (prof as any)?.role || null;
    }
    const normRole = (role || '').toString().trim().toLowerCase();
    const usingService = ['educador', 'administrador', 'admin', 'educator', 'teacher'].includes(normRole);
    const qClient = usingService ? serviceClient : client;

    //intentar ordenar por fecha_sesion desc (preferido), fallback mapeando a columnas actuales y luego a id
    let { data, error } = await qClient
      .from('sesiones')
      .select('id,titulo,fecha_sesion,creado_el')
      .order('fecha_sesion', { ascending: false })
      .limit(limit);
    if (error) {
      const msg = (error as any)?.message?.toString()?.toLowerCase() || '';
      if (msg.includes('permission denied') || msg.includes('not authorized') || msg.includes('rls')) {
        return res.json({ ok: true, data: [] });
      }
      //si esos nombres de columnas virtuales/nuevas no existen, mapear desde los nombres actuales (descripcion como titulo, fecha como fecha_sesion)
      if (msg.includes('column') && (msg.includes('fecha_sesion') || msg.includes('titulo'))) {
        const alt1 = await qClient
          .from('sesiones')
          .select('id,titulo:descripcion,fecha_sesion:fecha,creado_el')
          .order('fecha_sesion', { ascending: false })
          .limit(limit);
        if (!alt1.error) return res.json({ ok: true, data: alt1.data || [] });
      }
      //fallback: ordenar por creado_el si está disponible (incluso si hay NULLs) y usar el título/fecha que exista
      if (msg.includes('column')) {
        const alt2 = await qClient
          .from('sesiones')
          .select('id,titulo:descripcion,creado_el')
          .order('creado_el', { ascending: false, nullsFirst: true } as any)
          .limit(limit);
        if (!alt2.error) return res.json({ ok: true, data: alt2.data || [] });
        const alt3 = await qClient
          .from('sesiones')
          .select('id,titulo:descripcion')
          .order('id', { ascending: false })
          .limit(limit);
        if (!alt3.error) return res.json({ ok: true, data: alt3.data || [] });
      }
      console.warn('[recent_sesiones] fallback exhausted, returning empty list:', error.message);
      return res.json({ ok: true, data: [] });
    }
    res.json({ ok: true, data: data || [] });
  } catch (err: any) {
    console.error('[GET /api/recent_sesiones] error', err);
    res.status(500).json({ ok: false, message: 'Server error' });
  }
});

export default router;
