/**
 * Módulo de Inventarios: lista de inventarios por sede, abrir uno nuevo con el
 * stock de HioPOS, entrar a contar / ver novedades y los pesos de botellas.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { ClipboardList, FileUp, Loader2, Plus, Scale, Trash2 } from 'lucide-react';
import { useRol } from '../AuthGate';
import {
  abrirConteo,
  eliminarConteo,
  filtrarPorSede,
  leerStockHioPOS,
  listarConteos,
  misSedes,
  type ConteoResumen,
  type FilaStock,
} from '../../lib/conteos';
import { ConteoDetalle } from './ConteoDetalle';
import { PesosBotellas } from './PesosBotellas';
import { EstadoChip } from './EstadoChip';

const hoyBogota = () => new Date(Date.now() - 5 * 3600 * 1000).toISOString().slice(0, 10);
const fechaLarga = (f: string) =>
  new Date(`${f}T12:00:00`).toLocaleDateString('es-CO', { day: '2-digit', month: 'short', year: 'numeric' });

/** Formulario para abrir un inventario subiendo el stock de HioPOS. */
const AbrirInventario: React.FC<{ sedes: string[]; onAbierto: (id: number) => void; onCancelar: () => void }> = ({
  sedes,
  onAbierto,
  onCancelar,
}) => {
  const [sede, setSede] = useState(sedes.length === 1 ? sedes[0] : '');
  const [fecha, setFecha] = useState(hoyBogota());
  const [nombre, setNombre] = useState('');
  const [archivo, setArchivo] = useState<File | null>(null);
  const [filas, setFilas] = useState<FilaStock[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const elegirArchivo = async (f: File | null) => {
    setArchivo(f);
    setFilas(null);
    setError(null);
    if (!f) return;
    try {
      setFilas(await leerStockHioPOS(f));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  // Artículos de la sede elegida (si el archivo trae varios almacenes).
  const filasSede = useMemo(() => {
    if (!filas || !sede) return null;
    try {
      return filtrarPorSede(filas, sede);
    } catch (e) {
      return e as Error;
    }
  }, [filas, sede]);

  const abrir = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!archivo || !filasSede || filasSede instanceof Error) return;
    setOcupado(true);
    setError(null);
    try {
      onAbierto(await abrirConteo(sede, fecha, nombre.trim(), archivo.name, filasSede));
    } catch (er) {
      setError((er as Error).message);
    } finally {
      setOcupado(false);
    }
  };

  const campo = 'mt-1 h-9 w-full rounded-sm border border-linea bg-white px-2.5 text-sm';
  return (
    <form onSubmit={abrir} className="space-y-4 rounded border border-linea bg-white p-5 shadow-[0_1px_3px_rgba(0,0,0,0.06)]" style={{ borderTop: '4px solid #1976d2' }}>
      <h3 className="text-[16px] font-medium text-tinta">Abrir inventario</h3>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <label className="text-xs text-text-secondary">
          Sede
          <select required value={sede} onChange={(e) => setSede(e.target.value)} className={campo}>
            <option value="">Elige la sede…</option>
            {sedes.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-text-secondary">
          Fecha del inventario
          <input type="date" required value={fecha} onChange={(e) => setFecha(e.target.value)} className={campo} />
        </label>
        <label className="text-xs text-text-secondary">
          Nombre (opcional)
          <input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Ej.: Cierre de noviembre" className={campo} />
        </label>
      </div>
      <label className="block text-xs text-text-secondary">
        Stock de HioPOS a esa fecha (CSV o Excel)
        <span className="mt-1 flex cursor-pointer items-center gap-3 rounded border border-dashed border-marca/50 bg-marca-suave/40 px-4 py-3 text-sm text-tinta-2 hover:bg-marca-suave">
          <FileUp className="h-5 w-5 shrink-0" />
          {archivo ? archivo.name : 'Elegir archivo del stock de HioPOS'}
          <input type="file" accept=".csv,.txt,.xlsx,.xls" className="sr-only" onChange={(e) => elegirArchivo(e.target.files?.[0] ?? null)} />
        </span>
      </label>
      {filasSede instanceof Error && <p className="rounded-sm bg-[#fdecea] px-3 py-2 text-sm text-[#b71c1c]">{filasSede.message}</p>}
      {filasSede && !(filasSede instanceof Error) && (
        <p className="rounded-sm bg-[#e8f5e9] px-3 py-2 text-sm text-[#1b5e20]">
          {filasSede.length} artículos leídos para {sede}
          {filasSede[0]?.fecha ? ` (stock del ${fechaLarga(filasSede[0].fecha)}, el más reciente del archivo)` : ''}. La sede los
          contará sin ver el teórico; al cerrar verá sus novedades.
        </p>
      )}
      {error && <p className="rounded-sm bg-[#fdecea] px-3 py-2 text-sm text-[#b71c1c]">{error}</p>}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={ocupado || !filasSede || filasSede instanceof Error}
          className="flex h-9 items-center gap-2 rounded-sm bg-marca px-4 text-sm font-medium text-white hover:bg-marca-hover disabled:opacity-50"
        >
          {ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : <ClipboardList className="h-4 w-4" />}
          Abrir y empezar a contar
        </button>
        <button type="button" onClick={onCancelar} className="h-9 px-3 text-sm text-text-secondary">
          Cancelar
        </button>
      </div>
    </form>
  );
};

type Vista = { tipo: 'lista' } | { tipo: 'conteo'; id: number } | { tipo: 'pesos' };

export const ModuloInventarios: React.FC = () => {
  const rol = useRol();
  const [vista, setVista] = useState<Vista>({ tipo: 'lista' });
  const [conteos, setConteos] = useState<ConteoResumen[] | null>(null);
  const [sedes, setSedes] = useState<string[]>([]);
  const [filtroSede, setFiltroSede] = useState('');
  const [abriendo, setAbriendo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmarEliminar, setConfirmarEliminar] = useState<number | null>(null);
  const puedeContar = rol === 'admin' || rol === 'editor' || rol === 'sede';

  const cargar = () => {
    setError(null);
    listarConteos()
      .then(setConteos)
      .catch((e) => {
        setError((e as Error).message);
        setConteos([]);
      });
  };
  useEffect(() => {
    cargar();
    misSedes().then(setSedes).catch(() => setSedes([]));
  }, []);

  const visibles = useMemo(() => (conteos ?? []).filter((c) => !filtroSede || c.sede === filtroSede), [conteos, filtroSede]);
  const sedesLista = useMemo(() => [...new Set((conteos ?? []).map((c) => c.sede))].sort(), [conteos]);

  if (vista.tipo === 'conteo')
    return (
      <ConteoDetalle
        id={vista.id}
        onVolver={() => {
          setVista({ tipo: 'lista' });
          cargar();
        }}
      />
    );
  if (vista.tipo === 'pesos') return <PesosBotellas onVolver={() => setVista({ tipo: 'lista' })} />;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-[19px] font-medium text-tinta">Inventarios por sede</h2>
          <p className="text-xs text-text-secondary">
            Cada sede cuenta aquí su inventario. Los conteos se suman, el teórico no se ve mientras se cuenta y al cerrar
            queda bloqueado y pasa al Cruce.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setVista({ tipo: 'pesos' })}
            className="flex h-9 items-center gap-2 rounded-sm border border-marca bg-white px-3 text-sm font-medium text-marca hover:bg-marca-suave"
          >
            <Scale className="h-4 w-4" /> Pesos de botellas
          </button>
          {puedeContar && !abriendo && (
            <button
              onClick={() => setAbriendo(true)}
              disabled={!sedes.length}
              title={sedes.length ? '' : 'No tienes sedes asignadas'}
              className="flex h-9 items-center gap-2 rounded-sm bg-marca px-4 text-sm font-medium text-white hover:bg-marca-hover disabled:opacity-50"
            >
              <Plus className="h-4 w-4" /> Abrir inventario
            </button>
          )}
        </div>
      </div>

      {abriendo && (
        <AbrirInventario
          sedes={sedes}
          onCancelar={() => setAbriendo(false)}
          onAbierto={(id) => {
            setAbriendo(false);
            setVista({ tipo: 'conteo', id });
          }}
        />
      )}
      {error && <p className="rounded-sm bg-[#fdecea] px-3 py-2 text-sm text-[#b71c1c]">{error}</p>}

      <div className="rounded border border-linea bg-white p-4 shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
        <div className="mb-3 flex items-center gap-3">
          <label className="text-xs text-text-secondary">
            Sede{' '}
            <select value={filtroSede} onChange={(e) => setFiltroSede(e.target.value)} className="ml-1 h-8 rounded-sm border border-linea bg-white px-2 text-sm">
              <option value="">Todas</option>
              {sedesLista.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
        </div>
        {conteos === null ? (
          <div className="flex justify-center py-10">
            <Loader2 className="h-6 w-6 animate-spin text-marca" />
          </div>
        ) : !visibles.length ? (
          <p className="py-10 text-center text-sm text-text-secondary">
            Todavía no hay inventarios. {puedeContar ? 'Pulsa "Abrir inventario" para empezar.' : ''}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs">
                  <th className="px-3 py-2">Fecha</th>
                  <th className="px-3 py-2">Sede</th>
                  <th className="px-3 py-2">Nombre</th>
                  <th className="px-3 py-2">Estado</th>
                  <th className="px-3 py-2">Avance</th>
                  <th className="px-3 py-2 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {visibles.map((c) => {
                  const pct = c.articulos ? Math.round((c.contados / c.articulos) * 100) : 0;
                  return (
                    <tr key={c.id} className="border-b border-linea">
                      <td className="px-3 py-2 whitespace-nowrap">{fechaLarga(c.fecha)}</td>
                      <td className="px-3 py-2">{c.sede}</td>
                      <td className="px-3 py-2 text-text-secondary">{c.nombre || `Inventario #${c.id}`}</td>
                      <td className="px-3 py-2">
                        <EstadoChip estado={c.estado} />
                        {c.estado === 'CERRADO' && c.cerrado_por && (
                          <span className="ml-2 text-[11px] text-text-secondary">por {c.cerrado_por}</span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-2">
                          <div className="h-2 w-28 overflow-hidden rounded-full bg-[#eceff1]">
                            <div className="h-full rounded-full bg-marca" style={{ width: `${pct}%` }} />
                          </div>
                          <span className="text-xs tabular-nums text-text-secondary">
                            {c.contados}/{c.articulos}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex justify-end gap-1.5">
                          <button
                            onClick={() => setVista({ tipo: 'conteo', id: c.id })}
                            className="h-8 rounded-sm bg-marca px-3 text-xs font-medium text-white hover:bg-marca-hover"
                          >
                            {c.estado === 'ABIERTO' && puedeContar ? 'Contar' : 'Ver novedades'}
                          </button>
                          {rol === 'admin' &&
                            (confirmarEliminar === c.id ? (
                              <>
                                <button
                                  onClick={() =>
                                    eliminarConteo(c.id)
                                      .then(() => {
                                        setConfirmarEliminar(null);
                                        cargar();
                                      })
                                      .catch((e) => setError((e as Error).message))
                                  }
                                  className="h-8 rounded-sm bg-[#d32f2f] px-2 text-xs font-medium text-white"
                                >
                                  Sí, eliminar
                                </button>
                                <button onClick={() => setConfirmarEliminar(null)} className="h-8 px-1.5 text-xs text-text-secondary">
                                  No
                                </button>
                              </>
                            ) : (
                              <button
                                onClick={() => setConfirmarEliminar(c.id)}
                                title="Eliminar inventario (también sale del Cruce)"
                                aria-label={`Eliminar inventario ${c.id}`}
                                className="flex h-8 items-center rounded-sm border border-linea px-2 text-[#d32f2f] hover:bg-[#fdecea]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            ))}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
