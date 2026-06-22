import React, { useEffect, useState } from 'react';
import { withBase } from '../lib/config';
import { useNavigate } from 'react-router-dom';

type LayoutProps = {
  title?: string;
  userName?: string;
  userType?: 'educador' | 'apoderado';
  children: React.ReactNode;
};

export default function Layout({ title = 'Dashboard', userName = '', userType = 'educador', children }: LayoutProps) {
  const navigate = useNavigate();
  //adaptador minimo de enrutamiento, usa window.location.pathname y el evento popstate para cerrar la barra lateral movil durante la navegaciin
  const router = {
    push: (href: string) => { try { window.location.href = withBase(href); } catch (_) {} },
    get pathname() { return typeof window !== 'undefined' ? window.location.pathname : '/' },
    events: {
      on: (evt: string, cb: () => void) => { if (typeof window !== 'undefined') window.addEventListener('popstate', cb); },
      off: (evt: string, cb: () => void) => { if (typeof window !== 'undefined') window.removeEventListener('popstate', cb); },
    }
  };
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<boolean>(false);
  const [dateStr, setDateStr] = useState<string>('');
  const [currentName, setCurrentName] = useState<string>(userName || '');

  //cerrar el sidebar movil al cambiar de ruta
  useEffect(() => {
    const handleRoute = () => setMobileOpen(false);
    router.events.on('routeChangeComplete', handleRoute);
    return () => {
      router.events.off('routeChangeComplete', handleRoute);
    };
  }, [router.events]);

  //cargar la preferencia de colapso de la barra lateral desde localStorage
  useEffect(() => {
    try {
      const saved = localStorage.getItem('pc_sidebar_collapsed');
      if (saved === '1' || saved === 'true') setCollapsed(true);
    } catch {}
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('pc_sidebar_collapsed', collapsed ? '1' : '0');
    } catch {}
  }, [collapsed]);

  //renderizar fecha/hora solo en el cliente
  useEffect(() => {
    const update = () => setDateStr(new Date().toLocaleString());
    update();
    const id = setInterval(update, 60_000);
    return () => clearInterval(id);
  }, []);

  //obtener info de sesion para obtener el nombre
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const resp = await fetch('/api/session_info', { credentials: 'include' });
        if (!mounted || !resp.ok) return;
        const json = await resp.json();
        if (json && json.user_name) setCurrentName(json.user_name);
      } catch (e) {
        //ignorar -- mantener prop o valor predeterminado
      }
    })();
    return () => { mounted = false; };
  }, []);

  const logout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    } catch {}
    try { localStorage.clear(); } catch {}
    try { sessionStorage.clear(); } catch {}
    try { window.location.replace(withBase('/')); window.location.reload(); } catch { router.push('/'); }
  };

  type MenuItem = { href: string; icon: string; text: string };
  const menuItems: MenuItem[] = userType === 'educador'
    ? [
        { href: '/educador', icon: 'fas fa-home', text: 'Dashboard' },
        { href: '/educador/ninos', icon: 'fas fa-child', text: 'Gestor de Niños' },
        { href: '/educador/indicadores', icon: 'fas fa-list', text: 'Catálogo de Indicadores' },
        { href: '/educador/sesiones', icon: 'fas fa-calendar-check', text: 'Sesiones Registradas' },
        { href: '/educador/registro', icon: 'fas fa-file-circle-check', text: 'Registrar Evaluación y Evidencia' },
        { href: '/educador/videos', icon: 'fas fa-cloud', text: 'Ver Videos' },
      ]
    : [
          { href: '/apoderado', icon: 'fas fa-home', text: 'Resumen' },
          { href: '/apoderado/videos', icon: 'fas fa-video', text: 'Sesiones y Videos' },
          { href: '/apoderado/logros', icon: 'fas fa-list', text: 'Mis Logros' },
      ];

  const isActive = (href: string) => {
    //estado activo basico por pathname
    if (href === '#') return false;
    return router.pathname === withBase(href);
  };

  //dateStr se calcula solo en el cliente tras el montaje y se  para evitar desajustes con SSR/hidratacion

  return (
    <div className="d-flex">
      {/* toggle de sidebar movil */}
      <button
        className="navbar-toggler btn btn-primary mb-4 d-lg-none"
        type="button"
        onClick={() => setMobileOpen((v) => !v)}
        style={{ position: 'fixed', top: '1rem', left: '1rem', zIndex: 1100 }}
      >
        <i className="fas fa-bars"></i>
      </button>

      {/* sidebar */}
  <aside id="sidebarMenu" className={`sidebar d-flex flex-column ${mobileOpen ? 'show' : ''} ${collapsed ? 'collapsed' : ''}`}>
        <div className="d-flex justify-content-between align-items-center mb-4" style={{ position: 'relative' }}>
          <h1 className="h4 fw-bold text-white">
            <i className="fas fa-seedling me-2"></i>
            Playcast
          </h1>
          {/* boton cerrar para sidebar movil cuando este abierto */}
          {mobileOpen && (
            <button
              aria-label="Cerrar menú"
              className="btn btn-sm btn-outline-light d-lg-none"
              onClick={() => setMobileOpen(false)}
              style={{ position: 'absolute', top: '0.5rem', right: '0.5rem', zIndex: 1120 }}
            >
              <i className="fas fa-times"></i>
            </button>
          )}
        </div>
        <div className="text-center mb-4">
          <i className="fas fa-home fa-2x text-primary mb-2"></i>
          <div className="text-white small">{userType === 'educador' ? 'Educador' : 'Apoderado'}</div>
          {currentName ? (
            <div className="text-white small fw-semibold">{currentName}</div>
          ) : (
            <div
              className="mx-auto"
              style={{
                height: '10px',
                width: '70%',
                background: 'linear-gradient(90deg, rgba(255,255,255,0.15) 0%, rgba(255,255,255,0.35) 50%, rgba(255,255,255,0.15) 100%)',
                borderRadius: '6px',
                animation: 'pc-pulse 1.2s ease-in-out infinite'
              }}
            />
          )}
        </div>
        <nav className="nav flex-column flex-grow-1">
          {menuItems.map((item) => (
            <a
              key={item.text}
              href={item.href === '#' ? '#' : withBase(item.href)}
              onClick={(e) => {
                if (item.href === '#') { e.preventDefault(); return; }
                e.preventDefault();
                //navegacion clientside para evitar remount de AuthProvider
                try { navigate(item.href); } catch { window.location.href = withBase(item.href); }
              }}
              className={`nav-link ${isActive(item.href) ? 'active' : ''}`}
            >
              <i className={`${item.icon} me-3`}></i>
              {item.text}
            </a>
          ))}
        </nav>

        <div className="mt-auto pt-3 border-top border-secondary">
          <div className="text-center mb-2">
            <small className="text-muted">Conectado como:</small>
            {currentName ? (
              <div className="fw-semibold text-white small">{currentName}</div>
            ) : (
              <div
                className="mx-auto mt-1"
                style={{
                  height: '10px',
                  width: '80%',
                  background: 'linear-gradient(90deg, rgba(255,255,255,0.15) 0%, rgba(255,255,255,0.35) 50%, rgba(255,255,255,0.15) 100%)',
                  borderRadius: '6px',
                  animation: 'pc-pulse 1.2s ease-in-out infinite'
                }}
              />
            )}
          </div>
          <div className="px-2">
            <button onClick={logout} className="btn btn-outline-danger w-100">
              <i className="fa-solid fa-right-from-bracket me-2"></i>
              Cerrar Sesión
            </button>
          </div>
        </div>
      </aside>

      {/* backdrop para cerrar sidebar en movil al hacer clic fuera */}
      {mobileOpen && (
        <div
          className="sidebar-backdrop d-lg-none"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* contenido principal */}
      <main className={`main-content w-100 ${collapsed ? 'collapsed' : ''}`}>
        {/* animacion skeleton keyframes */}
        <style>{`@keyframes pc-pulse {0%{opacity:.4}50%{opacity:1}100%{opacity:.4}}`}</style>
        {/* toggle de sidebar escritorio */}
        <div className="d-none d-lg-block mb-4">
          <button className="sidebar-toggle btn btn-outline-secondary" type="button" onClick={() => setCollapsed((v) => !v)}>
            <i className="fas fa-bars"></i>
          </button>
        </div>
        <header className="mb-5">
          <div className="d-flex justify-content-between align-items-center">
            <div>
              <h1 className="h2 fw-bold text-dark mb-1">{title}</h1>
              {currentName && (
                  <p className="text-secondary mb-0">
                    {userType === 'educador' ? 'Educador' : 'Apoderado'}: <span className="fw-semibold">{currentName}</span>
                  </p>
                )}
            </div>
            <div className="text-end">
              <small className="text-muted">{dateStr}</small>
            </div>
          </div>
        </header>
        <div className="container-fluid p-0">
          {children}
        </div>
      </main>
    </div>
  );
}
