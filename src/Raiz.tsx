/**
 * Según el rol: el usuario de una sede (rol "sede") solo ve el módulo de
 * Inventarios de sus sedes; los demás ven el Cruce completo.
 */
import React, { useState } from 'react';
import { BookOpen, ClipboardList, ShieldAlert, Trash2 } from 'lucide-react';
import App from './App';
import { usePuede } from './components/AuthGate';
import { supabase } from './lib/supabase';
import { Logo } from './components/Logo';
import { ModuloInventarios } from './components/inventarios/ModuloInventarios';
import { ModuloBajas } from './components/bajas/ModuloBajas';
import { ManualUso } from './components/manual/ManualUso';
import { ModuloCalidad } from './components/calidad/ModuloCalidad';

/** Vista reducida para quien no ve el Cruce: solo Inventarios y/o Bajas, según sus permisos. */
const AppSede: React.FC = () => {
  const puede = usePuede();
  const modulos = [
    puede('inv.ver') && { id: 'inv', texto: 'Inventarios', color: '#ef6c00', Icono: ClipboardList },
    (puede('bajas.ver') || puede('bajas.registrar')) && { id: 'bajas', texto: 'Bajas', color: '#c62828', Icono: Trash2 },
    (puede('calidad.ver') || puede('calidad.registrar')) && { id: 'calidad', texto: 'Avisos de calidad', color: '#00796b', Icono: ShieldAlert },
    { id: 'manual', texto: 'Manual de uso', color: '#455a64', Icono: BookOpen },
  ].filter(Boolean) as { id: string; texto: string; color: string; Icono: React.ElementType }[];
  const [activo, setActivo] = useState(modulos[0]?.id);
  const actual = modulos.find((m) => m.id === activo) ?? modulos[0];
  return (
    <div className="min-h-screen bg-fondo">
      <aside className="fixed inset-y-0 left-0 z-40 flex w-14 flex-col items-center gap-2 bg-negro py-2">
        <Logo size={40} className="mb-1 shrink-0" />
        {modulos.map(({ id, texto, color, Icono }) => (
          <button
            key={id}
            onClick={() => setActivo(id)}
            aria-label={texto}
            aria-current={actual?.id === id ? 'page' : undefined}
            className={`flex h-10 w-10 items-center justify-center rounded-sm ${actual?.id === id ? 'text-white' : 'text-white/85 hover:bg-carbon'}`}
            style={actual?.id === id ? { background: color } : undefined}
          >
            <Icono className="h-[22px] w-[22px]" strokeWidth={1.7} />
          </button>
        ))}
      </aside>
      <header className="fixed top-0 right-0 left-14 z-30 flex h-[44px] items-center bg-carbon text-white">
        <span className="px-6 text-[15px] font-medium whitespace-nowrap">Cruce de Inventarios</span>
        {actual && (
          <span className="flex h-full items-center px-6 text-[15px] font-medium whitespace-nowrap" style={{ background: actual.color }}>
            {actual.texto}
          </span>
        )}
      </header>
      <main className="ml-14 min-w-0 px-4 pt-[60px] pb-8 lg:px-8">
        <div className="mx-auto max-w-[1440px]">{actual?.id === 'bajas' ? <ModuloBajas /> : actual?.id === 'calidad' ? <ModuloCalidad /> : actual?.id === 'manual' ? <ManualUso /> : <ModuloInventarios />}</div>
      </main>
    </div>
  );
};

/** Quien puede ver el Cruce entra a la app completa; quien solo ve Inventarios, a la vista de sede. */
export const Raiz: React.FC = () => {
  const puede = usePuede();
  if (puede('cruce.ver')) return <App />;
  if (puede('inv.ver') || puede('bajas.ver') || puede('bajas.registrar') || puede('calidad.ver') || puede('calidad.registrar')) return <AppSede />;
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f7f8fa] px-4">
      <div className="w-full max-w-sm space-y-3 rounded border border-linea bg-white p-6 text-sm text-text-secondary">
        <p className="font-bold text-text-main">Todavía no tienes módulos habilitados</p>
        <p>Pídele al administrador que te dé permiso para ver el Cruce, los Inventarios o las Bajas.</p>
        <button onClick={() => supabase.auth.signOut()} className="text-[#1976d2] underline">
          Cerrar sesión
        </button>
      </div>
    </div>
  );
};
