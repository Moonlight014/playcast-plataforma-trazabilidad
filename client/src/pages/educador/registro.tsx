import React, { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Layout from '../../components/layout'
import InfoModal from '../../components/info-modal'
import InputNormalizado from '../../components/inputNormalizado'
import { withBase } from '../../lib/config'
import { supabase } from '../../lib/supabase'

type Sesion = any
type Nino = any
type Indicador = any

export default function RegistroPage() {
  const [step, setStep] = useState<number>(1)
  const [infoOpen, setInfoOpen] = useState(false)

  //paso 1 seleccion de sesion
  const [sesiones, setSesiones] = useState<Sesion[]>([])
  const [sessionQuery, setSessionQuery] = useState('')
  const [selectedSesion, setSelectedSesion] = useState<Sesion | null>(null)

  //paso 2 carga de archivos
  const [files, setFiles] = useState<File[]>([])
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState<number>(0)
  const [uploadingFileName, setUploadingFileName] = useState<string | null>(null)

  //paso 3 evaluacion
  const [ninos, setNinos] = useState<Nino[]>([])
  const [ninoQuery, setNinoQuery] = useState('')
  const [selectedNino, setSelectedNino] = useState<Nino | null>(null)
  const [evaluatedNinoIds, setEvaluatedNinoIds] = useState<string[]>([])
  const [indicadores, setIndicadores] = useState<Indicador[]>([])
  const [answers, setAnswers] = useState<Record<string, { logro: boolean; observacion?: string }>>({})

  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [sessionVideos, setSessionVideos] = useState<any[]>([])
  const [loadingVideos, setLoadingVideos] = useState(false)
  const [playingUrls, setPlayingUrls] = useState<Record<string, string>>({})
  const [evalOpen, setEvalOpen] = useState(false)
  const [showSessionPicker, setShowSessionPicker] = useState(false)
  const [videoToDelete, setVideoToDelete] = useState<any | null>(null)
  const [videoProgress, setVideoProgress] = useState<{ id: string; current: number; duration: number }>({ id: '', current: 0, duration: 0 })
  //eliminado calculo complejo de dimensiones usaremos css para adaptacion

  useEffect(() => {
    //cargar sesiones y ninos al montar
    fetchSesiones()
    fetchNinos()
    //la lista evaluada se traerá cuando se seleccione sesion o se entre al paso 3
  }, [])

  useEffect(() => {
    if (selectedSesion) {
      //al cambiar o seleccionar una sesión, cargar videos y estado de evaluaciones
      fetchSessionVideos()
      fetchEvaluatedNinos()
    }
  }, [selectedSesion])

  async function fetchSesiones() {
    try {
      const { data, error } = await supabase.from('sesiones').select('*').order('numero_sesion', { ascending: true })
      if (error) throw error
      setSesiones(data || [])
    } catch (err: any) {
      console.error(err)
      setError('No se pudieron cargar las sesiones')
    }
  }

  async function fetchNinos() {
    try {
      //la columna en la tabla es `nombre` (singular)
      const { data, error } = await supabase.from('ninos').select('*').order('nombre', { ascending: true })
      if (error) throw error
      setNinos(data || [])
    } catch (err: any) {
      console.error(err)
      setError('No se pudieron cargar los niños')
    }
  }

  const filteredSesiones = useMemo(() => {
    if (!sessionQuery) return sesiones
    const q = sessionQuery.toLowerCase()
    return sesiones.filter((s: any) => {
      const texto = `${s.numero_sesion || ''} ${s.titulo || ''}`.toLowerCase()
      return texto.includes(q)
    })
  }, [sessionQuery, sesiones])

  function labelForSesion(s: any) {
    const numero = s?.numero_sesion ? `S${String(s.numero_sesion).padStart(2, '0')}` : 'S--'
    const titulo = s?.titulo || s?.descripcion || ''
    const fecha = s?.fecha || s?.creado_el || ''
    return `${numero} - ${titulo}${fecha ? ' - ' + (new Date(fecha).toLocaleDateString?.() || fecha) : ''}`
  }

  function onSelectSesion(s: Sesion) {
    setSelectedSesion(s)
    setStep(2)
    setMessage(null)
    setError(null)
  }

  //manejadores de carga
  function onFilesChange(e: React.ChangeEvent<HTMLInputElement>) {
    setError(null)
    const list = e.target.files ? Array.from(e.target.files) : []
    //límite original (comentado temporalmente para permitir más evidencia):
    //if (list.length > 3) {
    //  setError('Máximo 3 archivos permitidos')
    //  return
    //}
    setFiles(list)
  }

  async function uploadFiles() {
    console.log('[uploadFiles] invoked', { selectedSesionId: selectedSesion?.id, filesCount: files.length })
    if (!selectedSesion) {
      setError('Seleccione una sesión primero')
      return
    }
    if (files.length === 0) {
      setError('No hay archivos seleccionados')
      return
    }
    setUploading(true)
    setError(null)
    try {
      //obtener id de usuario
      const { data: userData } = await supabase.auth.getUser()
      const userId = (userData as any)?.user?.id || null

      for (const file of files) {
        setUploadProgress(0)
        setUploadingFileName(file.name)
        //subir via XMLHttpRequest para reportar progreso al usuario
        await new Promise<void>((resolve, reject) => {
          const fd = new FormData();
          fd.append('archivoVideo', file, file.name);
          fd.append('tituloVideo', file.name);
          fd.append('descripcionVideo', '');
          fd.append('fechaGrabacion', new Date().toISOString());
          fd.append('ninoAsociado', '');
          fd.append('categoriaActividad', '');
          fd.append('sesionAsociada', selectedSesion.id);

          const xhr = new XMLHttpRequest();
          xhr.open('POST', '/api/videos', true);
          xhr.withCredentials = true;
          xhr.upload.onprogress = (e) => {
            if (e.lengthComputable) {
              const pct = Math.round((e.loaded / e.total) * 100);
              setUploadProgress(pct)
            }
          };
          xhr.onreadystatechange = () => {
            if (xhr.readyState === 4) {
              try {
                const status = xhr.status
                const body = JSON.parse(xhr.responseText || '{}')
                console.log('[uploadFiles] server response:', status, body);
                if (status >= 200 && status < 300 && (body.success || body.ok)) {
                  resolve()
                } else {
                  reject(new Error(body.message || `Error subiendo archivo al servidor (HTTP ${status})`))
                }
              } catch (err) {
                reject(err)
              }
            }
          };
          xhr.onerror = (e) => reject(new Error('Error de red durante la subida'));
          xhr.send(fd);
        })
        setUploadProgress(0)
        setUploadingFileName(null)
      }

      setMessage('Videos subidos y registrados correctamente')
      //refrescar videos de la sesión y lista de evaluados para que el componente de evaluación se actualice
      await fetchSessionVideos()
      await fetchEvaluatedNinos()
      //permanecer en el panel de control de la sesión (paso 2)
      setStep(2)
    } catch (err: any) {
      console.error(err)
      setError(err.message || 'Error subiendo archivos')
    } finally {
      setUploading(false)
      setUploadProgress(0)
      setUploadingFileName(null)
    }
  }

  async function deleteVideo(video: any) {
    try {
      if (!video || !video.id) return
      //llamar a servidor endpoint de eliminación
      const res = await fetch(`/api/videos/${video.id}`, { method: 'DELETE', credentials: 'include' })
      const j = await res.json().catch(() => ({}))
      if (!res.ok || !j.ok) throw new Error(j.message || `Error eliminando video (HTTP ${res.status})`)
      setMessage('Video eliminado')
      await fetchSessionVideos()
      await fetchEvaluatedNinos()
    } catch (err: any) {
      console.error('[deleteVideo]', err)
      setError(err.message || 'Error eliminando video')
    }
  }
  function askDeleteVideo(video: any) { setVideoToDelete(video) }
  async function confirmDeleteVideo() {
    if (!videoToDelete) return
    const v = videoToDelete
    setVideoToDelete(null)
    await deleteVideo(v)
  }
  function cancelDeleteVideo() { setVideoToDelete(null) }

  //fetch videos para la sesión seleccionada (para permitir la reproducción)
  async function fetchSessionVideos() {
    if (!selectedSesion) return
    setLoadingVideos(true)
    try {
      const { data, error } = await supabase.from('videos').select('*').eq('sesion_id', selectedSesion.id).order('created_at', { ascending: false })
      if (error) throw error
      setSessionVideos(data || [])
    } catch (err: any) {
      console.error(err)
      setError('No se pudieron cargar los videos de la sesión')
    } finally {
      setLoadingVideos(false)
    }
  }

  async function fetchEvaluatedNinos() {
    if (!selectedSesion) return
    try {
      const { data, error } = await supabase.from('registro_logros').select('nino_id').eq('sesion_planificada_id', selectedSesion.id)
      if (error) throw error
      const ids = (data || []).map((r: any) => r.nino_id).filter(Boolean)
      //unique
      setEvaluatedNinoIds(Array.from(new Set(ids)))
    } catch (err: any) {
      console.error('[fetchEvaluatedNinos]', err)
    }
  }

  //obtener signed url del servidor y configurarla para la reproducción
  async function getSignedUrlAndPlay(video: any) {
    try {
      setError(null)
      const path = video.storage_path
      if (!path) throw new Error('Ruta de almacenamiento no disponible')
      const url = `/api/videos/signed-url?path=${encodeURIComponent(path)}&ttl=3600`
      const res = await fetch(url, { credentials: 'include' })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err?.message || 'No autorizado para obtener URL segura')
      }
      const body = await res.json()
      if (!body.ok || !body.signedUrl) throw new Error(body?.message || 'No se obtuvo signedUrl')
      //limitar a un solo video reproduciéndose: reemplazar completamente
      setPlayingUrls({ [video.id]: body.signedUrl })
      setVideoProgress({ id: video.id, current: 0, duration: 0 })
    } catch (err: any) {
      console.error('[getSignedUrlAndPlay]', err)
      setError(err.message || 'Error obteniendo URL segura')
    }
  }
  function stopPlaying(video: any) {
    if (!video) return
    setPlayingUrls({})
    setVideoProgress({ id: '', current: 0, duration: 0 })
  }

  //evaluación
  async function onSelectNino(n: Nino | null) {
    setSelectedNino(n)
    setIndicadores([])
    setAnswers({})
    setMessage(null)
    setError(null)
    if (!n || !selectedSesion) return

    try {
      const numero = selectedSesion.numero_sesion
      const { data, error } = await supabase.from('indicadores_maestros').select('*').eq('sesion_aplicacion', numero).order('id', { ascending: true })
      if (error) throw error
      setIndicadores(data || [])

      //inicializar respuestas
      const a: any = {};
      (data || []).forEach((ind: any) => {
        a[ind.id] = { logro: false, observacion: '' }
      })
  setAnswers(a)

      //si este niño ya tiene evaluaciones para esta sesión, cárguelas para permitir la edición
      if (evaluatedNinoIds.includes(n.id)) {
        try {
          const { data: rows, error: regErr } = await supabase.from('registro_logros').select('*').eq('nino_id', n.id).eq('sesion_planificada_id', selectedSesion.id)
          if (!regErr && Array.isArray(rows)) {
            rows.forEach((r: any) => {
              const key = r.indicador_id
              a[key] = { logro: !!r.logro_obtenido, observacion: r.observacion || '' }
            })
            setAnswers({ ...a })
          }
        } catch (e) {
          console.error('[onSelectNino] load existing registro_logros', e)
        }
      }
      //abrir modal después de cargar la lista de verificación base
      setEvalOpen(true)
    } catch (err: any) {
      console.error(err)
      setError('No se pudieron cargar los indicadores para la sesión')
    }
  }

  function toggleAnswer(indId: string | number, value: boolean) {
    setAnswers(prev => ({ ...prev, [indId]: { ...(prev[indId] || {}), logro: value } }))
  }

  function setObservacion(indId: string | number, text: string) {
    setAnswers(prev => ({ ...prev, [indId]: { ...(prev[indId] || {}), observacion: text } }))
  }

  async function guardarEvaluacion() {
    if (!selectedSesion || !selectedNino) {
      setError('Seleccione sesión y niño')
      return
    }
    try {
      const { data: userData } = await supabase.auth.getUser()
      const userId = (userData as any)?.user?.id || null

      const rows = Object.keys(answers).map((key) => {
        const ind = indicadores.find((i: any) => String(i.id) === String(key))
        return {
          nino_id: selectedNino.id,
          indicador_id: ind?.id || key,
          sesion_planificada_id: selectedSesion.id,
          logro_obtenido: answers[key].logro,
          observacion: answers[key].observacion || null,
          creado_por: userId,
        }
      })

      //usar server side bulk_upsert endpoint (service role) para evitar conflictos del lado del cliente y problemas de RLS
      const resp = await fetch('/api/registro_logros/bulk_upsert', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sesion_id: selectedSesion.id, nino_id: selectedNino.id, items: rows.map(r => ({ indicador_id: r.indicador_id, logro_obtenido: r.logro_obtenido, observacion: r.observacion })) })
      })
      const j = await resp.json().catch(() => ({}))
      if (!resp.ok || !j.ok) {
        throw new Error(j.message || `Error guardando evaluación (HTTP ${resp.status})`)
      }

      setMessage('Evaluación guardada correctamente')
      //reiniciar para el siguiente niño
      setSelectedNino(null)
      setIndicadores([])
      setAnswers({})
      setEvalOpen(false)
      //marcar niño como evaluado para que la UI se actualice
      setEvaluatedNinoIds(prev => Array.from(new Set([...prev, selectedNino.id])))
      //refrescar desde DB para reflejar cualquier normalización del servidor
      await fetchEvaluatedNinos()
      //notificar otros componentes SPA que los logros recientes cambiaron para que los dashboards puedan refrescarse
      try { window.dispatchEvent(new CustomEvent('playcast:recent_logros_updated')); } catch (e) { /* ignore */ }
    } catch (err: any) {
      console.error(err)
      setError(err.message || 'Error guardando evaluación')
    }
  }

  return (
    <Layout title="Registrar Evaluación y Evidencia" userType="educador">
      <section className="container-fluid">
        <div className="card">
          <div className="card-body">
            <div className="d-flex align-items-center">
              <h2 className="h5 mb-0">Registrar Evaluación y Evidencia</h2>
              <button type="button" className="btn btn-link p-0 ms-2 text-secondary" aria-label="Ayuda" onClick={() => setInfoOpen(true)} style={{ fontSize: '1.05rem' }}>
                <i className="fas fa-question-circle" aria-hidden="true" />
              </button>
            </div>
            <p className="text-muted">Selecciona una sesión para abrir el Panel de Control. Desde allí podrás gestionar evidencia (opcional) y evaluar a los niños sin salir de esta página.</p>

            <InfoModal open={infoOpen} title="¿Cómo registrar una Evaluación? (Paso 3)" onClose={() => setInfoOpen(false)}>
              <p>Este es el flujo principal donde se <strong>conecta todo</strong>. El proceso tiene varias etapas en esta misma pantalla:</p>
              <ol>
                <li><strong>Seleccionar la Sesión:</strong> elige la sesión planificada.</li>
                {/*límite original (comentado): <li><strong>Subir Evidencia:</strong> sube hasta 3 videos que documenten la actividad.</li>*/}
                <li><strong>Subir Evidencia:</strong> sube videos (límite temporal suspendido). Los archivos muy grandes se procesan automáticamente y pueden dividirse en varias partes reproducibles.</li>
                <li><strong>Evaluar (bucle por niño):</strong> selecciona un niño, completa la lista de cotejo y guarda. Repite para los demás niños.</li>
              </ol>
            </InfoModal>

            {error && <div className="alert alert-danger">{error}</div>}
            {message && <div className="alert alert-success">{message}</div>}

            {/* selector de sesión siempre visible arriba */}
            <div className="panel-section">
              <div className="d-flex justify-content-between align-items-center">
                <label className="form-label m-0">Seleccionar Sesión Planificada</label>
                {selectedSesion && (
                  <button className="btn btn-sm btn-outline-secondary" onClick={() => setShowSessionPicker(v => !v)}>
                    {showSessionPicker ? 'Ocultar' : 'Cambiar sesión'}
                  </button>
                )}
              </div>
              {/* resumen de sesión seleccionada */}
              {selectedSesion && (
                <div className="text-muted mb-2">Actual: {labelForSesion(selectedSesion)}</div>
              )}
              {/* picker visible si no hay sesión o si se expandió */}
              {(!selectedSesion || showSessionPicker) && (
                <>
                  <InputNormalizado className="form-control mb-2" placeholder="Buscar por número o título" value={sessionQuery} onChange={(e: any) => setSessionQuery(e.target.value)} />
                  <div style={{ maxHeight: 240, overflow: 'auto' }}>
                    {filteredSesiones.map((s: any) => (
                      <div key={s.id} className="d-flex justify-content-between align-items-center p-2 border-bottom">
                        <div>{labelForSesion(s)}</div>
                        <button className="btn btn-sm btn-primary" onClick={() => { onSelectSesion(s); setShowSessionPicker(false); }}>Seleccionar</button>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>

            {selectedSesion && (
              <div>
                <div className="panel-section">
                  <h4>Sesión seleccionada</h4>
                  <p className="mb-3 text-muted">{labelForSesion(selectedSesion)}</p>
                  <h5 className="separator-label">Evidencia (Videos)</h5>
                  {sessionVideos.length === 0 && (
                    <div className="alert alert-secondary">No hay evidencia aún (opcional). Puedes subir videos. Los archivos grandes se procesan automáticamente y, si es necesario, se dividen en varias partes reproducibles.</div>
                  )}
                  {sessionVideos.length > 0 && (
                    <div className="mb-2">Videos subidos: {sessionVideos.length}. (Límite temporal suspendido)</div>
                  )}
                  {/*input original con límite: disabled={sessionVideos.length >= 3}*/}
                  <input type="file" accept="video/*" multiple className="form-control mb-2" onChange={onFilesChange} />
                  <div className="small text-muted mb-2">Seleccionados: {files.map(f => f.name).join(', ') || 'Ninguno'}</div>
                  <div className="d-flex flex-wrap gap-2 mb-3">
                    <button className="btn btn-secondary" onClick={() => { setSelectedSesion(null); setFiles([]); setShowSessionPicker(true); }}>Limpiar selección</button>
                    {/*botón original con límite: disabled={uploading || sessionVideos.length >= 3} y texto condicional*/}
                    <button className="btn btn-primary" disabled={uploading} onClick={uploadFiles}>{uploading ? 'Subiendo...' : 'Subir y Registrar Videos'}</button>
                  </div>
                  {uploading && (
                    <div className="mb-3">
                      <div className="small text-muted mb-1">Subiendo{uploadingFileName ? `: ${uploadingFileName}` : '...'}</div>
                      <div className="progress" style={{ height: 10 }}>
                        <div className="progress-bar" role="progressbar" style={{ width: `${uploadProgress}%` }} aria-valuenow={uploadProgress} aria-valuemin={0} aria-valuemax={100} />
                      </div>
                      <div className="small text-muted mt-1">{uploadProgress}%</div>
                    </div>
                  )}
                  <div style={{ maxHeight: 240, overflow: 'auto' }}>
                    {sessionVideos.map((v: any) => {
                      const playing = !!playingUrls[v.id]
                      return (
                        <div key={v.id} className="mb-2">
                          <div className="video-row">
                            <div className="fw-semibold" style={{maxWidth:'60%'}}>{v.titulo || v.storage_path}</div>
                            <div className="d-flex gap-2">
                              {!playing && <button className="btn btn-sm btn-outline-primary" onClick={() => getSignedUrlAndPlay(v)}>Reproducir</button>}
                              {playing && <button className="btn btn-sm btn-outline-secondary" onClick={() => stopPlaying(v)}>Cerrar</button>}
                              <button className="btn btn-sm btn-outline-danger" onClick={() => askDeleteVideo(v)}>Eliminar</button>
                            </div>
                          </div>
                          {playing && (
                            <div className="video-player mt-1 border rounded bg-light">
                              <video
                                style={{ display:'block', width:'100%', height:'auto', maxHeight:'80vh', objectFit:'contain' }}
                                controls
                                src={playingUrls[v.id]}
                                onLoadedMetadata={(e) => {
                                  const el = e.currentTarget
                                  setVideoProgress(p => ({ ...p, duration: el.duration || 0 }))
                                }}
                                onTimeUpdate={(e) => {
                                  const el = e.currentTarget
                                  setVideoProgress(p => ({ ...p, current: el.currentTime }))
                                }}
                                onEnded={() => {
                                  stopPlaying(v)
                                }}
                              />
                              {videoProgress.id === v.id && (
                                <div className="video-progress mt-2">
                                  <div className="d-flex justify-content-between small mb-1">
                                    <span>{Math.floor(videoProgress.current)}s</span>
                                    <span>{Math.floor(videoProgress.duration)}s</span>
                                  </div>
                                  <div className="video-progress-bar">
                                    <div
                                      className="video-progress-fill"
                                      style={{ width: videoProgress.duration ? `${(videoProgress.current / videoProgress.duration) * 100}%` : '0%' }}
                                    />
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>

                {/* Panel de Evaluación dentro del Panel de Control */}
                <div className="panel-section">
                  <div className="evaluation-header">Evaluación individual (Sesión {selectedSesion.numero_sesion})</div>
                  <p className="text-muted small mb-2">Videos cargados: {sessionVideos.length} (opcional). Evalúa a cada niño cuando desees.</p>
                  <label className="form-label">Niños de la intervención</label>
                  <InputNormalizado className="form-control mb-2" placeholder="Buscar niño por nombre" value={ninoQuery} onChange={(e: any) => setNinoQuery(e.target.value)} />
                  <div className="child-list mb-2" style={{ maxHeight: 260, overflow: 'auto' }}>
                    {ninos.filter((n: any) => (n.nombre || '').toLowerCase().includes(ninoQuery.toLowerCase())).map(n => {
                      const completo = evaluatedNinoIds.includes(n.id)
                      return (
                        <div key={n.id} className="child-row">
                          <div className="flex-grow-1">
                            {n.nombre}
                            {completo ? (
                              <span className="badge bg-success ms-2">Evaluación completa</span>
                            ) : (
                              <span className="badge bg-secondary ms-2">Pendiente</span>
                            )}
                          </div>
                          <div>
                            {completo ? (
                              <button className="btn btn-sm btn-outline-secondary me-2" onClick={() => onSelectNino(n)}>Ver/Editar</button>
                            ) : (
                              <button className="btn btn-sm btn-outline-primary me-2" onClick={() => onSelectNino(n)}>Evaluar</button>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* modal de evaluación */}
            {evalOpen && selectedNino && (
              <div className="modal-overlay" role="dialog" aria-modal="true">
                <div className="modal-card">
                  <div className="modal-header">
                    <div className="fw-semibold">Evaluar a {selectedNino?.nombre}</div>
                    <button className="btn btn-sm btn-light" onClick={() => { setEvalOpen(false); setSelectedNino(null); }}>Cerrar</button>
                  </div>
                  <div className="modal-body">
                    <div className="mb-2 text-muted small">{indicadores[0]?.resultado_esperado_general || 'Lista de cotejo'}</div>
                    {indicadores.map((ind: any) => (
                      <div key={ind.id} className="indicator-card">
                        <div className="d-flex justify-content-between align-items-center">
                          <div className="fw-medium" style={{maxWidth:'60%'}}>{ind.descripcion}</div>
                          <div className="indicator-actions d-flex gap-1">
                            <button className={`btn btn-sm ${answers[ind.id]?.logro ? 'btn-success' : 'btn-outline-success'}`} onClick={() => toggleAnswer(ind.id, true)}>Sí</button>
                            <button className={`btn btn-sm ${answers[ind.id] && !answers[ind.id].logro ? 'btn-danger' : 'btn-outline-danger'}`} onClick={() => toggleAnswer(ind.id, false)}>No</button>
                          </div>
                        </div>
                        <div className="mt-2">
                          <InputNormalizado multiline textareaRows={2} className="form-control" placeholder="Observación (opcional)" value={answers[ind.id]?.observacion || ''} onChange={(e: any) => setObservacion(ind.id, e.target.value)} />
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="modal-actions">
                    <button className="btn btn-secondary" onClick={() => { setEvalOpen(false); setSelectedNino(null); }}>Cancelar</button>
                    <button className="btn btn-primary" onClick={guardarEvaluacion}>Guardar Resultados de {selectedNino?.nombre || ''}</button>
                  </div>
                </div>
              </div>
            )}

            {/* modal de confirmación para eliminar video */}
            {videoToDelete && (
              <div className="modal-overlay" role="dialog" aria-modal="true">
                <div className="modal-card" style={{maxWidth: 520}}>
                  <div className="modal-header">
                    <div className="fw-semibold">Eliminar video</div>
                    <button className="btn btn-sm btn-light" onClick={cancelDeleteVideo}>Cerrar</button>
                  </div>
                  <div className="modal-body">
                    <p>¿Estás seguro de eliminar este video? Esta acción no se puede deshacer.</p>
                    <div className="small text-muted">{videoToDelete?.titulo || videoToDelete?.storage_path}</div>
                  </div>
                  <div className="modal-actions">
                    <button className="btn btn-secondary" onClick={cancelDeleteVideo}>Cancelar</button>
                    <button className="btn btn-danger" onClick={confirmDeleteVideo}>Eliminar</button>
                  </div>
                </div>
              </div>
            )}

            <div className="mt-4 d-flex gap-2">
              <NavigateButton to="/educador/sesiones" label="Ir a Sesiones Registradas" />
              {/* <a className="btn btn-outline-primary" href={withBase('/educador/videos/subir')}>Subir Evidencia (Video)</a> */}
            </div>
          </div>
        </div>
      </section>
    </Layout>
  )
}

//wrapper simple para usar navegación de react-router en lugar de recarga completa de página (evita pantalla en blanco "Verificando sesión...")
function NavigateButton({ to, label }: { to: string; label: string }) {
  const navigate = useNavigate();
  return <button type="button" className="btn btn-outline-primary" onClick={() => navigate(to)}>{label}</button>;
}
