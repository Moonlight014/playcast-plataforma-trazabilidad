import { createClient } from '@supabase/supabase-js';

//preferir vars de Vite; si no están, usar la config pública legacy
const SUPABASE_URL = (import.meta as any).env?.VITE_SUPABASE_URL || 'https://qtbzgkcgojdxdegfqydu.supabase.co';
const SUPABASE_ANON_KEY = (import.meta as any).env?.VITE_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InF0Ynpna2Nnb2pkeGRlZ2ZxeWR1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjExODAwMzksImV4cCI6MjA3Njc1NjAzOX0.qC6XMrp_6XgEgLKcgPzXhOhboU7EmCg_GCLyuUqWHRs';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  //no queremos que el sdk cliente parsee o maneje tokens de sesion desde la URL
  //detectSessionInUrl no se usa porque en nuestro flow SPA manejamos la sesion
  //programaticamente y luego avisamos al server
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
});

export default supabase;
