import type { Router } from 'express';
import { Router as ExpressRouter } from 'express';
import multer from 'multer';
import { anonClient, serviceClient } from '../supabase';
import { requireAuth, AuthedRequest } from '../middleware/auth';
import { toUserMessage } from '../utils/errors';
import path from 'path';
import os from 'os';
import { promises as fs } from 'fs';
import { spawn } from 'child_process';
import ffmpegPath from 'ffmpeg-static';


const router: Router = ExpressRouter();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 512 * 1024 * 1024 } });

//get /api/videos/signed-url?path=...&ttl=...
//devuelve signed url para objeto privado; valida permisos (admin/uploader) y usa serviceClient
router.get('/signed-url', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const path = String((req.query.path as string) || '').trim();
    let ttl = Math.max(60, Math.min(60 * 60 * 4, Number(req.query.ttl || 3600))); // 1min..4h
    if (!path) return res.status(400).json({ ok: false, message: 'Missing path' });

    //buscar metadata del video (necesitamos sesion_id para permiso apoderado)
    const { data: video, error: vErr } = await serviceClient
      .from('videos')
      .select('id,storage_path,uploaded_by,sesion_id')
      .eq('storage_path', path)
      .maybeSingle();
    if (vErr) return res.status(500).json({ ok: false, message: toUserMessage(vErr) });
    if (!video) return res.status(404).json({ ok: false, message: 'Video no encontrado' });

    const userId = (req.supabaseUser as any)?.id as string | undefined;
    //verificar rol
    let role: string | null = null;
    let profileRut: string | null = null;
    if (userId) {
      const { data: prof } = await serviceClient
        .from('profiles')
        .select('role,rut_apoderado')
        .eq('id', userId)
        .maybeSingle();
      role = (prof as any)?.role || null;
      profileRut = (prof as any)?.rut_apoderado || null;
    }
    const roleNorm = (role || '').toString().trim().toLowerCase();
    const isAdmin = ['administrador', 'admin'].includes(roleNorm);

    //permisos:
    //- admin: permitir
    //- uploader: permitir
    //- apoderado: permitir si algún niño ligado a su rut tiene registros en la sesión
    let allowed = false;
    if (isAdmin) {
      allowed = true;
    } else if (String(video?.uploaded_by) === String(userId)) {
      allowed = true;
    } else if (roleNorm === 'educador' || roleNorm === 'teacher') {
      //educadores pueden reproducir (ajustable según política)
      allowed = true;
    } else if (roleNorm === 'apoderado') {
      const sesionId = (video as any)?.sesion_id as string | null;
      if (sesionId && profileRut) {
        //obtener niños del apoderado
        const { data: hijos, error: hijosErr } = await serviceClient
          .from('ninos')
          .select('id')
          .eq('rut_apoderado', profileRut);
        if (!hijosErr && Array.isArray(hijos) && hijos.length > 0) {
          const hijoIds = hijos.map((h: any) => h.id);
          //verificar si alguno de esos niños tiene registros en la sesión
          const { data: reg, error: regErr } = await serviceClient
            .from('registro_logros')
            .select('nino_id')
            .eq('sesion_planificada_id', sesionId)
            .in('nino_id', hijoIds as any)
            .limit(1);
          if (!regErr && Array.isArray(reg) && reg.length > 0) {
            allowed = true;
          }
        }
      }
    }
    if (!allowed) return res.status(403).json({ ok: false, message: 'No autorizado' });
    //reducir ttl según rol
    if (roleNorm === 'apoderado') ttl = Math.min(ttl, 300); // max 5 minutes
    if (roleNorm === 'educador' || roleNorm === 'teacher') ttl = Math.min(ttl, 600); // max 10 minutes

    const { data, error } = await serviceClient.storage.from('videos').createSignedUrl(path, ttl);
    if (error) return res.status(500).json({ ok: false, message: toUserMessage(error) });
    return res.json({ ok: true, signedUrl: data?.signedUrl, expiresIn: ttl });
  } catch (err: any) {
    console.error('[GET /api/videos/signed-url] error', err);
    return res.status(500).json({ ok: false, message: 'Error del servidor' });
  }
});

