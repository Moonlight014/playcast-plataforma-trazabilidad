import React, { useEffect, useState } from 'react'
import Layout from '../../components/layout'
import InfoModal from '../../components/info-modal'

export default function ApoderadoLogros() {
  const [ninos, setNinos] = useState<any[]>([])
  const [sessions, setSessions] = useState<any[]>([])
  const [selectedNino, setSelectedNino] = useState<string | null>(null)
  const [selectedSession, setSelectedSession] = useState<string | null>(null)
  const [registros, setRegistros] = useState<any[]>([])
  const [indicadores, setIndicadores] = useState<any[]>([])
  const [helpOpen, setHelpOpen] = useState(false)

  useEffect(() => { fetchNinos(); fetchSessions(null) }, [])

  async function fetchNinos() {
    try { const r = await fetch('/api/ninos', { credentials: 'include' }); if (!r.ok) return; const j = await r.json(); if (j && j.ok) setNinos(j.data || []); } catch (e) { console.error(e) }
  }

  async function fetchSessions(ninoId: string | null) {
    try {
      const q = ninoId ? `?nino_id=${encodeURIComponent(ninoId)}` : ''
      const r = await fetch(`/api/sesiones${q}`, { credentials: 'include' })
      if (!r.ok) return
      const j = await r.json()
      if (j && j.ok) setSessions(j.data || [])
    } catch (e) { console.error('[fetchSessions]', e) }
  }

  useEffect(() => { if (selectedSession && selectedNino) fetchRegistros(); }, [selectedSession, selectedNino])

  //cuando cambia el niño, recargar sesiones y limpiar la sesión seleccionada
  useEffect(() => {
    setSelectedSession(null)
    fetchSessions(selectedNino)
  }, [selectedNino])

  async function fetchRegistros() {
    try {
      const q = `?sesion_id=${encodeURIComponent(selectedSession || '')}&nino_id=${encodeURIComponent(selectedNino || '')}`
      const r = await fetch(`/api/registro_logros${q}`, { credentials: 'include' })
      if (!r.ok) { const j = await r.json().catch(() => null); console.error(j); return }
      const j = await r.json()
      if (j && j.ok) {
        setRegistros(j.data?.registros || [])
        setIndicadores(j.data?.indicadores || [])
      }
    } catch (e) { console.error('[fetchRegistros]', e) }
  }

  return (
    <Layout title="Mis Logros" userType="apoderado">
      <section>
        <div className="card mb-3">
          <div className="card-body d-flex gap-3 align-items-end responsive-filters">
            <div className="filter-item" style={{ minWidth: 220 }}>
              <label className="form-label">Niño</label>
              <select className="form-select" value={selectedNino || ''} onChange={(e) => setSelectedNino(e.target.value || null)}>
                <option value="">(Selecciona)</option>
                {ninos.map(n => <option key={n.id} value={n.id}>{n.nombre}</option>)}
              </select>
            </div>
            <div className="filter-item" style={{ minWidth: 220 }}>
              <label className="form-label">Sesión</label>
              <select className="form-select" value={selectedSession || ''} onChange={(e) => setSelectedSession(e.target.value || null)}>
                <option value="">(Selecciona)</option>
                {sessions.map(s => {
                  const dateLabel = s.fecha ? new Date(s.fecha).toLocaleDateString() : (s.creado_el ? new Date(s.creado_el).toLocaleDateString() : '')
                  return <option key={s.id} value={s.id}>S{s.numero_sesion} - {dateLabel}</option>
                })}
              </select>
            </div>
            <div className="ms-auto filter-item-auto">
              <button className="btn btn-link p-0 text-secondary" onClick={() => setHelpOpen(true)} aria-label="Ayuda sobre esta página" title="Ayuda" style={{ fontSize: '1.05rem' }}>
                <i className="fas fa-question-circle" aria-hidden="true" />
                <span className="visually-hidden">Ayuda</span>
              </button>
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-body">
            {!selectedNino || !selectedSession ? (
              <div className="text-muted">Selecciona un niño y una sesión para ver los resultados.</div>
            ) : (
              <div>
                <h3 className="h6">Resultados</h3>
                <div className="mt-2">
                  {(() => {
                    const selected = sessions.find(s => String(s.id) === String(selectedSession))
                    const numeroSesion = selected?.numero_sesion
                    const inds = Array.isArray(indicadores) ? indicadores.filter((ind: any) => {
                      if (numeroSesion == null) return true
                      return Number(ind.sesion_aplicacion) === Number(numeroSesion)
                    }) : []
                    const groups: Record<string, any[]> = {}
                    inds.forEach((ind: any) => {
                      const key = String(ind.resultado_esperado_general || 'Otros')
                      if (!groups[key]) groups[key] = []
                      groups[key].push(ind)
                    })
                    const groupKeys = Object.keys(groups)
                    if (groupKeys.length === 0) return <div className="text-muted">No hay indicadores para esta sesión.</div>
                    return groupKeys.map((gk) => (
                      <div key={gk} className="mb-3 p-3 rounded border bg-white">
                        <div className="fw-bold mb-3 p-2 rounded bg-light border text-primary">{gk}</div>
                        <div>
                          {groups[gk].map((ind: any, idx: number) => {
                            const reg = registros.find((r: any) => Number(r.indicador_id) === Number(ind.id))
                            let state: 'logrado' | 'no' | 'pendiente' = 'pendiente'
                            if (reg) {
                              state = reg.logro_obtenido ? 'logrado' : 'no'
                            }
                            const borderClass = state === 'logrado' ? 'border-success' : state === 'no' ? 'border-danger' : 'border-secondary'
                            const topClass = idx === 0 ? 'border-top' : ''
                            const observacion = (reg?.observacion || '').trim()
                            return (
                              <div key={ind.id} className={`border-bottom ${topClass} py-2 border-start border-3 ${borderClass} ps-3` }>
                                <div className="d-flex align-items-center justify-content-between">
                                  <div>
                                    <div className="fw-semibold">{ind.descripcion}</div>
                                    <div className="small text-muted">{ind.area || ''}</div>
                                  </div>
                                  <div className="text-end">
                                    {state === 'logrado' && <span className="badge bg-success">✅ Logrado</span>}
                                    {state === 'no' && <span className="badge bg-danger">❌ No logrado</span>}
                                    {state === 'pendiente' && <span className="badge bg-secondary">— Pendiente</span>}
                                  </div>
                                </div>
                                {/* estado pendiente: sin registro */}
                                {state === 'pendiente' && (
                                  <>
                                    <div className="small text-muted mt-1">Aún sin evaluar</div>
                                    <div className="small text-muted">Sin observación (no evaluado todavía)</div>
                                  </>
                                )}
                                {/* estados con registro (logrado / no logrado) */}
                                {state !== 'pendiente' && (
                                  observacion ? (
                                    <div className="small text-muted mt-1">Observación del Educador: {observacion}</div>
                                  ) : (
                                    <div className="small text-muted mt-1">Sin observación del educador.</div>
                                  )
                                )}
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    ))
                  })()}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>
      <InfoModal open={helpOpen} title="Cómo leer Mis Logros" onClose={() => setHelpOpen(false)}>
        <ul className="mb-2">
          <li>Primero selecciona el <strong>Niño</strong> y luego la <strong>Sesión</strong> para ver resultados.</li>
          <li>Los indicadores están agrupados bajo el <em>Resultado Esperado General</em> de la sesión.</li>
          <li>Estados: <span className="text-success">Logrado</span>, <span className="text-danger">No logrado</span> y <span className="text-muted">Pendiente</span>.</li>
          <li>Cuando un indicador no es logrado, verás la <strong>Observación del Educador</strong> con el feedback.</li>
        </ul>
        <div className="small text-muted">Consejo: El estado "Pendiente" indica que aún no existe evaluación para ese indicador en la sesión.</div>
      </InfoModal>
    </Layout>
  )
}
