import type { Router } from 'express';
import { Router as ExpressRouter } from 'express';
import { anonClient, serviceClient } from '../supabase';
import { toUserMessage } from '../utils/errors';
import util from 'util';
import { requireAuth, AuthedRequest } from '../middleware/auth';

const router: Router = ExpressRouter();

//helper para convertir fecha a ISO a la medianoche
function parseToIsoDateMidnight(s?: string | null): string | null {
  if (!s) return null;
  const str = String(s).trim();
  if (!str) return null;
  //yyyy-mm-dd
  const m1 = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m1) {
    const y = Number(m1[1]); const mo = Number(m1[2]); const d = Number(m1[3]);
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    const dt = new Date(Date.UTC(y, mo - 1, d, 0, 0, 0));
    return isNaN(dt.getTime()) ? null : dt.toISOString();
  }
  //dd/mm/yyyy
  const m2 = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m2) {
    const d = Number(m2[1]); const mo = Number(m2[2]); const y = Number(m2[3]);
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    const dt = new Date(Date.UTC(y, mo - 1, d, 0, 0, 0));
    return isNaN(dt.getTime()) ? null : dt.toISOString();
  }
  const dt = new Date(str);
  return isNaN(dt.getTime()) ? null : new Date(Date.UTC(dt.getFullYear(), dt.getMonth(), dt.getDate(), 0, 0, 0)).toISOString();
}

