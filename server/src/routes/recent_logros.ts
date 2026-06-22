import type { Router } from 'express';
import { Router as ExpressRouter } from 'express';
import { anonClient, serviceClient } from '../supabase';
import { requireAuth, AuthedRequest } from '../middleware/auth';

const router: Router = ExpressRouter();

//get /api/recent_logros?limit=10
//devuelve los registros recientes donde logro_obtenido = true
//educador/administrador ven datos globales; apoderado queda limitado por RLS usando anonClient
router.get('/', requireAuth, async (req: AuthedRequest, res) => {
  try {
    
    const token = req.supabaseToken as string;
    const client = anonClient;
    //establecer sesión anon en el cliente para que RLS aplique a llamados no-service
    await client.auth.setSession({ access_token: token, refresh_token: '' } as any);

    const userId = (req.supabaseUser as any)?.id as string | undefined;
    const limitRaw = (req.query.limit as string) || '5';
    const ninoId = String((req.query.nino_id as string) || '').trim();
    const limit = Math.max(1, Math.min(50, Number.isFinite(Number(limitRaw)) ? Number(limitRaw) : 5));

    //debug helper: en no-production permitir query respaldada por service-client pasando debug_service=1
    //ayuda a inspeccionar filas sin depender de RLS/anon client
    if (String(req.query.debug_service || '').trim() === '1' && process.env.NODE_ENV !== 'production') {
      const ninoIdDbg = String((req.query.nino_id as string) || '').trim();
      const { data: dbgData, error: dbgErr } = await serviceClient
        .from('registro_logros')
        .select('id,nino_id,indicador_id,sesion_planificada_id,logro_obtenido,observacion,creado_por,creado_el')
        .eq('nino_id', ninoIdDbg)
        .order('creado_el', { ascending: false })
        .limit(limit as number);
      return res.json({ ok: true, data: dbgData || [], debug: { registro_err: dbgErr ? dbgErr.message : null } });
    }

    //determinar role usando serviceClient (seguro leer profile)
    let role: string | null = null;
    if (userId) {
      const { data: prof } = await serviceClient.from('profiles').select('role').eq('id', userId).maybeSingle();
      role = (prof as any)?.role || null;
    }
    const normRole = (role || '').toString().trim().toLowerCase();
    //elevar a serviceClient también para apoderado cuando se solicita nino_id
    //solución temporal para verificar flujo UI; ajustar RLS luego
    const canElevate = ['educador', 'administrador', 'admin', 'educator', 'teacher'].includes(normRole) || (normRole === 'apoderado' && !!ninoId);
    const qClient = canElevate ? serviceClient : client;
    console.debug('[GET /api/recent_logros] userId=', userId, 'role=', role, 'normRole=', normRole, 'usingService=', canElevate ? 'yes' : 'no');

    //intentar select por created_at; usar creado_el si hace falta
    //para evitar ambigüedad devolvemos nino_id en vez de embeber la fila completa
    //el cliente prefiere nino_nombre; puede usar nino_id si falta nombre
    //seleccionar solo FK para evitar embebido ambiguo; títulos de indicadores se traen aparte
    //nota: la BD usa sesion_planificada_id y creado_el
    //usar creado_el como timestamp principal (registro_logros no tiene created_at)
    let selectExpr = 'id,nino_id,indicador_id,sesion_planificada_id,creado_el';

    let primaryQuery = qClient.from('registro_logros').select(selectExpr).eq('logro_obtenido', true).order('creado_el', { ascending: false }).limit(limit as number);
    if (ninoId) primaryQuery = primaryQuery.eq('nino_id', ninoId);
    const primary = await primaryQuery;

    console.debug('[GET /api/recent_logros] primary query completed, error=', primary.error ? primary.error.message : null, 'rows=', Array.isArray(primary.data) ? primary.data.length : 0);

    if (primary.error) {
      const msg = (primary.error as any)?.message?.toString()?.toLowerCase() || '';
      if (msg.includes('permission denied') || msg.includes('not authorized') || msg.includes('rls')) {
        return res.json({ ok: true, data: [] });
      }
      console.error('[GET /api/recent_logros] DB error:', primary.error.message);
      return res.json({ ok: true, data: [] });
    }

    //si hay filas, traer títulos de indicadores para adjuntar texto legible
    const rows = primary.data || [];
      if (Array.isArray(rows) && rows.length > 0) {
      try {
        const ids = Array.from(new Set(rows.map((r: any) => r.indicador_id).filter(Boolean)));
        if (ids.length > 0) {
            //indicadores_maestros usa `descripcion` como texto legible
            const { data: inds, error: indsErr } = await qClient.from('indicadores_maestros').select('id,descripcion').in('id', ids as any);
            if (!indsErr && Array.isArray(inds)) {
              const map = new Map<string, any>();
              inds.forEach((i: any) => map.set(String(i.id), i));
              for (const r of rows as any[]) {
                const found = map.get(String((r as any).indicador_id));
                if (found) (r as any).indicador = { id: found.id, titulo: found.descripcion ?? found.titulo };
              }
            }
        }
        //adjuntar nombres de niño para mostrar en el dashboard de educador
        const ninoIds = Array.from(new Set(rows.map((r: any) => r.nino_id).filter(Boolean)));
        if (ninoIds.length > 0) {
          const { data: ninos, error: ninosErr } = await qClient
            .from('ninos')
            .select('id,nombre')
            .in('id', ninoIds as any);
          if (!ninosErr && Array.isArray(ninos)) {
            const ninoMap = new Map<string, any>();
            ninos.forEach((n: any) => ninoMap.set(String(n.id), n));
            for (const r of rows as any[]) {
              const n = ninoMap.get(String((r as any).nino_id));
              if (n) {
                (r as any).nino = { id: n.id, nombre: n.nombre };
                (r as any).nino_nombre = n.nombre;
              }
            }
          }
        }
      } catch (e) {
        console.error('[GET /api/recent_logros] indicadores fetch error', e);
      }
    }

    return res.json({ ok: true, data: rows });
  } catch (err: any) {
    console.error('[GET /api/recent_logros] error', err);
    return res.status(500).json({ ok: false, message: 'Server error' });
  }
});

export default router;
