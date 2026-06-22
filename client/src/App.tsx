import React from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { BASE_PATH } from './lib/config'
import { useEffect, useState } from 'react'
import { AuthProvider, PrivateRoute } from './contexts/auth'
import Login from './pages/Login'
import EducadorDashboard from './pages/educador/index'
import SesionesRegistradas from './pages/educador/sesiones-registradas'
import NinosPage from './pages/educador/ninos'
import IndicadoresPage from './pages/educador/indicadores'
import RegistroPage from './pages/educador/registro'
import VideosPage from './pages/educador/videos'
import ApoderadoDashboard from './pages/apoderado/index'
import ApoderadoVideos from './pages/apoderado/videos'
import ApoderadoLogros from './pages/apoderado/logros'

export default function App() {
  //detectar el prefijo en tiempo de ejecución (/app) si los assets se sirven bajo él pero BASE_PATH es '' (escenario de proxy de desarrollo)
  const [runtimeBase, setRuntimeBase] = useState<string>(BASE_PATH || '')
  useEffect(() => {
    if (!BASE_PATH && window.location.pathname.startsWith('/app/')) {
      setRuntimeBase('/app')
    }
  }, [])
  return (
    <BrowserRouter basename={runtimeBase}>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<Login />} />
          <Route path="/educador" element={<PrivateRoute role="educador"><EducadorDashboard /></PrivateRoute>} />
          <Route path="/educador/ninos" element={<PrivateRoute role="educador"><NinosPage /></PrivateRoute>} />
          <Route path="/educador/gestion_ninos" element={<PrivateRoute role="educador"><NinosPage /></PrivateRoute>} />
          <Route path="/educador/indicadores" element={<PrivateRoute role="educador"><IndicadoresPage /></PrivateRoute>} />
          <Route path="/educador/registro" element={<PrivateRoute role="educador"><RegistroPage /></PrivateRoute>} />
          <Route path="/educador/registro.html" element={<PrivateRoute role="educador"><RegistroPage /></PrivateRoute>} />
          <Route path="/educador/sesiones" element={<PrivateRoute role="educador"><SesionesRegistradas /></PrivateRoute>} />
          <Route path="/educador/sesiones_registradas" element={<PrivateRoute role="educador"><SesionesRegistradas /></PrivateRoute>} />
          <Route path="/educador/sesiones_registradas.html" element={<PrivateRoute role="educador"><SesionesRegistradas /></PrivateRoute>} />
          {/* redirigir rutas antiguas de crear sesion al listado con modal abierto */}
          <Route path="/educador/crear-sesion" element={<PrivateRoute><Navigate to="/educador/sesiones?new=1" replace /></PrivateRoute>} />
          <Route path="/educador/crear_sesion" element={<PrivateRoute><Navigate to="/educador/sesiones?new=1" replace /></PrivateRoute>} />
          <Route path="/educador/crear_sesion.html" element={<PrivateRoute><Navigate to="/educador/sesiones?new=1" replace /></PrivateRoute>} />
          <Route path="/educador/videos" element={<PrivateRoute role="educador"><VideosPage /></PrivateRoute>} />
          <Route path="/educador/ver_videos.html" element={<PrivateRoute role="educador"><VideosPage /></PrivateRoute>} />
          <Route path="/educador/*" element={<PrivateRoute role="educador"><EducadorDashboard /></PrivateRoute>} />
          <Route path="/apoderado" element={<PrivateRoute role="apoderado"><ApoderadoDashboard /></PrivateRoute>} />
          <Route path="/apoderado/videos" element={<PrivateRoute role="apoderado"><ApoderadoVideos /></PrivateRoute>} />
          <Route path="/apoderado/logros" element={<PrivateRoute role="apoderado"><ApoderadoLogros /></PrivateRoute>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  )
}