//GET /api/sesiones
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
    const isAdmin = ['administrador', 'admin'].includes(roleNorm);
    const isEducator = isAdmin || ['educador', 'educator', 'teacher'].includes(roleNorm);

    //aplicar token para RLS si no es educador
    try { await anonClient.auth.setSession({ access_token: token, refresh_token: '' } as any); } catch (e) {
      console.error('[GET /api/sesiones] setSession error', e);
    }
    const client = isEducator ? serviceClient : anonClient;

    //si el apoderado solicita sesiones de un niño específico, validar la pertenencia del niño y devolver solo esas sesiones
    const ninoIdParam = String((req.query?.nino_id as string) || '').trim();
    if (ninoIdParam && !isEducator) {
      try {
        //verificar que el niño solicitado pertenece a este apoderado vía rut
        if (!profileRut) return res.json({ ok: true, data: [] });
        const { data: belongs, error: belongErr } = await serviceClient
          .from('ninos')
          .select('id')
          .eq('id', ninoIdParam)
          .eq('rut_apoderado', profileRut)
          .maybeSingle();
        if (belongErr) return res.status(400).json({ ok: false, message: toUserMessage(belongErr) });
        if (!belongs) return res.json({ ok: true, data: [] });

        //obtener sesiones para este niño desde registro_logros
        const { data: regs, error: regsErr } = await serviceClient
          .from('registro_logros')
          .select('sesion_planificada_id')
          .eq('nino_id', ninoIdParam);
        if (regsErr) return res.status(400).json({ ok: false, message: toUserMessage(regsErr) });
        const sesIds = Array.from(new Set((regs || []).map(r => (r as any).sesion_planificada_id).filter(Boolean)));
        if (sesIds.length === 0) return res.json({ ok: true, data: [] });

        //obtener sesiones por esos ids
        const { data: sesRows, error: sesErr } = await serviceClient
          .from('sesiones')
          .select('id,fecha,descripcion,numero_sesion,objetivo_general,creado_el,comentarios,creado_por')
          .in('id', sesIds as any)
          .order('creado_el', { ascending: false });
        if (sesErr) {
          //fallback created_at si es necesario
          const msg = String(sesErr?.message || '').toLowerCase();
          if (String(sesErr?.code) === '42703' || msg.includes('creado_el')) {
            const { data: sesRows2, error: sesErr2 } = await serviceClient
              .from('sesiones')
              .select('id,fecha,descripcion,numero_sesion,created_at,comentarios,creado_por')
              .in('id', sesIds as any)
              .order('created_at', { ascending: false });
            if (sesErr2) return res.status(400).json({ ok: false, message: toUserMessage(sesErr2) });
            const mapped = (sesRows2 || []).map((r: any) => ({
              ...r,
              creado_el: r.created_at ?? null,
              objetivo_general: r.objetivo_general ?? null,
              comentarios: r.comentarios ?? null,
              creado_por: r.creado_por ?? null
            }));
            return res.json({ ok: true, data: mapped });
          }
          return res.status(400).json({ ok: false, message: toUserMessage(sesErr) });
        }
        const mapped = (sesRows || []).map((r: any) => ({
          ...r,
          creado_el: r.creado_el ?? null,
          objetivo_general: r.objetivo_general ?? null,
          comentarios: r.comentarios ?? null,
          creado_por: r.creado_por ?? null
        }));
        return res.json({ ok: true, data: mapped });
      } catch (e: any) {
        console.error('[GET /api/sesiones?nino_id] error', e);
        return res.status(500).json({ ok: false, message: 'Error del servidor' });
      }
    }

    //intentar selects (incluimos creado_por para filtros por educador)
    let raw: any[] | null = null; let error: any = null;
    async function trySelect(selectClause: string, orderBy: string) {
      try {
        const resp = await client.from('sesiones').select(selectClause).order(orderBy, { ascending: false });
        return { data: resp.data, error: resp.error };
      } catch (e: any) { return { data: null, error: e }; }
    }
    let attempt = await trySelect('id,fecha,descripcion,numero_sesion,objetivo_general,creado_el,comentarios,creado_por', 'creado_el');
    raw = attempt.data; error = attempt.error;
    if (error && (String(error?.code) === '42703' || String(error?.message || '').toLowerCase().includes('creado_el'))) {
      attempt = await trySelect('id,fecha,descripcion,numero_sesion,objetivo_general,created_at,comentarios,creado_por', 'created_at');
      raw = attempt.data; error = attempt.error;
    }
    if (error && (String(error?.code) === '42703' || String(error?.message || '').toLowerCase().includes('objetivo_general'))) {
      attempt = await trySelect('id,fecha,descripcion,numero_sesion,creado_el,comentarios,creado_por', 'creado_el');
      raw = attempt.data; error = attempt.error;
      if (error && (String(error?.code) === '42703' || String(error?.message || '').toLowerCase().includes('creado_el'))) {
        attempt = await trySelect('id,fecha,descripcion,numero_sesion,created_at,comentarios,creado_por', 'created_at');
        raw = attempt.data; error = attempt.error;
      }
    }
    if (error) {
      console.error('[GET /api/sesiones] supabase error:', error);
      try { console.error('[GET /api/sesiones] full error:', util.inspect(error, { depth: null })); } catch (_) { }
      const isDev = process.env.NODE_ENV !== 'production';
      const payload: any = { ok: false, message: toUserMessage(error) };
      if (isDev) payload.debug = String(error?.message || error);
      return res.status(400).json(payload);
    }
    let data = (raw || []).map((r: any) => ({
      ...r,
      creado_el: r.creado_el ?? r.created_at ?? null,
      objetivo_general: r.objetivo_general ?? null,
      comentarios: r.comentarios ?? null,
      creado_por: r.creado_por ?? null
    }));

    //aplicar filtros en memoria (dataset esperado pequeño)
    const { q, from, to, numero_sesion, educador } = (req.query || {}) as any;
    const qStr = (q || '').toString().trim().toLowerCase();
    if (qStr) data = data.filter(d => (d.descripcion || '').toString().toLowerCase().includes(qStr));
    //rango fechas usa campo fecha si existe, si no creado_el
    function parseDateMid(val: any): number | null {
      if (!val) return null; const dt = new Date(val); if (isNaN(dt.getTime())) return null; return Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate(), 0,0,0);
    }
    const fromStr = (from || '').toString().trim();
    const toStr = (to || '').toString().trim();
    let fromTs: number | null = null; let toTs: number | null = null;
    if (fromStr.match(/^\d{4}-\d{2}-\d{2}$/)) { const dt = new Date(fromStr + 'T00:00:00Z'); if (!isNaN(dt.getTime())) fromTs = dt.getTime(); }
    if (toStr.match(/^\d{4}-\d{2}-\d{2}$/)) { const dt = new Date(toStr + 'T00:00:00Z'); if (!isNaN(dt.getTime())) toTs = dt.getTime(); }
    if (fromTs !== null) data = data.filter(d => { const ts = parseDateMid(d.fecha || d.creado_el); return ts !== null && ts >= fromTs; });
    if (toTs !== null) data = data.filter(d => { const ts = parseDateMid(d.fecha || d.creado_el); return ts !== null && ts <= toTs; });
    if (numero_sesion !== undefined && numero_sesion !== null && String(numero_sesion).trim() !== '') {
      const ns = Number(numero_sesion); if (!Number.isNaN(ns)) data = data.filter(d => Number(d.numero_sesion) === ns);
    }
    if (educador && isAdmin) {
      const eduId = (educador || '').toString().trim();
      if (eduId) data = data.filter(d => (d.creado_por || '') === eduId);
    }

    return res.json({ ok: true, data });
  } catch (err: any) {
    console.error('[GET /api/sesiones] error', err);
    return res.status(500).json({ ok: false, message: 'Error del servidor. Intenta nuevamente.' });
  }
});

