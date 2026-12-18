/**
 * Módulo Manual de uso: índice por capítulos, buscador y botón para imprimir o
 * guardar como PDF. El contenido está en ./contenido.ts.
 */
import React, { useMemo, useState } from 'react';
import { BookOpen, Lightbulb, Lock, Printer, Search, X } from 'lucide-react';
import { MANUAL, type Seccion } from './contenido';

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const textoDe = (s: Seccion) => [s.titulo, s.intro, s.permiso, ...(s.pasos ?? []), ...(s.puntos ?? []), ...(s.ojo ?? [])].join(' ');

export const ManualUso: React.FC = () => {
  const [q, setQ] = useState('');
  const [cap, setCap] = useState<string | null>(null);

  const capitulos = useMemo(() => {
    const b = norm(q.trim());
    return MANUAL.filter((c) => !cap || c.id === cap || b)
      .map((c) => ({ ...c, secciones: b ? c.secciones.filter((s) => norm(`${c.titulo} ${textoDe(s)}`).includes(b)) : c.secciones }))
      .filter((c) => c.secciones.length);
  }, [q, cap]);

  const ir = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  return (
    <div className="manual-uso mx-auto max-w-6xl">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-[22px] font-medium text-tinta">
            <BookOpen className="h-6 w-6 text-[#455a64]" /> Manual de uso
          </h1>
          <p className="text-sm text-text-secondary">Cómo usar cada módulo del Cruce de Inventarios, paso a paso.</p>
        </div>
        <div className="flex items-center gap-2 print:hidden">
          <label className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-text-secondary" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar en el manual… (ej.: calculadora, clave, CSV)"
              className="h-9 w-80 max-w-[70vw] rounded-sm border border-linea bg-white pr-8 pl-8 text-sm"
            />
            {q && (
              <button onClick={() => setQ('')} className="absolute top-1/2 right-2 -translate-y-1/2 text-text-secondary" aria-label="Borrar búsqueda">
                <X className="h-4 w-4" />
              </button>
            )}
          </label>
          <button
            onClick={() => window.print()}
            className="flex h-9 items-center gap-1.5 rounded-sm border border-linea bg-white px-3 text-sm text-text-main hover:bg-[#f5f5f5]"
            title="Imprimir o guardar como PDF"
          >
            <Printer className="h-4 w-4" /> Imprimir / PDF
          </button>
        </div>
      </div>

      {/* Tarjetas de capítulos */}
      <div className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6 print:hidden">
        {MANUAL.map((c) => {
          const on = cap === c.id;
          return (
            <button
              key={c.id}
              onClick={() => {
                setQ('');
                setCap(on ? null : c.id);
                if (!on) setTimeout(() => ir(c.id), 50);
              }}
              className="rounded border bg-white p-3 text-left shadow-[0_1px_3px_rgba(0,0,0,0.06)] transition hover:shadow-md"
              style={{ borderColor: on ? c.color : '#e0e0e0', borderTopWidth: 4, borderTopColor: c.color }}
            >
              <span className="text-xl">{c.emoji}</span>
              <p className="mt-1 text-sm font-medium text-text-main">{c.titulo}</p>
              <p className="mt-0.5 line-clamp-2 text-[11px] text-text-secondary">{c.resumen}</p>
            </button>
          );
        })}
      </div>
      {cap && !q && (
        <button onClick={() => setCap(null)} className="mb-3 text-sm text-[#1976d2] underline print:hidden">
          Ver todo el manual
        </button>
      )}

      <div className="flex gap-6">
        {/* Índice lateral */}
        <nav className="sticky top-[60px] hidden max-h-[calc(100vh-80px)] w-56 shrink-0 self-start overflow-y-auto text-sm lg:block print:hidden">
          {capitulos.map((c) => (
            <div key={c.id} className="mb-3">
              <button onClick={() => ir(c.id)} className="font-medium" style={{ color: c.color }}>
                {c.emoji} {c.titulo}
              </button>
              <ul className="mt-1 border-l border-linea pl-3">
                {c.secciones.map((s) => (
                  <li key={s.id}>
                    <button onClick={() => ir(`${c.id}-${s.id}`)} className="py-0.5 text-left text-[13px] text-text-secondary hover:text-text-main">
                      {s.titulo}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        {/* Contenido */}
        <div className="min-w-0 flex-1 space-y-6">
          {!capitulos.length && (
            <p className="rounded border border-dashed border-linea bg-white p-6 text-center text-sm text-text-secondary">
              No encontré «{q}» en el manual. Prueba con otra palabra.
            </p>
          )}
          {capitulos.map((c) => (
            <section key={c.id} id={c.id} className="scroll-mt-[60px] break-inside-avoid-page">
              <h2 className="mb-1 flex items-center gap-2 text-[19px] font-medium" style={{ color: c.color }}>
                <span>{c.emoji}</span> {c.titulo}
              </h2>
              <p className="mb-3 text-sm text-text-secondary">{c.resumen}</p>
              <div className="space-y-3">
                {c.secciones.map((s) => (
                  <article
                    key={s.id}
                    id={`${c.id}-${s.id}`}
                    className="scroll-mt-[60px] break-inside-avoid rounded border border-linea bg-white p-4 shadow-[0_1px_3px_rgba(0,0,0,0.05)]"
                    style={{ borderLeft: `4px solid ${c.color}` }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-[15px] font-medium text-text-main">{s.titulo}</h3>
                      {s.permiso && (
                        <span className="flex items-center gap-1 rounded-full bg-[#eceff1] px-2 py-0.5 text-[11px] text-[#455a64]" title="Permiso necesario">
                          <Lock className="h-3 w-3" /> {s.permiso}
                        </span>
                      )}
                    </div>
                    {s.intro && <p className="mt-1 text-sm text-text-secondary">{s.intro}</p>}
                    {s.pasos && (
                      <ol className="mt-2 space-y-1.5">
                        {s.pasos.map((p, i) => (
                          <li key={i} className="flex gap-2 text-sm text-text-main">
                            <span
                              className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white"
                              style={{ background: c.color }}
                            >
                              {i + 1}
                            </span>
                            <span>{p}</span>
                          </li>
                        ))}
                      </ol>
                    )}
                    {s.puntos && (
                      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-text-main marker:text-text-secondary">
                        {s.puntos.map((p, i) => (
                          <li key={i}>{p}</li>
                        ))}
                      </ul>
                    )}
                    {s.ojo?.map((o, i) => (
                      <p key={i} className="mt-2 flex gap-2 rounded-sm bg-[#fff8e1] px-3 py-2 text-[13px] text-[#6d4c00]">
                        <Lightbulb className="mt-0.5 h-4 w-4 shrink-0" /> {o}
                      </p>
                    ))}
                  </article>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
};
