import type { Router } from 'express';
import { Router as ExpressRouter } from 'express';
import { anonClient, serviceClient } from '../supabase';
import { requireAuth, AuthedRequest } from '../middleware/auth';

const router: Router = ExpressRouter();

//GET /api/logros?categoria=&edad=&q=
router.get('/', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const token = req.supabaseToken as string;
    const client = anonClient;
    //aplicar token de usuario para RLS
    // @ts-ignore
    await client.auth.setSession({ access_token: token, refresh_token: '' } as any);

    const { categoria = '', edad = '', q = '' } = req.query as Record<string, string>;

    //preferir `creado_el` cuando esté disponible; fallback a `created_at`
    let query = client.from('logros').select('*').order('creado_el', { ascending: false });
    if (categoria) query = query.eq('categoria', categoria);
    if (edad) query = query.eq('rango_edad', edad);
    if (q) query = query.ilike('titulo', `%${q}%`);

    let data: any = null;
    let error: any = null;
    try {
      const resp = await query;
      data = resp.data;
      error = resp.error;
    } catch (e: any) {
      const msg = (e?.message || '').toString().toLowerCase();
      if (msg.includes('column') && msg.includes('creado_el')) {
        const alt = await client.from('logros').select('*').order('created_at', { ascending: false });
        data = alt.data;
        error = alt.error;
      } else {
        return res.status(400).json({ ok: false, message: (e as any).message || 'DB error' });
      }
    }

    if (error) return res.status(400).json({ ok: false, message: error.message });
    res.json({ ok: true, data: data || [] });
  } catch (err: any) {
    console.error('[GET /api/logros] error', err);
    res.status(500).json({ ok: false, message: 'Server error' });
  }
});

//POST /api/logros
router.post('/', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const payload = req.body || {};
    //usar cliente de servicio para inserciones (privilegiado)
    const { data, error } = await serviceClient.from('logros').insert([payload]);
    if (error) return res.status(400).json({ ok: false, message: error.message });
    res.json({ ok: true, data: data?.[0] || null });
  } catch (err: any) {
    console.error('[POST /api/logros] error', err);
    res.status(500).json({ ok: false, message: 'Server error' });
  }
});

//PUT /api/logros/:id
router.put('/:id', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const id = req.params.id;
    const payload = req.body || {};
    const { data, error } = await serviceClient.from('logros').update(payload).eq('id', id);
    if (error) return res.status(400).json({ ok: false, message: error.message });
    res.json({ ok: true, data: data || null });
  } catch (err: any) {
    console.error('[PUT /api/logros/:id] error', err);
    res.status(500).json({ ok: false, message: 'Server error' });
  }
});

//DELETE /api/logros/:id
router.delete('/:id', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const id = req.params.id;
    const { data, error } = await serviceClient.from('logros').delete().eq('id', id);
    if (error) return res.status(400).json({ ok: false, message: error.message });
    res.json({ ok: true, data: data || null });
  } catch (err: any) {
    console.error('[DELETE /api/logros/:id] error', err);
    res.status(500).json({ ok: false, message: 'Server error' });
  }
});

export default router;
