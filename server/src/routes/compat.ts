import type { Router } from 'express';
import { Router as ExpressRouter } from 'express';
import fs from 'fs';
import path from 'path';

const router: Router = ExpressRouter();

//POST /api/compat/eliminar_video
//Body: { video_nombre: string, sesion_id: string }
router.post('/eliminar_video', async (req, res) => {
  try {
    const { video_nombre: videoArchivo, sesion_id: sesionId } = req.body || {};
    if (!videoArchivo || !sesionId) return res.status(400).json({ success: false, message: 'Missing parameters' });

    //localizar carpeta uploads (raíz del proyecto/uploads)
    const uploadsDir = path.resolve(process.cwd(), 'uploads');
    const sesionesFile = path.join(uploadsDir, 'sesiones_metadata.json');
    const videosFile = path.join(uploadsDir, 'videos_metadata.json');

    if (!fs.existsSync(sesionesFile)) return res.status(404).json({ success: false, message: 'Sesiones metadata not found' });

    const sesionesRaw = fs.readFileSync(sesionesFile, 'utf-8');
    const sesiones = JSON.parse(sesionesRaw || '[]');

    const indice = sesiones.findIndex((s: any) => s.id === sesionId);
    if (indice === -1) return res.status(404).json({ success: false, message: 'Sesión no encontrada' });

    const sesion = sesiones[indice];
    const carpeta = sesion.carpeta;
    const rutaVideo = path.join(uploadsDir, carpeta, videoArchivo);

    if (!fs.existsSync(rutaVideo)) return res.status(404).json({ success: false, message: 'El archivo de video no existe' });

    //eliminar archivo
    try { fs.unlinkSync(rutaVideo); } catch (e) { /* ignorar */ }

    //eliminar de sesiones metadata
    let videoEliminado = false;
    if (Array.isArray(sesiones[indice].videos)) {
      sesiones[indice].videos = sesiones[indice].videos.filter((v: any) => v.archivo !== videoArchivo);
      videoEliminado = true;
    }
    sesiones[indice].total_videos = Math.max(0, (sesiones[indice].total_videos || 1) - 1);

    fs.writeFileSync(sesionesFile, JSON.stringify(sesiones, null, 2), 'utf-8');

    //actualizar videos metadata
    if (fs.existsSync(videosFile)) {
      const videosRaw = fs.readFileSync(videosFile, 'utf-8');
      let videos = JSON.parse(videosRaw || '[]');
      videos = videos.filter((video: any) => {
        const coincideArchivo = video.archivo && video.archivo === videoArchivo;
        const coincideTitulo = video.titulo && video.titulo === videoArchivo;
        const coincideSesion = video.sesion_id && video.sesion_id === sesionId;
        return !( (coincideArchivo || coincideTitulo) && coincideSesion );
      });
      fs.writeFileSync(videosFile, JSON.stringify(videos, null, 2), 'utf-8');
    }

    //eliminar carpeta si está vacía
    const carpetaPath = path.join(uploadsDir, carpeta);
    try {
      const entries = fs.readdirSync(carpetaPath).filter(f => f !== '.' && f !== '..' && f !== 'index.php');
      if (entries.length === 0) {
        const idxFile = path.join(carpetaPath, 'index.php');
        if (fs.existsSync(idxFile)) { try { fs.unlinkSync(idxFile); } catch(e){} }
        try { fs.rmdirSync(carpetaPath); } catch(e){}
      }
    } catch (e) { /* ignorar */ }

    res.json({ success: true, message: 'Video eliminado correctamente', data: { video_eliminado: videoArchivo, sesion_id: sesionId } });
  } catch (err: any) {
    console.error('[POST /api/compat/eliminar_video] error', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

//POST /api/compat/eliminar_sesion
//Body: { sesion_id: string }
router.post('/eliminar_sesion', async (req, res) => {
  try {
    const { sesion_id: sesionId } = req.body || {};
    if (!sesionId) return res.status(400).json({ success: false, message: 'Missing sesion_id' });

    const uploadsDir = path.resolve(process.cwd(), 'uploads');
    const sesionesFile = path.join(uploadsDir, 'sesiones_metadata.json');
    const videosFile = path.join(uploadsDir, 'videos_metadata.json');

    if (!fs.existsSync(sesionesFile)) return res.status(404).json({ success: false, message: 'Sesiones metadata not found' });

    const sesionesRaw = fs.readFileSync(sesionesFile, 'utf-8');
    let sesiones = JSON.parse(sesionesRaw || '[]');

    const idx = sesiones.findIndex((s: any) => s.id === sesionId);
    if (idx === -1) return res.status(404).json({ success: false, message: 'Sesión no encontrada' });

    const sesion = sesiones[idx];
    const carpeta = sesion.carpeta;

    //eliminar carpeta de sesión si existe
    const carpetaPath = path.join(uploadsDir, carpeta);
    try {
      if (fs.existsSync(carpetaPath)) {
        const files = fs.readdirSync(carpetaPath);
        for (const f of files) {
          const p = path.join(carpetaPath, f);
          try { fs.unlinkSync(p); } catch(e){}
        }
        try { fs.rmdirSync(carpetaPath); } catch(e){}
      }
    } catch (e) { console.warn('[compat] eliminar_sesion remove folder warning', e); }

    //eliminar sesión de sesiones metadata
    sesiones.splice(idx, 1);
    fs.writeFileSync(sesionesFile, JSON.stringify(sesiones, null, 2), 'utf-8');

    //eliminar videos asociados de videos metadata
    if (fs.existsSync(videosFile)) {
      const videosRaw = fs.readFileSync(videosFile, 'utf-8');
      let videos = JSON.parse(videosRaw || '[]');
      videos = videos.filter((v: any) => v.sesion_id !== sesionId);
      fs.writeFileSync(videosFile, JSON.stringify(videos, null, 2), 'utf-8');
    }

    res.json({ success: true, message: 'Sesión eliminada correctamente', data: { sesion_id: sesionId } });
  } catch (err: any) {
    console.error('[POST /api/compat/eliminar_sesion] error', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

export default router;