//get /api/videos/hls/manifest?path=...  -> devuelve el m3u8 con uris reescritas hacia el proxy de segmentos
router.get('/hls/manifest', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const pathParam = String((req.query.path as string) || '').trim();
    if (!pathParam || !pathParam.endsWith('.m3u8')) return res.status(400).type('text/plain').send('path inválido');

    //permisos (reutiliza la misma lógica que signed-url)
    const { data: video, error: vErr } = await serviceClient
      .from('videos')
      .select('id,storage_path,uploaded_by,sesion_id')
      .eq('storage_path', pathParam)
      .maybeSingle();
    if (vErr) return res.status(500).json({ ok: false, message: toUserMessage(vErr) });
    if (!video) return res.status(404).json({ ok: false, message: 'Video no encontrado' });

    const userId = (req.supabaseUser as any)?.id as string | undefined;
    let role: string | null = null;
    let profileRut: string | null = null;
    if (userId) {
      const { data: prof } = await serviceClient
        .from('profiles')
        .select('role,rut_apoderado')
        .eq('id', userId)
        .maybeSingle();
      role = (prof as any)?.role || null;
      profileRut = (prof as any)?.rut_apoderado || null;
    }
    const roleNorm = (role || '').toString().trim().toLowerCase();
    const isAdmin = ['administrador', 'admin'].includes(roleNorm);
    let allowed = false;
    if (isAdmin) allowed = true;
    else if (String(video?.uploaded_by) === String(userId)) allowed = true;
    else if (roleNorm === 'educador' || roleNorm === 'teacher') allowed = true;
    else if (roleNorm === 'apoderado') {
      const sesionId = (video as any)?.sesion_id as string | null;
      if (sesionId && profileRut) {
        const { data: hijos } = await serviceClient.from('ninos').select('id').eq('rut_apoderado', profileRut);
        const hijoIds = Array.isArray(hijos) ? hijos.map((h: any) => h.id) : [];
        if (hijoIds.length > 0) {
          const { data: reg } = await serviceClient
            .from('registro_logros')
            .select('nino_id')
            .eq('sesion_planificada_id', sesionId)
            .in('nino_id', hijoIds as any)
            .limit(1);
          if (Array.isArray(reg) && reg.length > 0) allowed = true;
        }
      }
    }
    if (!allowed) return res.status(403).json({ ok: false, message: 'No autorizado' });

    //descargar manifiesto original y reescribir segmentos al proxy
    const dl = await serviceClient.storage.from('videos').download(pathParam);
    if (dl.error) return res.status(500).json({ ok: false, message: toUserMessage(dl.error) });
    const text = await (dl.data as any).text();
    const prefix = pathParam.replace(/[^/]+$/, ''); //carpeta del manifiesto
    const rewritten = text.replace(/^(segment_\d+\.ts)\s*$/gm, (_m: string, seg: string) => `/api/videos/hls/segment?path=${encodeURIComponent(prefix + seg)}`);
    res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
    return res.send(rewritten);
  } catch (err: any) {
    console.error('[GET /api/videos/hls/manifest] error', err);
    return res.status(500).json({ ok: false, message: 'Error del servidor' });
  }
});

