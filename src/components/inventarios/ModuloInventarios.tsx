/**
 * Módulo de Inventarios: lista de inventarios por sede, abrir uno nuevo con el
 * stock de HioPOS, entrar a contar / ver novedades, el calendario de
 * inventarios programados y los pesos de botellas.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { BellRing, CalendarDays, ClipboardList, FileDown, FileUp, List, Loader2, Plus, RefreshCw, Scale, Settings2, Trash2 } from 'lucide-react';
import { usePuede, useRol } from '../AuthGate';
import {
  abrirConteo,
  descargarCsvPos,
  eliminarConteo,
  filtrarCiclico,
  filtrarPorSede,
  leerCalendario,
  leerCiclicos,
  leerStockHioPOS,
  listarConteos,
  marcaDeSede,
  marcarPos,
  misSedes,
  pedirSubirRobot,
  vincularProgramacion,
  type ConteoResumen,
  type EventoCalendario,
  type FilaStock,
} from '../../lib/conteos';
import { ConteoDetalle } from './ConteoDetalle';
import { PesosBotellas } from './PesosBotellas';
import { BaseInventarios } from './BaseInventarios';
import { EstadoChip } from './EstadoChip';
import { CalendarioInventarios } from './CalendarioInventarios';
import { EstadoRobot } from './EstadoRobot';

const hoyBogota = () => new Date(Date.now() - 5 * 3600 * 1000).toISOString().slice(0, 10);
const fechaLarga = (f: string) =>
  new Date(`${f}T12:00:00`).toLocaleDateString('es-CO', { day: '2-digit', month: 'short', year: 'numeric' });

/** Formulario para abrir un inventario subiendo el stock de HioPOS (libre o desde el calendario). */
const AbrirInventario: React.FC<{ sedes: string[]; programado?: EventoCalendario | null; onAbierto: (id: number) => void; onCancelar: () => void }> = ({
  sedes,
  programado,
  onAbierto,
  onCancelar,
}) => {
  const [sede, setSede] = useState(programado?.sede ?? (sedes.length === 1 ? sedes[0] : ''));
  const [fecha, setFecha] = useState(programado?.fecha ?? hoyBogota());
  const [nombre, setNombre] = useState(programado?.nombre ?? '');
  const [archivo, setArchivo] = useState<File | null>(null);
  const [filas, setFilas] = useState<FilaStock[] | null>(null);
  const [tipo, setTipo] = useState<'COMPLETO' | 'CICLICO'>(programado?.tipo ?? 'CICLICO');
  const [ciclicos, setCiclicos] = useState<Awaited<ReturnType<typeof leerCiclicos>> | null>(null);
  useEffect(() => {
    leerCiclicos().then(setCiclicos).catch(() => setCiclicos(new Map()));
  }, []);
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

  const marca = sede && ciclicos ? marcaDeSede(sede, [...ciclicos.keys()]) : null;
  const listaCiclico = marca ? ciclicos?.get(marca) ?? [] : [];

  // Artículos de la sede elegida (si el archivo trae varios almacenes) y, en el cíclico, solo los de la lista.
  const filasSede = useMemo(() => {
    if (!filas || !sede) return null;
    try {
      const deSede = filtrarPorSede(filas, sede);
      if (tipo === 'COMPLETO') return deSede;
      if (!listaCiclico.length) return new Error(`No hay lista de inventario cíclico para ${sede}. Pide al administrador que la suba en "Base y cíclicos".`);
      const r = filtrarCiclico(deSede, listaCiclico);
      if (!r.length) return new Error('Ningún producto del archivo está en la lista del cíclico.');
      return r;
    } catch (e) {
      return e as Error;
    }
  }, [filas, sede, tipo, listaCiclico]);
  const faltanEnArchivo = tipo === 'CICLICO' && filasSede && !(filasSede instanceof Error) ? listaCiclico.length - filasSede.length : 0;

  const abrir = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!archivo || !filasSede || filasSede instanceof Error) return;
    setOcupado(true);
    setError(null);
    try {
      const id = await abrirConteo(sede, fecha, nombre.trim(), archivo.name, filasSede, tipo);
      if (programado?.programacion_id) await vincularProgramacion(id, programado.programacion_id, programado.fecha);
      onAbierto(id);
    } catch (er) {
      setError((er as Error).message);
    } finally {
      setOcupado(false);
    }
  };

  const campo = 'mt-1 h-9 w-full rounded-sm border border-linea bg-white px-2.5 text-sm';
  return (
    <form onSubmit={abrir} className="space-y-4 rounded border border-linea bg-white p-5 shadow-[0_1px_3px_rgba(0,0,0,0.06)]" style={{ borderTop: '4px solid #1976d2' }}>
      <h3 className="text-[16px] font-medium text-tinta">{programado ? 'Abrir inventario programado' : 'Abrir inventario'}</h3>
      {programado && (
        <p className="-mt-2 rounded-sm bg-[#fff3e0] px-3 py-2 text-sm text-[#bf360c]">
          Programado para {programado.sede} el {fechaLarga(programado.fecha)}
          {programado.hora ? ` a las ${programado.hora.slice(0, 5)}` : ''}. Sube el stock de HioPOS de hoy para empezar a contar.
        </p>
      )}
      <div className={`inline-flex overflow-hidden rounded-sm border border-linea text-sm ${programado ? 'pointer-events-none opacity-60' : ''}`} role="radiogroup" aria-label="Tipo de inventario">
        {(
          [
            ['CICLICO', 'Cíclico semanal'],
            ['COMPLETO', 'Completo'],
          ] as const
        ).map(([v, t]) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={tipo === v}
            onClick={() => setTipo(v)}
            className={`h-9 px-4 ${tipo === v ? 'bg-marca font-medium text-white' : 'bg-white text-text-secondary hover:bg-fondo'}`}
          >
            {t}
          </button>
        ))}
      </div>
      <p className="-mt-2 text-xs text-text-secondary">
        {tipo === 'CICLICO'
          ? `Solo se cuentan los productos de la lista cíclica${marca ? ` de ${marca} (${listaCiclico.length} productos)` : ''}. Puedes subir el stock completo de HioPOS: la app deja solo los de la lista.`
          : 'Se cuentan todos los productos del stock de HioPOS.'}
      </p>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <label className="text-xs text-text-secondary">
          Sede
          <select required value={sede} disabled={!!programado} onChange={(e) => setSede(e.target.value)} className={campo}>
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
          {filasSede.length} artículos {tipo === 'CICLICO' ? 'del cíclico ' : ''}para {sede}
          {filasSede[0]?.fecha ? ` (stock del ${fechaLarga(filasSede[0].fecha)}, el más reciente del archivo)` : ''}. Bar y Cocina
          cuentan cada uno lo suyo y ven el semáforo de cada producto apenas lo cuentan.
          {faltanEnArchivo > 0 && ` Ojo: ${faltanEnArchivo} productos de la lista no vienen en el archivo.`}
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

