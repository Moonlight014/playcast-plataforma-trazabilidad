import React from 'react'

//renderizar layout legacy para que scripts/styles antiguos reproduzcan la UI exacta
//el script legacy `js/ui-manager.js` espera un elemento id="sidebarMenu" y
//un contenedor `.header`; mantenemos `.main-content` y luego inyectamos children
//dentro para preservar IDs/classes legacy en las páginas
export default function EducadorLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="d-flex" style={{ minHeight: '100vh' }}>
      {/*placeholder sidebar legacy: ui-manager.js inyecta contenido aquí*/}
      <aside id="sidebarMenu" className="sidebar d-flex flex-column"></aside>

      <main className="main-content flex-grow-1">
        <header className="header mb-4"></header>
        <div className="container-fluid px-3">
          {children}
        </div>
      </main>
    </div>
  )
}
