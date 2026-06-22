import React, { useEffect, useMemo, useRef, useState } from 'react'
import Layout from '../../components/layout'
import ComboBox from '../../components/combo-box'
import InfoModal from '../../components/info-modal'
import { collapseStripLeading, trimAndCollapse } from '../../lib/normalize'
import InputNormalizado from '../../components/inputNormalizado'

type Indicador = {
  id: number;
  codigo: string;
  descripcion: string;
  resultado_esperado_general: string;
  sesion_aplicacion: number;
  area: string;
};

export default function IndicadoresPage() {
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<Indicador[]>([]);
  const [areas, setAreas] = useState<string[]>([]);
  const [resultados, setResultados] = useState<string[]>([]);

  //filtros
  const [q, setQ] = useState('');
  const [areaFilter, setAreaFilter] = useState('');
  const [sesionFilter, setSesionFilter] = useState<string>('');

  //form state (modal de crear/editar)
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Indicador | null>(null);
  const [codigo, setCodigo] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [resultado, setResultado] = useState('');
  const [sesionAplicacion, setSesionAplicacion] = useState<number>(1);
  const [area, setArea] = useState('');
  const [saving, setSaving] = useState(false);
  const codigoRef = useRef<HTMLInputElement | null>(null);
  //eliminar (debe declararse antes de efectos que lo referencian)
  const [deleteTarget, setDeleteTarget] = useState<Indicador | null>(null);
  const [deleting, setDeleting] = useState(false);

  //mensajes flash
  const [flash, setFlash] = useState<{ type: 'success' | 'danger'; message: string } | null>(null);
  const flashTimer = useRef<number | null>(null);
  const showFlash = (type: 'success' | 'danger', message: string, duration = 3000) => {
    setFlash({ type, message });
    if (flashTimer.current) window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setFlash(null), duration);
  };

  const sesionesOptions = useMemo(() => [1, 2, 3, 4, 5, 6, 7], []);

  const buildQuery = () => {
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q.trim());
    if (areaFilter) params.set('area', areaFilter);
    if (sesionFilter) params.set('sesion_aplicacion', sesionFilter);
    const qs = params.toString();
    return qs ? `?${qs}` : '';
  };

  const fetchList = async () => {
    try {
      setLoading(true);
      const r = await fetch(`/api/indicadores${buildQuery()}`, { credentials: 'include' });
      const j = await r.json();
      if (!r.ok || !j?.ok) throw new Error(j?.message || 'Error al cargar indicadores');
      setItems(Array.isArray(j.data) ? j.data : []);
    } catch (e) {
      console.error(e);
      showFlash('danger', e instanceof Error ? e.message : 'Error al cargar indicadores');
    } finally {
      setLoading(false);
    }
  };

  const fetchUnique = async () => {
    try {
      const r = await fetch('/api/indicadores/unique', { credentials: 'include' });
      if (!r.ok) return;
      const j = await r.json();
      if (j && j.ok) {
        setAreas(Array.isArray(j.areas) ? j.areas : []);
        setResultados(Array.isArray(j.resultados) ? j.resultados : []);
      }
    } catch (e) { console.error(e); }
  };

  useEffect(() => { fetchList(); fetchUnique(); }, []);

  //recargar al cambiar filtros (antirrebote en la busqueda)
  useEffect(() => {
    const t = window.setTimeout(() => { fetchList(); }, 300);
    return () => window.clearTimeout(t);
    //ignorar la regla eslint "react-hooks/exhaustive-deps"
  }, [q, areaFilter, sesionFilter]);

  //focus al abrir modal
  useEffect(() => { if (formOpen) requestAnimationFrame(() => codigoRef.current?.focus()); }, [formOpen]);

  //escape & scroll lock para modales
  useEffect(() => {
    if (formOpen || deleting) {
      const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setFormOpen(false); setDeleteTarget(null); } };
      document.body.style.overflow = 'hidden';
      window.addEventListener('keydown', onKey);
      return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
    }
  }, [formOpen, deleting]);

  //limpiar timers al desmontar
  useEffect(() => () => { if (flashTimer.current) window.clearTimeout(flashTimer.current); }, []);

  const resetForm = () => {
    setCodigo(''); setDescripcion(''); setResultado(''); setSesionAplicacion(1); setArea(''); setEditing(null);
  };

  

  const [infoOpen, setInfoOpen] = useState(false);

  const openCreate = () => { resetForm(); setFormOpen(true); };
  const openEdit = (ind: Indicador) => {
    setEditing(ind);
    setCodigo(ind.codigo || '');
    setDescripcion(ind.descripcion || '');
    setResultado(ind.resultado_esperado_general || '');
    setSesionAplicacion(ind.sesion_aplicacion || 1);
    setArea(ind.area || '');
    setFormOpen(true);
  };

  const handleSave = async () => {
    if (saving) return;
    if (!codigo.trim() || !descripcion.trim() || !resultado.trim() || !area.trim() || !sesionAplicacion) {
      showFlash('danger', 'Completa todos los campos obligatorios.');
      return;
    }
    setSaving(true);
    try {
      const payload = { codigo, descripcion, resultado_esperado_general: resultado, sesion_aplicacion: sesionAplicacion, area };
      let r: Response;
      if (editing) {
        r = await fetch(`/api/indicadores/${editing.id}`, { method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      } else {
        r = await fetch('/api/indicadores', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      }
      const j = await r.json();
      if (!r.ok || !j?.ok) throw new Error(j?.message || 'Error al guardar');
      setFormOpen(false);
      await fetchList();
      await fetchUnique();
      showFlash('success', editing ? 'Indicador actualizado.' : 'Indicador creado.');
      if (j.warning) showFlash('danger', j.warning);
    } catch (err: any) {
      showFlash('danger', err?.message || 'Error al guardar');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const r = await fetch(`/api/indicadores/${deleteTarget.id}`, { method: 'DELETE', credentials: 'include' });
      const j = await r.json();
      if (!r.ok || !j?.ok) throw new Error(j?.message || 'Error al eliminar');
      await fetchList();
      await fetchUnique();
      setDeleteTarget(null);
      showFlash('success', 'Indicador eliminado.');
    } catch (e: any) {
      showFlash('danger', e?.message || 'Error al eliminar');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Layout title="Catálogo de Indicadores" userType="educador">
      {/* mensajes flash */}
      {flash && (
        <div className="position-fixed top-0 end-0 p-3" style={{ zIndex: 1055 }}>
          <div className={`alert alert-${flash.type} alert-dismissible fade show shadow`} role="alert">
            {flash.message}
            <button type="button" className="btn-close" aria-label="Cerrar" onClick={() => setFlash(null)}></button>
          </div>
        </div>
      )}
      <section className="container-fluid">
        <div className="card mb-3">
          <div className="card-body">
            <h2 className="h5 mb-0">Catálogo de Indicadores</h2>
            <p className="text-muted mb-0">Define los indicadores que se usarán en las evaluaciones.</p>
          </div>
        </div>

        <div className="d-flex flex-column flex-lg-row align-items-stretch align-items-lg-center justify-content-between gap-2 mb-3 filters-row">
          <div className="d-flex gap-2 flex-1 filters-controls">
            <div className="input-group">
              <span className="input-group-text" id="buscar-indicador-label"><i className="fas fa-search"></i></span>
              <InputNormalizado
                id="buscar-indicador"
                type="search"
                className="form-control"
                placeholder="Buscar por código, descripción o resultado"
                aria-labelledby="buscar-indicador-label"
                value={q}
                onChange={(e: any) => setQ(e.target.value)}
              />
            </div>
            <select className="form-select" value={sesionFilter} onChange={(e) => setSesionFilter(e.target.value)}>
              <option value="">Todas las sesiones</option>
              {sesionesOptions.map(s => <option key={s} value={String(s)}>Sesión {s}</option>)}
            </select>
            <select className="form-select" value={areaFilter} onChange={(e) => setAreaFilter(e.target.value)}>
              <option value="">Todas las áreas</option>
              {areas.map(a => <option key={a} value={a}>{a}</option>)}
            </select>
            <button className="btn btn-outline-secondary" onClick={() => { setQ(''); setAreaFilter(''); setSesionFilter(''); }}>Limpiar</button>
          </div>
          <div>
            <button className="btn btn-primary" onClick={openCreate}><i className="fas fa-plus me-1"></i>Crear indicador</button>
          </div>
        </div>

        <div className="card">
          <div className="card-body p-0">
            <div className="table-responsive">
              <table className="table table-striped table-hover mb-0 align-middle indicadores-table">
                <thead className="table-light">
                  <tr>
                    <th>Código</th>
                    <th>Sesión</th>
                    <th>Área</th>
                    <th className="d-none d-md-table-cell">Resultado Esperado</th>
                    <th className="d-none d-lg-table-cell">Descripción</th>
                    <th className="text-end">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {loading && <tr><td colSpan={6} className="text-center py-4 text-muted"><i className="fas fa-spinner fa-spin me-2"></i>Cargando...</td></tr>}
                  {!loading && items.length === 0 && (
                    (!q.trim() && !areaFilter && !sesionFilter) ? (
                      <tr>
                        <td colSpan={6} className="text-center py-5">
                          <div className="mx-auto" style={{ maxWidth: 720 }}>
                            <div className="mb-3 display-6 text-primary"><i className="fas fa-book-open"></i></div>
                            <h3 className="h5">Aún no hay indicadores cargados</h3>
                            <p className="text-muted">Este es el catálogo pedagógico donde debes definir los criterios de evaluación (Resultados Esperados e Indicadores de Logro). Carga estos indicadores antes de intentar registrar una evaluación o planificar sesiones.</p>
                            <div className="d-flex justify-content-center gap-2 mt-3">
                              <button className="btn btn-primary" onClick={() => { setFormOpen(true); setEditing(null); setCodigo(''); setDescripcion(''); }}>Crear primer indicador</button>
                              <a className="btn btn-outline-secondary" href="/educador/sesiones-registradas">Ir a Sesiones Registradas</a>
                            </div>
                            <div className="mt-3 text-muted small">Sugerencia: define el Área y el Resultado Esperado para mantener consistencia en las evaluaciones.</div>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      <tr><td colSpan={6} className="text-center py-4 text-muted">No hay indicadores que coincidan</td></tr>
                    )
                  )}
                  {!loading && items.map(it => (
                    <React.Fragment key={it.id}>
                    <tr>
                      <td>
                        <div className="d-flex flex-column">
                          <span className="fw-semibold">{it.codigo}</span>
                          <small className="text-muted d-none d-md-block text-truncate" style={{maxWidth: 280}}>{it.descripcion}</small>
                        </div>
                      </td>
                      <td> {it.sesion_aplicacion} </td>
                      <td> {it.area} </td>
                      <td className="d-none d-md-table-cell" style={{ maxWidth: 320 }}>{it.resultado_esperado_general}</td>
                      <td className="d-none d-lg-table-cell" style={{ maxWidth: 420 }}>{it.descripcion}</td>
                      <td className="text-end">
                        <div className="btn-group" role="group" aria-label={`Acciones para ${it.codigo}`}>
                          <button className="btn btn-sm btn-outline-secondary" onClick={() => openEdit(it)} title="Editar"><i className="fas fa-pen"></i></button>
                          <button className="btn btn-sm btn-outline-danger" onClick={() => setDeleteTarget(it)} title="Eliminar"><i className="fas fa-trash"></i></button>
                        </div>
                      </td>
                    </tr>
                    {/* fila extra para móvil con resultado y descripción visible */}
                    <tr className="d-lg-none">
                      <td colSpan={6} className="py-2">
                        <details className="indicator-details">
                          <summary>Ver detalle</summary>
                          <div className="mt-2 small text-muted">
                            <div><strong>Resultado esperado</strong> {it.resultado_esperado_general}</div>
                            <div className="mt-1"><strong>Descripción</strong> {it.descripcion}</div>
                          </div>
                        </details>
                      </td>
                    </tr>
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* modal de form */}
        {formOpen && (
          <>
            <div className="modal fade show" style={{ display: 'block' }} role="dialog" aria-modal="true" aria-labelledby="indicadorModalLabel">
              <div className="modal-dialog modal-lg modal-dialog-centered">
                <div className="modal-content">
                  <div className="modal-header d-flex align-items-center">
                    <h5 className="modal-title d-flex align-items-center" id="indicadorModalLabel"><i className="fas fa-clipboard-check me-2 text-primary"></i>{editing ? 'Editar indicador' : 'Crear indicador'}</h5>
                    <button type="button" className="btn btn-link p-0 ms-2 text-secondary" aria-label="Ayuda" onClick={() => setInfoOpen(true)} style={{ fontSize: '1.05rem' }}>
                      <i className="fas fa-question-circle" aria-hidden="true" />
                    </button>
                    <button type="button" className="btn-close ms-auto" aria-label="Cerrar" onClick={() => setFormOpen(false)}></button>
                  </div>
                  <div className="modal-body">
                    <div className="mb-3">
                      <label className="form-label" htmlFor="codigoInput">Código<span className="text-danger"> *</span></label>
                      <InputNormalizado id="codigoInput" ref={codigoRef as any} className="form-control" value={codigo} onChange={(e: any) => setCodigo(e.target.value)} required aria-required />
                    </div>
                    <div className="mb-3">
                      <label className="form-label" htmlFor="sesionSelect">Sesión (1-7)<span className="text-danger"> *</span></label>
                      <select id="sesionSelect" className="form-select" value={String(sesionAplicacion)} onChange={(e) => setSesionAplicacion(Number(e.target.value))} required aria-required>
                        {sesionesOptions.map(s => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </div>
                    <div className="mb-3">
                      <label className="form-label" htmlFor="areaCombo">Área<span className="text-danger"> *</span></label>
                      <ComboBox value={area} onChange={(v) => setArea(collapseStripLeading(v))} options={areas} placeholder="Área" creatable saveUrl={'/api/lookup'} saveNamespace={'indicadores_area'} autoselectImmediate={true} />
                      <div className="form-text text-muted">Se selecciona automáticamente si coincide exactamente.</div>
                    </div>
                    <div className="mb-3">
                      <label className="form-label" htmlFor="resultadoCombo">Resultado Esperado General<span className="text-danger"> *</span></label>
                      <ComboBox value={resultado} onChange={(v) => setResultado(collapseStripLeading(v))} options={resultados} placeholder="Resultado esperado general" creatable saveUrl={'/api/lookup'} saveNamespace={'indicadores_resultados'} autoselectImmediate={true} />
                      <div className="form-text text-muted">Se selecciona automáticamente si coincide exactamente.</div>
                    </div>
                    <div className="mb-0">
                      <label className="form-label" htmlFor="descText">Descripción (Indicador)<span className="text-danger"> *</span></label>
                      <InputNormalizado multiline textareaRows={4} id="descText" className="form-control" value={descripcion} onChange={(e: any) => setDescripcion(e.target.value)} required aria-required />
                    </div>
                  </div>
                  <div className="modal-footer">
                    <button className="btn btn-outline-secondary" onClick={() => setFormOpen(false)} disabled={saving}>Cancelar</button>
                    <button className="btn btn-primary" onClick={handleSave} disabled={saving} aria-busy={saving}>
                      {saving ? (
                        <>
                          <span className="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>
                          {editing ? 'Actualizando...' : 'Creando...'}
                        </>
                      ) : (
                        <>{editing ? 'Actualizar' : 'Crear'}</>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>
              {/* backdrop */}
              <div className="modal-backdrop fade show" onClick={() => setFormOpen(false)}></div>
          
              {/* modal informativo */}
              <InfoModal open={infoOpen} title="¿Qué es el Catálogo de Indicadores? (Paso 1)" onClose={() => setInfoOpen(false)}>
                <p>Esta es la <strong>configuración pedagógica</strong> del sistema. Aquí debes ingresar los criterios de evaluación que se usarán en las listas de cotejo.</p>
                <ul>
                  <li><strong>Importante:</strong> carga los indicadores antes de registrar evaluaciones.</li>
                  <li><strong>Número de Sesión:</strong> asigna el número (1-7) al que pertenece este criterio.</li>
                  <li><strong>Resultado Esperado y Área:</strong> usa el selector de búsqueda. Si ya existe, selecciónalo para mantener consistencia; si no, puedes crear uno nuevo.</li>
                </ul>
              </InfoModal>
          </>
        )}

        {/* modal de confirmar eliminación */}
        {deleteTarget && (
          <>
            <div className="modal fade show" style={{ display: 'block' }} role="dialog" aria-modal="true" aria-labelledby="deleteModalLabel">
              <div className="modal-dialog modal-sm modal-dialog-centered">
                <div className="modal-content">
                  <div className="modal-header">
                    <h5 className="modal-title" id="deleteModalLabel">Confirmar eliminación</h5>
                    <button type="button" className="btn-close" aria-label="Cerrar" onClick={() => setDeleteTarget(null)}></button>
                  </div>
                  <div className="modal-body">
                    <p className="mb-2">¿Seguro que deseas eliminar el indicador:</p>
                    <p className="fw-semibold mb-3">{deleteTarget.codigo}</p>
                    <div className="alert alert-warning mb-0"><i className="fas fa-exclamation-triangle me-2"></i>Esta acción es permanente.</div>
                  </div>
                  <div className="modal-footer">
                    <button className="btn btn-outline-secondary" onClick={() => setDeleteTarget(null)} disabled={deleting}>Cancelar</button>
                    <button className="btn btn-danger" onClick={confirmDelete} disabled={deleting} aria-busy={deleting}>
                      {deleting ? <span className="spinner-border spinner-border-sm" /> : <i className="fas fa-trash me-1" />}Eliminar
                    </button>
                  </div>
                </div>
              </div>
            </div>
            <div className="modal-backdrop fade show" onClick={() => setDeleteTarget(null)}></div>
          </>
        )}
      </section>
    </Layout>
  )
}
