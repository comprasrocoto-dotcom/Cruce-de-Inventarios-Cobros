/**
 * Calendario de inventarios: administrador/editor programan inventarios por sede
 * (una vez o cada semana, a una hora). El día que toca, el inventario aparece como
 * "Toca hoy" y la sede lo abre subiendo el stock de HioPOS; queda ligado a la
 * programación. También muestra los inventarios hechos sin programar.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Bot, CalendarPlus, ChevronLeft, ChevronRight, ClipboardList, Loader2, Trash2, X } from 'lucide-react';
import { borrarProgramacion, leerCalendario, leerLogBot, pedirAbrirRobot, programarInventario, todasLasSedes, type EventoCalendario, type LogBot } from '../../lib/conteos';

export const ESTADO_EVENTO: Record<EventoCalendario['estado'], { t: string; bg: string; fg: string }> = {
  PROGRAMADO: { t: 'Programado', bg: '#e3f2fd', fg: '#0d47a1' },
  PENDIENTE: { t: 'Toca hoy', bg: '#fff3e0', fg: '#bf360c' },
  VENCIDO: { t: 'No se hizo', bg: '#fdecea', fg: '#b71c1c' },
  ABIERTO: { t: 'Contando', bg: '#fffde7', fg: '#8d6e00' },
  CERRADO: { t: 'Cerrado', bg: '#e8f5e9', fg: '#1b5e20' },
};

const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const hoyBogota = () => new Date(Date.now() - 5 * 3600 * 1000).toISOString().slice(0, 10);
const hora12 = (h: string | null) => {
  if (!h) return '';
  const [hh, mm] = h.split(':').map(Number);
  return `${((hh + 11) % 12) + 1}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'a. m.' : 'p. m.'}`;
};
const fechaLarga = (f: string) => new Date(`${f}T12:00:00`).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' });
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const tipoTxt = (t: string) => (t === 'CICLICO' ? 'Cíclico' : 'Completo');

/** Formulario para programar (solo administrador/editor). */
const Programar: React.FC<{ sedes: string[]; fechaInicial: string; onListo: () => void; onCancelar: () => void }> = ({ sedes, fechaInicial, onListo, onCancelar }) => {
  const [elegidas, setElegidas] = useState<string[]>([]);
  const [tipo, setTipo] = useState<'CICLICO' | 'COMPLETO'>('CICLICO');
  const [fecha, setFecha] = useState(fechaInicial);
  const [hora, setHora] = useState('07:00');
  const [repetir, setRepetir] = useState<'NO' | 'SEMANAL'>('SEMANAL');
  const [hasta, setHasta] = useState('');
  const [nombre, setNombre] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const dia = new Date(`${fecha}T12:00:00`).toLocaleDateString('es-CO', { weekday: 'long' });

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!elegidas.length) return setError('Elige al menos una sede.');
    setOcupado(true);
    setError(null);
    try {
      await programarInventario({ sedes: elegidas, tipo, fecha, hora, repetir, hasta: repetir === 'SEMANAL' && hasta ? hasta : null, nombre: nombre.trim() });
      onListo();
    } catch (er) {
      setError((er as Error).message);
    } finally {
      setOcupado(false);
    }
  };

  const campo = 'mt-1 h-9 w-full rounded-sm border border-linea bg-white px-2.5 text-sm';
  const seg = (activo: boolean) => `h-9 px-4 ${activo ? 'bg-marca font-medium text-white' : 'bg-white text-text-secondary hover:bg-fondo'}`;
  return (
    <form onSubmit={guardar} className="space-y-4 rounded border border-linea bg-white p-5 shadow-[0_1px_3px_rgba(0,0,0,0.06)]" style={{ borderTop: '4px solid #1976d2' }}>
      <h3 className="text-[16px] font-medium text-tinta">Programar inventario</h3>
      <div>
        <p className="text-xs text-text-secondary">Sedes</p>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {sedes.map((s) => {
            const on = elegidas.includes(s);
            return (
              <button
                key={s}
                type="button"
                aria-pressed={on}
                onClick={() => setElegidas(on ? elegidas.filter((x) => x !== s) : [...elegidas, s])}
                className={`rounded-full border px-3 py-1 text-xs ${on ? 'border-marca bg-marca text-white' : 'border-linea bg-white text-text-secondary hover:bg-fondo'}`}
              >
                {s}
              </button>
            );
          })}
          {sedes.length > 1 && (
            <button type="button" onClick={() => setElegidas(elegidas.length === sedes.length ? [] : sedes)} className="px-2 text-xs text-marca underline">
              {elegidas.length === sedes.length ? 'Ninguna' : 'Todas'}
            </button>
          )}
        </div>
      </div>
      <div className="flex flex-wrap gap-4">
        <div className="inline-flex overflow-hidden rounded-sm border border-linea text-sm" role="radiogroup" aria-label="Tipo">
          <button type="button" role="radio" aria-checked={tipo === 'CICLICO'} onClick={() => setTipo('CICLICO')} className={seg(tipo === 'CICLICO')}>
            Cíclico
          </button>
          <button type="button" role="radio" aria-checked={tipo === 'COMPLETO'} onClick={() => setTipo('COMPLETO')} className={seg(tipo === 'COMPLETO')}>
            Completo
          </button>
        </div>
        <div className="inline-flex overflow-hidden rounded-sm border border-linea text-sm" role="radiogroup" aria-label="Repetir">
          <button type="button" role="radio" aria-checked={repetir === 'SEMANAL'} onClick={() => setRepetir('SEMANAL')} className={seg(repetir === 'SEMANAL')}>
            Cada semana
          </button>
          <button type="button" role="radio" aria-checked={repetir === 'NO'} onClick={() => setRepetir('NO')} className={seg(repetir === 'NO')}>
            Una sola vez
          </button>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <label className="text-xs text-text-secondary">
          {repetir === 'SEMANAL' ? 'Desde (primer día)' : 'Fecha'}
          <input type="date" required value={fecha} onChange={(e) => setFecha(e.target.value)} className={campo} />
        </label>
        <label className="text-xs text-text-secondary">
          Hora
          <input type="time" required value={hora} onChange={(e) => setHora(e.target.value)} className={campo} />
        </label>
        {repetir === 'SEMANAL' && (
          <label className="text-xs text-text-secondary">
            Hasta (opcional)
            <input type="date" value={hasta} min={fecha} onChange={(e) => setHasta(e.target.value)} className={campo} />
          </label>
        )}
        <label className="text-xs text-text-secondary">
          Nombre (opcional)
          <input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Ej.: Cíclico semanal" className={campo} />
        </label>
      </div>
      <p className="text-xs text-text-secondary">
        {repetir === 'SEMANAL'
          ? `Se repite todos los ${dia} a las ${hora12(hora)}${hasta ? ` hasta el ${fechaLarga(hasta)}` : ', sin fecha final'}.`
          : `Una sola vez, el ${fechaLarga(fecha)} a las ${hora12(hora)}.`}{' '}
        Ese día la sede lo ve como "Toca hoy" y lo abre subiendo el stock de HioPOS.
      </p>
      {error && <p className="rounded-sm bg-[#fdecea] px-3 py-2 text-sm text-[#b71c1c]">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={ocupado} className="flex h-9 items-center gap-2 rounded-sm bg-marca px-4 text-sm font-medium text-white hover:bg-marca-hover disabled:opacity-50">
          {ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : <CalendarPlus className="h-4 w-4" />} Programar
        </button>
        <button type="button" onClick={onCancelar} className="h-9 px-3 text-sm text-text-secondary">
          Cancelar
        </button>
      </div>
    </form>
  );
};