//retorna valores distintos de objetivo_general para llenar comboboxes en el cliente
router.get('/unique', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const token = req.supabaseToken as string;
    const userId = (req.supabaseUser as any)?.id as string | undefined;
    //detectar rol para decidir si elevamos
    let role: string | null = null;
    if (userId) {
      const { data: prof } = await serviceClient.from('profiles').select('role').eq('id', userId).maybeSingle();
      role = (prof as any)?.role || null;
    }
    const isEducator = ['educador', 'administrador', 'admin', 'educator', 'teacher']
      .includes((role || '').toString().trim().toLowerCase());

    //cliente según rol
    const client = isEducator ? serviceClient : anonClient;
    if (!isEducator) {
      try { await client.auth.setSession({ access_token: token, refresh_token: '' } as any); } catch {}
    }

    const { data, error } = await client.from('sesiones').select('objetivo_general');
    if (error) {
      const msg = String(error?.message || '').toLowerCase();
      //si la columna no existe (deriva 42703), devolvemos lista vacía en lugar de error
      if (String(error?.code) === '42703' || msg.includes('objetivo_general')) {
        return res.json({ values: [] });
      }
      return res.status(400).json({ ok: false, message: toUserMessage(error) });
    }

    const rows = (data || []) as any[];
    const objetivos = Array.from(new Set(rows.map(r => (r.objetivo_general || '').toString()).filter(Boolean))).sort();
    return res.json({ values: objetivos });
  } catch (err: any) {
    console.error('[GET /api/sesiones/unique] error', err);
    return res.status(500).json({ ok: false, message: 'Error del servidor. Intenta nuevamente.' });
  }
});

