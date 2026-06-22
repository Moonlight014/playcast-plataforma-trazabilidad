import React, { useEffect, useState } from 'react'
import Layout from '../../components/layout'
import { withBase } from '../../lib/config'

//intenta reproducir el markup/IDs legacy para que comportamiento y CSS
//queden idénticos a la implementación HTML previa
export default function EducadorDashboard() {
  const [counts, setCounts] = useState({ ninos: 0, sesiones: 0, videos: 0, logros: 0 })
  const [recent, setRecent] = useState<any[]>([])
  const [recentLogros, setRecentLogros] = useState<any[]>([])
  const [loadingActividad, setLoadingActividad] = useState(true)
  const [loadingLogros, setLoadingLogros] = useState(true)
  const [sessionChecked, setSessionChecked] = useState(false)
  const [sessionError, setSessionError] = useState<string | null>(null)

  useEffect(() => {
    //cargar datos (asumimos rutas protegidas por PrivateRoute)
    (async () => {
      try {
        const resp = await fetch('/api/dashboard_counts', { credentials: 'include' })
        const j = await resp.json()
        if (resp.ok && j?.ok) setCounts(j.data || {})
      } catch {}

      try {
        const resp = await fetch('/api/recent_ninos?limit=5', { credentials: 'include' })
        const j = await resp.json()
        setLoadingActividad(false)
        if (resp.ok && j?.ok && Array.isArray(j.data)) setRecent(j.data)
      } catch { setLoadingActividad(false) }

      //trae los logros recientes para el widget derecho
      try {
        setLoadingLogros(true)
        const resp = await fetch('/api/recent_logros?limit=5', { credentials: 'include' })
        const j = await resp.json()
        setLoadingLogros(false)
        if (resp.ok && j?.ok && Array.isArray(j.data)) setRecentLogros(j.data)
      } catch { setLoadingLogros(false) }
    })()
  }, [])

  //escucha notis internas cuando cambien los logros y refresca
  useEffect(() => {
    const handler = async () => {
      try {
        //refrescar counts
        const respCounts = await fetch('/api/dashboard_counts', { credentials: 'include' })
        const jc = await respCounts.json().catch(() => ({}))
        if (respCounts.ok && jc?.ok) setCounts(jc.data || {});
      } catch {}
      try {
        setLoadingLogros(true)
        const resp = await fetch('/api/recent_logros?limit=5', { credentials: 'include' })
        const j = await resp.json().catch(() => ({}))
        setLoadingLogros(false)
        if (resp.ok && j?.ok && Array.isArray(j.data)) setRecentLogros(j.data)
      } catch { setLoadingLogros(false) }
    }
    window.addEventListener('playcast:recent_logros_updated', handler as EventListener)
    return () => window.removeEventListener('playcast:recent_logros_updated', handler as EventListener)
  }, [])

  return (
    <Layout title="Panel de Control del Educador" userType="educador">
      <section>
          <h2 className="h4 fw-bold text-dark mb-3">Panel de Control del Educador</h2>

          <div className="row mb-4 summary-cards-row">
            <div className="col-md-3 mb-3 d-flex">
              <div className="card text-center card-stats w-100">
                <div className="card-body">
                  <i className="fas fa-users fa-2x text-primary mb-2"></i>
                  <h5 className="card-title">Total Niños</h5>
                  <p className="card-text display-6 fw-bold" id="totalNinos">{counts.ninos}</p>
                </div>
              </div>
            </div>
            <div className="col-md-3 mb-3 d-flex">
              <div className="card text-center card-stats w-100">
                <div className="card-body">
                  <i className="fas fa-video fa-2x text-info mb-2"></i>
                  <h5 className="card-title">Videos Subidos</h5>
                  <p className="card-text display-6 fw-bold" id="totalVideos">{counts.videos}</p>
                </div>
              </div>
            </div>
            <div className="col-md-3 mb-3 d-flex">
              <div className="card text-center card-stats w-100">
                <div className="card-body">
                  <i className="fas fa-play-circle fa-2x text-success mb-2"></i>
                  <h5 className="card-title">Sesiones Registradas</h5>
                  <p className="card-text display-6 fw-bold" id="totalSesiones">{counts.sesiones}</p>
                </div>
              </div>
            </div>
            <div className="col-md-3 mb-3 d-flex">
              <div className="card text-center card-stats w-100">
                <div className="card-body">
                  <i className="fas fa-medal fa-2x text-warning mb-2"></i>
                  <h5 className="card-title">Total Logros Conseguidos</h5>
                  <p className="card-text display-6 fw-bold" id="totalLogrosSummary">{counts.logros}</p>
                </div>
              </div>
            </div>
          </div>

          <div className="row">
            <div className="col-lg-6 mb-4">
              <div className="card h-100">
                <div className="card-header">
                  <h3 className="h5 fw-bold mb-0">Niños Registrados Recientemente</h3>
                </div>
                <div className="card-body">
                  <div className="list-group list-group-flush" id="actividadReciente">
                    {loadingActividad && <div className="text-center py-3" id="loadingActividad"><i className="fas fa-spinner fa-spin me-2"></i>Cargando actividad reciente...</div>}
                    {!loadingActividad && recent.length === 0 && (
                      <div className="text-center py-4 text-muted"><i className="fas fa-users fa-2x mb-2"></i><p>No hay niños registrados aún</p><a href={withBase('/educador/ninos')} className="btn btn-primary btn-sm"><i className="fas fa-plus me-1"></i>Registrar primer niño</a></div>
                    )}
                    {!loadingActividad && recent.map((n:any) => (
                      <div key={n.id} className="list-group-item d-flex justify-content-between align-items-center">
                        <div>
                          <h6 className="fw-semibold mb-1">Niño registrado: {n.nombre || 'Sin nombre'}</h6>
                          <small className="text-muted">{n.created_at ? new Date(n.created_at).toLocaleDateString() : ''}</small>
                        </div>
                        <span className="badge bg-success rounded-pill">Nuevo</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
            <div className="col-lg-6 mb-4">
              <div className="card h-100">
                <div className="card-header">
                  <h3 className="h5 fw-bold mb-0">Logros Conseguidos Recientemente</h3>
                </div>
                <div className="card-body">
                  <div id="logrosContainer">
                    {loadingLogros && <div className="text-center py-3" id="loadingLogros"><i className="fas fa-spinner fa-spin me-2"></i>Cargando logros recientes...</div>}
                    {!loadingLogros && recentLogros.length === 0 && (
                      <div className="text-center py-4 text-muted"><i className="fas fa-medal fa-2x mb-2"></i><p>No hay logros conseguidos aún</p></div>
                    )}
                    {!loadingLogros && recentLogros.length > 0 && (
                      <div className="list-group list-group-flush">
                        {recentLogros.map((r: any) => (
                          <div key={r.id} className="list-group-item d-flex justify-content-between align-items-start">
                            <div>
                              <div className="fw-semibold">{r.nino?.nombre || 'Niño'}</div>
                              <small className="text-muted">{r.indicador?.titulo || r.indicador?.descripcion || ''}</small>
                            </div>
                            <div className="text-end small text-muted">{(r.created_at || r.creado_el) ? new Date(r.created_at || r.creado_el).toLocaleDateString() : ''}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
    </Layout>
  )
}
