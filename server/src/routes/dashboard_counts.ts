import type { Router } from 'express';
import { Router as ExpressRouter } from 'express';
import { serviceClient } from '../supabase';
import { requireAuth, AuthedRequest } from '../middleware/auth';

const router: Router = ExpressRouter();

//get /api/dashboard_counts
router.get('/', requireAuth, async (req: AuthedRequest, res) => {
  try {
    //usando service client para conteos globales
    const counts: Record<string, number> = {};
    const tables = ['ninos', 'sesiones', 'videos'];
    for (const t of tables) {
      const { count, error } = await serviceClient.from(t).select('id', { count: 'exact', head: true });
      if (error) {
        console.warn(`[dashboard_counts] count ${t} error`, error.message);
        counts[t] = 0;
      } else {
        counts[t] = count || 0;
      }
    }
    //contar solo los logros conseguidos (logro_obtenido = true)
    {
      const { count, error } = await serviceClient
        .from('registro_logros')
        .select('id', { count: 'exact', head: true })
        .eq('logro_obtenido', true);
      if (error) {
        console.warn('[dashboard_counts] count registro_logros error', error.message);
        counts['logros'] = 0;
      } else {
        counts['logros'] = count || 0;
      }
    }
    res.json({ ok: true, data: counts });
  } catch (err: any) {
    console.error('[GET /api/dashboard_counts] error', err);
    res.status(500).json({ ok: false, message: 'Error del servidor. Intenta nuevamente.' });
  }
});

export default router;