//POST /api/sesiones
router.post('/', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const token = req.supabaseToken as string;
    //verificar y obtener usuario
    const { data: userInfo, error: uErr } = await anonClient.auth.getUser(token);
    if (uErr || !userInfo?.user) return res.status(401).json({ ok: false, message: 'Tu sesión expiró. Vuelve a iniciar sesión.' });
    const userId = userInfo.user.id;

    //chekar rol, solo educador/administrador puede crear sesiones
    let role: string | null = null;
    if (userId) {
      const { data: prof } = await serviceClient.from('profiles').select('role').eq('id', userId).maybeSingle();
      role = (prof as any)?.role || null;
    }
    const isEducator = ['educador', 'administrador', 'admin', 'educator', 'teacher']
      .includes((role || '').toString().trim().toLowerCase());
    if (!isEducator) return res.status(403).json({ ok: false, message: 'Solo educador/administrador' });

  const body = (req as any).body || {};
  const fechaInput = (body.fecha ?? body.fecha_sesion ?? null) as string | null;
  const descripcion = (body.descripcion ?? '').toString().trim();
  if (!descripcion) return res.status(400).json({ ok: false, message: 'La descripción es obligatoria.' });

    let fechaIso: string | null = parseToIsoDateMidnight(fechaInput);
    if (!fechaIso) {
      //por defecto la fecha exacta de el momento
      const today = new Date();
      fechaIso = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate(), 0, 0, 0)).toISOString();
    }

    //estrictamente el educador debe programar sesiones FUTURAS 
    //pero se dejara la opcion de poner una fecha pasada por si se olvidan o algo

    //obligatorio numero sesion, por el momento de 1 a 7
    let numeroSesion: number | null = null;
    const nsRawReq = (body.numero_sesion ?? body.numeroSesion) as any;
    if (nsRawReq === undefined || nsRawReq === null || String(nsRawReq).trim() === '') {
      return res.status(400).json({ ok: false, message: 'Falta el número de sesión. Debe indicar la sesión (1-7).' });
    }
    const nsReq = Number(nsRawReq);
    if (Number.isNaN(nsReq) || nsReq < 1 || nsReq > 7) {
      return res.status(400).json({ ok: false, message: 'Número de sesión debe estar entre 1 y 7.' });
    }
    numeroSesion = nsReq;

    const objetivo_general = (body.objetivo_general ?? body.objetivo ?? null) as string | null;
    const comentarios = (body.comentarios ?? null) as string | null;
    const insertRow = {
      fecha: fechaIso,
      descripcion: descripcion,
      numero_sesion: numeroSesion,
      objetivo_general: objetivo_general ? String(objetivo_general).trim() : null,
      comentarios: comentarios ? String(comentarios).trim() : null,
      creado_por: userId
    } as any;

    //usar el service client para evitar RLS en escrituras
    let insertResult: any = null;
    try {
      insertResult = await serviceClient.from('sesiones').insert(insertRow).select('id').maybeSingle();
    } catch (e: any) {
      insertResult = e;
    }
    //si la bd se queja de columnas faltantes (objetivo_general o comentarios), reintentar sin ellas si es necesario
    if (insertResult?.error && (String(insertResult.error?.code) === '42703' || String(insertResult?.message || '').toLowerCase().includes('objetivo_general') || String(insertResult?.message || '').toLowerCase().includes('comentarios'))) {
      const insertRow2 = { ...insertRow } as any;
      const msg = String(insertResult?.error?.message || '').toLowerCase();
      if (msg.includes('objetivo_general')) delete insertRow2.objetivo_general;
      if (msg.includes('comentarios')) delete insertRow2.comentarios;
      const { data: data2, error: err2 } = await serviceClient.from('sesiones').insert(insertRow2).select('id').maybeSingle();
      if (err2) {
        const isDev = process.env.NODE_ENV !== 'production';
        const payload: any = { ok: false, message: toUserMessage(err2) };
        if (isDev) payload.debug = String(err2?.message || err2);
        return res.status(400).json(payload);
      }
      return res.json({ ok: true, data: { id: data2?.id } });
    }
    if (insertResult?.error) {
      const isDev = process.env.NODE_ENV !== 'production';
      const payload: any = { ok: false, message: toUserMessage(insertResult.error) };
      if (isDev) payload.debug = String(insertResult.error?.message || insertResult.error);
      return res.status(400).json(payload);
    }
    res.json({ ok: true, data: { id: insertResult?.data?.id } });
    } catch (err: any) {
    console.error('[POST /api/sesiones] error', err);
    try { console.error('[POST /api/sesiones] full error:', util.inspect(err, { depth: null })); } catch (_) { }
    res.status(500).json({ ok: false, message: 'Error del servidor. Intenta nuevamente.' });
  }
});

