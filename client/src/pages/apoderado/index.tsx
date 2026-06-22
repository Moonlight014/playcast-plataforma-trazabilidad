import React, { useEffect, useState } from 'react'
import Layout from '../../components/layout'
import InfoModal from '../../components/info-modal'

export default function ApoderadoDashboard() {
  //componente principal del panel del apoderado: estados y efectos
  const [ninos, setNinos] = useState<any[]>([])
  const [selectedNino, setSelectedNino] = useState<string | null>(null)
  const [recentLogros, setRecentLogros] = useState<any[]>([])
  const [recentVideos, setRecentVideos] = useState<any[]>([])
  const [kpiPercentage, setKpiPercentage] = useState<number | null>(null)
  const [perChild, setPerChild] = useState<Record<string, any>>({})
  const [helpOpen, setHelpOpen] = useState(false)

  //efecto inicial: traer niños del apoderado
  useEffect(() => { fetchChildren() }, [])

  //trae lista de niños asociados al usuario y selecciona el primero
  async function fetchChildren() {
    try {
      const r = await fetch('/api/ninos', { credentials: 'include' })
      if (!r.ok) return
      const j = await r.json()
      if (j && j.ok && Array.isArray(j.data)) {
        setNinos(j.data)
        if (j.data.length > 0) {
          setSelectedNino(j.data[0].id)
        }
      }
    } catch (e) {
      console.error('[apoderado.fetchChildren]', e)
    }
  }

  //cuando cambia el niño seleccionado, actualizar listados y KPI
  useEffect(() => {
    fetchRecentLogros()
    fetchRecentVideos()
    fetchKpiForSelected()
  }, [selectedNino])

  //trae logros recientes (limitado por nino cuando corresponde)
  async function fetchRecentLogros() {
    try {
      const q = selectedNino ? `?nino_id=${encodeURIComponent(selectedNino)}&limit=6` : '?limit=6'
      const r = await fetch(`/api/recent_logros${q}`, { credentials: 'include' })
      if (!r.ok) return
      const j = await r.json()
      if (j && j.ok) setRecentLogros(j.data || [])
    } catch (e) { console.error('[apoderado.fetchRecentLogros]', e) }
  }

  //trae videos recientes del niño seleccionado (si aplica)
  async function fetchRecentVideos() {
    try {
      const q = selectedNino ? `?nino_id=${encodeURIComponent(selectedNino)}` : ''
      const r = await fetch(`/api/videos${q}`, { credentials: 'include' })
      if (!r.ok) return
      const j = await r.json()
      if (j && j.ok && Array.isArray(j.data)) setRecentVideos((j.data || []).slice(0,6))
    } catch (e) { console.error('[apoderado.fetchRecentVideos]', e) }
  }

  //trae métricas KPI para el niño seleccionado y almacena en estado
  async function fetchKpiForSelected() {
    try {
      if (!selectedNino) { setKpiPercentage(null); setPerChild({}); return }
      const r = await fetch(`/api/apoderado/stats?nino_id=${encodeURIComponent(selectedNino)}`, { credentials: 'include' })
      if (!r.ok) { setKpiPercentage(null); return }
      const j = await r.json()
      if (j && j.ok && j.data) {
        setKpiPercentage(j.data.percentage || 0)
        setPerChild((p) => ({ ...p, [selectedNino]: j.data }))
      }
    } catch (e) { console.error('[apoderado.fetchKpiForSelected]', e) }
  }

  return (
    <Layout title="Resumen de Progreso" userType="apoderado">
      <section>
        {/*selector niño y encabezado*/}
        <div className="dash-card mb-4 d-flex align-items-center justify-content-between flex-wrap gap-3">
          <div>
            <div className="dash-subtle mb-1">Panel del Apoderado</div>
            <h2 className="h5 mb-1">Resumen de Progreso</h2>
            <p className="text-muted mb-0">Actividad y avances recientes del niño seleccionado.</p>
          </div>
          <div style={{ minWidth: 240 }}>
            <label className="form-label mb-1">Seleccionar niño</label>
            <select className="form-select" value={selectedNino || ''} onChange={(e) => setSelectedNino(e.target.value || null)}>
              {ninos.map(n => <option key={n.id} value={n.id}>{n.nombre}</option>)}
            </select>
          </div>
          <button type="button" className="btn btn-link p-0 ms-2 text-secondary" onClick={() => setHelpOpen(true)} aria-label="Ayuda sobre esta página" title="Ayuda">
            <i className="fas fa-question-circle" aria-hidden="true" />
            <span className="visually-hidden">Ayuda</span>
          </button>
        </div>

        {/*métricas y listas*/}
        <div className="dash-grid mb-4">
          <div className="dash-card">
            <div className="dash-subtle mb-1">PROGRESO GENERAL</div>
            <h3 className="h6 mb-3">Porcentaje de Logros Superados</h3>
            {kpiPercentage === null ? (
              <div className="text-muted small">Selecciona un niño para ver el KPI.</div>
            ) : (
              <div className="dash-metric-value">{kpiPercentage}%</div>
            )}
            {selectedNino && perChild[selectedNino] && (
              <div className="small text-muted mt-2">Total: {perChild[selectedNino].total} · Logrados: {perChild[selectedNino].achieved}</div>
            )}
            <div className="dash-divider" />
            <div className="small text-muted">Total de indicadores evaluados a la fecha.</div>
          </div>
          <div className="dash-card">
            <div className="dash-subtle mb-1">Logros</div>
            <h3 className="h6 mb-3">Logros Recientes</h3>
            {recentLogros.length === 0 ? (
              <div className="text-muted small">No hay logros recientes.</div>
            ) : (
              <div className="d-flex flex-column gap-2">
                {recentLogros.map((l: any) => {
                  const indicadorTitle = l?.indicador?.titulo || l.indicador_descripcion || (typeof l.indicador === 'string' ? l.indicador : null) || 'Logro';
                  const ninoName = ninos.find(n => n.id === l.nino_id)?.nombre || l.nino_nombre || l.nino_id || 'Niño';
                  const fecha = l.creado_el || l.created_at;
                  return (
                    <div key={l.id} className="dash-list-item">
                      <div className="item-title">{indicadorTitle}</div>
                      <div className="small text-muted">{ninoName} — {fecha ? new Date(fecha).toLocaleString() : ''}</div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
          <div className="dash-card">
            <div className="dash-subtle mb-1">Videos</div>
            <h3 className="h6 mb-3">Videos Recientes</h3>
            {recentVideos.length === 0 ? (
              <div className="text-muted small">No hay videos recientes.</div>
            ) : (
              <div className="d-flex flex-column gap-2">
                {recentVideos.map(v => (
                  <div key={v.id} className="dash-list-item">
                    <div className="item-title">{v.titulo || v.storage_path}</div>
                    {v.sesion && (
                      <div className="small text-muted">Evidencia de: S{v.sesion.numero_sesion} - {v.sesion.descripcion || 'Sesión'}</div>
                    )}
                    <div className="small text-muted">{(v.sesion?.fecha || v.fecha_grabacion) ? new Date(v.sesion?.fecha || v.fecha_grabacion).toLocaleDateString() : ''}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
      <InfoModal open={helpOpen} title="Cómo leer el Resumen de Progreso" onClose={() => setHelpOpen(false)}>
        <ul className="mb-2">
          <li>Usa "Seleccionar niño" para cambiar el contexto del panel.</li>
          <li>El KPI muestra el porcentaje histórico de indicadores superados sobre los evaluados (sin limitar por mes).</li>
          <li>En "Logros recientes" verás los últimos indicadores marcados por el educador.</li>
          <li>En "Videos recientes" ahora se indica a qué sesión pertenece cada evidencia.</li>
        </ul>
        <div className="small text-muted">Consejo: si quieres ver más detalles, entra a "Mis Logros" o "Sesiones y Videos" en el menú.</div>
      </InfoModal>
    </Layout>
  )
}
