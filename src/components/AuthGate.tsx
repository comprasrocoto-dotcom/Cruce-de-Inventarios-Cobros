/**
 * AuthGate — exige iniciar sesión antes de mostrar la app.
 *
 * Usa el mismo inicio de sesión del Informe de Rentabilidad Centralizado
 * (Supabase Auth, correo + contraseña). Además, el correo debe estar registrado
 * en `cruce_accesos` (rol admin, editor o lector); si no, se muestra un aviso.
 *
 * Los usuarios nuevos los crea un administrador en el panel "Usuarios": la
 * persona recibe un enlace de un solo uso (?token_hash=…&type=invite|recovery)
 * y al abrirlo escribe ella misma su contraseña en la pantalla CrearClave.
 */
import React, { createContext, useContext, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { Eye, EyeOff, KeyRound, Loader2, LogOut, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { Logo } from './Logo';
import { URL_RENTABILIDAD } from '../config';

/** Rol del usuario en el Cruce, para que la app muestre opciones de administrador. */
const RolContext = createContext<string | null>(null);
export const useRol = () => useContext(RolContext);

/**
 * Permisos de lo que el usuario puede ver y hacer. Cada rol trae unos por
 * defecto y el administrador los ajusta por usuario en el panel "Usuarios".
 */
export const PERMISOS: { clave: string; grupo: string; texto: string; ayuda: string }[] = [
  { clave: 'cruce.resumen', grupo: 'Cruce de inventarios', texto: 'Resumen', ayuda: 'Tablero general por sede y configuración de cobro.' },
  { clave: 'cruce.analisis', grupo: 'Cruce de inventarios', texto: 'Análisis', ayuda: 'Análisis de diferencias por artículo, familia y centro de costos.' },
  { clave: 'cruce.cobros', grupo: 'Cruce de inventarios', texto: 'Cobros', ayuda: 'Faltantes cobrables y valor a cobrar.' },
  { clave: 'cruce.confiabilidad', grupo: 'Cruce de inventarios', texto: 'Confiabilidad', ayuda: 'Nivel de confiabilidad por inventario y almacén.' },
  { clave: 'cruce.gerencial', grupo: 'Cruce de inventarios', texto: 'Gerencial', ayuda: 'Informe gerencial y reporte en PDF.' },
  { clave: 'cruce.trazabilidad', grupo: 'Cruce de inventarios', texto: 'Trazabilidad', ayuda: 'Historial de un artículo entre inventarios.' },
  { clave: 'cruce.ejecutivo', grupo: 'Cruce de inventarios', texto: 'Ejecutivo', ayuda: 'Tablero ejecutivo con indicadores y tendencias.' },
  { clave: 'cruce.subir', grupo: 'Cruce de inventarios', texto: 'Subir y borrar archivos', ayuda: 'Cargar inventarios y cobros al Cruce o borrarlos.' },
  { clave: 'inv.ver', grupo: 'Inventarios', texto: 'Ver Inventarios', ayuda: 'Entrar al módulo de Inventarios y ver el avance.' },
  { clave: 'inv.contar', grupo: 'Inventarios', texto: 'Abrir y contar', ayuda: 'Abrir inventarios, contar, corregir y cerrar.' },
  { clave: 'inv.reporte', grupo: 'Inventarios', texto: 'Ver el reporte de resultados', ayuda: 'Confiabilidad, faltantes y sobrantes al cerrar.' },
  { clave: 'inv.descargar', grupo: 'Inventarios', texto: 'Descargar CSV y Excel', ayuda: 'Archivo para el POS y Excel del inventario.' },
  { clave: 'inv.calendario', grupo: 'Inventarios', texto: 'Ver el calendario', ayuda: 'Pestaña Calendario con los inventarios programados.' },
  { clave: 'inv.programar', grupo: 'Inventarios', texto: 'Programar inventarios', ayuda: 'Agendar o quitar inventarios del calendario.' },
  { clave: 'inv.robot', grupo: 'Inventarios', texto: 'Usar el robot de HioPOS', ayuda: 'Cargar inventarios desde HioPOS y subir conteos al ERP.' },
  { clave: 'inv.base', grupo: 'Inventarios', texto: 'Base y cíclicos', ayuda: 'Editar la base de artículos, áreas y cíclicos.' },
  { clave: 'inv.pesos', grupo: 'Inventarios', texto: 'Editar pesos de botellas', ayuda: 'Cambiar los pesos de la calculadora de licor.' },
  { clave: 'inv.eliminar', grupo: 'Inventarios', texto: 'Eliminar inventarios', ayuda: 'Borrar un inventario completo (no se puede deshacer).' },
  { clave: 'bajas.registrar', grupo: 'Bajas', texto: 'Registrar bajas', ayuda: 'Reportar bajas de productos en sus sedes.' },
  { clave: 'bajas.ver', grupo: 'Bajas', texto: 'Ver estadísticas de Bajas', ayuda: 'Análisis por sede, producto y motivo, y el detalle de registros.' },
  { clave: 'bajas.actualizar', grupo: 'Bajas', texto: 'Administrar Bajas', ayuda: 'Motivos, listado de insumos, catálogo, N° de baja y eliminar registros.' },
  { clave: 'calidad.registrar', grupo: 'Avisos de calidad', texto: 'Registrar avisos', ayuda: 'Reportar productos con problema de calidad (con lote y foto) en sus sedes.' },
  { clave: 'calidad.ver', grupo: 'Avisos de calidad', texto: 'Ver avisos', ayuda: 'Ver la lista de avisos de calidad de sus sedes y descargar el Excel.' },
  { clave: 'calidad.gestionar', grupo: 'Avisos de calidad', texto: 'Cerrar y eliminar avisos', ayuda: 'Cerrar un aviso con la nota de cómo se resolvió, reabrirlo o eliminarlo.' },
];

/** Un permiso por cada pantalla del Cruce ("cruce.ver" = tener al menos una). */
export const PANTALLAS_CRUCE = ['cruce.resumen', 'cruce.analisis', 'cruce.cobros', 'cruce.confiabilidad', 'cruce.gerencial', 'cruce.trazabilidad', 'cruce.ejecutivo'];

/** Lo que trae cada rol si el administrador no lo cambia (igual que en la base de datos). */
export function permisoDelRol(rol: string, clave: string): boolean {
  if (rol === 'admin') return true;
  if (['inv.ver', 'inv.reporte', 'inv.calendario', 'inv.descargar', 'bajas.ver', 'calidad.ver'].includes(clave)) return ['editor', 'lector', 'sede'].includes(rol);
  if (clave === 'cruce.ver' || PANTALLAS_CRUCE.includes(clave)) return ['editor', 'lector'].includes(rol);
  if (clave === 'inv.contar' || clave === 'bajas.registrar' || clave === 'calidad.registrar') return ['editor', 'sede'].includes(rol);
  if (['cruce.subir', 'inv.programar', 'inv.robot', 'inv.base', 'inv.pesos', 'bajas.actualizar', 'calidad.gestionar'].includes(clave)) return rol === 'editor';
  return false;
}

const PermisosContext = createContext<Record<string, boolean>>({});
/** puede('inv.robot') → true/false según los permisos del usuario conectado. */
export const usePuede = () => {
  const p = useContext(PermisosContext);
  return (clave: string) => p[clave] === true;
};

// Enlace de invitación o de cambio de contraseña (se lee una sola vez al cargar).
const PARAMS = new URLSearchParams(window.location.search);
const ENLACE =
  PARAMS.get('token_hash') && ['invite', 'recovery'].includes(PARAMS.get('type') ?? '')
    ? { token_hash: PARAMS.get('token_hash')!, type: PARAMS.get('type') as 'invite' | 'recovery' }
    : null;
if (ENLACE) window.history.replaceState(null, '', window.location.pathname);

/**
 * Ventana para escribir una contraseña nueva (dos veces). La usa cada persona para
 * cambiar la suya y el administrador para cambiar la de otro usuario.
 * La contraseña no se guarda en la app: va directo a Supabase Auth.
 */
export const VentanaClave: React.FC<{
  titulo: string;
  email: string;
  nota?: React.ReactNode;
  onGuardar: (clave: string) => Promise<void>;
  onCerrar: () => void;
}> = ({ titulo, email, nota, onGuardar, onCerrar }) => {
  const [clave, setClave] = useState('');
  const [repetir, setRepetir] = useState('');
  const [ver, setVer] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listo, setListo] = useState(false);

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (clave.length < 8) return setError('La contraseña debe tener al menos 8 caracteres.');
    if (clave !== repetir) return setError('Las dos contraseñas no coinciden.');
    setEnviando(true);
    setError(null);
    try {
      await onGuardar(clave);
      setClave('');
      setRepetir('');
      setListo(true);
    } catch (err) {
      setError(`No se pudo cambiar la contraseña: ${(err as Error).message}`);
    } finally {
      setEnviando(false);
    }
  };

  const campo = 'mt-1 h-9 w-full rounded-sm border border-linea bg-white px-2.5 pr-9 text-text-main outline-none focus:border-[#1976d2]';
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 px-4" onClick={onCerrar}>
      <form
        onSubmit={guardar}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm space-y-3 rounded border border-linea bg-white p-5 shadow-xl"
        style={{ borderTop: '4px solid #1976d2' }}
      >
        <div className="flex items-start justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-medium text-tinta">
            <KeyRound className="h-4 w-4 text-[#1976d2]" />
            {titulo}
          </h2>
          <button type="button" onClick={onCerrar} aria-label="Cerrar" className="text-text-secondary hover:text-text-main">
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="text-sm text-text-secondary">
          Cuenta: <b className="text-text-main break-all">{email}</b>
        </p>
        {listo ? (
          <>
            <p className="rounded-sm bg-[#e8f5e9] px-3 py-2 text-sm text-[#1b5e20]">Contraseña cambiada. Desde ya se entra con la nueva.</p>
            <button type="button" onClick={onCerrar} className="h-9 w-full rounded-sm bg-[#1976d2] font-medium text-white hover:bg-[#1565c0]">
              Cerrar
            </button>
          </>
        ) : (
          <>
            {nota && <p className="rounded-sm bg-[#fff8e1] px-3 py-2 text-xs text-[#6d4c00]">{nota}</p>}
            <label className="block text-xs text-text-secondary">
              Contraseña nueva (mínimo 8 caracteres)
              <span className="relative block">
                <input type={ver ? 'text' : 'password'} required autoFocus autoComplete="new-password" value={clave} onChange={(e) => { setClave(e.target.value); setError(null); }} className={campo} />
                <button
                  type="button"
                  onClick={() => setVer(!ver)}
                  className="absolute right-2 top-1/2 mt-0.5 -translate-y-1/2 text-text-secondary hover:text-text-main"
                  aria-label={ver ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                >
                  {ver ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </span>
            </label>
            <label className="block text-xs text-text-secondary">
              Repite la contraseña
              <input type={ver ? 'text' : 'password'} required autoComplete="new-password" value={repetir} onChange={(e) => { setRepetir(e.target.value); setError(null); }} className={campo} />
            </label>
            {error && <p className="text-sm text-[#d32f2f]">{error}</p>}
            <div className="flex gap-2">
              <button type="button" onClick={onCerrar} className="h-9 flex-1 rounded-sm border border-linea text-sm text-text-secondary hover:bg-[#f7f8fa]">
                Cancelar
              </button>
              <button
                type="submit"
                disabled={enviando}
                className="flex h-9 flex-1 items-center justify-center gap-2 rounded-sm bg-[#1976d2] text-sm font-medium text-white hover:bg-[#1565c0] disabled:opacity-60"
              >
                {enviando && <Loader2 className="h-4 w-4 animate-spin" />}
                Guardar
              </button>
            </div>
          </>
        )}
      </form>
    </div>
  );
};

const Tarjeta: React.FC<{ children: React.ReactNode; onSubmit?: (e: React.FormEvent) => void }> = ({ children, onSubmit }) => (
  <div className="min-h-screen flex items-center justify-center bg-[#f7f8fa] px-4">
    <form
      onSubmit={onSubmit}
      className="w-full max-w-sm space-y-4 rounded border border-linea bg-white p-6 shadow-[0_1px_3px_rgba(0,0,0,0.08)]"
      style={{ borderTop: '4px solid #1976d2' }}
    >
      {children}
    </form>
  </div>
);

/** El usuario abre el enlace del administrador y escribe su propia contraseña. */
const CrearClave: React.FC<{ email: string; nueva: boolean; onListo: () => void }> = ({ email, nueva, onListo }) => {
  const [clave, setClave] = useState('');
  const [repetir, setRepetir] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (clave.length < 8) return setError('La contraseña debe tener al menos 8 caracteres.');
    if (clave !== repetir) return setError('Las dos contraseñas no coinciden.');
    setEnviando(true);
    setError(null);
    const { error } = await supabase.auth.updateUser({ password: clave });
    setEnviando(false);
    if (error) return setError(`No se pudo guardar la contraseña: ${error.message}`);
    onListo();
  };

  const campo = 'mt-1 h-9 w-full rounded-sm border border-linea bg-white px-2.5 text-text-main outline-none focus:border-[#1976d2]';
  return (
    <Tarjeta onSubmit={guardar}>
      <div className="flex items-center gap-2 text-text-main">
        <Logo size={36} className="shrink-0" />
        <h1 className="text-lg font-medium text-tinta">{nueva ? 'Crea tu contraseña' : 'Cambia tu contraseña'}</h1>
      </div>
      <p className="text-sm text-text-secondary">
        Cuenta: <b className="text-text-main">{email}</b>. Con este correo y la contraseña que escribas entrarás al
        Cruce de Inventarios.
      </p>
      <label className="block text-xs text-text-secondary">
        Contraseña nueva (mínimo 8 caracteres)
        <input type="password" required autoComplete="new-password" value={clave} onChange={(e) => setClave(e.target.value)} className={campo} />
      </label>
      <label className="block text-xs text-text-secondary">
        Repite la contraseña
        <input type="password" required autoComplete="new-password" value={repetir} onChange={(e) => setRepetir(e.target.value)} className={campo} />
      </label>
      {error && <p className="text-sm text-[#d32f2f]">{error}</p>}
      <button
        type="submit"
        disabled={enviando}
        className="flex h-9 w-full items-center justify-center gap-2 rounded-sm bg-[#1976d2] font-medium text-white hover:bg-[#1565c0] disabled:opacity-60"
      >
        {enviando && <Loader2 className="w-4 h-4 animate-spin" />}
        Guardar y entrar
      </button>
    </Tarjeta>
  );
};