type Vista = { tipo: 'lista' } | { tipo: 'calendario' } | { tipo: 'conteo'; id: number; volver: 'lista' | 'calendario' } | { tipo: 'pesos' } | { tipo: 'base' };

export const ModuloInventarios: React.FC = () => {
  const rol = useRol();
  const [vista, setVista] = useState<Vista>({ tipo: 'lista' });
  const [conteos, setConteos] = useState<ConteoResumen[] | null>(null);
  const [sedes, setSedes] = useState<string[]>([]);
  const [filtroSede, setFiltroSede] = useState('');
  const [abriendo, setAbriendo] = useState(false);
  const [programado, setProgramado] = useState<EventoCalendario | null>(null);
  const [tocaHoy, setTocaHoy] = useState<EventoCalendario[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [confirmarEliminar, setConfirmarEliminar] = useState<number | null>(null);
  const puede = usePuede();
  const puedeContar = puede('inv.contar');

  const cargar = () => {
    setError(null);
    listarConteos()
      .then(setConteos)
      .catch((e) => {
        setError((e as Error).message);
        setConteos([]);
      });
  };
  // Programados de los últimos 7 días que siguen sin abrir en las sedes del usuario.
  const cargarTocaHoy = (mias: string[]) => {
    const hoy = hoyBogota();
    const hace7 = new Date(new Date(`${hoy}T12:00:00`).getTime() - 7 * 864e5).toISOString().slice(0, 10);
    leerCalendario(hace7, hoy)
      .then((ev) => setTocaHoy(ev.filter((e) => (e.estado === 'PENDIENTE' || e.estado === 'VENCIDO') && e.programacion_id && mias.includes(e.sede)).reverse()))
      .catch(() => setTocaHoy([]));
  };
  useEffect(() => {
    cargar();
    misSedes()
      .then((s) => {
        setSedes(s);
        cargarTocaHoy(s);
      })
      .catch(() => setSedes([]));
  }, []);
  const abrirProgramado = (e: EventoCalendario) => {
    setProgramado(e);
    setAbriendo(true);
    setVista({ tipo: 'lista' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const visibles = useMemo(() => (conteos ?? []).filter((c) => !filtroSede || c.sede === filtroSede), [conteos, filtroSede]);
  const sedesLista = useMemo(() => [...new Set((conteos ?? []).map((c) => c.sede))].sort(), [conteos]);

  if (vista.tipo === 'conteo')
    return (
      <ConteoDetalle
        id={vista.id}
        onVolver={() => {
          setVista({ tipo: vista.volver });
          cargar();
          cargarTocaHoy(sedes);
        }}
      />
    );
  if (vista.tipo === 'pesos') return <PesosBotellas onVolver={() => setVista({ tipo: 'lista' })} />;
  if (vista.tipo === 'base') return <BaseInventarios onVolver={() => setVista({ tipo: 'lista' })} />;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-[19px] font-medium text-tinta">Inventarios por sede</h2>
          <p className="text-xs text-text-secondary">
            Cada sede cuenta aquí su inventario (cíclico semanal o completo). Bar y Cocina cuentan cada uno lo suyo, los
            conteos se suman y el semáforo sale apenas se cuenta cada producto. Al cerrar queda bloqueado y pasa al Cruce.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {puede('inv.base') && (
            <button
              onClick={() => setVista({ tipo: 'base' })}
              className="flex h-9 items-center gap-2 rounded-sm border border-marca bg-white px-3 text-sm font-medium text-marca hover:bg-marca-suave"
            >
              <Settings2 className="h-4 w-4" /> Base y cíclicos
            </button>
          )}
          <button
            onClick={cargar}
            title="Actualizar"
            aria-label="Actualizar lista"
            className="flex h-9 items-center rounded-sm border border-linea bg-white px-2.5 text-text-secondary hover:text-text-main"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
          <button
            onClick={() => setVista({ tipo: 'pesos' })}
            className="flex h-9 items-center gap-2 rounded-sm border border-marca bg-white px-3 text-sm font-medium text-marca hover:bg-marca-suave"
          >
            <Scale className="h-4 w-4" /> Pesos de botellas
          </button>
          {puedeContar && !abriendo && (
            <button
              onClick={() => {
                setProgramado(null);
                setAbriendo(true);
                setVista({ tipo: 'lista' });
              }}
              disabled={!sedes.length}
              title={sedes.length ? '' : 'No tienes sedes asignadas'}
              className="flex h-9 items-center gap-2 rounded-sm bg-marca px-4 text-sm font-medium text-white hover:bg-marca-hover disabled:opacity-50"
            >
              <Plus className="h-4 w-4" /> Abrir inventario
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
      <div className="inline-flex overflow-hidden rounded-sm border border-linea text-sm" role="tablist">
        {(
          [
            ['lista', 'Inventarios', List],
            ['calendario', 'Calendario', CalendarDays],
          ] as const
        ).filter(([v]) => v !== 'calendario' || puede('inv.calendario')).map(([v, t, Icono]) => (
          <button
            key={v}
            role="tab"
            aria-selected={vista.tipo === v}
            onClick={() => setVista({ tipo: v })}
            className={`flex h-9 items-center gap-1.5 px-4 ${vista.tipo === v ? 'bg-marca font-medium text-white' : 'bg-white text-text-secondary hover:bg-fondo'}`}
          >
            <Icono className="h-4 w-4" /> {t}
          </button>
        ))}
      </div>
      <EstadoRobot />
      </div>

      {!abriendo && puedeContar && tocaHoy.length > 0 && (
        <div className="space-y-2 rounded border-2 border-[#ef6c00] bg-[#fff8f1] p-4" role="status">
          <p className="flex items-center gap-2 text-[15px] font-medium text-[#bf360c]">
            <BellRing className="h-5 w-5" /> {tocaHoy.length === 1 ? 'Tienes un inventario programado por abrir' : `Tienes ${tocaHoy.length} inventarios programados por abrir`}
          </p>
          {tocaHoy.map((e) => (
            <div key={`${e.programacion_id}-${e.fecha}`} className="flex flex-wrap items-center gap-3 text-sm">
              <span className="flex-1">
                <b>{e.sede}</b> · {e.tipo === 'CICLICO' ? 'Cíclico' : 'Completo'} · {e.estado === 'PENDIENTE' ? 'hoy' : `era el ${fechaLarga(e.fecha)} (atrasado)`}
                {e.hora ? ` · ${e.hora.slice(0, 5)}` : ''}
              </span>
              <button onClick={() => abrirProgramado(e)} className="flex h-8 items-center gap-1.5 rounded-sm bg-[#ef6c00] px-3 text-xs font-medium text-white hover:bg-[#e65100]">
                <ClipboardList className="h-3.5 w-3.5" /> Abrir ahora
              </button>
            </div>
          ))}
        </div>
      )}

      {abriendo && (
        <AbrirInventario
          key={programado ? `${programado.programacion_id}-${programado.fecha}` : 'libre'}
          sedes={sedes}
          programado={programado}
          onCancelar={() => {
            setAbriendo(false);
            setProgramado(null);
          }}
          onAbierto={(id) => {
            setAbriendo(false);
            setProgramado(null);
            setVista({ tipo: 'conteo', id, volver: 'lista' });
          }}
        />
      )}
      {error && <p className="rounded-sm bg-[#fdecea] px-3 py-2 text-sm text-[#b71c1c]">{error}</p>}

      {vista.tipo === 'calendario' ? (
        <CalendarioInventarios rol={rol} sedes={sedes} onVerConteo={(id) => setVista({ tipo: 'conteo', id, volver: 'calendario' })} onAbrirProgramado={abrirProgramado} />
      ) : (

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
                      <td className="px-3 py-2 text-text-secondary">
                        {c.nombre || `Inventario #${c.id}`}
                        {c.tipo === 'CICLICO' && (
                          <span className="ml-2 rounded-full bg-[#ede7f6] px-2 py-0.5 text-[10px] font-medium text-[#4527a0]">Cíclico</span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <EstadoChip estado={c.estado} />
                        {c.estado === 'CERRADO' && c.cerrado_por && (
                          <span className="ml-2 text-[11px] text-text-secondary">por {c.cerrado_por}</span>
                        )}
                        {c.estado === 'CERRADO' && !c.pos_estado && puede('inv.robot') && (
                          <button
                            onClick={() => pedirSubirRobot(c.id).then(cargar).catch((e) => setError((e as Error).message))}
                            className="mt-1 block text-[10px] text-marca underline"
                          >
                            🚀 Subir a HioPOS con el robot
                          </button>
                        )}
                        {c.estado === 'CERRADO' && c.pos_estado && (
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <span
                              className="rounded-full px-2 py-0.5 text-[10px] font-medium"
                              style={{
                                background: { LISTO: '#f3e5f5', PENDIENTE: '#fff3e0', REVISAR: '#e3f2fd', SUBIDO: '#e8f5e9', ERROR: '#fdecea', MANUAL: '#eceff1' }[c.pos_estado],
                                color: { LISTO: '#6a1b9a', PENDIENTE: '#bf360c', REVISAR: '#0d47a1', SUBIDO: '#1b5e20', ERROR: '#b71c1c', MANUAL: '#455a64' }[c.pos_estado],
                              }}
                              title={c.pos_estado === 'ERROR' || c.pos_estado === 'REVISAR' ? c.pos_error ?? '' : undefined}
                            >
                              {c.pos_estado === 'LISTO'
                                ? 'HioPOS: listo para cargar al ERP'
                                : c.pos_estado === 'PENDIENTE'
                                ? 'HioPOS: en cola del robot'
                                : c.pos_estado === 'REVISAR'
                                  ? 'HioPOS: listo para revisar y finalizar'
                                : c.pos_estado === 'SUBIDO'
                                  ? `En HioPOS: ${c.pos_documento ?? ''}`
                                  : c.pos_estado === 'ERROR'
                                    ? 'HioPOS: error al subir'
                                    : 'HioPOS: subido a mano'}
                            </span>
                            {puede('inv.robot') && (c.pos_estado === 'LISTO' || c.pos_estado === 'PENDIENTE' || c.pos_estado === 'ERROR' || c.pos_estado === 'REVISAR') && (
                              <button
                                onClick={() => marcarPos(c.id, 'MANUAL').then(cargar).catch((e) => setError((e as Error).message))}
                                className="text-[10px] text-text-secondary underline hover:text-text-main"
                                title="Si ya lo subiste a HioPOS a mano, márcalo para que el bot no lo vuelva a subir"
                              >
                                {c.pos_estado === 'REVISAR' ? 'Ya lo revisé y finalicé' : 'Ya lo subí a mano'}
                              </button>
                            )}
                            {puede('inv.robot') && (c.pos_estado === 'LISTO' || c.pos_estado === 'ERROR' || c.pos_estado === 'REVISAR') && (
                              <button
                                onClick={() => pedirSubirRobot(c.id).then(cargar).catch((e) => setError((e as Error).message))}
                                className="text-[10px] text-marca underline"
                                title="El robot del PC lo vuelve a subir a HioPOS"
                              >
                                {c.pos_estado === 'LISTO' ? '🚀 Cargar al ERP' : '🚀 Subir de nuevo con el robot'}
                              </button>
                            )}
                          </div>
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
                        {c.total_contado !== 0 && (
                          <p className="mt-1 text-xs text-text-secondary" title="Suma de todas las cantidades contadas, como el total del documento en HioPOS">
                            Total contado: <b className="tabular-nums text-text-main">{c.total_contado.toLocaleString('es-CO', { maximumFractionDigits: 3 })}</b>
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex justify-end gap-1.5">
                          <button
                            onClick={() => setVista({ tipo: 'conteo', id: c.id, volver: 'lista' })}
                            className="h-8 rounded-sm bg-marca px-3 text-xs font-medium text-white hover:bg-marca-hover"
                          >
                            {c.estado === 'ABIERTO' && puedeContar ? 'Contar' : 'Ver reporte'}
                          </button>
                          {puede('inv.descargar') && (
                          <button
                            onClick={() => descargarCsvPos(c.id, `POS ${c.sede} ${c.fecha}`).catch((e) => setError((e as Error).message))}
                            className="flex h-8 items-center gap-1 rounded-sm border border-linea bg-white px-2.5 text-xs text-text-secondary hover:text-text-main"
                            title="Archivo CSV para subir al POS: código de barras y contado"
                          >
                            <FileDown className="h-3.5 w-3.5" /> CSV POS
                          </button>
                          )}
                          {puede('inv.eliminar') &&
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
      )}
    </div>
  );
};
