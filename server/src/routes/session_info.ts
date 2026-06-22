import type { Router } from 'express';
import { Router as ExpressRouter } from 'express';
import { anonClient, serviceClient } from '../supabase';

const router: Router = ExpressRouter();

//get /api/session_info
//si hay Authorization Bearer token, validarlo y devolver info de profile
//si no, devolver objeto mínimo vacío para compatibilidad con callers legacy
router.get('/', async (req, res) => {
  try {
    //debug: log headers y cookies entrantes para diagnosticar proxys/login
    try {
      console.log('[session_info] incoming Authorization:', req.get('authorization'));
      console.log('[session_info] incoming cookies:', (req as any).cookies);
    } catch (e) {
      //ignorar
    }
    const authHeader = (req.get('authorization') || '') as string;
    let token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.substring(7) : undefined;
    //fallback a cookie establecida por /api/auth/login
    if (!token) token = (req as any).cookies?.pc_access_token;
    if (!token) return res.json({ ok: true, user_uid: null, user_name: null });

    //validar token
    const { data, error } = await anonClient.auth.getUser(token);
    if (error || !data?.user) return res.status(401).json({ ok: false, message: 'Tu sesión expiró. Vuelve a iniciar sesión.' });
    const user = data.user;

    //intentar obtener profile desde la tabla 'profiles'
    try {
      //usar serviceClient privilegiado para leer profiles y obtener reliably el display name
      //independiente de políticas RLS que podrían bloquear anonClient
      //este endpoint corre server-side, por eso es seguro usar serviceClient
      const { data: prof, error: pErr } = await serviceClient
        .from('profiles')
        .select('nombre,role')
        .eq('id', user.id)
        .maybeSingle();
      const nombre = (!pErr && prof && (prof as any).nombre) ? (prof as any).nombre : (user.email || user.id);
      const role = (!pErr && prof && (prof as any).role) ? (prof as any).role : null;
      return res.json({ ok: true, user_uid: user.id, user_name: nombre, user_role: role });
    } catch (inner) {
      //en fallo, devolver email o uid como fallback
      return res.json({ ok: true, user_uid: user.id, user_name: user.email || user.id, user_role: null });
    }
  } catch (err: any) {
    console.error('[GET /api/session_info] error', err);
    res.status(500).json({ ok: false, message: 'Error del servidor. Intenta nuevamente.' });
  }
});

export default router;