const Login: React.FC<{ aviso?: string | null }> = ({ aviso }) => {
  const [correo, setCorreo] = useState('');
  const [clave, setClave] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const entrar = async (e: React.FormEvent) => {
    e.preventDefault();
    setEnviando(true);
    setError(null);
    const { error } = await supabase.auth.signInWithPassword({
      email: correo.trim().toLowerCase(),
      password: clave,
    });
    if (error) {
      const m = error.message.toLowerCase();
      setError(
        m.includes('invalid')
          ? 'Correo o contraseña incorrectos.'
          : m.includes('fetch') || m.includes('network')
            ? 'No hay conexión con el servidor. Revisa tu internet e intenta de nuevo.'
            : `No se pudo iniciar sesión: ${error.message}`
      );
    }
    setEnviando(false);
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#f7f8fa] px-4">
      <form
        onSubmit={entrar}
        className="w-full max-w-sm space-y-4 rounded border border-linea bg-white p-6 shadow-[0_1px_3px_rgba(0,0,0,0.08)]" style={{ borderTop: '4px solid #1976d2' }}
      >
        <div className="flex items-center gap-3 text-text-main">
          <Logo size={44} className="shrink-0" />
          <h1 className="text-lg font-medium leading-tight text-tinta">Cruce de Inventarios y Cobros</h1>
        </div>
        <p className="text-sm text-text-secondary">
          Entra con el mismo correo y contraseña del Informe de Rentabilidad.
        </p>
        {aviso && <p className="rounded-sm bg-[#fdecea] px-3 py-2 text-sm text-[#b71c1c]">{aviso}</p>}
        <label className="block text-xs text-text-secondary">
          Correo
          <input
            type="email"
            required
            autoComplete="email"
            value={correo}
            onChange={(e) => setCorreo(e.target.value)}
            className="mt-1 h-9 w-full rounded-sm border border-linea bg-white px-2.5 text-text-main outline-none focus:border-[#1976d2]"
          />
        </label>
        <label className="block text-xs text-text-secondary">
          Contraseña
          <input
            type="password"
            required
            autoComplete="current-password"
            value={clave}
            onChange={(e) => setClave(e.target.value)}
            className="mt-1 h-9 w-full rounded-sm border border-linea bg-white px-2.5 text-text-main outline-none focus:border-[#1976d2]"
          />
        </label>
        {error && <p className="text-sm text-[#d32f2f]">{error}</p>}
        <button
          type="submit"
          disabled={enviando}
          className="flex h-9 w-full items-center justify-center gap-2 rounded-sm bg-[#1976d2] font-medium text-white hover:bg-[#1565c0] disabled:opacity-60"
        >
          {enviando && <Loader2 className="w-4 h-4 animate-spin" />}
          Entrar
        </button>
        <p className="text-xs text-text-secondary">
          ¿No tienes cuenta u olvidaste la contraseña? Pídele al administrador del Cruce un enlace para
          crearla o cambiarla (también puedes cambiarla en el{' '}
          <a
            href={URL_RENTABILIDAD}
            target="_blank"
            rel="noreferrer"
            className="text-[#1976d2] underline"
          >
            Informe de Rentabilidad
          </a>
          ). Solo los correos autorizados pueden entrar.
        </p>
      </form>
    </div>
  );
};

