import React, { useEffect, useMemo, useState, useRef } from 'react'
import Layout from '../../components/layout'
import InputNormalizado from '../../components/inputNormalizado'
import InfoModal from '../../components/info-modal'

type Nino = {
  id: string;
  nombre: string;
  fecha_nacimiento?: string;
  rut_apoderado?: string;
  curso?: string;
  genero?: 'Niño' | 'Niña' | 'Otro';
};

//cursos alineados con validación del backend
const CURSOS = [
  '1° Básico',
  '2° Básico',
  '3° Básico',
  '4° Básico',
  '5° Básico',
  '6° Básico',
  '7° Básico',
  '8° Básico',
];

const GENDER: Array<Nino['genero']> = ['Niño', 'Niña', 'Otro'];

//formatear rut chileno a xx.xxx.xxx-dv
function formatRut(raw?: string | null): string {
  if (!raw) return '—';
  const s = String(raw).replace(/[^0-9kK]/g, '').toUpperCase();
  if (!s) return '—';
  if (s.length <= 1) return s; //mínimo
  const dv = s.slice(-1);
  let body = s.slice(0, -1);
  let out = '';
  let count = 0;
  for (let i = body.length - 1; i >= 0; i--) {
    out = body[i] + out;
    count++;
    if (count === 3 && i !== 0) {
      out = '.' + out;
      count = 0;
    }
  }
  return `${out}-${dv}`;
}

//formato para input (sin puntos, solo guion antes del dv)
function formatRutForInput(raw?: string | null): string {
  if (!raw) return '';
  const s = String(raw).replace(/[^0-9kK]/g, '').toUpperCase();
  if (!s) return '';
  if (s.length === 1) return s;
  const dv = s.slice(-1);
  const body = s.slice(0, -1).replace(/^0+/, ''); //quitar ceros delanteros no intencionales
  if (!body) return `${dv}`;
  return `${body}-${dv}`;
}

