import type { Router } from 'express';
import { Router as ExpressRouter } from 'express';
import { serviceClient } from '../supabase';

const router: Router = ExpressRouter();

//GET /api/debug/sesiones -- leer para ayudar a diagnosticar errores de DB/esquema
router.get('/sesiones', async (_req, res) => {
  try {
    let raw: any[] | null = null;
    let error: any = null;

    async function trySelectService(selectClause: string, orderBy: string) {
      try {
        const resp = await serviceClient.from('sesiones').select(selectClause).order(orderBy, { ascending: false });
        return { data: resp.data, error: resp.error };
      } catch (e: any) {
        return { data: null, error: e };
      }
    }

    //esquema de sesiones usa creado_el (no created_at). Seleccionar objetivo_general si está presente
    const attempt = await trySelectService('id,fecha,descripcion,numero_sesion,objetivo_general,creado_el', 'creado_el');
    raw = attempt.data;
    error = attempt.error;

    if (error) {
      console.error('[DEBUG /api/debug/sesiones] supabase error:', error);
      return res.status(400).json({ ok: false, message: error.message || 'DB error', error });
    }

    const data = (raw || []).map((r: any) => ({ ...r, creado_el: r.creado_el ?? r.created_at ?? null, objetivo_general: r.objetivo_general ?? null }));
    res.json({ ok: true, data: data || [] });
  } catch (err: any) {
    console.error('[DEBUG /api/debug/sesiones] exception:', err);
    res.status(500).json({ ok: false, message: err?.message || 'server error', err });
  }
});

export default router;
