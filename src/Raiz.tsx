/**
 * Según el rol: el usuario de una sede (rol "sede") solo ve el módulo de
 * Inventarios de sus sedes; los demás ven el Cruce completo.
 */
import React from 'react';
import { ClipboardList } from 'lucide-react';
import App from './App';
import { useRol } from './components/AuthGate';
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

export const Raiz: React.FC = () => (useRol() === 'sede' ? <AppSede /> : <App />);
