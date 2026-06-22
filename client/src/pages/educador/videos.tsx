import React, { useEffect, useMemo, useState } from 'react'
import Layout from '../../components/layout'
import { supabase } from '../../lib/supabase'
import { withBase } from '../../lib/config'

export default function VideosPage() {
  const [videos, setVideos] = useState<any[]>([])
  const [loading, setLoading] = useState(false)
  const [ninos, setNinos] = useState<any[]>([])
  const [sessions, setSessions] = useState<any[]>([])

  const [selectedNino, setSelectedNino] = useState<string | null>(null)
  const [sessionFilter, setSessionFilter] = useState<string | null>(null)
  const [dateFrom, setDateFrom] = useState<string | null>(null)
  const [dateTo, setDateTo] = useState<string | null>(null)
  const [courseFilter, setCourseFilter] = useState<string | null>(null)

  //reproductor modal
  const [modalOpen, setModalOpen] = useState(false)
  const [modalVideo, setModalVideo] = useState<any | null>(null)
  const [modalSignedUrl, setModalSignedUrl] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<any | null>(null)

  useEffect(() => {
    fetchNinos()
    fetchSessions()
    fetchVideos()
  }, [])

  async function fetchNinos() {
    try {
      const { data, error } = await supabase.from('ninos').select('*').order('nombre', { ascending: true })
      if (error) throw error
      setNinos(data || [])
    } catch (err: any) {
      console.error('[fetchNinos]', err)
    }
  }

  async function fetchSessions() {
    try {
      const { data, error } = await supabase.from('sesiones').select('*').order('numero_sesion', { ascending: true })
      if (error) throw error
      setSessions(data || [])
    } catch (err: any) {
      console.error('[fetchSessions]', err)
    }
  }

  async function fetchVideos() {
    setLoading(true)
    try {
      //traer info de la sesion para mostrar
      //usar nombre de rel explicito porque PostgREST a veces devuelve PGRST201 si
      //hay mas de una fk entre videos y sesiones la migration crea la fk
      //fk_videos_sesiones y por eso la referenciamos y dejamos el alias cliente sesion
  const { data, error } = await supabase.from('videos').select('*, sesion:sesiones!fk_videos_sesiones(*)').order('created_at', { ascending: false })
      if (error) throw error
      setVideos(data || [])
    } catch (err: any) {
      console.error('[fetchVideos]', err)
    } finally {
      setLoading(false)
    }
  }

  const filtered = useMemo(() => {
    let list = videos.slice()
    if (sessionFilter) list = list.filter(v => String(v.sesion_id) === String(sessionFilter))
    if (dateFrom) list = list.filter(v => new Date(v.fecha_grabacion || v.created_at) >= new Date(dateFrom))
    if (dateTo) list = list.filter(v => new Date(v.fecha_grabacion || v.created_at) <= new Date(dateTo))
    if (courseFilter) list = list.filter(v => String(v.curso) === String(courseFilter))
    //filtrar por niño solo mostrar videos cuya sesion aparece en registro_logros para el nino seleccionado
    //si no hay nino seleccionado mostrar todo
    return list
  }, [videos, sessionFilter, dateFrom, dateTo, courseFilter])

  //cuando el usuario clickea una tarjeta abrir modal y pedir signed url
  async function openVideoModal(v: any) {
    setModalVideo(v)
    setModalSignedUrl(null)
    setModalOpen(true)
    try {
      const path = v.storage_path
      if (!path) throw new Error('Ruta no disponible')
      //usar ttl corto para educadores el server tambien lo limita
      const res = await fetch(`/api/videos/signed-url?path=${encodeURIComponent(path)}&ttl=600`, { credentials: 'include' })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err?.message || 'No autorizado')
      }
      const body = await res.json()
      if (!body.ok || !body.signedUrl) throw new Error(body?.message || 'No signedUrl')
      setModalSignedUrl(body.signedUrl)
    } catch (err: any) {
      console.error('[openVideoModal]', err)
    }
  }

  function closeModal() {
    setModalOpen(false)
    setModalVideo(null)
    setModalSignedUrl(null)
  }

  //descargar deshabilitado para educadores por politicas de privacidad

  function askDelete(v: any) { setDeleteTarget(v) }
  async function confirmDelete() {
    if (!deleteTarget) return
    const id = deleteTarget.id
    setDeleteTarget(null)
    try {
      const res = await fetch(`/api/videos/${id}`, { method: 'DELETE', credentials: 'include' })
      const j = await res.json().catch(() => ({}))
      if (!res.ok || !j.ok) throw new Error(j.message || 'Error eliminando')
      //refrescar
      await fetchVideos()
    } catch (err: any) {
      console.error('[confirmDelete]', err)
    }
  }

  return (
    <Layout title="Ver Videos" userType="educador">
      <section className="container-fluid">
        <div className="card">
          <div className="card-body">
            <div className="d-flex justify-content-between align-items-center">
              <div>
                <h2 className="h5">Ver Videos</h2>
                <p className="text-muted">Filtra y reproduce las evidencias subidas.</p>
              </div>
              <div>
                {/*no hay botón de subida por diseño (subidas solo desde Registrar Evaluación). proporcionar forma rápida de limpiar filtros.*/}
                <button className="btn btn-outline-secondary" onClick={() => {
                  //limpiar filtros y refrescar
                  setSelectedNino(null)
                  setSessionFilter(null)
                  setDateFrom(null)
                  setDateTo(null)
                  setCourseFilter(null)
                  fetchVideos()
                }}>Limpiar filtros</button>
              </div>
            </div>

            {/*filtros*/}
            <div className="row mb-3 mt-3">
              <div className="col-md-4 mb-2">
                <label className="form-label">Niño</label>
                <select className="form-select" value={selectedNino || ''} onChange={(e) => setSelectedNino(e.target.value || null)}>
                  <option value="">(Todos)</option>
                  {ninos.map(n => <option key={n.id} value={n.id}>{n.nombre}</option>)}
                </select>
              </div>
              <div className="col-md-2 mb-2">
                <label className="form-label">Sesión</label>
                <select className="form-select" value={sessionFilter || ''} onChange={(e) => setSessionFilter(e.target.value || null)}>
                  <option value="">(Todas)</option>
                  {sessions.map(s => <option key={s.id} value={s.id}>S{s.numero_sesion} - {s.titulo}</option>)}
                </select>
              </div>
              <div className="col-md-2 mb-2">
                <label className="form-label">Desde</label>
                <input className="form-control" type="date" value={dateFrom || ''} onChange={(e) => setDateFrom(e.target.value || null)} />
              </div>
              <div className="col-md-2 mb-2">
                <label className="form-label">Hasta</label>
                <input className="form-control" type="date" value={dateTo || ''} onChange={(e) => setDateTo(e.target.value || null)} />
              </div>
              <div className="col-md-2 mb-2">
                <label className="form-label">Curso</label>
                <select className="form-select" value={courseFilter || ''} onChange={(e) => setCourseFilter(e.target.value || null)}>
                  <option value="">(Todos)</option>
                  <option value="Tercero">Tercero Básico</option>
                  <option value="Cuarto">Cuarto Básico</option>
                </select>
              </div>
            </div>

            {/*galería*/}
            {loading ? (
              <div>Cargando...</div>
            ) : (
              <div className="video-gallery d-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 12 }}>
                {filtered.map(v => (
                  <div key={v.id} className="card" style={{ cursor: 'pointer' }}>
                    <div className="card-body p-2" onClick={() => openVideoModal(v)}>
                      <div style={{ width: '100%', height: 160, background: '#111', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', position: 'relative' }}>
                        {/*no precargar la URL pública aquí — puede generar problemas cross-origin/Cloudflare (respuestas opacas). usar placeholder ligero y solicitar signedUrl solo al abrir el modal (openVideoModal).*/}
                        <div style={{ textAlign: 'center', color: '#ddd' }}>
                          <i className="fas fa-play-circle fa-2x" style={{ opacity: 0.9 }}></i>
                          <div className="small mt-2 text-muted">Abrir reproducción</div>
                        </div>
                      </div>
                      <div className="mt-2">
                        <div className="fw-semibold">{v.titulo || v.storage_path}</div>
                        {v.descripcion ? (
                          <div className="small text-muted" style={{ marginTop: 4 }}>{v.descripcion}</div>
                        ) : null}
                        <div className="small text-muted">{v.sesion ? `Sesión ${v.sesion.numero_sesion} - ${v.sesion.titulo}` : ''}</div>
                        <div className="small text-muted">{v.fecha_grabacion ? new Date(v.fecha_grabacion).toLocaleDateString() : ''}</div>
                      </div>
                    </div>
                    <div className="card-footer d-flex justify-content-end gap-2">
                      <button className="btn btn-sm btn-outline-danger" onClick={(e) => { e.stopPropagation(); askDelete(v) }}>Eliminar</button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/*modal reproductor*/}
            {modalOpen && modalVideo && (
              <div className="modal-overlay" role="dialog" aria-modal="true">
                <div className="modal-card modal-card-video">
                  <div className="modal-header">
                    <div className="fw-semibold">{modalVideo.titulo || modalVideo.storage_path}</div>
                    <button className="btn btn-sm btn-light" onClick={closeModal}>Cerrar</button>
                  </div>
                  <div className="modal-body">
                    {modalVideo?.descripcion ? (
                      <div className="mb-2 text-muted small">{modalVideo.descripcion}</div>
                    ) : null}
                    {modalSignedUrl ? (
                      <video
                        src={modalSignedUrl}
                        controls
                        controlsList="nodownload noplaybackrate"
                        disablePictureInPicture
                        onContextMenu={(e) => e.preventDefault()}
                        className="responsive-video"
                      />
                    ) : (
                      <div>Cargando...</div>
                    )}
                  </div>
                  {/*quitar acciones de footer para evitar botón 'Cerrar' duplicado; el header tiene control de cierre*/}
                </div>
              </div>
            )}

            {/*modal confirmación eliminar*/}
            {deleteTarget && (
              <div className="modal-overlay" role="dialog" aria-modal="true">
                <div className="modal-card" style={{ maxWidth: 520 }}>
                  <div className="modal-header">
                    <div className="fw-semibold">Eliminar video</div>
                    <button className="btn btn-sm btn-light" onClick={() => setDeleteTarget(null)}>Cerrar</button>
                  </div>
                  <div className="modal-body">
                    <p>¿Estás seguro de eliminar este video? Esta acción no se puede deshacer.</p>
                    <div className="small text-muted">{deleteTarget?.titulo || deleteTarget?.storage_path}</div>
                  </div>
                  <div className="modal-actions">
                    <button className="btn btn-secondary" onClick={() => setDeleteTarget(null)}>Cancelar</button>
                    <button className="btn btn-danger" onClick={confirmDelete}>Eliminar</button>
                  </div>
                </div>
              </div>
            )}

          </div>
        </div>
      </section>
    </Layout>
  )
}