//PUT /api/sesiones/:id
router.put('/:id', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const token = req.supabaseToken as string;
    //verificar y obtener usuario
    const { data: userInfo, error: uErr } = await anonClient.auth.getUser(token);
    if (uErr || !userInfo?.user) return res.status(401).json({ ok: false, message: 'Tu sesión expiró. Vuelve a iniciar sesión.' });
    const userId = userInfo.user.id;

    //chekar rol
    let role: string | null = null;
    if (userId) {
      const { data: prof } = await serviceClient.from('profiles').select('role').eq('id', userId).maybeSingle();
      role = (prof as any)?.role || null;
    }
    const roleNorm = (role || '').toString().trim().toLowerCase();
    const isAdmin = ['administrador', 'admin'].includes(roleNorm);
    const isEducator = isAdmin || ['educador', 'educator', 'teacher'].includes(roleNorm);
    if (!isEducator) return res.status(403).json({ ok: false, message: 'Solo educador/administrador' });

    const id = req.params.id;
    if (!id) return res.status(400).json({ ok: false, message: 'Falta id de sesión.' });

  const body = (req as any).body || {};
    const updates: any = {};
    if (body.descripcion !== undefined) {
      const d = String(body.descripcion || '').trim();
      if (!d) return res.status(400).json({ ok: false, message: 'La descripción es obligatoria.' });
      updates.descripcion = d;
    }
    if (body.fecha !== undefined || body.fecha_sesion !== undefined) {
      const f = parseToIsoDateMidnight((body.fecha ?? body.fecha_sesion) as string);
      if (!f) return res.status(400).json({ ok: false, message: 'Fecha inválida.' });
      //permitir fechas futuras para planificacion y aceptar la fecha proporcionada tal cual se normalizo antes
      const fdt = new Date(f);
      const fMid = new Date(Date.UTC(fdt.getUTCFullYear(), fdt.getUTCMonth(), fdt.getUTCDate(), 0,0,0));
      updates.fecha = fMid.toISOString();
    }
    if (body.numero_sesion !== undefined || body.numeroSesion !== undefined) {
      const nsRaw = (body.numero_sesion ?? body.numeroSesion) as any;
      const ns = Number(nsRaw);
      if (Number.isNaN(ns) || ns < 1 || ns > 7) return res.status(400).json({ ok: false, message: 'numero_sesion debe estar entre 1 y 7.' });
      updates.numero_sesion = ns;
    }

    if (body.objetivo_general !== undefined || body.objetivo !== undefined) {
      updates.objetivo_general = String(((body.objetivo_general ?? body.objetivo) || '')).trim() || null;
    }
    if (body.comentarios !== undefined) {
      updates.comentarios = String((body.comentarios || '')).trim() || null;
    }

    if (Object.keys(updates).length === 0) return res.status(400).json({ ok: false, message: 'Sin cambios.' });
    //forzar propiedad para no admins
    try {
      let q = serviceClient.from('sesiones').update(updates).eq('id', id);
      if (!isAdmin) q = q.eq('creado_por', userId);
      const { error } = await q;
      if (error) {
        //si objetivo_general o comentarios faltan, reintentar sin ellos
        try { console.error('[PUT /api/sesiones/:id] update error:', util.inspect(error, { depth: null })); } catch (_) { }
        const msg = String(error?.message || '').toLowerCase();
        if (String(error?.code) === '42703' || msg.includes('objetivo_general') || msg.includes('comentarios')) {
          const updates2 = { ...updates } as any;
          if (msg.includes('objetivo_general')) delete updates2.objetivo_general;
          if (msg.includes('comentarios')) delete updates2.comentarios;
          let q2 = serviceClient.from('sesiones').update(updates2).eq('id', id);
          if (!isAdmin) q2 = q2.eq('creado_por', userId);
          const { error: e2 } = await q2;
          if (e2) {
            const isDev = process.env.NODE_ENV !== 'production';
            const payload: any = { ok: false, message: toUserMessage(e2) };
            if (isDev) payload.debug = String(e2?.message || e2);
            return res.status(400).json(payload);
          }
        } else {
          const isDev = process.env.NODE_ENV !== 'production';
          const payload: any = { ok: false, message: toUserMessage(error) };
          if (isDev) payload.debug = String(error?.message || error);
          return res.status(400).json(payload);
        }
      }
      res.json({ ok: true });
    } catch (e: any) {
      console.error('[PUT /api/sesiones/:id] exception:', e);
      try { console.error('[PUT /api/sesiones/:id] full exception:', util.inspect(e, { depth: null })); } catch (_) { }
      return res.status(500).json({ ok: false, message: 'Error del servidor. Intenta nuevamente.' });
    }
  } catch (err: any) {
    console.error('[PUT /api/sesiones/:id] error', err);
    try { console.error('[PUT /api/sesiones/:id] full error:', util.inspect(err, { depth: null })); } catch (_) { }
    res.status(500).json({ ok: false, message: 'Error del servidor. Intenta nuevamente.' });
  }
});

