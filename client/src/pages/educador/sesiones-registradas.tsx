import React, { useEffect, useMemo, useRef, useState } from 'react';
import Layout from '../../components/layout';
import ComboBox from '../../components/combo-box';
import InfoModal from '../../components/info-modal';
import { collapseStripLeading, trimAndCollapse } from '../../lib/normalize';
import InputNormalizado from '../../components/inputNormalizado';

type Sesion = {
  id: number;
  fecha: string | null;
  descripcion: string;
  numero_sesion: number;
  objetivo_general: string | null;
  comentarios: string | null;
  creado_el?: string | null;
  creado_por?: string | null;
};

function formatDate(d: any) {
  if (!d) return '';
  try { const dt = new Date(d); if (!isNaN(dt.getTime())) return dt.toLocaleDateString(); } catch {}
  return String(d);
}

export default function SesionesRegistradas() {
  //listado
  const [items, setItems] = useState<Sesion[]>([]);
  const [loading, setLoading] = useState(false);
  const [objectives, setObjectives] = useState<string[]>([]);
  //filtros
  const [q, setQ] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [numeroFilter, setNumeroFilter] = useState('');
  const [educadores, setEducadores] = useState<{ id: string; nombre: string }[]>([]);
  const [educadorFilter, setEducadorFilter] = useState('');
  const [isAdmin, setIsAdmin] = useState(false);

  //modal formulario
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Sesion | null>(null);
  const [fecha, setFecha] = useState<string>('');
  const [descripcion, setDescripcion] = useState('');
  const [numeroSesion, setNumeroSesion] = useState<number>(1);
  const [objetivoGeneral, setObjetivoGeneral] = useState<string>('');
  const [comentarios, setComentarios] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Sesion | null>(null);
  const [deleting, setDeleting] = useState(false);
  const descripcionRef = useRef<HTMLInputElement | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);

  //mensajes flash
  const [flash, setFlash] = useState<{ type: 'success' | 'danger'; message: string } | null>(null);
  const flashTimer = useRef<number | null>(null);
  const showFlash = (type: 'success' | 'danger', message: string, ms = 3000) => {
    setFlash({ type, message });
    if (flashTimer.current) window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setFlash(null), ms);
  };

  const numeroOptions = useMemo(() => [1,2,3,4,5,6,7], []);

  const buildQuery = () => {
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q.trim());
    if (fromDate) params.set('from', fromDate);
    if (toDate) params.set('to', toDate);
    if (numeroFilter) params.set('numero_sesion', numeroFilter);
    if (educadorFilter && isAdmin) params.set('educador', educadorFilter);
    const qs = params.toString();
    return qs ? `?${qs}` : '';
  };

  const fetchList = async () => {
    try {
      setLoading(true);
      const r = await fetch(`/api/sesiones${buildQuery()}`, { credentials: 'include' });
      const j = await r.json();
      if (!r.ok || !j?.ok) throw new Error(j?.message || 'Error al cargar sesiones');
      setItems(Array.isArray(j.data) ? j.data : []);
    } catch (e: any) {
      console.error(e);
      showFlash('danger', e?.message || 'Error al cargar sesiones');
    } finally { setLoading(false); }
  };

  const fetchObjectives = async () => {
    try {
      //preferir lookup store para objetivos; si no, usar /api/sesiones/unique
      const r = await fetch('/api/lookup?ns=sesiones_objetivo_general', { credentials: 'include' });
      const j = await r.json().catch(() => null);
      if (j && Array.isArray(j.values || j.values)) {
        const arr = Array.isArray(j.values) ? j.values : [];
        setObjectives(arr.filter(Boolean).map(String));
        return;
      }
      //si no, usar fuente alternativa
      const r2 = await fetch('/api/sesiones/unique', { credentials: 'include' });
      const j2 = await r2.json().catch(() => null);
      if (j2 && (Array.isArray(j2) || Array.isArray(j2.values))) {
        const arr = Array.isArray(j2) ? j2 : j2.values;
        setObjectives(arr.filter(Boolean).map(String));
      }
    } catch (e) { /* ignorar */ }
  };

  const fetchEducadores = async () => {
    try {
      const r = await fetch('/api/sesiones/educadores', { credentials: 'include' });
      const j = await r.json().catch(() => null);
      if (!j) return;
      setIsAdmin((j.currentRole || '') === 'administrador' || (j.currentRole || '') === 'admin');
      if (Array.isArray(j.educators)) setEducadores(j.educators);
    } catch (e) { /* ignorar */ }
  };

  useEffect(() => { fetchList(); fetchObjectives(); fetchEducadores(); }, []);
  //abrir modal automaticamente si viene ?new=1
  useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      if (sp.get('new') === '1') openCreate();
    } catch {}
  }, []);
  useEffect(() => { const t = window.setTimeout(fetchList, 300); return () => window.clearTimeout(t); }, [q, fromDate, toDate, numeroFilter, educadorFilter]);

  //efectos para modal (focus y escape + scroll lock)
  useEffect(() => {
    if (formOpen || deleting) {
      const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setFormOpen(false); setDeleteTarget(null); } };
      document.body.style.overflow = 'hidden';
      window.addEventListener('keydown', onKey);
      if (formOpen) requestAnimationFrame(() => descripcionRef.current?.focus());
      return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
    }
  }, [formOpen, deleting]);

  //limpiar flash timer
  useEffect(() => () => { if (flashTimer.current) window.clearTimeout(flashTimer.current); }, []);

  const resetForm = () => {
    setEditing(null); setFecha(new Date().toISOString().substring(0,10)); setDescripcion(''); setNumeroSesion(1); setObjetivoGeneral(''); setComentarios('');
  };
  const openCreate = () => { resetForm(); setFormOpen(true); };
  const openEdit = (s: Sesion) => {
    setEditing(s);
    setFecha((s.fecha || s.creado_el || '').substring(0,10) || new Date().toISOString().substring(0,10));
    setDescripcion(s.descripcion || '');
    setNumeroSesion(s.numero_sesion || 1);
    setObjetivoGeneral(s.objetivo_general || '');
    setComentarios(s.comentarios || '');
    setFormOpen(true);
  };

  const handleSave = async () => {
    if (saving) return;
    if (!descripcion.trim()) { showFlash('danger', 'La descripción es obligatoria.'); return; }
    if (numeroSesion < 1 || numeroSesion > 7) { showFlash('danger', 'Número de sesión 1-7.'); return; }
    setSaving(true);
    try {
      const payload: any = { descripcion: descripcion.trim(), numero_sesion: numeroSesion };
      if (fecha) payload.fecha = fecha;
      if (objetivoGeneral.trim()) payload.objetivo_general = objetivoGeneral.trim();
      if (comentarios.trim()) payload.comentarios = comentarios.trim();
      let r: Response;
      if (editing) r = await fetch(`/api/sesiones/${editing.id}`, { method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      else r = await fetch('/api/sesiones', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const j = await r.json();
      if (!r.ok || !j?.ok) throw new Error(j?.message || 'Error al guardar sesión');
      //añade el objetivo recien usado a las opciones locales si no existe aun
      const og = objetivoGeneral.trim();
      if (og) setObjectives(prev => (prev.includes(og) ? prev.slice() : [...prev, og].sort((a,b) => a.localeCompare(b))));
      setFormOpen(false);
      await fetchList();
      await fetchObjectives();
      showFlash('success', editing ? 'Sesión actualizada.' : 'Sesión creada.');
    } catch (e: any) { showFlash('danger', e?.message || 'Error al guardar'); } finally { setSaving(false); }
  };

  const confirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const r = await fetch(`/api/sesiones/${deleteTarget.id}`, { method: 'DELETE', credentials: 'include' });
      const j = await r.json();
      if (!r.ok || !j?.ok) throw new Error(j?.message || 'Error al eliminar');
      setDeleteTarget(null); await fetchList(); showFlash('success', 'Sesión eliminada.');
    } catch (e: any) { showFlash('danger', e?.message || 'Error al eliminar'); } finally { setDeleting(false); }
  };

  return (
    <Layout title="Sesiones Registradas" userType="educador">
      {/*mensajes flash*/}
      {flash && (
        <div className="position-fixed top-0 end-0 p-3" style={{ zIndex: 2000 }}>
          <div className={`alert alert-${flash.type} alert-dismissible fade show shadow`}>
            {flash.message}
            <button type="button" className="btn-close" onClick={() => setFlash(null)}></button>
          </div>
        </div>
      )}
      <section className="container-fluid">
        <div className="card mb-3">
          <div className="card-body d-flex justify-content-between align-items-center flex-wrap gap-2">
            <div>
              <h2 className="h5 mb-0">Sesiones Registradas</h2>
              <p className="text-muted mb-0">Planificación pedagógica (todas tus sesiones).</p>
            </div>
            <button type="button" className="btn btn-primary" onClick={openCreate}>
              <i className="fas fa-plus me-1"></i>Registrar Nueva Sesión
            </button>
          </div>
        </div>

        {/*filtros*/}
        <div className="card mb-4">
          <div className="card-body">
            <div className="row g-3 align-items-end">
              <div className="col-md-3">
                <label className="form-label">Buscar por título/descripcion</label>
                <div className="input-group">
                  <span className="input-group-text"><i className="fas fa-search"></i></span>
                  <InputNormalizado type="search" className="form-control" value={q} onChange={(e: any) => setQ(e.target.value)} placeholder="Ej: Dinámica de Paletas" />
                </div>
              </div>
              <div className="col-md-2">
                <label className="form-label">Fecha Desde</label>
                <input type="date" className="form-control" value={fromDate} onChange={e => setFromDate(e.target.value)} />
              </div>
              <div className="col-md-2">
                <label className="form-label">Fecha Hasta</label>
                <input type="date" className="form-control" value={toDate} onChange={e => setToDate(e.target.value)} />
              </div>
              <div className="col-md-2">
                <label className="form-label">Número de Sesión</label>
                <select className="form-select" value={numeroFilter} onChange={e => setNumeroFilter(e.target.value)}>
                  <option value="">Todas</option>
                  {numeroOptions.map(n => <option key={n} value={n}>{n}</option>)}
                </select>
              </div>
              {isAdmin && (
                <div className="col-md-3">
                  <label className="form-label">Filtrar por Educador</label>
                  <select className="form-select" value={educadorFilter} onChange={e => setEducadorFilter(e.target.value)}>
                    <option value="">Todos</option>
                    {educadores.map(ed => <option key={ed.id} value={ed.id}>{ed.nombre}</option>)}
                  </select>
                </div>
              )}
              <div className="col-12 d-flex gap-2">
                <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => { setQ(''); setFromDate(''); setToDate(''); setNumeroFilter(''); setEducadorFilter(''); }}>Limpiar Filtros</button>
                <small className="text-muted ms-auto">{items.length} sesión(es)</small>
              </div>
            </div>
          </div>
        </div>

        {/*tabla*/}
        <div className="table-responsive">
          <table className="table table-striped table-hover align-middle">
            <thead className="table-light">
              <tr>
                <th style={{ width: 120 }}>Fecha</th>
                <th style={{ width: 110 }}>N° Sesión</th>
                <th style={{ width: 280 }}>Descripción / Título</th>
                <th style={{ width: 200 }}>Objetivo General</th>
                <th style={{ width: 220 }}>Comentarios</th>
                <th style={{ width: 130 }} className="text-center">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr><td colSpan={6} className="text-center py-4"><div className="spinner-border text-primary"><span className="visually-hidden">Cargando...</span></div></td></tr>
              )}
              {!loading && items.length === 0 && (
                (!q.trim() && !fromDate && !toDate && !numeroFilter && !educadorFilter) ? (
                  <tr>
                    <td colSpan={6} className="text-center py-5">
                      <div className="mx-auto" style={{ maxWidth: 760 }}>
                        <div className="mb-3 display-6 text-primary"><i className="fas fa-calendar-plus"></i></div>
                        <h3 className="h5">Aún no hay sesiones planificadas</h3>
                        <p className="text-muted">Para comenzar, primero crea los indicadores pedagógicos en el <strong>Catálogo de Indicadores</strong>. Una vez definidos los criterios, regresa aquí y haz clic en <strong>Registrar Nueva Sesión</strong> para agendar la actividad.</p>
                        <div className="d-flex justify-content-center gap-2 mt-3">
                          <a className="btn btn-outline-primary" href="/educador/indicadores">Ir a Catálogo de Indicadores</a>
                          <button className="btn btn-success" onClick={() => openCreate()}>Registrar Nueva Sesión</button>
                        </div>
                        <div className="mt-3 text-muted small">Consejo: asigna un número de sesión (1-7) para que las listas de cotejo se asocien automáticamente.</div>
                      </div>
                    </td>
                  </tr>
                ) : (
                  <tr><td colSpan={6} className="text-center py-4 text-muted">No hay sesiones que coincidan</td></tr>
                )
              )}
              {!loading && items.map(s => (
                <tr key={s.id}>
                  <td>{formatDate(s.fecha || s.creado_el)}</td>
                  <td>{s.numero_sesion}</td>
                  <td>
                    <div className="text-truncate" style={{ maxWidth: 280 }} title={s.descripcion}>
                      {s.descripcion}
                    </div>
                  </td>
                  <td>{s.objetivo_general || <span className="text-muted">—</span>}</td>
                  <td>{s.comentarios ? s.comentarios.substring(0,60) + (s.comentarios.length>60?'…':'') : <span className="text-muted">—</span>}</td>
                  <td className="text-center">
                    <div className="btn-group" role="group">
                      <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => openEdit(s)} title="Editar"><i className="fas fa-pen"></i></button>
                      <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => setDeleteTarget(s)} title="Eliminar"><i className="fas fa-trash"></i></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/*modal de crear/editar*/}
      {formOpen && (
        <div className="modal d-block" tabIndex={-1} role="dialog" style={{ background: 'rgba(0,0,0,0.35)' }}>
          <div className="modal-dialog modal-lg modal-dialog-scrollable" role="document">
            <div className="modal-content">
              <div className="modal-header">
                <h5 className="modal-title d-flex align-items-center">
                  {editing ? (
                    <i className="fas fa-pen-to-square me-2" style={{ color: '#0D6EFD' }} aria-hidden="true"></i>
                  ) : (
                    <i className="fas fa-calendar-plus me-2" style={{ color: '#0D6EFD' }} aria-hidden="true"></i>
                  )}
                  {editing ? 'Editar Sesión' : 'Registrar Nueva Sesión'}
                </h5>
                <button type="button" className="btn btn-link p-0 ms-2 text-secondary" aria-label="Ayuda" onClick={() => setInfoOpen(true)} style={{ fontSize: '1.05rem' }}>
                  <i className="fas fa-question-circle" aria-hidden="true" />
                </button>
                <button type="button" className="btn-close ms-auto" onClick={() => setFormOpen(false)}></button>
              </div>
              <div className="modal-body">
                {/* campos en columna, uno debajo del otro */}
                <div className="mb-3">
                  <label className="form-label">Descripción / Título <span className="text-danger">*</span></label>
                  <InputNormalizado ref={descripcionRef as any} type="text" className="form-control" value={descripcion} onChange={(e: any) => setDescripcion(e.target.value)} placeholder="Ej: Dinámica de Paletas" />
                </div>
                <div className="mb-3">
                  <label className="form-label">Fecha de Aplicación <span className="text-danger">*</span></label>
                  <input type="date" className="form-control" value={fecha} onChange={e => setFecha(e.target.value)} />
                </div>
                <div className="mb-3">
                  <label className="form-label">Número de Sesión (1-7) <span className="text-danger">*</span></label>
                  <select className="form-select" value={numeroSesion} onChange={e => setNumeroSesion(Number(e.target.value))}>
                    {numeroOptions.map(n => <option key={n} value={n}>{n}</option>)}
                  </select>
                </div>
                <div className="mb-3">
                  <label className="form-label">Objetivo General (opcional)</label>
                  <ComboBox value={objetivoGeneral} onChange={v => setObjetivoGeneral(v)} options={objectives} placeholder="Busca o crea un objetivo" creatable saveUrl={'/api/lookup'} saveNamespace={'sesiones_objetivo_general'} autoselectImmediate={true} />
                  <div className="form-text text-muted">Se selecciona automáticamente si coincide exactamente (no distingue mayúsculas).</div>
                </div>
                <div className="mb-3">
                  <label className="form-label">Comentarios (opcional)</label>
                  <InputNormalizado multiline textareaRows={3} className="form-control" value={comentarios} onChange={(e: any) => setComentarios(e.target.value)} placeholder="Notas logísticas, materiales, etc." />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-outline-secondary" disabled={saving} onClick={() => setFormOpen(false)}>Cancelar</button>
                <button type="button" className="btn btn-primary" disabled={saving} onClick={handleSave}>
                  {saving && <span className="spinner-border spinner-border-sm me-2" role="status"></span>}
                  {editing ? 'Guardar Cambios' : 'Crear Sesión'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/*info modal de planificación*/}
      <InfoModal open={infoOpen} title="¿Qué es la Planificación de Sesión? (Paso 2)" onClose={() => setInfoOpen(false)}>
        <p>Esta vista se usa para <strong>agendar la actividad grupal</strong> (el evento de grabación). No se asignan niños aquí.</p>
        <ul>
          <li><strong>Título:</strong> ingresa el nombre de la actividad (ej. "Juego Basta").</li>
          <li><strong>Número de Sesión:</strong> selecciona 1-7; esto determina qué Lista de Cotejo se cargará al evaluar.</li>
          <li><strong>Objetivo General:</strong> opcional, pero recomendable para consistencia; usa el selector de búsqueda.</li>
        </ul>
      </InfoModal>

      {/* modal eliminar */}
      {deleteTarget && (
        <div className="modal d-block" tabIndex={-1} role="dialog" style={{ background: 'rgba(0,0,0,0.35)' }}>
          <div className="modal-dialog" role="document">
            <div className="modal-content">
              <div className="modal-header">
                <h5 className="modal-title">Eliminar Sesión</h5>
                <button type="button" className="btn-close" onClick={() => setDeleteTarget(null)}></button>
              </div>
              <div className="modal-body">
                <p>¿Seguro que deseas eliminar la sesión "{deleteTarget.descripcion}"? Esta acción no se puede deshacer.</p>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-outline-secondary" disabled={deleting} onClick={() => setDeleteTarget(null)}>Cancelar</button>
                <button type="button" className="btn btn-danger" disabled={deleting} onClick={confirmDelete}>
                  {deleting && <span className="spinner-border spinner-border-sm me-2" role="status"></span>}
                  Eliminar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </Layout>
  );
}