export default function NinosPage() {
  const [loading, setLoading] = useState(true);
  const [ninos, setNinos] = useState<Nino[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [cursoFilter, setCursoFilter] = useState<string>('');
  const [educators, setEducators] = useState<{ id: string; nombre: string }[]>([]);
  const [educatorFilter, setEducatorFilter] = useState<string>('');
  const [isAdmin, setIsAdmin] = useState(false);

  //estado formulario
  const [editing, setEditing] = useState<Nino | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<{ nombre: string; fecha_nacimiento: string; rut_apoderado: string; curso: string; genero: Nino['genero'] | '' }>({ nombre: '', fecha_nacimiento: '', rut_apoderado: '', curso: '', genero: '' });
  const nombreRef = useRef<HTMLInputElement | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const flashTimer = useRef<number | null>(null);
  const [flash, setFlash] = useState<{ type: 'success' | 'danger'; message: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Nino | null>(null);
  const [deleting, setDeleting] = useState(false);

  const showFlash = (type: 'success' | 'danger', message: string, duration = 3000) => {
    setFlash({ type, message });
    if (flashTimer.current) window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setFlash(null), duration);
  };

  //topes fecha (edad 5-14)
  const fmtYMD = (d: Date) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };
  const today = new Date();
  const maxDobDate = new Date(today.getFullYear() - 5, today.getMonth(), today.getDate()); //no más joven que 5
  const minDobDateTmp = new Date(today.getFullYear() - 15, today.getMonth(), today.getDate()); //>15 no permitido
  const minDobDate = new Date(minDobDateTmp); minDobDate.setDate(minDobDate.getDate() + 1); //estrictamente mayor que hoy-15y -> edad <= 14

  const load = async (opts?: { curso?: string }) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (opts?.curso) params.set('curso', opts.curso);
      if (educatorFilter) params.set('creador', educatorFilter);
      const qs = params.toString();
      const resp = await fetch(`/api/ninos${qs ? `?${qs}` : ''}`, { credentials: 'include' });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json?.message || 'Error cargando niños');
      setNinos(Array.isArray(json?.data) ? json.data : []);
      setError(null);
    } catch (e: any) {
      setError(e?.message || String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); fetchEducadores(); }, []);

  //recargar lista al cambiar curso o educador
  useEffect(() => {
    load({ curso: cursoFilter || undefined });
    //eslint-disable-next-line react-hooks/exhaustive-deps evitar advertencia por deps intencionales
  }, [cursoFilter, educatorFilter]);

  const fetchEducadores = async () => {
    try {
      const r = await fetch('/api/sesiones/educadores', { credentials: 'include' });
      const j = await r.json().catch(() => null);
      if (!j) return;
      setIsAdmin((j.currentRole || '') === 'administrador' || (j.currentRole || '') === 'admin');
      if (Array.isArray(j.educators)) setEducators(j.educators);
    } catch (e) {
      //ignorar
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return ninos;
    return ninos.filter(n =>
      (n.nombre || '').toLowerCase().includes(q) ||
      (n.rut_apoderado || '').toLowerCase().includes(q)
    );
  }, [ninos, search]);

  const openNew = () => {
    setEditing(null);
    setForm({ nombre: '', fecha_nacimiento: '', rut_apoderado: '', curso: '', genero: '' });
    setFormOpen(true);
  };

  const openEdit = (n: Nino) => {
    setEditing(n);
    setForm({ nombre: n.nombre || '', fecha_nacimiento: n.fecha_nacimiento ? n.fecha_nacimiento.split('T')[0] : '', rut_apoderado: formatRutForInput(n.rut_apoderado || ''), curso: n.curso || '', genero: n.genero || '' });
    setFormOpen(true);
  };

  //enfocar nombre al abrir modal formulario
  useEffect(() => { if (formOpen) requestAnimationFrame(() => nombreRef.current?.focus()); }, [formOpen]);

  //escape y bloqueo de scroll para modales abiertos
  useEffect(() => {
    if (formOpen || deleteTarget) {
      const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setFormOpen(false); setDeleteTarget(null); } };
      document.body.style.overflow = 'hidden';
      window.addEventListener('keydown', onKey);
      return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
    }
  }, [formOpen, deleteTarget]);

  //limpiar timer al desmontar
  useEffect(() => {
    return () => {
      if (flashTimer.current) window.clearTimeout(flashTimer.current);
    };
  }, []);

  const save = async () => {
    if (submitting) return; //evitar dobles clics
    setSubmitting(true);
    //validación básica
    const isCreate = !editing;
    if (!form.nombre.trim()) { setError('El nombre es obligatorio'); setSubmitting(false); return; }
  if (!form.fecha_nacimiento) { setError('La fecha de nacimiento es obligatoria'); setSubmitting(false); return; }
    if (form.fecha_nacimiento) {
      const today = new Date();
      const dob = new Date(form.fecha_nacimiento + 'T00:00:00');
      if (dob > today) { setError('La fecha de nacimiento no puede ser futura'); setSubmitting(false); return; }
      //calcular edad
      let age = today.getFullYear() - dob.getFullYear();
      const m = today.getMonth() - dob.getMonth();
      if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) age--;
      if (age < 5 || age > 14) { setError('La edad debe estar entre 5 y 14 años para el rango escolar'); setSubmitting(false); return; }
      //validación directa por topes
      if (dob < minDobDate || dob > maxDobDate) {
        setError(`La fecha debe estar entre ${fmtYMD(minDobDate)} y ${fmtYMD(maxDobDate)}`);
        setSubmitting(false);
        return;
      }
    }
    if (!form.curso) { setError('Selecciona un curso'); setSubmitting(false); return; }
    if (!form.genero) { setError('Selecciona un género'); setSubmitting(false); return; }
    if (isCreate && !form.rut_apoderado.trim()) { setError('El RUT del apoderado es obligatorio'); setSubmitting(false); return; }
    if (form.rut_apoderado) {
      const norm = form.rut_apoderado.replace(/[.\-\s]/g, '').trim().toUpperCase();
      if (norm.length > 9) { setError('RUT inválido: máximo 9 caracteres (incluyendo dígito verificador)'); setSubmitting(false); return; }
      if (!/^\d{1,8}[0-9Kk]$/.test(norm)) { setError('RUT inválido: debe terminar con dígito verificador (número o K) y tener solo números antes.'); setSubmitting(false); return; }
    }
    setError(null);
    try {
      if (editing) {
        const resp = await fetch(`/api/ninos/${editing.id}`, { method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
        const j = await resp.json();
        if (!resp.ok) throw new Error(j?.message || 'Error al actualizar');
      } else {
        const resp = await fetch('/api/ninos', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
        const j = await resp.json();
        if (!resp.ok) throw new Error(j?.message || 'Error al crear');
      }
      setFormOpen(false);
      await load();
      showFlash('success', editing ? 'Niño actualizado correctamente.' : 'Niño registrado con éxito.');
    } catch (e: any) {
      setError(e?.message || String(e));
      showFlash('danger', e?.message || 'Ocurrió un error al guardar.');
    } finally {
      setSubmitting(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const resp = await fetch(`/api/ninos/${deleteTarget.id}`, { method: 'DELETE', credentials: 'include' });
      if (!resp.ok) {
        const j = await resp.json();
        throw new Error(j?.message || 'Error eliminando');
      }
      await load();
      showFlash('success', 'Niño eliminado correctamente.');
      setDeleteTarget(null);
    } catch (e: any) {
      setError(e?.message || String(e));
      showFlash('danger', e?.message || 'Ocurrió un error al eliminar.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Layout title="Gestor de Niños" userType="educador">
      {/*mensajes flash temporales*/}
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
            <h2 className="h5 mb-0">Gestión de Niños</h2>
            <p className="text-muted mb-0">Lista, creación, edición y eliminación de niños. Mantuvimos IDs para compatibilidad.</p>
          </div>
        </div>

        <div id="ninos-section">
          {loading ? (
            <div id="loading-ninos" className="text-center py-4 text-muted"><i className="fas fa-spinner fa-spin fa-2x mb-2"></i></div>
          ) : (
            <>
              {/*barra herramientas*/}
              <div className="d-flex flex-column flex-lg-row align-items-stretch align-items-lg-center justify-content-between gap-2 mb-3">
                <div className="d-flex gap-2">
                  <div className="input-group">
                    <span className="input-group-text" id="buscar-label"><i className="fas fa-search"></i></span>
                    <InputNormalizado
                      id="buscar-nino"
                      type="search"
                      className="form-control"
                      placeholder="Buscar por nombre o RUT apoderado"
                      aria-labelledby="buscar-label"
                      value={search}
                      onChange={(e: any) => setSearch(e.target.value)}
                    />
                  </div>
                  <select
                    id="filtrar-curso"
                    className="form-select"
                    value={cursoFilter}
                    onChange={(e) => setCursoFilter(e.target.value)}
                  >
                    <option value="">Todos los cursos</option>
                    {CURSOS.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                  {(educators.length > 0) && (
                    <select className="form-select" value={educatorFilter} onChange={e => setEducatorFilter(e.target.value)} disabled={!isAdmin}>
                      <option value="">Todos los educadores</option>
                      {educators.map(ed => <option key={ed.id} value={ed.id}>{ed.nombre}</option>)}
                    </select>
                  )}
                </div>
                <div>
                  <button id="btn-crear-nino" className="btn btn-primary" onClick={openNew}><i className="fas fa-plus me-1"></i>Registrar niño</button>
                </div>
              </div>

              {filtered.length === 0 ? (
                <div id="no-ninos" className="text-center py-4 text-muted">
                  <i className="fas fa-users fa-2x mb-2"></i>
                  <p>No hay niños que coincidan con el criterio seleccionado</p>
                  <button className="btn btn-primary btn-sm" onClick={openNew}><i className="fas fa-plus me-1"></i>Registrar primer niño</button>
                </div>
              ) : (
                <div id="ninos-list" className="table-responsive">
                  <table className="table table-striped table-hover align-middle mb-0">
                    <thead className="table-light">
                      <tr>
                        <th scope="col">Nombre</th>
                        <th scope="col" className="d-none d-md-table-cell">Curso</th>
                        <th scope="col" className="d-none d-lg-table-cell">Nacimiento</th>
                        <th scope="col" className="d-none d-lg-table-cell">RUT Apoderado</th>
                        <th scope="col" className="text-end">Acciones</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filtered.map(n => {
                        const nacimiento = n.fecha_nacimiento ? n.fecha_nacimiento.split('T')[0] : '—';
                        return (
                          <tr key={n.id}>
                            <td>
                              <div className="d-flex flex-column">
                                <span className="fw-semibold">{n.nombre}</span>
                                <small className="text-muted d-md-none">{n.curso || '—'}</small>
                                <small className="text-muted d-lg-none">{nacimiento}</small>
                                <small className="text-muted d-lg-none">{formatRut(n.rut_apoderado)}</small>
                              </div>
                            </td>
                            <td className="d-none d-md-table-cell">{n.curso || '—'}</td>
                            <td className="d-none d-lg-table-cell">{nacimiento}</td>
                            <td className="d-none d-lg-table-cell">{formatRut(n.rut_apoderado)}</td>
                            <td className="text-end">
                              <div className="btn-group" role="group" aria-label={`Acciones para ${n.nombre}`}>
                                <button className="btn btn-sm btn-outline-secondary" onClick={() => openEdit(n)} title="Editar"><i className="fas fa-pen"></i></button>
                                <button className="btn btn-sm btn-outline-danger" onClick={() => { setDeleteTarget(n); setFormOpen(false); }} title="Eliminar"><i className="fas fa-trash"></i></button>
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>

        {/* modal */}
        {formOpen && (
          <>
            <div className="modal fade show" style={{ display: 'block' }} role="dialog" aria-modal="true" aria-labelledby="ninoModalLabel">
              <div className="modal-dialog modal-lg modal-dialog-centered">
                <div className="modal-content">
                  <div className="modal-header d-flex align-items-center">
                    <h5 className="modal-title d-flex align-items-center" id="ninoModalLabel"><i className="fas fa-child me-2 text-primary"></i>{editing ? 'Editar niño' : 'Registrar niño'}</h5>
                    <button type="button" className="btn btn-link p-0 ms-2 text-secondary" aria-label="Ayuda" onClick={() => setInfoOpen(true)} style={{ fontSize: '1.05rem' }}>
                      <i className="fas fa-question-circle" aria-hidden="true" />
                    </button>
                    <button type="button" className="btn-close ms-auto" aria-label="Cerrar" onClick={() => setFormOpen(false)}></button>
                  </div>
                  <div className="modal-body">
                    <div id="nino-form">
                      {error && <div className="alert alert-danger">{error}</div>}
                      <div className="mb-3">
                        <label className="form-label" htmlFor="nombreInput">Nombre{!editing && <span className="text-danger"> *</span>}</label>
                        <input id="nombreInput" ref={nombreRef} className="form-control" value={form.nombre} onChange={(e) => {
                          //evitar espacios iniciales y colapsar múltiples espacios a uno
                          let v = e.target.value.replace(/\s{2,}/g, ' ');
                          if (/^\s/.test(v)) v = v.replace(/^\s+/, '');
                          //capitalizar primera letra y letras tras espacio
                          v = v.split(' ').map(part => part ? (part.charAt(0).toUpperCase() + part.slice(1)) : '').join(' ');
                          setForm({ ...form, nombre: v });
                        }} onBlur={() => setForm({ ...form, nombre: (form.nombre || '').trim() })} required={!editing} aria-required={!editing} />
                      </div>
                      <div className="mb-3">
                        <label className="form-label" htmlFor="fechaInput">Nacimiento<span className="text-danger"> *</span></label>
                        <input id="fechaInput" type="date" className="form-control" min={fmtYMD(minDobDate)} max={fmtYMD(maxDobDate)} value={form.fecha_nacimiento} onChange={(e) => setForm({ ...form, fecha_nacimiento: e.target.value })} required aria-required />
                      </div>
                      <div className="mb-3">
                        <label className="form-label" htmlFor="cursoSelect">Curso{!editing && <span className="text-danger"> *</span>}</label>
                        <select id="cursoSelect" className="form-select" value={form.curso} onChange={(e) => setForm({ ...form, curso: e.target.value })} required={!editing} aria-required={!editing}>
                          <option value="">Seleccione...</option>
                          {CURSOS.map(c => <option key={c} value={c}>{c}</option>)}
                        </select>
                      </div>
                      <div className="mb-3">
                        <label className="form-label" htmlFor="generoSelect">Género{!editing && <span className="text-danger"> *</span>}</label>
                        <select id="generoSelect" className="form-select" value={form.genero || ''} onChange={(e) => setForm({ ...form, genero: (e.target.value as Nino['genero'] | '') })} required={!editing} aria-required={!editing}>
                          <option value="">Seleccione...</option>
                          {GENDER.map(g => <option key={g} value={g}>{g}</option>)}
                        </select>
                      </div>
                      <div className="mb-0">
                        <label className="form-label" htmlFor="rutInput">RUT Apoderado{!editing && <span className="text-danger"> *</span>}</label>
                        <input id="rutInput" className="form-control" value={form.rut_apoderado} onChange={(e) => {
                          //permitir solo dígitos y K como dv; cualquier K solo al final
                          let raw = String(e.target.value || '').replace(/[^0-9kK]/g, '').toUpperCase();
                          //construir body (solo dígitos) y dv (dígito o K si está al final)
                          if (!raw) { setForm({ ...form, rut_apoderado: '' }); return; }
                          let last = raw.slice(-1);
                          let bodyPart = raw.slice(0, -1).replace(/[^0-9]/g, '');
                          let dv = '';
                          if (/[0-9]/.test(last)) dv = last;
                          else if (last === 'K') dv = 'K';
                          //si body vacío y dv vacío intentar conservar dígitos iniciales
                          if (!dv && raw.length === 1 && /[0-9]/.test(raw)) {
                            bodyPart = raw;
                          }
                          //limitar body a 8 dígitos y total a 9 (incluyendo dv)
                          if (bodyPart.length > 8) bodyPart = bodyPart.slice(0, 8);
                          let combined = bodyPart + (dv ? dv : '');
                          if (combined.length > 9) combined = combined.slice(0, 9);
                          //si hay dv (len>1) insertar guion antes del dv
                          let display = combined;
                          if (combined.length > 1) {
                            const body = combined.slice(0, -1);
                            const dvFinal = combined.slice(-1);
                            display = `${body}-${dvFinal}`;
                          }
                          setForm({ ...form, rut_apoderado: display });
                        }} required={!editing} aria-required={!editing} />
                      </div>
                    </div>
                  </div>
                  <div className="modal-footer">
                    <button className="btn btn-outline-secondary" onClick={() => setFormOpen(false)} disabled={submitting}>Cancelar</button>
                    <button className="btn btn-primary" onClick={save} disabled={submitting} aria-busy={submitting}>
                      {submitting ? (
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
            {/*fondo modal*/}
            <div className="modal-backdrop fade show" onClick={() => setFormOpen(false)}></div>
          </>
        )}
        {/*info modal gestor de niños*/}
        <InfoModal open={infoOpen} title="¿Cómo funciona el registro de niños?" onClose={() => setInfoOpen(false)}>
          <p>En esta vista se registran los perfiles de los niños que participarán en la intervención.</p>
          <ul>
            <li><strong>Campos clave:</strong> todos los campos son obligatorios.</li>
            <li><strong>Curso:</strong> utiliza el selector para asignar el Curso.</li>
            <li><strong>RUT Apoderado:</strong> es la llave que permite al apoderado ver el progreso (sin puntos y con guion, ej. 11111111-1).</li>
          </ul>
        </InfoModal>
        {/*modal confirmar eliminación*/}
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
                    <p className="mb-2">¿Seguro que deseas eliminar al niño:</p>
                    <p className="fw-semibold mb-3">{deleteTarget.nombre}</p>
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
