/**
 * Según el rol: el usuario de una sede (rol "sede") solo ve el módulo de
 * Inventarios de sus sedes; los demás ven el Cruce completo.
 */
import React from 'react';
import { ClipboardList } from 'lucide-react';
import App from './App';
import { usePuede } from './components/AuthGate';
import { supabase } from './lib/supabase';
import { Logo } from './components/Logo';
import { ModuloInventarios } from './components/inventarios/ModuloInventarios';

const AppSede: React.FC = () => (
  <div className="min-h-screen bg-fondo">
    <aside className="fixed inset-y-0 left-0 z-40 flex w-14 flex-col items-center bg-negro py-2">
      <Logo size={40} className="mb-3 shrink-0" />
      <span className="flex h-10 w-10 items-center justify-center rounded-sm bg-[#ef6c00] text-white" aria-hidden>
        <ClipboardList className="h-[22px] w-[22px]" strokeWidth={1.7} />
      </span>
    </aside>
    <header className="fixed top-0 right-0 left-14 z-30 flex h-[44px] items-center bg-carbon text-white">
      <span className="px-6 text-[15px] font-medium whitespace-nowrap">Cruce de Inventarios</span>
      <span className="flex h-full items-center bg-[#ef6c00] px-6 text-[15px] font-medium whitespace-nowrap">Inventarios</span>
    </header>
    <main className="ml-14 min-w-0 px-4 pt-[60px] pb-8 lg:px-8">
      <div className="mx-auto max-w-[1440px]">
        <ModuloInventarios />
      </div>
    </main>
  </div>
);

/** Quien puede ver el Cruce entra a la app completa; quien solo ve Inventarios, a la vista de sede. */
export const Raiz: React.FC = () => {
  const puede = usePuede();
  if (puede('cruce.ver')) return <App />;
  if (puede('inv.ver')) return <AppSede />;
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f7f8fa] px-4">
      <div className="w-full max-w-sm space-y-3 rounded border border-linea bg-white p-6 text-sm text-text-secondary">
        <p className="font-bold text-text-main">Todavía no tienes módulos habilitados</p>
        <p>Pídele al administrador que te dé permiso para ver el Cruce o los Inventarios.</p>
        <button onClick={() => supabase.auth.signOut()} className="text-[#1976d2] underline">
          Cerrar sesión
        </button>
      </div>
    </div>
  );
};