//get /api/videos/hls/segment?path=... -> sirve bytes del segmento tras validar permisos respecto al manifiesto
router.get('/hls/segment', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const segPath = String((req.query.path as string) || '').trim();
    if (!segPath || !/segment_\d+\.ts$/.test(segPath)) return res.status(400).type('text/plain').send('path inválido');
    //resolver manifiesto asociado
    const manifestPath = segPath.replace(/segment_\d+\.ts$/, 'index.m3u8');

    //permisos como en manifest
    const { data: video } = await serviceClient
      .from('videos')
      .select('id,storage_path,uploaded_by,sesion_id')
      .eq('storage_path', manifestPath)
      .maybeSingle();
    if (!video) return res.status(404).json({ ok: false, message: 'Video no encontrado' });

    const userId = (req.supabaseUser as any)?.id as string | undefined;
    let role: string | null = null;
    let profileRut: string | null = null;
    if (userId) {
      const { data: prof } = await serviceClient
        .from('profiles')
        .select('role,rut_apoderado')
        .eq('id', userId)
        .maybeSingle();
      role = (prof as any)?.role || null;
      profileRut = (prof as any)?.rut_apoderado || null;
    }
    const roleNorm = (role || '').toString().trim().toLowerCase();
    const isAdmin = ['administrador', 'admin'].includes(roleNorm);
    let allowed = false;
    if (isAdmin) allowed = true;
    else if (String((video as any)?.uploaded_by) === String(userId)) allowed = true;
    else if (roleNorm === 'educador' || roleNorm === 'teacher') allowed = true;
    else if (roleNorm === 'apoderado') {
      const sesionId = (video as any)?.sesion_id as string | null;
      if (sesionId && profileRut) {
        const { data: hijos } = await serviceClient.from('ninos').select('id').eq('rut_apoderado', profileRut);
        const hijoIds = Array.isArray(hijos) ? hijos.map((h: any) => h.id) : [];
        if (hijoIds.length > 0) {
          const { data: reg } = await serviceClient
            .from('registro_logros')
            .select('nino_id')
            .eq('sesion_planificada_id', sesionId)
            .in('nino_id', hijoIds as any)
            .limit(1);
          if (Array.isArray(reg) && reg.length > 0) allowed = true;
        }
      }
    }
    if (!allowed) return res.status(403).json({ ok: false, message: 'No autorizado' });

    const dl = await serviceClient.storage.from('videos').download(segPath);
    if (dl.error) return res.status(500).json({ ok: false, message: toUserMessage(dl.error) });
    res.setHeader('Content-Type', 'video/mp2t');
    const buf = Buffer.from(await (dl.data as any).arrayBuffer());
    return res.send(buf);
  } catch (err: any) {
    console.error('[GET /api/videos/hls/segment] error', err);
    return res.status(500).json({ ok: false, message: 'Error del servidor' });
  }
});

//get /api/videos?nino_id=&categoria=&q=
router.get('/', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const token = req.supabaseToken as string;
    const client = anonClient;
    await client.auth.setSession({ access_token: token, refresh_token: '' } as any);

    const qn = String(((req as any).query || {}).nino_id || '').trim();
    const numeroSesionRaw = String(((req as any).query || {}).numero_sesion || '').trim();
    const numeroSesionFilter = numeroSesionRaw && /^(\d+)$/.test(numeroSesionRaw) ? Number(numeroSesionRaw) : null;
    const qtext = String(((req as any).query || {}).q || '').trim();
    const limitRaw = String(((req as any).query || {}).limit || '4').trim();
    const limit = Math.max(1, Math.min(20, Number.isFinite(Number(limitRaw)) ? Number(limitRaw) : 4));

    //elevar a serviceClient para apoderado cuando solicita feed del niño (bypass temporal similar a recent_logros)
    const userId = (req.supabaseUser as any)?.id as string | undefined;
    let role: string | null = null;
    if (userId) {
      const { data: prof } = await serviceClient.from('profiles').select('role').eq('id', userId).maybeSingle();
      role = (prof as any)?.role || null;
    }
    const normRole = (role || '').toString().trim().toLowerCase();
    const elevate = !!qn && normRole === 'apoderado';
    const readClient = elevate ? serviceClient : client;

    //construir query base – luego restringir por session_ids si se pasa nino_id
    //feed pequeño; aplicamos limit tras filtros
    let q = readClient.from('videos').select('id,titulo,descripcion,fecha_grabacion,url,storage_path,created_at,sesion_id,uploaded_by,content_type,bucket').order('created_at', { ascending: false });

    let sessionIdsConstraint: string[] = [];
    if (qn) {
      //resolver sesiones para el niño desde registro_logros
      const { data: sessRes, error: sessErr } = await readClient
        .from('registro_logros')
        .select('sesion_planificada_id')
        .eq('nino_id', qn);
      if (!sessErr && Array.isArray(sessRes) && sessRes.length > 0) {
        sessionIdsConstraint = Array.from(new Set(sessRes.map((r: any) => r.sesion_planificada_id).filter(Boolean)));
        if (sessionIdsConstraint.length === 0) return res.json({ ok: true, data: [] });
      } else {
        return res.json({ ok: true, data: [] });
      }
    }

    //si filtra por numero_sesion intersectar con sesiones que coincidan
    if (numeroSesionFilter !== null) {
      let sesQuery = readClient.from('sesiones').select('id,numero_sesion').eq('numero_sesion', numeroSesionFilter);
      if (sessionIdsConstraint.length > 0) sesQuery = sesQuery.in('id', sessionIdsConstraint as any);
      const { data: sesMatches, error: sesErr } = await sesQuery;
      if (sesErr) return res.status(400).json({ ok: false, message: toUserMessage(sesErr) });
      const allowedIds = Array.isArray(sesMatches) ? sesMatches.map((s: any) => s.id) : [];
      if (allowedIds.length === 0) return res.json({ ok: true, data: [] });
      q = q.in('sesion_id', allowedIds as any);
    } else if (sessionIdsConstraint.length > 0) {
      //aplicar solo constraint de niño cuando no se especifica numero_sesion
      q = q.in('sesion_id', sessionIdsConstraint as any);
    }

    if (qtext) q = q.ilike('titulo', `%${qtext}%`);

    //aplicar limite final para feed (ultimos X videos)
    q = q.limit(limit as number);

    const { data, error } = await q;
    if (error) return res.status(400).json({ ok: false, message: toUserMessage(error) });

    //obtener metadata de sesiones para enriquecer tarjetas
    const sesionIds = Array.from(new Set((data || []).map((v: any) => v.sesion_id).filter(Boolean)));
    let sesionesMeta: any[] = [];
    if (sesionIds.length > 0) {
      const { data: sesMeta, error: sesMetaErr } = await readClient
        .from('sesiones')
        .select('id,numero_sesion,descripcion,fecha,creado_el')
        .in('id', sesionIds as any);
      if (!sesMetaErr && Array.isArray(sesMeta)) sesionesMeta = sesMeta;
    }
    const sesMap = new Map<string, any>();
    sesionesMeta.forEach((s: any) => sesMap.set(String(s.id), s));
    const enriched = (data || []).map((v: any) => {
      const s = sesMap.get(String(v.sesion_id));
      return {
        ...v,
        sesion: s
          ? {
              numero_sesion: s.numero_sesion,
              descripcion: s.descripcion,
              fecha: s.fecha || s.creado_el || null
            }
          : null
      };
    });
    res.json({ ok: true, data: enriched });
  } catch (err: any) {
    console.error('[GET /api/videos] error', err);
    res.status(500).json({ ok: false, message: 'Error del servidor. Intenta nuevamente.' });
  }
});

