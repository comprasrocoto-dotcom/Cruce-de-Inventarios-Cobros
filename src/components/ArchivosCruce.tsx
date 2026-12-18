/**
 * Archivos del Cruce: lista de los archivos de HioPOS subidos a la base, qué trae
 * cada uno (sedes, inventarios y líneas), y la opción de borrar un archivo entero
 * o un solo inventario de él.
 */
import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, Database, FileSpreadsheet, Loader2, Trash2 } from 'lucide-react';
import { borrarCarga, borrarInventario, listarCargas, type CargaArchivo } from '../lib/subirInventario';

const fecha = (s: string | null) => (s ? new Date(`${s.slice(0, 10)}T12:00:00`).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const fechaHora = (s: string) => new Date(s).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const n = (x: number) => x.toLocaleString('es-CO');

export const ArchivosCruce: React.FC<{ token: number; onCambio: () => void }> = ({ token, onCambio }) => {
  const [cargas, setCargas] = useState<CargaArchivo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [abierto, setAbierto] = useState<number | null>(null);
  const [confirmar, setConfirmar] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const cargar = () => listarCargas().then(setCargas).catch((e) => setError((e as Error).message));
  useEffect(() => {
    cargar();
  }, [token]);

  const hacer = async (fn: () => Promise<number>, texto: (k: number) => string) => {
    setOcupado(true);
    setError(null);
    setAviso(null);
    try {
      const k = await fn();
      setAviso(texto(k));
      setConfirmar(null);
      await cargar();
      onCambio();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <p className="flex items-center gap-1.5 text-[10px] font-bold tracking-widest text-[#5f6368] uppercase">
        <FileSpreadsheet className="h-3.5 w-3.5" /> Archivos cargados {cargas ? `(${cargas.length})` : ''}
      </p>
      {error && <p className="rounded-lg bg-[#fdecea] px-3 py-2 text-xs text-[#b71c1c]">{error}</p>}
      {aviso && <p className="rounded-lg bg-[#e8f5e9] px-3 py-2 text-xs text-[#1b5e20]">{aviso}</p>}
      {!cargas && !error && (
        <p className="flex items-center gap-2 text-xs text-[#5f6368]">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Cargando lista…
        </p>
      )}
      {cargas?.length === 0 && <p className="text-xs text-[#5f6368]">No hay archivos en la base.</p>}
      <ul className="flex max-h-[45vh] flex-col gap-2 overflow-y-auto pr-1">
        {cargas?.map((c) => {
          const clave = `c${c.id}`;
          return (
            <li key={c.id} className="rounded-xl border border-[#e0e0e0] bg-white p-3 text-xs">
              <div className="flex items-start gap-2">
                <button onClick={() => setAbierto(abierto === c.id ? null : c.id)} className="mt-0.5 text-[#5f6368]" aria-label="Ver inventarios del archivo">
                  {abierto === c.id ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                </button>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-text-main" title={c.archivo}>
                    {c.archivo}
                  </p>
                  <p className="text-[#5f6368]">
                    Subido el {fechaHora(c.subido_en)}
                    {c.subido_por ? ` por ${c.subido_por}` : ''}
                  </p>
                  <p className="text-[#5f6368]">
                    Inventarios del {fecha(c.desde)} al {fecha(c.hasta)} · <b className="text-text-main">{c.docs.length}</b> inventario(s) ·{' '}
                    <b className="text-text-main">{n(c.lineas)}</b> líneas
                    {c.lineas < c.filas && <span title="Otras líneas de este archivo se volvieron a subir en un archivo más nuevo y ahora pertenecen a ese"> (de {n(c.filas)})</span>}
                  </p>
                  {c.sedes && <p className="mt-0.5 text-[11px] text-[#1565c0]">{c.sedes.join(' · ')}</p>}
                </div>
                {confirmar === clave ? (
                  <div className="flex flex-col items-end gap-1">
                    <span className="text-[11px] text-[#b71c1c]">¿Borrar {n(c.lineas)} líneas?</span>
                    <div className="flex gap-1">
                      <button
                        disabled={ocupado}
                        onClick={() => hacer(() => borrarCarga(c.id), (k) => `Se borró «${c.archivo}» (${n(k)} líneas).`)}
                        className="rounded bg-[#d32f2f] px-2 py-1 font-bold text-white disabled:opacity-50"
                      >
                        Sí, borrar
                      </button>
                      <button onClick={() => setConfirmar(null)} className="px-1 text-[#5f6368] underline">
                        No
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    onClick={() => setConfirmar(clave)}
                    className="flex items-center gap-1 rounded border border-[#f5c6c2] px-2 py-1 text-[#d32f2f] hover:bg-[#fdecea]"
                    title="Borrar este archivo de la base"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Borrar
                  </button>
                )}
              </div>
              {abierto === c.id && (
                <ul className="mt-2 ml-6 divide-y divide-[#eceff1] border-t border-[#eceff1]">
                  {c.docs.map((d) => {
                    const k = `d${c.id}-${d.almacen}-${d.fecha}-${d.serie}`;
                    return (
                      <li key={k} className="flex items-center gap-2 py-1.5">
                        <span className="flex-1">
                          <b>{d.almacen}</b> · {fecha(d.fecha)} · {d.serie} · {n(d.lineas)} líneas
                        </span>
                        {confirmar === k ? (
                          <>
                            <button
                              disabled={ocupado}
                              onClick={() =>
                                hacer(() => borrarInventario(d.almacen, d.fecha, d.serie), (x) => `Se borró el inventario ${d.serie} de ${d.almacen} (${n(x)} líneas).`)
                              }
                              className="rounded bg-[#d32f2f] px-2 py-0.5 font-bold text-white disabled:opacity-50"
                            >
                              Borrar
                            </button>
                            <button onClick={() => setConfirmar(null)} className="text-[#5f6368] underline">
                              No
                            </button>
                          </>
                        ) : (
                          <button onClick={() => setConfirmar(k)} className="text-[#d32f2f] hover:text-[#b71c1c]" title="Borrar solo este inventario" aria-label="Borrar solo este inventario">
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      <div className="flex gap-2 rounded-xl border border-[#bbdefb] bg-[#e3f2fd] p-3 text-[11px] text-[#0d47a1]">
        <Database className="mt-0.5 h-4 w-4 shrink-0" />
        <p>
          <b>¿Dónde quedan guardados?</b> En la base de datos del Cruce (Supabase), no en tu computador. Al subir un archivo se leen sus líneas y se guardan
          ahí, marcadas con el archivo del que vienen; el archivo original no se guarda. Si subes un inventario que ya estaba, se actualiza (no se duplica) y
          esas líneas pasan al archivo más nuevo. Todos los usuarios ven la misma base.
        </p>
      </div>
    </div>
  );
};
