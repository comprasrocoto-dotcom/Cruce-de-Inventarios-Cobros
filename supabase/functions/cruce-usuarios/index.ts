/**
 * cruce-usuarios — panel administrativo de usuarios del Cruce de Inventarios.
 *
 * Solo responde a un usuario con rol "admin" en cruce_accesos. Acciones:
 *  - listar:      usuarios del Cruce con su rol y si ya activaron la cuenta.
 *  - crear:       da acceso a un correo. Si no tiene cuenta, la crea (lo agrega a
 *                 la lista de accesos de Rentabilidad con rol "marca" y sin marcas,
 *                 que es lo que exige la base para crear cuentas) y devuelve un
 *                 enlace de un solo uso para que la persona ponga su contraseña.
 *  - enlace:      genera un enlace nuevo para crear o cambiar la contraseña.
 *  - clave:       el administrador escribe una contraseña para un usuario del Cruce,
 *                 tenga o no la cuenta activa (si no existe, la crea; deja el correo
 *                 confirmado). Se pasa directo a Supabase Auth; no se guarda ni se
 *                 registra en ningún otro lado.
 *  - cambiar_rol: admin / editor / lector / sede (con sus sedes asignadas).
 *  - sedes:       lista de sedes para asignar al rol "sede".
 *  - quitar:      le quita el acceso al Cruce (la cuenta y Rentabilidad no se tocan).
 */
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const APP_URL = 'https://cruce-de-inventarios-cobros.vercel.app';
const ROLES = ['admin', 'editor', 'lector', 'sede'];
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

/** Deja exactamente estas sedes al usuario (solo aplica al rol "sede"). */
async function guardarSedes(email: string, rol: string, sedes: string[]) {
  const { error: e1 } = await admin.from('cruce_accesos_sedes').delete().eq('email', email);
  if (e1) throw new Error(e1.message);
  if (rol !== 'sede' || !sedes.length) return;
  const { error: e2 } = await admin.from('cruce_accesos_sedes').insert(sedes.map((sede) => ({ email, sede })));
  if (e2) throw new Error(e2.message);
}

async function buscarUsuario(email: string) {
  const { data, error } = await admin.rpc('cruce_usuario_auth', { p_email: email });
  if (error) throw new Error(error.message);
  return (data as { id: string; activo: boolean }[] | null)?.[0] ?? null;
}

