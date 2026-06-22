import type { Router } from 'express';
import { Router as ExpressRouter } from 'express';
import { anonClient, serviceClient } from '../supabase';
import { requireAuth, AuthedRequest } from '../middleware/auth';

const router: Router = ExpressRouter();

//GET /api/apoderado/stats?nino_id=...
//devuelve progreso HISTÓRICO general (sin filtrar por mes):
//percentage = logrados / evaluados * 100, donde
//logrados = COUNT(registro_logros WHERE nino_id AND logro_obtenido = TRUE)
//evaluados = COUNT(registro_logros WHERE nino_id AND logro_obtenido IN (TRUE,FALSE))
router.get('/stats', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const token = req.supabaseToken as string;
    const client = anonClient;
    // @ts-ignore
    await client.auth.setSession({ access_token: token, refresh_token: '' } as any);

    const ninoId = String((req.query.nino_id as string) || '').trim();
    if (!ninoId) return res.status(400).json({ ok: false, message: 'nino_id es requerido' });

    //modo histórico: no usamos period ni ventanas de fecha

    //elevamos a serviceClient tras la autenticación para asegurar lectura consolidada según RLS actuales
    let stats;
    try {
      const totalQ = serviceClient
        .from('registro_logros')
        .select('id', { head: true, count: 'exact' })
        .eq('nino_id', ninoId)
        .in('logro_obtenido', [true, false] as any);

      const doneQ = serviceClient
        .from('registro_logros')
        .select('id', { head: true, count: 'exact' })
        .eq('nino_id', ninoId)
        .eq('logro_obtenido', true);
      const [tRes, dRes] = await Promise.all([totalQ, doneQ]);
      stats = { total: tRes.count || 0, achieved: dRes.count || 0 };
    } catch (e) {
      console.error('[GET /api/apoderado/stats] service elevate error', e);
      stats = { total: 0, achieved: 0 };
    }

    const pct = stats.total > 0 ? Math.round((stats.achieved / stats.total) * 100) : 0;
    res.json({ ok: true, data: { nino_id: ninoId, total: stats.total, achieved: stats.achieved, percentage: pct, scope: 'historico' } });
  } catch (err: any) {
    console.error('[GET /api/apoderado/stats] error', err);
    res.status(500).json({ ok: false, message: 'Error del servidor. Intenta nuevamente.' });
  }
});

export default router;
