import type { Router } from 'express';
import { Router as ExpressRouter } from 'express';
import { anonClient, serviceClient } from '../supabase';
import { requireAuth, AuthedRequest } from '../middleware/auth';

const router: Router = ExpressRouter();

//GET /api/recent_ninos?limit=10
router.get('/', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const token = req.supabaseToken as string;
    const client = anonClient;
    //@ts-ignore
    await client.auth.setSession({ access_token: token, refresh_token: '' } as any);
    const userId = (req.supabaseUser as any)?.id as string | undefined;
    const limitRaw = (req.query.limit as string) || '10';
    const limit = Math.max(1, Math.min(50, Number.isFinite(Number(limitRaw)) ? Number(limitRaw) : 10));
    //determinar rol usando el cliente de servicio (evita problemas de RLS al leer el propio perfil)
    //si es educador/admin, usar cliente de servicio para mostrar niños recientes globales
    let role: string | null = null;
    if (userId) {
      const { data: prof } = await serviceClient.from('profiles').select('role').eq('id', userId).maybeSingle();
      role = (prof as any)?.role || null;
    }
    const normRole = (role || '').toString().trim().toLowerCase();
    const usingService = ['educador', 'administrador', 'admin', 'educator', 'teacher'].includes(normRole);
    const qClient = usingService ? serviceClient : client;
    //preferir `creado_el` (español) pero fallback a `created_at` si la migración no se ha ejecutado
    let { data, error } = await qClient
      .from('ninos')
      .select('id,nombre,creado_el')
      .order('creado_el', { ascending: false })
      .limit(limit);
    if (error) {
      const msg = (error as any)?.message?.toString()?.toLowerCase() || '';
      if (msg.includes('column') && msg.includes('creado_el')) {
        // fallback a created_at legacy
        const alt = await qClient
          .from('ninos')
          .select('id,nombre,created_at')
          .order('created_at', { ascending: false })
          .limit(limit);
        if (!alt.error) {
          return res.json({ ok: true, data: (alt.data || []).map((r: any) => ({ ...r })) });
        }
      }
      //si RLS impide la lectura (apoderado en dashboard educador), devolvemos lista vacía en 200
      if (msg.includes('permission denied') || msg.includes('not authorized') || msg.includes('rls')) {
        return res.json({ ok: true, data: [] });
      }
      return res.status(400).json({ ok: false, message: error.message });
    }
    res.json({ ok: true, data: data || [] });
  } catch (err: any) {
    console.error('[GET /api/recent_ninos] error', err);
    res.status(500).json({ ok: false, message: 'Server error' });
  }
});

export default router;