/** Enlace propio de la app (no depende de las URL permitidas en Supabase Auth). */
async function crearEnlace(email: string, existe: boolean) {
  const { data, error } = await admin.auth.admin.generateLink({
    type: existe ? 'recovery' : 'invite',
    email,
  });
  if (error) throw new Error(error.message);
  const tipo = existe ? 'recovery' : 'invite';
  return `${APP_URL}/?token_hash=${encodeURIComponent(data.properties.hashed_token)}&type=${tipo}`;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    const { data: quien } = await admin.auth.getUser(jwt);
    const miCorreo = quien?.user?.email?.toLowerCase();
    if (!miCorreo) return json({ error: 'Inicia sesión de nuevo.' }, 401);
    const { data: yo } = await admin.from('cruce_accesos').select('rol').eq('email', miCorreo).maybeSingle();
    if (yo?.rol !== 'admin') return json({ error: 'Solo un administrador puede gestionar usuarios.' }, 403);

    const body = await req.json().catch(() => ({}));
    const accion = String(body.accion ?? '');
    const email = String(body.email ?? '').trim().toLowerCase();
    const rol = String(body.rol ?? 'lector');
    const sedes: string[] = Array.isArray(body.sedes)
      ? [...new Set((body.sedes as unknown[]).map((x) => String(x).trim()).filter(Boolean))]
      : [];
    if ((accion === 'crear' || accion === 'cambiar_rol') && rol === 'sede' && !sedes.length)
      return json({ error: 'Elige al menos una sede para el rol Sede.' }, 400);
    if (accion !== 'listar' && accion !== 'sedes' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'Correo no válido.' }, 400);
    if ((accion === 'crear' || accion === 'cambiar_rol') && !ROLES.includes(rol)) return json({ error: 'Rol no válido.' }, 400);

    if (accion === 'listar') {
      const { data, error } = await admin.rpc('cruce_listar_usuarios');
      if (error) throw new Error(error.message);
      const { data: asig } = await admin.from('cruce_accesos_sedes').select('email, sede');
      const porEmail = new Map<string, string[]>();
      for (const a of asig ?? []) porEmail.set(a.email, [...(porEmail.get(a.email) ?? []), a.sede]);
      return json({ usuarios: (data ?? []).map((u: { email: string }) => ({ ...u, sedes: porEmail.get(u.email) ?? [] })) });
    }

    if (accion === 'sedes') {
      const { data, error } = await admin.rpc('cruce_sedes_todas');
      if (error) throw new Error(error.message);
      return json({ sedes: (data ?? []).map((x: { sede: string }) => x.sede) });
    }

    if (accion === 'crear') {
      // Requisito de la base para crear cuentas: estar en la lista de Rentabilidad.
      // Rol "marca" sin marcas = no ve nada allá. Si ya estaba, no se cambia.
      const { error: e1 } = await admin.from('accesos').upsert({ email, rol: 'marca' }, { onConflict: 'email', ignoreDuplicates: true });
      if (e1) throw new Error(e1.message);
      const { error: e2 } = await admin.from('cruce_accesos').upsert({ email, rol }, { onConflict: 'email' });
      if (e2) throw new Error(e2.message);
      await guardarSedes(email, rol, sedes);
      const u = await buscarUsuario(email);
      if (u?.activo) return json({ ok: true, yaTeniaCuenta: true });
      return json({ ok: true, enlace: await crearEnlace(email, !!u) });
    }

    if (accion === 'enlace') {
      const { data: acc } = await admin.from('cruce_accesos').select('email').eq('email', email).maybeSingle();
      if (!acc) return json({ error: 'Ese correo no tiene acceso al Cruce.' }, 404);
      const u = await buscarUsuario(email);
      if (!u) await admin.from('accesos').upsert({ email, rol: 'marca' }, { onConflict: 'email', ignoreDuplicates: true });
      return json({ ok: true, enlace: await crearEnlace(email, !!u) });
    }

    if (accion === 'clave') {
      const clave = typeof body.clave === 'string' ? body.clave : '';
      if (clave.length < 8) return json({ error: 'La contraseña debe tener al menos 8 caracteres.' }, 400);
      if (clave.length > 72) return json({ error: 'La contraseña es demasiado larga (máximo 72 caracteres).' }, 400);
      const { data: acc } = await admin.from('cruce_accesos').select('email').eq('email', email).maybeSingle();
      if (!acc) return json({ error: 'Ese correo no tiene acceso al Cruce.' }, 404);
      const u = await buscarUsuario(email);
      if (!u) {
        // Sin cuenta todavía: se crea ya confirmada con esta clave.
        // Requisito de la base: estar en la lista de Rentabilidad (rol "marca" sin marcas = no ve nada allá).
        const { error: e1 } = await admin.from('accesos').upsert({ email, rol: 'marca' }, { onConflict: 'email', ignoreDuplicates: true });
        if (e1) throw new Error(e1.message);
        const { error } = await admin.auth.admin.createUser({ email, password: clave, email_confirm: true });
        if (error) throw new Error(error.message);
        return json({ ok: true, creada: true });
      }
      const { error } = await admin.auth.admin.updateUserById(u.id, { password: clave, email_confirm: true });
      if (error) throw new Error(error.message);
      return json({ ok: true });
    }

    if (accion === 'cambiar_rol' || accion === 'quitar') {
      if (email === miCorreo) return json({ error: 'No puedes cambiar ni quitar tu propio acceso.' }, 400);
      const q = accion === 'quitar'
        ? admin.from('cruce_accesos').delete().eq('email', email)
        : admin.from('cruce_accesos').update({ rol }).eq('email', email);
      const { error } = await q;
      if (error) throw new Error(error.message);
      if (accion === 'cambiar_rol') await guardarSedes(email, rol, sedes);
      return json({ ok: true });
    }

    return json({ error: 'Acción desconocida.' }, 400);
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
