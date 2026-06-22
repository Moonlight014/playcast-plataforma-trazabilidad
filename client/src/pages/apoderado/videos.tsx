import React, { useEffect, useMemo, useRef, useState } from 'react'
import Layout from '../../components/layout'
import InfoModal from '../../components/info-modal'
import Hls from 'hls.js'

export default function ApoderadoVideos() {
  const [videos, setVideos] = useState<any[]>([])
  const [ninos, setNinos] = useState<any[]>([])
  const [selectedNino, setSelectedNino] = useState<string | null>(null)
  const [sessions, setSessions] = useState<any[]>([])
  const [dateFrom, setDateFrom] = useState<string | null>(null)
  const [dateTo, setDateTo] = useState<string | null>(null)
  const [numeroSesion, setNumeroSesion] = useState<string>('')
  const [modalOpen, setModalOpen] = useState(false)
  const [modalVideo, setModalVideo] = useState<any | null>(null)
  const [modalSignedUrl, setModalSignedUrl] = useState<string | null>(null)
  const [helpOpen, setHelpOpen] = useState(false)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const hlsRef = useRef<Hls | null>(null)
  const [vidBox, setVidBox] = useState<{ w: number; h: number } | null>(null)

  useEffect(() => { fetchNinos(); fetchSessions(); fetchVideos(); }, [])

  async function fetchNinos() {
    try {
      const r = await fetch('/api/ninos', { credentials: 'include' })
      if (!r.ok) return
      const j = await r.json()
      if (j && j.ok) setNinos(j.data || [])
    } catch (e) { console.error('[apoderado.fetchNinos]', e) }
  }

  async function fetchSessions() {
    try {
      const r = await fetch('/api/sesiones', { credentials: 'include' })
      if (!r.ok) return
      const j = await r.json()
      if (j && j.ok) setSessions(j.data || [])
    } catch (e) { console.error('[apoderado.fetchSessions]', e) }
  }

  async function fetchVideos() {
    try {
      const params: string[] = []
      if (selectedNino) params.push(`nino_id=${encodeURIComponent(selectedNino)}`)
      if (numeroSesion) params.push(`numero_sesion=${encodeURIComponent(numeroSesion)}`)
      const q = params.length ? `?${params.join('&')}` : ''
      const r = await fetch(`/api/videos${q}`, { credentials: 'include' })
      if (!r.ok) return
      const j = await r.json()
      if (j && j.ok) setVideos(j.data || [])
    } catch (e) { console.error('[apoderado.fetchVideos]', e) }
  }

  useEffect(() => { fetchVideos() }, [selectedNino, numeroSesion])

  const filtered = useMemo(() => {
    let list = videos.slice()
    if (dateFrom) list = list.filter(v => new Date(v.fecha_grabacion || v.created_at) >= new Date(dateFrom))
    if (dateTo) list = list.filter(v => new Date(v.fecha_grabacion || v.created_at) <= new Date(dateTo))
    return list
  }, [videos, dateFrom, dateTo])

  async function openVideoModal(v: any) {
    setModalVideo(v); setModalSignedUrl(null); setModalOpen(true)
    try {
      const path = v.storage_path
      if (!path) throw new Error('Ruta no disponible')
      const isHls = (v?.content_type === 'application/vnd.apple.mpegurl') || String(path).endsWith('.m3u8')
      if (isHls) {
        //usar proxy de manifiesto para que los segmentos privados se sirvan de forma segura
        setModalSignedUrl(`/api/videos/hls/manifest?path=${encodeURIComponent(path)}`)
      } else {
        const res = await fetch(`/api/videos/signed-url?path=${encodeURIComponent(path)}&ttl=300`, { credentials: 'include' })
        if (!res.ok) { const err = await res.json().catch(() => ({})); throw new Error(err?.message || 'No autorizado') }
        const body = await res.json()
        if (!body.ok || !body.signedUrl) throw new Error(body?.message || 'No signedUrl')
        setModalSignedUrl(body.signedUrl)
      }
    } catch (err: any) { console.error('[openVideoModal]', err) }
  }

  function closeModal() { setModalOpen(false); setModalVideo(null); setModalSignedUrl(null) }

  //adjuntar hls cuando haga falta
  useEffect(() => {
    if (!modalOpen || !modalVideo || !modalSignedUrl) return
    const isHls = (modalVideo?.content_type === 'application/vnd.apple.mpegurl') || String(modalVideo?.storage_path || '').endsWith('.m3u8')
    const videoEl = videoRef.current
    if (!videoEl) return
    //limpiar hls anterior y refs
    if (hlsRef.current) { hlsRef.current.destroy(); hlsRef.current = null }
    videoEl.src = ''
    if (isHls) {
      //safari soporta hls nativo
      if (videoEl.canPlayType('application/vnd.apple.mpegurl')) {
        videoEl.src = modalSignedUrl
      } else if (Hls.isSupported()) {
        const hls = new Hls({ maxBufferLength: 30 })
        hlsRef.current = hls
        hls.loadSource(modalSignedUrl)
        hls.attachMedia(videoEl)
      }
    } else {
      videoEl.src = modalSignedUrl
    }
    return () => { if (hlsRef.current) { hlsRef.current.destroy(); hlsRef.current = null } }
  }, [modalOpen, modalVideo, modalSignedUrl])

  //calcular tamaño 16:9 para el modal que quepa en el viewport
  useEffect(() => {
    function computeBox() {
      if (!modalOpen) return
      const maxW = Math.floor(window.innerWidth * 0.95)
      const maxH = Math.floor(window.innerHeight * 0.85)
      //para 16:9 width = min(maxW, maxH * 16/9)
      const candidateW = Math.min(maxW, Math.floor(maxH * (16 / 9)))
      const candidateH = Math.floor(candidateW * (9 / 16))
      setVidBox({ w: Math.max(320, candidateW), h: Math.max(180, candidateH) })
    }
    computeBox()
    window.addEventListener('resize', computeBox)
    return () => window.removeEventListener('resize', computeBox)
  }, [modalOpen])

  return (
    <Layout title="Sesiones y Videos" userType="apoderado">
      <section className="container-fluid">
        <div className="card">
          <div className="card-body">
            <div className="d-flex justify-content-between align-items-center">
              <div>
                <h2 className="h5">Galería</h2>
                <p className="text-muted">Reproduce videos asociados a tus hijos.</p>
              </div>
              <div>
                <div className="d-flex gap-2">
                  <button className="btn btn-link p-0 text-secondary" style={{ fontSize: '1.05rem' }} onClick={() => setHelpOpen(true)} aria-label="Ayuda sobre esta página" title="Ayuda">
                    <i className="fas fa-question-circle" aria-hidden="true" />
                    <span className="visually-hidden">Ayuda</span>
                  </button>
                  <button className="btn btn-outline-secondary" onClick={() => { setSelectedNino(null); setDateFrom(null); setDateTo(null); setNumeroSesion(''); fetchVideos() }}>Limpiar filtros</button>
                </div>
              </div>
            </div>

            <div className="row mb-3 mt-3">
              <div className="col-md-4 mb-2">
                <label className="form-label">Niño</label>
                <select className="form-select" value={selectedNino || ''} onChange={(e) => setSelectedNino(e.target.value || null)}>
                  <option value="">(Todos)</option>
                  {ninos.map(n => <option key={n.id} value={n.id}>{n.nombre}</option>)}
                </select>
              </div>
              <div className="col-md-3 mb-2">
                <label className="form-label">Desde</label>
                <input className="form-control" type="date" value={dateFrom || ''} onChange={(e) => setDateFrom(e.target.value || null)} />
              </div>
              <div className="col-md-3 mb-2">
                <label className="form-label">Hasta</label>
                <input className="form-control" type="date" value={dateTo || ''} onChange={(e) => setDateTo(e.target.value || null)} />
              </div>
              <div className="col-md-3 mb-2">
                <label className="form-label">Número de Sesión</label>
                <select className="form-select" value={numeroSesion} onChange={(e) => setNumeroSesion(e.target.value)}>
                  <option value="">(Todas)</option>
                  {[1,2,3,4,5,6,7].map(n => <option key={n} value={String(n)}>Sesión {n}</option>)}
                </select>
              </div>
            </div>

            {filtered.length === 0 ? (
              <div className="text-center py-5 text-muted">
                <i className="fas fa-video-slash fa-2x mb-2"></i>
                <p className="mb-1">No se han registrado/subido videos en esta sesión o para este niño.</p>
                <div className="small">Prueba ajustando los filtros o elige otro niño/sesión.</div>
              </div>
            ) : (
              <div className="video-gallery d-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 12 }}>
                {filtered.map(v => (
                  <div key={v.id} className="card" style={{ cursor: 'pointer' }}>
                    <div className="card-body p-2" onClick={() => openVideoModal(v)}>
                      <div style={{ width: '100%', height: 160, background: '#111', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <div style={{ textAlign: 'center', color: '#ddd' }}>
                          <i className="fas fa-play-circle fa-2x" style={{ opacity: 0.9 }}></i>
                          <div className="small mt-2 text-muted">Abrir reproducción</div>
                        </div>
                      </div>
                      <div className="mt-2">
                        <div className="fw-semibold">{v.titulo || v.storage_path}</div>
                        {v.descripcion && <div className="small text-muted" style={{ marginTop: 4 }}>{v.descripcion}</div>}
                        {v.sesion && (
                          <div className="small text-muted" style={{ marginTop: 4 }}>
                            S{v.sesion.numero_sesion} - {v.sesion.descripcion || 'Sesión'}
                          </div>
                        )}
                        <div className="small text-muted">{(v.sesion?.fecha || v.fecha_grabacion) ? new Date(v.sesion?.fecha || v.fecha_grabacion).toLocaleDateString() : ''}</div>
                      </div>
                    </div>
                    {/*descarga no disponible para apoderado*/}
                    <div className="card-footer d-flex justify-content-end gap-2"></div>
                  </div>
                ))}
              </div>
            )}

            {modalOpen && modalVideo && (
              <div className="modal-overlay" role="dialog" aria-modal="true">
                <div className="modal-card modal-card-video" style={{ maxWidth: '95vw', width: vidBox ? vidBox.w : '95vw', height: vidBox ? vidBox.h : undefined, display: 'flex', flexDirection: 'column' }}>
                  <div className="modal-header">
                    <div className="fw-semibold">{modalVideo.titulo || modalVideo.storage_path}</div>
                    <button className="btn btn-sm btn-light" onClick={closeModal}>Cerrar</button>
                  </div>
                  <div className="modal-body" style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}>
                    {modalVideo?.descripcion && <div className="mb-2 text-muted small">{modalVideo.descripcion}</div>}
                    {modalSignedUrl ? (
                      <video
                        ref={videoRef}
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
                  {/*footer eliminado para evitar boton cerrar duplicado*/}
                </div>
              </div>
            )}

          </div>
        </div>
      </section>
      <InfoModal open={helpOpen} title="Cómo usar Sesiones y Videos" onClose={() => setHelpOpen(false)}>
        <ul className="mb-2">
          <li>Filtra por <strong>Niño</strong>, por <strong>Fechas</strong> y por <strong>Número de Sesión</strong> para encontrar la evidencia.</li>
          <li>En cada tarjeta verás a qué sesión pertenece: <em>Sx - Título de la sesión</em> y su fecha.</li>
          <li>Para reproducir, haz clic en la tarjeta. Las descargas están restringidas por seguridad.</li>
        </ul>
        <div className="small text-muted">Consejo: si no aparece un video, verifica haber seleccionado un niño.</div>
      </InfoModal>
    </Layout>
  )
}
