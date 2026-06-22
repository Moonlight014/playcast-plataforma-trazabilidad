import type { Request, Response, NextFunction } from 'express';
import { anonClient } from '../supabase';

export interface AuthedRequest extends Request {
  supabaseToken?: string;
  supabaseUser?: any;
}

export async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    const authHeader = (((req as any).get && (req as any).get('authorization')) || '') as string;
    let token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.substring(7) : undefined;
    if (!token) token = (req as any).cookies?.pc_access_token;
  if (!token) return res.status(401).json({ ok: false, message: 'No hay sesión activa.' });

    //verificar token contra Supabase
    const { data, error } = await anonClient.auth.getUser(token);
  if (error || !data?.user) return res.status(401).json({ ok: false, message: 'Tu sesión expiró. Vuelve a iniciar sesión.' });

    //adjuntar token y usuario a la request; el código downstream puede establecer la auth del cliente anon si es necesario
  req.supabaseToken = token;
    req.supabaseUser = data.user;
    next();
  } catch (err: any) {
    console.error('[requireAuth] error:', err);
    return res.status(500).json({ ok: false, message: 'No se pudo verificar la sesión.' });
  }
}