//DELETE /api/sesiones/:id
router.delete('/:id', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const token = req.supabaseToken as string;
    //verificar y obtener usuario
    const { data: userInfo, error: uErr } = await anonClient.auth.getUser(token);
    if (uErr || !userInfo?.user) return res.status(401).json({ ok: false, message: 'Tu sesión expiró. Vuelve a iniciar sesión.' });
    const userId = userInfo.user.id;

    //chekar rol
    let role: string | null = null;
    if (userId) {
      const { data: prof } = await serviceClient.from('profiles').select('role').eq('id', userId).maybeSingle();
      role = (prof as any)?.role || null;
    }
    const roleNorm = (role || '').toString().trim().toLowerCase();
    const isAdmin = ['administrador', 'admin'].includes(roleNorm);
    const isEducator = isAdmin || ['educador', 'educator', 'teacher'].includes(roleNorm);
    if (!isEducator) return res.status(403).json({ ok: false, message: 'Solo educador/administrador' });

    const id = req.params.id;
    if (!id) return res.status(400).json({ ok: false, message: 'Falta id de sesión.' });

    let q = serviceClient.from('sesiones').delete().eq('id', id);
    if (!isAdmin) q = q.eq('creado_por', userId);
    const { error } = await q;
    if (error) {
      const isDev = process.env.NODE_ENV !== 'production';
      const payload: any = { ok: false, message: toUserMessage(error) };
      if (isDev) payload.debug = String(error?.message || error);
      return res.status(400).json(payload);
    }
    res.json({ ok: true });
  } catch (err: any) {
    console.error('[DELETE /api/sesiones/:id] error', err);
    try { console.error('[DELETE /api/sesiones/:id] full error:', util.inspect(err, { depth: null })); } catch (_) { }
    res.status(500).json({ ok: false, message: 'Error del servidor. Intenta nuevamente.' });
  }
});

//GET /api/sesiones/educadores -> listado de educadores para filtro (solo admin)
router.get('/educadores', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const token = req.supabaseToken as string;
    const { data: userInfo, error: uErr } = await anonClient.auth.getUser(token);
    if (uErr || !userInfo?.user) return res.status(401).json({ ok: false, message: 'Tu sesión expiró. Vuelve a iniciar sesión.' });
    const userId = userInfo.user.id;
    let role: string | null = null;
    if (userId) {
      const { data: prof } = await serviceClient.from('profiles').select('role').eq('id', userId).maybeSingle();
      role = (prof as any)?.role || null;
    }
    const roleNorm = (role || '').toString().trim().toLowerCase();
    const isAdmin = ['administrador', 'admin'].includes(roleNorm);
    if (!isAdmin) return res.json({ ok: true, currentRole: roleNorm, educators: [] });

    //intentar cargar posibles columnas de nombre
    const { data, error } = await serviceClient.from('profiles').select('id, nombre, user_name, full_name, role');
    if (error) return res.status(400).json({ ok: false, message: toUserMessage(error) });
    const rows = (data || []) as any[];
    const educators = rows.filter(r => ['educador','educator','teacher'].includes(String(r.role||'').toLowerCase()))
      .map(r => ({ id: r.id, nombre: r.nombre || r.user_name || r.full_name || r.id }));
    return res.json({ ok: true, currentRole: roleNorm, educators });
  } catch (err: any) {
    console.error('[GET /api/sesiones/educadores] error', err);
    return res.status(500).json({ ok: false, message: 'Error del servidor. Intenta nuevamente.' });
  }
});

export default router;
