import React, { useState } from 'react';
import {
  Box,
  Button,
  Container,
  TextField,
  Typography,
  Alert,
  CircularProgress,
  Paper,
  Avatar
} from '@mui/material';
import AccountCircleIcon from '@mui/icons-material/AccountCircle';
import { supabase } from '../lib/supabase';
import { BASE_PATH, withBase } from '../lib/config';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [logoError, setLogoError] = useState(false);

  //redireccion temprana eliminada para evitar bucles; la verificacion se delega al AuthProvider

  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setError(null);
    setLoading(true);
    try {
      //iniciar sesion con supabase
      const { data, error: sErr } = await supabase.auth.signInWithPassword({ email, password });
      if (sErr || !data || !data.session) {
        setError(sErr?.message || 'Credenciales inválidas o error de autenticación');
        return;
      }

      const accessToken = (data.session as any)?.access_token || (data.session as any)?.accessToken || null;
      if (!accessToken) {
        setError('No se obtuvo token de sesión');
        return;
      }

      //notificar al server para establecer la cookie HttpOnly para endpoints heredados
      try {
        const resp = await fetch('/api/auth/login', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ access_token: accessToken })
        });
        const j = await resp.json().catch(() => null);
        if (!resp.ok || !j || !j.ok) {
          //seguir considerando al usuario conectado del lado del cliente, pero informar sobre el fallo de la cookie
          console.warn('[Login] server cookie set failed', j);
          //si falla la cookie, redirige a la raíz de la app
          const base = ((import.meta as any).env || {}).BASE_URL || '/';
          window.location.href = (base.endsWith('/') ? base.slice(0, -1) : base) || '/';
          return;
        }

        //esperar hasta que la sesion este disponible en el servidor
        const waitForSession = async (attempts = 3, delayMs = 250) => {
          for (let i = 0; i < attempts; i++) {
            try {
              const s = await fetch('/api/session_info', { credentials: 'include' });
              if (s.ok) {
                const sj = await s.json().catch(() => null);
                if (sj && sj.ok) return sj;
              }
            } catch (e) {
              //ignorar y reintentar
            }
            //pequeño delay entre intentos
            await new Promise((res) => setTimeout(res, delayMs));
          }
          return null;
        };

        const sessionJson = await waitForSession(5, 300);
        //server retorna redireccion
        if (j.redirect) {
          const redirect = String(j.redirect || '');
          if (/^https?:\/\//i.test(redirect)) {
            window.location.href = redirect;
            return;
          } else {
            //si hay una sesion valida navegar hasta redirect y de lo contrario aun asi navegar para que la UI pueda manejar el login
            if (sessionJson && sessionJson.ok) {
              window.location.href = withBase(redirect);
              return;
            }
            window.location.href = withBase(redirect);
            return;
          }
        }

        //navegar al dashboard educador (no volver a la pagina de login)
        const dest = withBase('/educador');
        if (window.location.pathname !== dest) {
          window.location.href = dest;
        }
      } catch (e) {
        console.warn('[Login] failed to call server login endpoint', e);
        const dest = withBase('/educador');
        if (window.location.pathname !== dest) window.location.href = dest;
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <Box sx={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      p: 3,
      background: 'linear-gradient(180deg, rgba(234,246,255,1) 0%, rgba(255,255,255,1) 100%)'
    }}>
      <Paper elevation={8} sx={{ width: '100%', maxWidth: 400, borderRadius: '24px', p: 4 }}>
        <Box sx={{ textAlign: 'center', mb: 3 }}>
          <Avatar
            src={!logoError ? withBase('/playcast-logo.png') : undefined}
            imgProps={{ onError: () => setLogoError(true), alt: 'PlayCast' }}
            sx={{ width: 72, height: 72, mx: 'auto', mb: 1, bgcolor: '#0d6efd' }}
          >
            {logoError && <AccountCircleIcon sx={{ fontSize: 36, color: '#fff' }} />}
          </Avatar>

          <Typography variant="h5" component="h1" gutterBottom sx={{ fontWeight: 700 }}>
            Bienvenido a PlayCast
          </Typography>

          <Typography color="text.secondary" sx={{ fontSize: '0.95rem', mt: 0.25 }}>
            Accede al panel de progreso de 'Pequeños al Aire'.
          </Typography>
        </Box>

        <Box component="form" onSubmit={submit} sx={{ display: 'grid', gap: 2 }}>
          <TextField
            label="Correo Electrónico"
            type="email"
            required
            value={email}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEmail(e.target.value)}
            variant="outlined"
            fullWidth
            InputProps={{ sx: { borderRadius: '8px' } }}
          />

          <TextField
            label="Contraseña"
            type="password"
            required
            value={password}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setPassword(e.target.value)}
            variant="outlined"
            fullWidth
            InputProps={{ sx: { borderRadius: '8px' } }}
          />

          {error && <Alert severity="error">{error}</Alert>}

          <Button
            variant="contained"
            type="submit"
            fullWidth
            disabled={loading}
            sx={{ textTransform: 'none', bgcolor: '#0d6efd', '&:hover': { bgcolor: '#0b5ed7' }, borderRadius: '8px', py: 1.5 }}
          >
            {loading ? 'Conectando...' : 'Ingresar'}
          </Button>
        </Box>
      </Paper>
    </Box>
  );
}
