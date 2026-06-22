import React, { useEffect, useRef } from 'react'

type InfoModalProps = {
  open: boolean
  title: string
  onClose: () => void
  children: React.ReactNode
}

export default function InfoModal({ open, title, onClose, children }: InfoModalProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!open) return
    //captura keydown en fase capture para que InfoModal maneje ESC antes que modales padres
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Esc') {
        try { e.stopImmediatePropagation(); } catch {}
        e.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [open, onClose])

  if (!open) return null
  return (
    <>
      <div
        ref={containerRef}
        className="modal fade show"
        style={{ display: 'block', zIndex: 2000 }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="infoModalLabel"
        onClick={(e) => { /* evitar que clicks en overlay burbujeen a modales debajo */ e.stopPropagation(); }}
      >
        <div className="modal-dialog modal-md modal-dialog-centered" style={{ maxWidth: 680 }} onClick={(e) => e.stopPropagation()}>
          <div className="modal-content shadow-lg" style={{ borderRadius: 8, borderLeft: '4px solid #0d6efd' }}>
            <div className="modal-header">
              <h5 className="modal-title d-flex align-items-center" id="infoModalLabel">
                <i className="fas fa-info-circle me-2 text-primary" aria-hidden="true" />
                {title}
              </h5>
              <button type="button" className="btn-close" aria-label="Cerrar" onClick={(e) => { e.stopPropagation(); onClose(); }}></button>
            </div>
            <div className="modal-body" style={{ maxHeight: '60vh', overflow: 'auto' }} onClick={(e) => e.stopPropagation()}>
              {children}
            </div>
            <div className="modal-footer">
              <button className="btn btn-outline-secondary" onClick={(e) => { e.stopPropagation(); onClose(); }}>Cerrar</button>
            </div>
          </div>
        </div>
      </div>
      <div className="modal-backdrop fade show" style={{ zIndex: 1990 }} onClick={(e) => { e.stopPropagation(); onClose(); }} />
    </>
  )
}