export const AuthGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [listo, setListo] = useState(false);
  // Rol en el Cruce (cruce_accesos): admin, editor o lector. null = sin acceso.
  const [rol, setRol] = useState<string | null | undefined>(undefined);
  const [permisos, setPermisos] = useState<Record<string, boolean>>({});
  // Abrió un enlace de invitación/cambio de contraseña: falta escribir la clave.
  const [pidiendoClave, setPidiendoClave] = useState<'invite' | 'recovery' | null>(null);
  const [avisoEnlace, setAvisoEnlace] = useState<string | null>(null);
  const [miClave, setMiClave] = useState(false);

  useEffect(() => {
    (async () => {
      if (ENLACE) {
        const { data, error } = await supabase.auth.verifyOtp(ENLACE);
        if (error || !data.session) {
          setAvisoEnlace('El enlace ya se usó o venció. Pídele al administrador uno nuevo.');
        } else {
          setPidiendoClave(ENLACE.type);
        }
      }
      const { data } = await supabase.auth.getSession();
      setSession(data.session);
      setListo(true);
    })();
    const { data } = supabase.auth.onAuthStateChange((_evento, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) return setRol(undefined);
    (async () => {
      const { data, error } = await supabase.rpc('cruce_mi_rol');
      const r = error ? null : ((data as string) ?? null);
      if (r) {
        const p = await supabase.rpc('cruce_mis_permisos');
        setPermisos(
          !p.error && p.data && typeof p.data === 'object'
            ? (p.data as Record<string, boolean>)
            : Object.fromEntries([...PERMISOS.map((x) => x.clave), 'cruce.ver'].map((k) => [k, permisoDelRol(r, k)]))
        );
      }
      setRol(r);
    })();
  }, [session?.user.id]);

  if (!listo) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f7f8fa]">
        <Loader2 className="w-6 h-6 text-[#1976d2] animate-spin" />
      </div>
    );
  }
  if (!session) return <Login aviso={avisoEnlace} />;
  if (pidiendoClave) {
    return <CrearClave email={session.user.email ?? ''} nueva={pidiendoClave === 'invite'} onListo={() => setPidiendoClave(null)} />;
  }
  if (rol === undefined) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f7f8fa]">
        <Loader2 className="w-6 h-6 text-[#1976d2] animate-spin" />
      </div>
    );
  }
  if (rol === null) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f7f8fa] px-4">
        <div className="w-full max-w-sm space-y-3 rounded border border-linea bg-white p-6 text-sm text-text-secondary">
          <p className="text-text-main font-bold">Tu correo no tiene acceso al Cruce de Inventarios</p>
          <p>
            Entraste como <b>{session.user.email}</b>. Pídele al administrador que te agregue al Cruce.
          </p>
          <button onClick={() => supabase.auth.signOut()} className="text-[#1976d2] underline">
            Cerrar sesión
          </button>
        </div>
      </div>
    );
  }

  return (
    <RolContext.Provider value={rol}>
     <PermisosContext.Provider value={permisos}>
      {children}
      {/* Usuario conectado + salir (esquina inferior derecha, no tapa el header). */}
      <div className="fixed right-3 bottom-3 z-50 flex items-center gap-2 rounded-full border border-linea bg-white/95 px-3 py-1.5 text-xs text-text-secondary shadow-md">
        <span className="max-w-[180px] truncate">{session.user.email}</span>
        <span className="uppercase text-[10px] text-slate-500">{rol}</span>
        <button
          onClick={() => setMiClave(true)}
          className="flex items-center gap-1 text-[#1976d2] hover:text-[#0d47a1]"
          title="Cambiar mi contraseña"
        >
          <KeyRound className="w-3.5 h-3.5" />
          Mi clave
        </button>
        <button
          onClick={() => supabase.auth.signOut()}
          className="flex items-center gap-1 text-[#1976d2] hover:text-[#0d47a1]"
          title="Cerrar sesión"
        >
          <LogOut className="w-3.5 h-3.5" />
          Salir
        </button>
      </div>
      {miClave && (
        <VentanaClave
          titulo="Cambiar mi contraseña"
          email={session.user.email ?? ''}
          nota="Es la misma cuenta del Informe de Rentabilidad: allá también entrarás con la nueva."
          onGuardar={async (clave) => {
            const { error } = await supabase.auth.updateUser({ password: clave });
            if (error) throw new Error(error.message);
          }}
          onCerrar={() => setMiClave(false)}
        />
      )}
     </PermisosContext.Provider>
    </RolContext.Provider>
  );
};