//post /api/videos - subida multipart
//envolver multer para capturar errores (p.ej., LIMIT_FILE_SIZE) y responder 4xx en lugar de 500
router.post('/', requireAuth, (req, res, next) => {
  (upload.single('archivoVideo') as any)(req, res, (err: any) => {
    if (err) {
      if (err && err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ success: false, message: 'El archivo es demasiado grande. Límite temporal: 512 MB.' });
      }
      console.error('[POST /api/videos] multer error:', err);
      return res.status(500).json({ success: false, message: 'Error al recibir el archivo.' });
    }
    next();
  });
}, async (req: AuthedRequest, res) => {
  try {
    const file = (req as any).file as Express.Multer.File | undefined;
    console.log('[POST /api/videos] incoming request, headers:', {
      host: req.headers.host,
      userAgent: req.headers['user-agent'],
      contentType: req.headers['content-type']
    });
    console.log('[POST /api/videos] auth user:', req.supabaseUser && (req.supabaseUser as any).id);
  if (!file) return res.status(400).json({ success: false, message: 'Selecciona un archivo de video.' });

    const body = (req as any).body || {};
    const titulo = body.tituloVideo || 'Sin título';
    const descripcion = body.descripcionVideo || '';
    const fechaGrabacion = body.fechaGrabacion || new Date().toISOString().substring(0, 10);
    const ninoId = body.ninoAsociado || '';
    const categoria = body.categoriaActividad || '';
  const sesionId = body.sesionAsociada || body.sesionId || null;

  if (!sesionId) return res.status(400).json({ success: false, message: 'sesionId es requerido. Selecciona la sesión planificada.' });

    //ruta base en Storage
    const safeName = file.originalname.replace(/[^a-zA-Z0-9_.-]+/g, '_');
    const nameNoExt = safeName.replace(/\.[^.]+$/, '');
    const basePrefix = `${sesionId}/${ninoId ? ninoId + '/' : ''}${Date.now()}_${nameNoExt}`;

    const buffer = file.buffer;
    const totalSize = buffer.length;
    const userId = (req.supabaseUser as any)?.id || null;

    //compresion/transcodificacion a mp4 para cumplir restricciones de tipo/size
    const TRANSCODE_THRESHOLD = 30 * 1024 * 1024; // 30MB
    const MAX_SINGLE_SIZE = 48 * 1024 * 1024; //objetivo prudente por límite del bucket
    const allowedUploadTypes = new Set(['video/mp4','video/webm','video/ogg']);
    const mustTranscode = totalSize > TRANSCODE_THRESHOLD || !allowedUploadTypes.has(file.mimetype);
    if (mustTranscode) {
      if (!ffmpegPath) {
        return res.status(500).json({ success: false, message: 'Conversor no disponible (ffmpeg). Contacta al administrador.' });
      }
      const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'playcast-trans-'));
      try {
        const inputPath = path.join(tmpDir, 'input');
        await fs.writeFile(inputPath, buffer);

        //transcodificar a mp4 h.264 + aac con limites razonables (720p max, crf 28, ~3Mbps)
        const outputPath = path.join(tmpDir, 'output.mp4');
        const args = [
          '-y',
          '-i', inputPath,
          '-vf', "scale='min(1280,iw)':'min(720,ih)':force_original_aspect_ratio=decrease",
          '-c:v', 'libx264',
          '-preset', 'veryfast',
          '-crf', '28',
          '-maxrate', '3M',
          '-bufsize', '6M',
          '-c:a', 'aac',
          '-b:a', '128k',
          '-movflags', '+faststart',
          outputPath
        ];
        await new Promise<void>((resolve, reject) => {
          const p = spawn(ffmpegPath as string, args);
          let stderr = '';
          p.stderr.on('data', (d) => { stderr += d?.toString?.() || ''; });
          p.on('error', reject);
          p.on('close', (code) => { if (code === 0) resolve(); else reject(new Error(`ffmpeg exited with ${code}: ${stderr.slice(-400)}`)); });
        });

        const st = await fs.stat(outputPath);
        const outSize = st.size;

        //subir como un solo mp4 si es suficientemente pequeño
        if (outSize <= MAX_SINGLE_SIZE) {
          const singlePath = `${basePrefix}.mp4`;
          const outBuf = await fs.readFile(outputPath);
          const { error: upErr } = await serviceClient.storage.from('videos').upload(singlePath, outBuf, {
            contentType: 'video/mp4',
            upsert: false
          });
          if (!upErr) {
            const { data: pub } = serviceClient.storage.from('videos').getPublicUrl(singlePath);
            const publicUrl = pub?.publicUrl || null;
            const videoRow: any = {
              sesion_id: sesionId,
              titulo,
              descripcion,
              bucket: 'videos',
              storage_path: singlePath,
              url: publicUrl,
              fecha_grabacion: fechaGrabacion,
              uploaded_by: userId,
              size_bytes: outSize,
              content_type: 'video/mp4'
            };
            const allowed = ['sesion_id','titulo','descripcion','bucket','storage_path','url','fecha_grabacion','uploaded_by','size_bytes','content_type'];
            const sanitized: any = {};
            Object.keys(videoRow).forEach((k) => { if (allowed.includes(k)) sanitized[k] = (videoRow as any)[k]; });
            const { error: insErr } = await serviceClient.from('videos').insert(sanitized);
            if (insErr) return res.status(500).json({ success: false, message: toUserMessage(insErr) });
            return res.json({ success: true, message: 'Video comprimido y subido (MP4)', data: [{ storage_path: singlePath, url: publicUrl, size_bytes: outSize, titulo }] });
          }
          //si falla subir (por limites) continuar a segmentación
          console.warn('[POST /api/videos] single mp4 upload failed; fallback to segmentation.', (upErr as any)?.status || upErr?.message);
        }

        //segmentar a varios mp4 de ~60s para mantener cada parte por debajo del limite
        const segDir = path.join(tmpDir, 'segs');
        await fs.mkdir(segDir);
        const segArgs = [
          '-y',
          '-i', outputPath,
          '-c', 'copy',
          '-movflags', '+faststart',
          '-f', 'segment',
          '-segment_time', '60',
          '-reset_timestamps', '1',
          path.join(segDir, 'part_%03d.mp4')
        ];
        await new Promise<void>((resolve, reject) => {
          const p = spawn(ffmpegPath as string, segArgs);
          let stderr = '';
          p.stderr.on('data', (d) => { stderr += d?.toString?.() || ''; });
          p.on('error', reject);
          p.on('close', (code) => { if (code === 0) resolve(); else reject(new Error(`ffmpeg segment exited with ${code}: ${stderr.slice(-400)}`)); });
        });

        const segFiles = (await fs.readdir(segDir)).filter(f => f.endsWith('.mp4')).sort();
        if (segFiles.length === 0) {
          return res.status(500).json({ success: false, message: 'No se pudo segmentar el video.' });
        }
        const inserted: any[] = [];
        for (let i = 0; i < segFiles.length; i++) {
          const f = segFiles[i];
          const partPath = `${basePrefix}_part${i + 1}.mp4`;
          const partBuf = await fs.readFile(path.join(segDir, f));
          const { error: upErr } = await serviceClient.storage.from('videos').upload(partPath, partBuf, {
            contentType: 'video/mp4',
            upsert: false
          });
          if (upErr) {
            console.error('[POST /api/videos] segment mp4 upload failed', f, upErr);
            return res.status(500).json({ success: false, message: `No se pudo subir un segmento. ${toUserMessage(upErr)}` });
          }
          const { data: pub } = serviceClient.storage.from('videos').getPublicUrl(partPath);
          const publicUrl = pub?.publicUrl || null;
          const partTitulo = `${titulo} (Parte ${i + 1}/${segFiles.length})`;
          const videoRow: any = {
            sesion_id: sesionId,
            titulo: partTitulo,
            descripcion,
            bucket: 'videos',
            storage_path: partPath,
            url: publicUrl,
            fecha_grabacion: fechaGrabacion,
            uploaded_by: userId,
            size_bytes: partBuf.length,
            content_type: 'video/mp4'
          };
          const allowed = ['sesion_id','titulo','descripcion','bucket','storage_path','url','fecha_grabacion','uploaded_by','size_bytes','content_type'];
          const sanitized: any = {};
          Object.keys(videoRow).forEach((k) => { if (allowed.includes(k)) sanitized[k] = (videoRow as any)[k]; });
          const { error: insErr } = await serviceClient.from('videos').insert(sanitized);
          if (insErr) return res.status(500).json({ success: false, message: toUserMessage(insErr) });
          inserted.push({ storage_path: partPath, url: publicUrl, size_bytes: partBuf.length, titulo: partTitulo });
        }
        return res.json({ success: true, message: `Video comprimido y segmentado en ${inserted.length} partes (MP4)`, data: inserted });
      } finally {
        try { await fs.rm(tmpDir, { recursive: true, force: true } as any); } catch {}
      }
    }

    //para archivos pequeños subir como un solo objeto
    //ruta para archivos pequeños ya compatibles
    const ext = path.extname(safeName).toLowerCase();
    const smallAllowed = allowedUploadTypes.has(file.mimetype) && (ext === '.mp4' || ext === '.webm' || ext === '.ogg');
    const singlePath = smallAllowed ? `${basePrefix}${ext}` : `${basePrefix}.mp4`;
    const payload = smallAllowed ? buffer : buffer; //si no es permitido, idealmente transcodificar, pero umbral ya cubre ese caso
    const contentType = smallAllowed ? file.mimetype : 'video/mp4';
    const { error: upErr } = await serviceClient.storage.from('videos').upload(singlePath, payload, {
      contentType,
      upsert: false
    });
    if (upErr) {
      console.error('[POST /api/videos] storage.upload single error', upErr);
      return res.status(500).json({ success: false, message: `No se pudo subir el archivo. ${toUserMessage(upErr)}` });
    }
    const { data: pub } = serviceClient.storage.from('videos').getPublicUrl(singlePath);
    const publicUrl = pub?.publicUrl || null;
    const videoRow: any = {
      sesion_id: sesionId,
      titulo,
      descripcion,
      bucket: 'videos',
      storage_path: singlePath,
      url: publicUrl,
      fecha_grabacion: fechaGrabacion,
      uploaded_by: userId,
      size_bytes: totalSize,
      content_type: file.mimetype
    };
    const allowed = ['sesion_id','titulo','descripcion','bucket','storage_path','url','fecha_grabacion','uploaded_by','size_bytes','content_type'];
    const sanitized: any = {};
    Object.keys(videoRow).forEach((k) => { if (allowed.includes(k)) sanitized[k] = (videoRow as any)[k]; });
    {
      const { error: insErr } = await serviceClient.from('videos').insert(sanitized);
      if (insErr) {
        console.error('[POST /api/videos] insert error (single)', insErr);
        return res.status(500).json({ success: false, message: toUserMessage(insErr) });
      }
    }
    return res.json({ success: true, message: 'Video subido', data: [{ storage_path: singlePath, url: publicUrl, size_bytes: totalSize, titulo }] });
  } catch (err: any) {
    console.error('[POST /api/videos] error', err);
    //archivo demasiado grande
    if (err && err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ success: false, message: 'El archivo es demasiado grande. Límite temporal: 512 MB.' });
    }
    res.status(500).json({ success: false, message: 'Error del servidor. Intenta nuevamente.' });
  }
});

