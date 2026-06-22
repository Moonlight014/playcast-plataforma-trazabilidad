import type { Router } from 'express';
import { Router as ExpressRouter } from 'express';
import { anonClient, serviceClient } from '../supabase';
import { toUserMessage } from '../utils/errors';
import { requireAuth, AuthedRequest } from '../middleware/auth';

const router: Router = ExpressRouter();
//sanitizar nombre (letras, espacios, acentos, guion, apóstrofe) colapsar multi-espacios y recortar
function sanitizeName(s: string): string {
  return (s || '')
    .replace(/[^A-Za-zÀ-ÖØ-öø-ÿÑñ'\-\s]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function isValidRut(norm: string | null): boolean {
  if (!norm) return true; //permitimos vacío
  const s = norm.toUpperCase();
  //solo digitos, opcionalmente una K final
  return /^\d+K?$/.test(s);
}

//validar fecha de nacimiento: no en el futuro, edad entre 5 y 14 años que es la edad aprox de niños de basica
function isValidFechaNacimiento(dateStr?: string | null): boolean {
  if (!dateStr) return true; // optional
  const dob = new Date(String(dateStr) + 'T00:00:00');
  if (isNaN(dob.getTime())) return false;
  const now = new Date();
  if (dob > now) return false;
  let age = now.getFullYear() - dob.getFullYear();
  const m = now.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < dob.getDate())) age--;
  //rango de negocio: entre 5 y 14 años
  return age >= 5 && age <= 14;
}

//los cursos de primero a octavo básico
const COURSES = [
  '1° Básico',
  '2° Básico',
  '3° Básico',
  '4° Básico',
  '5° Básico',
  '6° Básico',
  '7° Básico',
  '8° Básico',
];
function isValidCurso(c?: string): boolean {
  const v = (c || '').trim();
  return COURSES.includes(v);
}

