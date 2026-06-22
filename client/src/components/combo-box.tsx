import React, { useEffect, useMemo, useRef, useState } from 'react';
import InputNormalizado from './inputNormalizado';
import { trimAndCollapse } from '../lib/normalize';

type ComboBoxProps = {
  value: string;
  onChange: (v: string) => void;
  //lista de opciones iniciales
  options?: string[];
  //endpoint opcional que devuelve array de strings
  fetchUrl?: string;
  //endpoint opcional para persistir nueva opción (POST {value})
  saveUrl?: string;
  //callback opcional que persiste y devuelve el valor canónico
  onCreate?: (v: string) => Promise<string | void>;
  //namespace opcional para persistencia en servidor
  saveNamespace?: string;
  placeholder?: string;
  creatable?: boolean;
  //si true: onBlur auto-selecciona coincidencia exacta (case-insensitive)
  autoselectOnBlur?: boolean;
  //si true: selecciona inmediatamente al escribir si hay coincidencia exacta
  autoselectImmediate?: boolean;
  className?: string;
  debounceMs?: number;
};

//un combobox chico y sin deps con búsqueda y opción de crear
//- carga opciones iniciales desde props.options o fetchUrl
//- filtra en el cliente mientras el usuario escribe
//- si creatable es true muestra "crear nuevo" cuando lo escrito
//  no esta en las opciones no guarda solo en server el form debe persistir
export default function ComboBox({
  value,
  onChange,
  options = [],
  fetchUrl,
  saveUrl,
  onCreate,
  saveNamespace,
  placeholder = '',
  creatable = true,
  autoselectOnBlur = false,
  autoselectImmediate = true,
  className = '',
  debounceMs = 200,
}: ComboBoxProps) {
  const [items, setItems] = useState<string[]>(options || []);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState<string>(value || '');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const mounted = useRef(true);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  //cargar desde fetchUrl si se provee
  useEffect(() => {
    if (!fetchUrl) return;
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        const r = await fetch(fetchUrl, { credentials: 'include' });
        if (!r.ok) return;
        const json = await r.json();
        if (cancelled) return;
        if (Array.isArray(json)) setItems(json.filter(Boolean).map(String));
        else if (json && Array.isArray(json.values)) setItems(json.values.filter(Boolean).map(String));
      } catch (e) {
        //ignorar
      } finally {
        if (!cancelled && mounted.current) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [fetchUrl]);

  //mantener items internos sincronizados cuando el padre actualiza options por ej despues de guardar
  useEffect(() => {
    setItems(options || []);
  }, [options]);

  //actualizar query cuando el valor externo cambia
  useEffect(() => { setQuery(value || ''); }, [value]);

  //debounce para búsqueda
  useEffect(() => {
    if (!open) return;
    const id = setTimeout(() => {}, debounceMs);
    return () => clearTimeout(id);
  }, [query, open, debounceMs]);

  const filtered = useMemo(() => {
    const q = (query || '').trim().toLowerCase();
    if (!q) return items.slice(0, 50);
    //mostrar coincidencia exacta primero
    const matches = items.filter((it) => it.toLowerCase().includes(q));
    const exactIndex = matches.findIndex((it) => it.toLowerCase() === q);
    if (exactIndex > 0) {
      const exact = matches.splice(exactIndex, 1)[0];
      matches.unshift(exact);
    }
    return matches.slice(0, 50);
  }, [items, query]);

  //click fuera cierra
  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (!containerRef.current) return;
      if (!containerRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('click', onDoc);
    return () => document.removeEventListener('click', onDoc);
  }, []);

  const handleSelect = (v: string) => {
    onChange(v);
    setQuery(v);
    setOpen(false);
  };

  //persistir nuevo valor: onCreate -> saveUrl POST -> local
  async function persistNewValue(candidate: string): Promise<string | null> {
    const q = trimAndCollapse(candidate || '');
    if (!q) return null;
    //permitir hasta 1000 chars para descripciones (protección UX)
    const MAX_LEN = 1000;
    if (q.length > MAX_LEN) throw new Error(`Valor demasiado largo (máx ${MAX_LEN} caracteres)`);
    //intenta onCreate
    if (typeof onCreate === 'function') {
      const result = await onCreate(q);
      return typeof result === 'string' && result ? result : q;
    }

    //si no, POST a saveUrl
    if (saveUrl) {
      const body: any = { value: q };
      if (typeof saveNamespace === 'string' && saveNamespace) body.ns = saveNamespace;
      const r = await fetch(saveUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(body),
      });
      const j = await r.json().catch(() => null);
      if (!r.ok) throw new Error(j?.message || 'Error al guardar');
      return j?.value || j?.data || q;
    }

    //sin persistencia devuelve valor local
    return q;
  }

  const typedNotPresent = useMemo(() => {
    const q = (query || '').trim();
    if (!q) return false;
    return !items.some((it) => it.toLowerCase() === q.toLowerCase());
  }, [items, query]);

  return (
    <div className={`combo-box position-relative ${className}`} ref={containerRef}>
      <InputNormalizado
        className="form-control"
        placeholder={placeholder}
        value={query}
        onFocus={() => setOpen(true)}
        onChange={(e: any) => {
          const newQ = e.target.value;
          setQuery(newQ);
          setOpen(true);
          if (autoselectImmediate) {
            const q = (newQ || '').trim();
            if (q) {
              const match = items.find((it) => it.toLowerCase() === q.toLowerCase());
              if (match) {
                //selección canónica inmediata
                handleSelect(match);
              }
            }
          }
        }}
        onBlur={() => {
          //onBlur: autoselect si configurado (no inmediato)
          if (!autoselectOnBlur || autoselectImmediate) return;
          //espera 120ms para clicks internos antes de actuar
          setTimeout(() => {
            if (!containerRef.current) return;
            const active = document.activeElement as Node | null;
            if (active && containerRef.current.contains(active)) return; //foco dentro componente
            const q = (query || '').trim();
            if (!q) { setOpen(false); return; }
            const match = items.find((it) => it.toLowerCase() === q.toLowerCase());
            if (match) {
              handleSelect(match);
            } else {
              setOpen(false);
            }
          }, 120);
        }}
        onKeyDown={(e: any) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            //Enter: seleccionar coincidencia exacta; si no y creatable, usar escrito
            const q = (query || '').trim();
            if (!q) return;
            const match = items.find((it) => it.toLowerCase() === q.toLowerCase());
            if (match) handleSelect(match);
            else if (creatable) handleSelect(q);
          }
          if (e.key === 'Escape') setOpen(false);
        }}
      />

      {open && (
        <div className="list-group position-absolute w-100 shadow-sm" style={{ zIndex: 1200, maxHeight: 260, overflow: 'auto' }}>
          {loading && <div className="list-group-item small text-muted">Cargando...</div>}
          {!loading && filtered.length === 0 && !typedNotPresent && (
            <div className="list-group-item small text-muted">No hay opciones</div>
          )}
          {!loading && filtered.map((it) => {
            const isExact = (query || '').trim() !== '' && it.toLowerCase() === (query || '').trim().toLowerCase();
            return (
              <button
                key={it}
                type="button"
                className={"list-group-item list-group-item-action" + (isExact ? ' active' : '')}
                onClick={() => handleSelect(it)}
              >
                <span>{it}</span>
                {isExact && (
                  <small className="text-muted ms-2"> (coincide exactamente)</small>
                )}
              </button>
            );
          })}

          {!loading && creatable && typedNotPresent && query.trim() !== '' && (
            <div>
              {!saving ? (
                <button
                  type="button"
                  className="list-group-item list-group-item-action fw-bold text-primary"
                  onClick={async () => {
                    const q = query.trim();
                    if (!q) return;
                    setSaveError(null);
                    try {
                      setSaving(true);
                      const canonical = await persistNewValue(q);
                      if (!canonical) throw new Error('No se pudo guardar');
                      setItems((s) => Array.from(new Set([canonical, ...s])));
                      handleSelect(canonical);
                    } catch (err: any) {
                      console.error('Error saving new option', err);
                      setSaveError(err?.message || 'Error al guardar');
                    } finally {
                      setSaving(false);
                    }
                  }}
                >
                  Crear nuevo: "{query.trim()}"
                </button>
              ) : (
                <div className="list-group-item small text-muted">Guardando...</div>
              )}
              {saveError && <div className="list-group-item small text-danger">{saveError}</div>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
