import { Router } from 'express';
import { anonClient, serviceClient } from '../supabase';

const router = Router();

//POST /api/auth/login
//body: { access_token }
router.post('/login', async (req, res) => {
  try {
    const providedToken: string | undefined = req.body?.access_token ? String(req.body.access_token) : undefined;
    const hasCreds = !!(req.body?.email && req.body?.password);
    const cookieToken: string | undefined = (req as any).cookies?.pc_access_token;

    let accessToken: string | undefined;
    let user: any = null;

    if (hasCreds) {
      const email = String(req.body.email);
      const password = String(req.body.password);
      const signIn = await anonClient.auth.signInWithPassword({ email, password });
      if (signIn.error || !signIn.data?.session) {
        console.error('[auth.login] signInWithPassword error:', signIn.error?.message || signIn.error);
        //limpiar cualquier cookie obsoleta para evitar sesiones inválidas persistentes
        res.setHeader('Set-Cookie', `pc_access_token=; Path=/; HttpOnly; Max-Age=0; SameSite=Lax`);
        return res.status(401).json({ ok: false, message: 'Invalid credentials' });
      }
      accessToken = signIn.data.session.access_token;
      user = signIn.data.user;
    } else if (providedToken) {
      accessToken = providedToken;
      const { data, error } = await anonClient.auth.getUser(accessToken);
      if (error || !data?.user) {
        console.error('[auth.login] getUser error (body token):', error?.message || error);
        res.setHeader('Set-Cookie', `pc_access_token=; Path=/; HttpOnly; Max-Age=0; SameSite=Lax`);
        return res.status(401).json({ ok: false, message: 'Invalid token' });
      }
      user = data.user;
    } else if (cookieToken) {
      accessToken = cookieToken;
      const { data, error } = await anonClient.auth.getUser(accessToken);
      if (error || !data?.user) {
        console.error('[auth.login] getUser error (cookie):', error?.message || error);
        res.setHeader('Set-Cookie', `pc_access_token=; Path=/; HttpOnly; Max-Age=0; SameSite=Lax`);
        return res.status(401).json({ ok: false, message: 'Invalid token' });
      }
      user = data.user;
    } else {
      return res.status(400).json({ ok: false, message: 'Missing credentials' });
    }

    //obtener fila de profile para obtener rol y nombre para mostrar
    let profile: any = null;
    try {
      //usar cliente de servicio privilegiado para leer la tabla de perfiles y así siempre
      //obtener el rol/nombre independientemente de las políticas RLS que apliquen al anonClient.
      const { data: prof, error: pErr } = await serviceClient.from('profiles').select('role,nombre').eq('id', user.id).maybeSingle();
      if (!pErr && prof) profile = prof;
    } catch (e) {
      console.error('[auth.login] profile lookup error', e);
    }

    const role = (profile && profile.role) ? String(profile.role).toLowerCase() : 'apoderado';
    const nombre = (profile && profile.nombre) ? profile.nombre : (user.email || user.id);

    //setear un cookie HttpOnly con el access token (de corta duración)
    const cookieOptions = [
      `Path=/`,
      `HttpOnly`,
      `SameSite=Lax`
    ];
    //en producción deberías establecer Secure
    cookieOptions.push(`Max-Age=${60 * 60 * 24 * 7}`); //7 days
    res.setHeader('Set-Cookie', `pc_access_token=${encodeURIComponent(accessToken)}; ${cookieOptions.join('; ')}`);

    let redirectTo = '/';
    if (role === 'educador' || role === 'administrador') redirectTo = '/educador';
    else redirectTo = '/apoderado';

    //Opcionalmente prefijar el redirect con una ruta base del cliente (útil para
    //desarrollo cuando el SPA se sirve bajo una base como '/app/'). Si la
    //variable de entorno CLIENT_BASE_PATH está establecida (p. ej. '/app') la
    //prependeremos para que los clientes que realicen un `window.location.href = redirect` caigan
    //en el lugar correcto.
    try {
      const rawBase = (process.env.CLIENT_BASE_PATH || '').trim();
      if (rawBase) {
        let base = String(rawBase);
        if (!base.startsWith('/')) base = '/' + base;
        if (base.endsWith('/')) base = base.slice(0, -1);
        redirectTo = base + redirectTo;
      }
    } catch (e) {
      //ignorar
    }

    return res.json({ ok: true, redirect: redirectTo, user_uid: user.id, user_name: nombre, role });
  } catch (err) {
    console.error('[POST /api/auth/login] error', err);
    return res.status(500).json({ ok: false, message: 'Server error' });
  }
});

//POST /api/auth/logout
router.post('/logout', (_req, res) => {
  //limpiar cookie
  res.setHeader('Set-Cookie', `pc_access_token=; Path=/; HttpOnly; Max-Age=0; SameSite=Lax`);
  res.json({ ok: true });
});

export default router;