//get /api/ninos
//retorna lista de niños para el apoderado autenticado o todos los niños si es educador/admin
router.get('/', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const token = req.supabaseToken as string;
    const client = anonClient;
    await client.auth.setSession({ access_token: token, refresh_token: '' } as any);

    //determinar rol usando service client (seguro leer perfil)
    const userId = (req.supabaseUser as any)?.id as string | undefined;
    let role: string | null = null;
    let profileRut: string | null = null;
    if (userId) {
      const { data: prof } = await serviceClient.from('profiles').select('role,rut_apoderado').eq('id', userId).maybeSingle();
      role = (prof as any)?.role || null;
      profileRut = (prof as any)?.rut_apoderado || null;
    }
    const isEducator = ['educador', 'administrador', 'admin', 'educator', 'teacher']
      .includes((role || '').toString().trim().toLowerCase());

    //flag debug temprano para registrar estado previo a la query
    const wantDebugEarly = (req.query?.debug === '1') || (process.env.NODE_ENV !== 'production');
    if (wantDebugEarly) {
      console.log('[DEBUG /api/ninos] profileRut fetched=', profileRut);
      console.log('[DEBUG /api/ninos] isEducator=', isEducator, 'role=', role);
    }

  const limit = Math.max(1, Math.min(100, Number((req.query.limit as string) || '50')));
  const curso = (req.query.curso as string) || undefined;
  const creador = (req.query.creador as string) || undefined;

    //preferir creado_el pero usar created_at si falta migración
    //para educador/admin usar serviceClient y traer todos los niños
    //para apoderado usar serviceClient pero filtrar por rut_apoderado del perfil
    //evitar depender de session anonClient por request
    let base = serviceClient
      .from('ninos')
      .select('id,nombre,fecha_nacimiento,rut_apoderado,curso,genero,creado_por,creado_el')
      .order('creado_el', { ascending: false })
      .limit(limit);
    if (!isEducator) {
      //apoderado: restringir resultados a niños que coincidan con su rut
      if (profileRut) base = base.eq('rut_apoderado', profileRut);
      else base = base.eq('rut_apoderado', ''); // will return empty
    }
    //intentamos la query, y si la columna no existe, reintentar con created_at
    let query = base;
    if (curso) query = query.eq('curso', curso);
    //permitir que admin filtre por creador (creado_por)
    if (creador && role === 'administrador') query = query.eq('creado_por', creador);
    let data: any = null;
    let error: any = null;
    try {
      if (wantDebugEarly) console.log('[DEBUG /api/ninos] executing query (apoderado filter applied?) ->', !isEducator ? `rut_apoderado=${profileRut}` : '(no filter)');
      const resp = await query;
      //debug más detallado: mostrar resp.error y tipos/contenidos de resp.data
      if (wantDebugEarly) console.log('[DEBUG /api/ninos] resp.error=', resp.error, 'resp.data.type=', Array.isArray(resp.data) ? 'array' : typeof resp.data);
      data = resp.data;
      error = resp.error;
      if (wantDebugEarly) console.log('[DEBUG /api/ninos] raw resp.data sample=', Array.isArray(resp.data) ? resp.data.slice(0,3) : resp.data);
    } catch (e: any) {
      const msg = (e?.message || '').toString().toLowerCase();
      if (msg.includes('column') && msg.includes('creado_el')) {
        //reintentar con columna legacy       
        let alt = serviceClient
          .from('ninos')
          .select('id,nombre,fecha_nacimiento,rut_apoderado,curso,genero,creado_por,created_at')
          .order('created_at', { ascending: false })
          .limit(limit);
        if (!isEducator) {
          if (profileRut) alt = alt.eq('rut_apoderado', profileRut);
          else alt = alt.eq('rut_apoderado', '');
        }
        if (curso) alt = alt.eq('curso', curso);
        if (creador && role === 'administrador') alt = alt.eq('creado_por', creador);
        const resp2 = await alt;
        data = resp2.data;
        error = resp2.error;
      } else {
        error = e;
      }
    }
    //si la respuesta contenía un error sobre la columna creado_el faltante, reintentar con created_at
    try {
      const emsg = (error?.message || '').toString().toLowerCase();
      if (error && emsg.includes('creado_el')) {
        let altQuery = serviceClient
          .from('ninos')
          .select('id,nombre,fecha_nacimiento,rut_apoderado,curso,genero,creado_por,created_at')
          .order('created_at', { ascending: false })
          .limit(limit);
        if (!isEducator) {
          if (profileRut) altQuery = altQuery.eq('rut_apoderado', profileRut);
          else altQuery = altQuery.eq('rut_apoderado', '');
        }
        if (curso) altQuery = altQuery.eq('curso', curso);
        if (creador && role === 'administrador') altQuery = altQuery.eq('creado_por', creador);
        const resp2 = await altQuery;
        data = resp2.data;
        error = resp2.error;
      }
    } catch (retryErr) {
      console.warn('[GET /api/ninos] fallback retry failed', retryErr);
    }

    //si se pidió debug, emitir logs de depuración útiles del lado del servidor (seguros para desarrollo local)
    try {
      const wantDebug = (req.query?.debug === '1') || (process.env.NODE_ENV !== 'production');
      if (wantDebug) {
        console.log('[DEBUG /api/ninos] userId=', (req.supabaseUser as any)?.id, 'role=', role, 'isEducator=', isEducator);
        console.log('[DEBUG /api/ninos] query limit=', limit, 'curso=', curso);
        console.log('[DEBUG /api/ninos] db response sample -> rows=', Array.isArray(data) ? data.length : typeof data, ' error=', error ? { message: (error as any)?.message, code: (error as any)?.code } : null);
      }
    } catch (dbgErr) {
      console.warn('[DEBUG /api/ninos] failed to produce debug logs', dbgErr);
    }
    if (error) {
      const msg = (error as any)?.message?.toString()?.toLowerCase() || '';
      if (msg.includes('permission denied') || msg.includes('not authorized') || msg.includes('rls')) {
        return res.json({ ok: true, data: [] });
      }
      return res.status(400).json({ ok: false, message: toUserMessage(error) });
    }
    res.json({ ok: true, data: data || [] });
  } catch (err: any) {
    console.error('[GET /api/ninos] error', err);
    res.status(500).json({ ok: false, message: 'Server error' });
  }
});

//chequear rol
async function isEducatorOrAdmin(userId?: string): Promise<boolean> {
  if (!userId) return false;
  const { data } = await serviceClient.from('profiles').select('role').eq('id', userId).maybeSingle();
  const role = ((data as any)?.role || '').toString().trim().toLowerCase();
  return ['educador', 'administrador', 'admin', 'educator', 'teacher'].includes(role);
}