/** Últimos movimientos del bot de HioPOS (solo administrador/editor). */
const PanelBot: React.FC = () => {
  const [log, setLog] = useState<LogBot[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    leerLogBot()
      .then(setLog)
      .catch((e) => setError((e as Error).message));
  }, []);
  const cuando = (s: string) => new Date(s).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  return (
    <div className="rounded border border-linea bg-white p-4 shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
      <h3 className="mb-1 flex items-center gap-2 text-[15px] font-medium text-tinta">
        <Bot className="h-4 w-4" /> Bot de HioPOS
      </h3>
      <p className="mb-2 text-xs text-text-secondary">
        Robot del PC (C:\robot-hiopos\ROBOT_INVENTARIOS): cuando llega la hora programada baja el stock de HioPOS y abre el inventario;
        cuando se cierra, lo sube a HioPOS y lo regulariza (cíclico: solo cambia lo contado; completo: lo no contado queda en 0).
      </p>
      {error && <p className="text-sm text-[#b71c1c]">{error}</p>}
      {log === null ? (
        !error && <Loader2 className="h-4 w-4 animate-spin text-marca" />
      ) : !log.length ? (
        <p className="text-sm text-text-secondary">Todavía no ha hecho nada.</p>
      ) : (
        <ul className="divide-y divide-linea text-sm">
          {log.map((l) => (
            <li key={l.id} className="flex flex-wrap gap-x-3 py-1.5">
              <span className="w-28 shrink-0 text-xs text-text-secondary">{cuando(l.en)}</span>
              <span className={`w-16 shrink-0 text-xs font-medium ${l.ok ? 'text-[#1b5e20]' : 'text-[#b71c1c]'}`}>{l.accion}</span>
              <span className="min-w-0 flex-1 break-words text-xs">
                {l.conteo_id ? `#${l.conteo_id} · ` : ''}
                {l.detalle}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export const CalendarioInventarios: React.FC<{
  rol: string | null;
  sedes: string[];
  onVerConteo: (id: number) => void;
  onAbrirProgramado: (ev: EventoCalendario) => void;
}> = ({ rol, sedes, onVerConteo, onAbrirProgramado }) => {
  const admin = rol === 'admin' || rol === 'editor';
  const puedeContar = admin || rol === 'sede';
  const hoy = hoyBogota();
  const [mes, setMes] = useState(() => new Date(`${hoy.slice(0, 7)}-01T12:00:00`));
  const [eventos, setEventos] = useState<EventoCalendario[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dia, setDia] = useState<string | null>(hoy);
  const [programando, setProgramando] = useState(false);
  const [sedesTodas, setSedesTodas] = useState<string[]>(sedes);
  const [filtroSede, setFiltroSede] = useState('');
  const [quitar, setQuitar] = useState<number | null>(null);
  const [pedidos, setPedidos] = useState<Set<string>>(new Set());

  // Cuadrícula del mes: de lunes a domingo, 6 semanas como máximo.
  const celdas = useMemo(() => {
    const ini = new Date(mes);
    ini.setDate(1 - ((ini.getDay() + 6) % 7));
    const fin = new Date(mes.getFullYear(), mes.getMonth() + 1, 0, 12);
    const out: string[] = [];
    for (const d = new Date(ini); d <= fin || out.length % 7; d.setDate(d.getDate() + 1)) out.push(iso(d));
    return out;
  }, [mes]);

  const cargar = () => {
    setError(null);
    leerCalendario(celdas[0], celdas[celdas.length - 1])
      .then(setEventos)
      .catch((e) => {
        setError((e as Error).message);
        setEventos([]);
      });
  };
  useEffect(() => {
    setEventos(null);
    cargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [celdas]);
  useEffect(() => {
    if (admin) todasLasSedes().then((s) => setSedesTodas([...new Set([...s, ...sedes])].sort())).catch(() => undefined);
  }, [admin, sedes]);

  const visibles = (eventos ?? []).filter((e) => !filtroSede || e.sede === filtroSede);
  const porDia = useMemo(() => {
    const m = new Map<string, EventoCalendario[]>();
    for (const e of visibles) m.set(e.fecha, [...(m.get(e.fecha) ?? []), e]);
    return m;
  }, [visibles]);
  const sedesFiltro = [...new Set((eventos ?? []).map((e) => e.sede))].sort();
  const mesKey = iso(mes).slice(0, 7);
  const agenda = dia ? porDia.get(dia) ?? [] : visibles.filter((e) => e.fecha.startsWith(mesKey));
  const resumen = (Object.keys(ESTADO_EVENTO) as EventoCalendario['estado'][])
    .map((k) => ({ k, n: visibles.filter((e) => e.fecha.startsWith(mesKey) && e.estado === k).length }))
    .filter((x) => x.n);

  const moverMes = (n: number) => {
    setMes(new Date(mes.getFullYear(), mes.getMonth() + n, 1, 12));
    setDia(null);
  };

  return (
    <div className="space-y-4">
      {programando && (
        <Programar
          sedes={sedesTodas}
          fechaInicial={dia && dia >= hoy ? dia : hoy}
          onCancelar={() => setProgramando(false)}
          onListo={() => {
            setProgramando(false);
            cargar();
          }}
        />
      )}
      {error && <p className="rounded-sm bg-[#fdecea] px-3 py-2 text-sm text-[#b71c1c]">{error}</p>}

      <div className="rounded border border-linea bg-white p-4 shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <button onClick={() => moverMes(-1)} aria-label="Mes anterior" className="flex h-9 w-9 items-center justify-center rounded-sm border border-linea hover:bg-fondo">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <h3 className="min-w-[150px] text-center text-[16px] font-medium text-tinta">
            {cap(mes.toLocaleDateString('es-CO', { month: 'long', year: 'numeric' }))}
          </h3>
          <button onClick={() => moverMes(1)} aria-label="Mes siguiente" className="flex h-9 w-9 items-center justify-center rounded-sm border border-linea hover:bg-fondo">
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            onClick={() => {
              setMes(new Date(`${hoy.slice(0, 7)}-01T12:00:00`));
              setDia(hoy);
            }}
            className="h-9 rounded-sm border border-linea px-3 text-sm text-text-secondary hover:text-text-main"
          >
            Hoy
          </button>
          <select value={filtroSede} onChange={(e) => setFiltroSede(e.target.value)} aria-label="Sede" className="h-9 rounded-sm border border-linea bg-white px-2 text-sm">
            <option value="">Todas las sedes</option>
            {sedesFiltro.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <span className="flex-1" />
          {admin && !programando && (
            <button onClick={() => setProgramando(true)} className="flex h-9 items-center gap-2 rounded-sm bg-marca px-4 text-sm font-medium text-white hover:bg-marca-hover">
              <CalendarPlus className="h-4 w-4" /> Programar inventario
            </button>
          )}
        </div>

        <div className="mb-2 flex flex-wrap gap-2 text-[11px]">
          {(Object.keys(ESTADO_EVENTO) as EventoCalendario['estado'][]).map((k) => (
            <span key={k} className="flex items-center gap-1 text-text-secondary">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: ESTADO_EVENTO[k].fg }} /> {ESTADO_EVENTO[k].t}
            </span>
          ))}
        </div>

        {eventos === null ? (
          <div className="flex justify-center py-16">
            <Loader2 className="h-6 w-6 animate-spin text-marca" />
          </div>
        ) : (
          <div className="grid grid-cols-7 overflow-hidden rounded-sm border-l border-t border-linea">
            {DIAS.map((d) => (
              <div key={d} className="border-b border-r border-linea bg-fondo py-1 text-center text-[11px] font-medium text-text-secondary">
                {d}
              </div>
            ))}
            {celdas.map((f) => {
              const evs = porDia.get(f) ?? [];
              const fuera = !f.startsWith(mesKey);
              const sel = dia === f;
              return (
                <button
                  key={f}
                  onClick={() => setDia(sel ? null : f)}
                  aria-pressed={sel}
                  aria-label={`${fechaLarga(f)}: ${evs.length} inventarios`}
                  className={`flex min-h-[54px] flex-col items-stretch gap-0.5 border-b border-r border-linea p-1 text-left align-top sm:min-h-[92px] ${
                    sel ? 'bg-marca-suave' : fuera ? 'bg-[#fafafa]' : 'bg-white hover:bg-fondo'
                  }`}
                >
                  <span
                    className={`self-start rounded-full px-1.5 text-[11px] tabular-nums ${
                      f === hoy ? 'bg-marca font-bold text-white' : fuera ? 'text-[#b0bec5]' : 'text-text-secondary'
                    }`}
                  >
                    {Number(f.slice(8))}
                  </span>
                  {/* Celular: puntos de color. Pantalla grande: chips con la sede. */}
                  <span className="flex flex-wrap gap-0.5 sm:hidden">
                    {evs.map((e, i) => (
                      <span key={i} className="h-2 w-2 rounded-full" style={{ background: ESTADO_EVENTO[e.estado].fg }} />
                    ))}
                  </span>
                  <span className="hidden flex-col gap-0.5 sm:flex">
                    {evs.slice(0, 3).map((e, i) => (
                      <span
                        key={i}
                        className="truncate rounded-sm px-1 py-px text-[10px] font-medium"
                        style={{ background: ESTADO_EVENTO[e.estado].bg, color: ESTADO_EVENTO[e.estado].fg }}
                        title={`${e.sede} · ${tipoTxt(e.tipo)} · ${ESTADO_EVENTO[e.estado].t}`}
                      >
                        {e.sede}
                      </span>
                    ))}
                    {evs.length > 3 && <span className="text-[10px] text-text-secondary">+{evs.length - 3} más</span>}
                  </span>
                </button>
              );
            })}
          </div>
        )}
        {resumen.length > 0 && (
          <p className="mt-2 text-xs text-text-secondary">
            Este mes: {resumen.map((x) => `${x.n} ${ESTADO_EVENTO[x.k].t.toLowerCase()}`).join(' · ')}
          </p>
        )}
      </div>

      <div className="rounded border border-linea bg-white p-4 shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h3 className="text-[15px] font-medium text-tinta">{dia ? cap(fechaLarga(dia)) : `Todo ${mes.toLocaleDateString('es-CO', { month: 'long' })}`}</h3>
          {dia && (
            <button onClick={() => setDia(null)} className="flex items-center gap-1 text-xs text-text-secondary hover:text-text-main">
              <X className="h-3.5 w-3.5" /> Ver todo el mes
            </button>
          )}
        </div>
        {!agenda.length ? (
          <p className="py-6 text-center text-sm text-text-secondary">
            No hay inventarios {dia ? 'este día' : 'este mes'}.{admin ? ' Usa "Programar inventario" para agendar uno.' : ''}
          </p>
        ) : (
          <ul className="divide-y divide-linea">
            {agenda.map((e, i) => {
              const est = ESTADO_EVENTO[e.estado];
              const abrible = puedeContar && !e.conteo_id && e.programacion_id && e.estado !== 'PROGRAMADO' && sedes.includes(e.sede);
              const abribleAntes = puedeContar && !e.conteo_id && e.programacion_id && e.estado === 'PROGRAMADO' && e.fecha === hoy && sedes.includes(e.sede);
              return (
                <li key={`${e.programacion_id}-${e.conteo_id}-${e.fecha}-${i}`} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2.5">
                  <span className="rounded-full px-2 py-0.5 text-[11px] font-medium" style={{ background: est.bg, color: est.fg }}>
                    {est.t}
                  </span>
                  <div className="min-w-[180px] flex-1">
                    <p className="text-sm text-text-main">
                      <b>{e.sede}</b> · {tipoTxt(e.tipo)}
                      {e.nombre ? ` · ${e.nombre}` : ''}
                    </p>
                    <p className="text-[11px] text-text-secondary">
                      {!dia && `${cap(fechaLarga(e.fecha))} · `}
                      {e.hora ? `${hora12(e.hora)}` : 'Sin programar'}
                      {e.repetir === 'SEMANAL' ? ' · cada semana' : ''}
                      {e.conteo_id ? ` · Inventario #${e.conteo_id}: ${e.contados}/${e.articulos} contados` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {e.conteo_id && (
                      <button onClick={() => onVerConteo(e.conteo_id!)} className="h-8 rounded-sm bg-marca px-3 text-xs font-medium text-white hover:bg-marca-hover">
                        {e.estado === 'ABIERTO' && puedeContar ? 'Contar' : 'Ver reporte'}
                      </button>
                    )}
                    {(abrible || abribleAntes) && (
                      <button
                        onClick={() =>
                          pedirAbrirRobot(e.programacion_id!, e.fecha)
                            .then(() => setPedidos(new Set([...pedidos, `${e.programacion_id}-${e.fecha}`])))
                            .catch((er) => setError((er as Error).message))
                        }
                        disabled={pedidos.has(`${e.programacion_id}-${e.fecha}`)}
                        className="flex h-8 items-center gap-1.5 rounded-sm bg-[#283593] px-3 text-xs font-medium text-white hover:bg-[#1a237e] disabled:opacity-60"
                        title="El robot del PC baja el stock de HioPOS y abre el inventario (menos de 1 minuto)"
                      >
                        <Bot className="h-3.5 w-3.5" /> {pedidos.has(`${e.programacion_id}-${e.fecha}`) ? 'Pedido al robot…' : 'Abrir con el robot'}
                      </button>
                    )}
                    {(abrible || abribleAntes) && (
                      <button
                        onClick={() => onAbrirProgramado(e)}
                        className="flex h-8 items-center gap-1.5 rounded-sm bg-[#ef6c00] px-3 text-xs font-medium text-white hover:bg-[#e65100]"
                      >
                        <ClipboardList className="h-3.5 w-3.5" /> Abrir con archivo
                      </button>
                    )}
                    {admin &&
                      e.programacion_id &&
                      (quitar === e.programacion_id ? (
                        <>
                          <span className="text-[11px] text-text-secondary">{e.repetir === 'SEMANAL' ? '¿Quitar toda la serie semanal?' : '¿Quitar?'}</span>
                          <button
                            onClick={() =>
                              borrarProgramacion(e.programacion_id!)
                                .then(() => {
                                  setQuitar(null);
                                  cargar();
                                })
                                .catch((er) => setError((er as Error).message))
                            }
                            className="h-8 rounded-sm bg-[#d32f2f] px-2 text-xs font-medium text-white"
                          >
                            Sí, quitar
                          </button>
                          <button onClick={() => setQuitar(null)} className="h-8 px-1.5 text-xs text-text-secondary">
                            No
                          </button>
                        </>
                      ) : (
                        <button
                          onClick={() => setQuitar(e.programacion_id)}
                          title="Quitar programación (los inventarios ya hechos se conservan)"
                          aria-label="Quitar programación"
                          className="flex h-8 items-center rounded-sm border border-linea px-2 text-[#d32f2f] hover:bg-[#fdecea]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      ))}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {admin && <PanelBot />}
    </div>
  );
};