//post /api/videos/metadata - insertar metadata de video (usado por cliente tras subir)
router.post('/metadata', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const body = (req as any).body || {};
    const sesionId = body.sesion_id || body.sesionId || null;
    const titulo = body.titulo || body.tituloVideo || 'Sin título';
    const descripcion = body.descripcion || null;
    const storagePath = body.storage_path || body.path || null;
    const fechaGrabacion = body.fecha_grabacion || body.fechaGrabacion || new Date().toISOString();
    const sizeBytes = body.size_bytes || body.sizeBytes || null;
    const contentType = body.content_type || body.contentType || null;

    if (!sesionId) return res.status(400).json({ ok: false, message: 'sesion_id es requerido' });
    if (!storagePath) return res.status(400).json({ ok: false, message: 'storage_path es requerido' });

    const userId = (req.supabaseUser as any)?.id || null;

    const videoRow: any = {
      sesion_id: sesionId,
      titulo,
      descripcion,
      bucket: 'videos',
      storage_path: storagePath,
      url: null,
      fecha_grabacion: fechaGrabacion,
      uploaded_by: userId,
      size_bytes: sizeBytes,
      content_type: contentType
    };

    const allowedMeta = ['sesion_id','titulo','descripcion','bucket','storage_path','url','fecha_grabacion','uploaded_by','size_bytes','content_type'];
    const sanitizedMeta: any = {};
    Object.keys(videoRow).forEach((k) => { if (allowedMeta.includes(k)) sanitizedMeta[k] = (videoRow as any)[k]; });
    const { error: insErr } = await serviceClient.from('videos').insert(sanitizedMeta);
    if (insErr) {
      console.error('[POST /api/videos/metadata] insert error', insErr);
      return res.status(400).json({ ok: false, message: toUserMessage(insErr) });
    }
    res.json({ ok: true, message: 'Metadata insertada' });
  } catch (err: any) {
    console.error('[POST /api/videos/metadata] error', err);
    res.status(500).json({ ok: false, message: 'Error del servidor' });
  }
});

//delete /api/videos/:id - borrar metadatos y objeto en storage
router.delete('/:id', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const id = req.params.id;
    if (!id) return res.status(400).json({ ok: false, message: 'Missing id' });

    const { data: existing, error: selErr } = await serviceClient.from('videos').select('storage_path').eq('id', id).maybeSingle();
    if (selErr) return res.status(400).json({ ok: false, message: toUserMessage(selErr) });

    const storagePath = existing?.storage_path || null;

    const { error: delErr } = await serviceClient.from('videos').delete().eq('id', id);
    if (delErr) return res.status(400).json({ ok: false, message: toUserMessage(delErr) });

    if (storagePath) {
      try {
        const { error: remErr } = await serviceClient.storage.from('videos').remove([storagePath]);
        if (remErr) console.warn('[DELETE /api/videos] storage remove warning:', remErr.message);
      } catch (e) {
        console.warn('[DELETE /api/videos] storage remove failed', e);
      }
    }

    res.json({ ok: true, message: 'Deleted' });
  } catch (err: any) {
    console.error('[DELETE /api/videos/:id] error', err);
    res.status(500).json({ ok: false, message: 'Error del servidor. Intenta nuevamente.' });
  }
});

export default router;