//post /api/ninos
router.post('/', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const userId = (req.supabaseUser as any)?.id as string | undefined;
  if (!(await isEducatorOrAdmin(userId))) return res.status(403).json({ ok: false, message: 'Solo educador/administrador' });

  const { nombre, fecha_nacimiento, rut_apoderado, curso, genero } = (req.body || {}) as Record<string, any>;
  const cleanNombre = sanitizeName(nombre);
  if (!cleanNombre) return res.status(400).json({ ok: false, message: 'Ingrese el nombre.' });

    //curso obligatorio y válido
    if (!curso || !isValidCurso(curso)) {
      return res.status(400).json({ ok: false, message: 'Selecciona un curso válido.' });
    }

    //género obligatorio y válido
    const GENDER = ['Niño', 'Niña', 'Otro'] as const;
    if (!genero || !GENDER.includes(genero)) {
      return res.status(400).json({ ok: false, message: 'Selecciona un género válido.' });
    }
    //fecha de nacimiento obligatoria y válida
    if (!fecha_nacimiento) {
      return res.status(400).json({ ok: false, message: 'La fecha de nacimiento es obligatoria.' });
    }
    if (!isValidFechaNacimiento(fecha_nacimiento)) {
      return res.status(400).json({ ok: false, message: 'La fecha de nacimiento debe indicar entre 5 y 14 años y no puede ser posterior a hoy.' });
    }
    const normRut = (rut_apoderado || '')
      .toString()
      .replace(/[.\-\s]/g, '')
      .trim()
      .replace(/k$/i, 'K');
    if (normRut && !isValidRut(normRut)) {
      return res.status(400).json({ ok: false, message: 'RUT inválido: solo dígitos y una K final opcional' });
    }

    const row: any = {
      nombre: cleanNombre,
      curso: curso,
      genero: genero,
      rut_apoderado: normRut || null,
    };
    row.fecha_nacimiento = fecha_nacimiento;

    const { data, error } = await serviceClient.from('ninos').insert(row).select().single();
    if (error) return res.status(400).json({ ok: false, message: toUserMessage(error) });
    res.json({ ok: true, data });
  } catch (err: any) {
    console.error('[POST /api/ninos] error', err);
    res.status(500).json({ ok: false, message: 'Error del servidor. Intenta nuevamente.' });
  }
});

//put /api/ninos/:id
router.put('/:id', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const userId = (req.supabaseUser as any)?.id as string | undefined;
    if (!(await isEducatorOrAdmin(userId))) return res.status(403).json({ ok: false, message: 'Solo educador/administrador' });

    const id = req.params.id;
    const payload = req.body || {};
    const upd: any = {};
  if (payload.nombre !== undefined) upd.nombre = sanitizeName(payload.nombre);
    if (payload.fecha_nacimiento !== undefined) {
      if (!payload.fecha_nacimiento) {
        return res.status(400).json({ ok: false, message: 'La fecha de nacimiento es obligatoria.' });
      }
      if (!isValidFechaNacimiento(payload.fecha_nacimiento)) {
        return res.status(400).json({ ok: false, message: 'La fecha de nacimiento debe indicar entre 5 y 14 años y no puede ser posterior a hoy.' });
      }
      upd.fecha_nacimiento = payload.fecha_nacimiento;
    }
    if (payload.curso !== undefined) {
      if (!payload.curso || !isValidCurso(payload.curso)) {
        return res.status(400).json({ ok: false, message: 'Selecciona un curso válido.' });
      }
      upd.curso = payload.curso;
    }
    if (payload.genero !== undefined) {
      const GENDER = ['Niño', 'Niña', 'Otro'] as const;
      if (!payload.genero || !GENDER.includes(payload.genero)) {
        return res.status(400).json({ ok: false, message: 'Selecciona un género válido.' });
      }
      upd.genero = payload.genero;
    }
    if (payload.rut_apoderado !== undefined) {
      const candidate = (payload.rut_apoderado || '').toString().replace(/[.\-\s]/g, '').trim().replace(/k$/i, 'K');
      if (candidate && !isValidRut(candidate)) {
        return res.status(400).json({ ok: false, message: 'RUT inválido: solo dígitos y una K final opcional' });
      }
      upd.rut_apoderado = candidate || null;
    }

    const { data, error } = await serviceClient.from('ninos').update(upd).eq('id', id).select().single();
    if (error) return res.status(400).json({ ok: false, message: toUserMessage(error) });
    res.json({ ok: true, data });
  } catch (err: any) {
    console.error('[PUT /api/ninos/:id] error', err);
    res.status(500).json({ ok: false, message: 'Error del servidor. Intenta nuevamente.' });
  }
});

//delete /api/ninos/:id
router.delete('/:id', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const userId = (req.supabaseUser as any)?.id as string | undefined;
    if (!(await isEducatorOrAdmin(userId))) return res.status(403).json({ ok: false, message: 'Solo educador/administrador' });

    const id = req.params.id;
    const { error } = await serviceClient.from('ninos').delete().eq('id', id);
    if (error) return res.status(400).json({ ok: false, message: toUserMessage(error) });
    res.json({ ok: true, data: { id } });
  } catch (err: any) {
    console.error('[DELETE /api/ninos/:id] error', err);
    res.status(500).json({ ok: false, message: 'Error del servidor. Intenta nuevamente.' });
  }
});

export default router;
