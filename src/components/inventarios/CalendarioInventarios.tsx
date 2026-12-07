/**
 * Calendario de inventarios: administrador/editor programan inventarios por sede
 * (una vez o cada semana, a una hora). El día que toca, el inventario aparece como
 * "Toca hoy" y la sede lo abre subiendo el stock de HioPOS; queda ligado a la
 * programación. También muestra los inventarios hechos sin programar.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bot, CalendarPlus, ChevronLeft, ChevronRight, ClipboardList, Download, FileImage, FileText, Loader2, Trash2, X } from 'lucide-react';
import { borrarProgramacion, leerCalendario, pedirAbrirRobot, programarInventario, todasLasSedes, type EventoCalendario } from '../../lib/conteos';
import { PanelRobot } from './PanelRobot';
import { usePuede } from '../AuthGate';
import { temaDeSede } from './CalculadoraLicor';

export const ESTADO_EVENTO: Record<EventoCalendario['estado'], { t: string; bg: string; fg: string; e: string }> = {
  PROGRAMADO: { t: 'Programado', bg: '#e3f2fd', fg: '#0d47a1', e: '📅' },
  PENDIENTE: { t: 'Toca hoy', bg: '#fff3e0', fg: '#bf360c', e: '⏰' },
  VENCIDO: { t: 'No se hizo', bg: '#fdecea', fg: '#b71c1c', e: '⚠️' },
  ABIERTO: { t: 'Contando', bg: '#fffde7', fg: '#8d6e00', e: '✍️' },
  CERRADO: { t: 'Cerrado', bg: '#e8f5e9', fg: '#1b5e20', e: '✅' },
};
/** Un emoji por mes para el encabezado del calendario. */
const EMOJI_MES = ['🎆', '💘', '🌱', '🌧️', '🌼', '☀️', '🏖️', '🪁', '📚', '🎃', '🍂', '🎄'];
const sinTilde = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
/** Nombre corto de la sede para los chips (sin la marca repetida). */
const corto = (sede: string) => {
  const s = sinTilde(sede).toUpperCase();
  if (/PLANTA/.test(s)) return 'Planta';
  const r = sede.replace(/^(ROCOTO|MALANGA)\s+/i, '');
  return r === sede ? sede.charAt(0) + sede.slice(1).toLowerCase() : r.charAt(0) + r.slice(1).toLowerCase();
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
const finde = (f: string) => [0, 6].includes(new Date(`${f}T12:00:00`).getDay());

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
      <h3 className="text-[16px] font-medium text-tinta">🗓️ Programar inventario</h3>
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

export const CalendarioInventarios: React.FC<{
  rol: string | null;
  sedes: string[];
  onVerConteo: (id: number) => void;
  onAbrirProgramado: (ev: EventoCalendario) => void;
}> = ({ rol, sedes, onVerConteo, onAbrirProgramado }) => {
  const puede = usePuede();
  const admin = puede('inv.programar');
  const puedeContar = puede('inv.contar');
  void rol;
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

  // Descargar el mes como foto (PNG) o PDF.
  const tarjeta = useRef<HTMLDivElement>(null);
  const [menuDescarga, setMenuDescarga] = useState(false);
  const [descargando, setDescargando] = useState<'foto' | 'pdf' | null>(null);
  const descargar = async (formato: 'foto' | 'pdf') => {
    const el = tarjeta.current;
    if (!el) return;
    setMenuDescarga(false);
    setDescargando(formato);
    setError(null);
    try {
      // Espera a que se pinte la etiqueta de la sede (solo aparece al descargar).
      await new Promise((r) => setTimeout(r, 60));
      const { toCanvas } = await import('html-to-image');
      const canvas = await toCanvas(el, {
        pixelRatio: 2,
        backgroundColor: '#ffffff',
        cacheBust: true,
        filter: (n) => !(n instanceof HTMLElement && n.dataset.noExportar !== undefined),
      });
      const titulo = `Calendario de inventarios ${mes.toLocaleDateString('es-CO', { month: 'long', year: 'numeric' })}${filtroSede ? ` - ${filtroSede}` : ''}`;
      if (formato === 'foto') {
        const a = document.createElement('a');
        a.href = canvas.toDataURL('image/png');
        a.download = `${titulo}.png`;
        a.click();
      } else {
        const { jsPDF } = await import('jspdf');
        const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
        const W = pdf.internal.pageSize.getWidth();
        const H = pdf.internal.pageSize.getHeight();
        const m = 8;
        const escala = Math.min((W - 2 * m) / canvas.width, (H - 2 * m - 6) / canvas.height);
        const w = canvas.width * escala;
        const h = canvas.height * escala;
        pdf.setFontSize(8);
        pdf.setTextColor(120);
        pdf.text(`Descargado el ${new Date().toLocaleString('es-CO', { dateStyle: 'long', timeStyle: 'short' })}`, m, m + 2);
        pdf.addImage(canvas.toDataURL('image/jpeg', 0.9), 'JPEG', (W - w) / 2, m + 5, w, h);
        pdf.save(`${titulo}.pdf`);
      }
    } catch (e) {
      setError(`No se pudo descargar el calendario: ${(e as Error).message}`);
    } finally {
      setDescargando(null);
    }
  };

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
    if (admin || puede('inv.robot')) todasLasSedes().then((s) => setSedesTodas([...new Set([...s, ...sedes])].sort())).catch(() => undefined);
  }, [admin, sedes]);

  const visibles = (eventos ?? []).filter((e) => !filtroSede || e.sede === filtroSede);
  const porDia = useMemo(() => {
    const m = new Map<string, EventoCalendario[]>();
    for (const e of visibles) m.set(e.fecha, [...(m.get(e.fecha) ?? []), e]);
    return m;
  }, [visibles]);
  const sedesFiltro = ([...new Set((eventos ?? []).map((e) => e.sede))] as string[]).sort();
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

      <div ref={tarjeta} data-calendario-exportar className="overflow-hidden rounded-lg border border-linea bg-white shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
        <div className="flex flex-wrap items-center gap-2 px-4 py-3 text-white" style={{ background: 'linear-gradient(120deg, #1565c0, #7b1fa2 55%, #ef6c00)' }}>
          <button data-no-exportar onClick={() => moverMes(-1)} aria-label="Mes anterior" className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 hover:bg-white/30">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <h3 className="min-w-[170px] text-center text-[18px] font-bold">
            <span aria-hidden="true">{EMOJI_MES[mes.getMonth()]} </span>
            {cap(mes.toLocaleDateString('es-CO', { month: 'long', year: 'numeric' }))}
          </h3>
          <button data-no-exportar onClick={() => moverMes(1)} aria-label="Mes siguiente" className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 hover:bg-white/30">
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            data-no-exportar
            onClick={() => {
              setMes(new Date(`${hoy.slice(0, 7)}-01T12:00:00`));
              setDia(hoy);
            }}
            className="h-9 rounded-full bg-white/15 px-4 text-sm font-medium hover:bg-white/30"
          >
            📍 Hoy
          </button>
          <select data-no-exportar value={filtroSede} onChange={(e) => setFiltroSede(e.target.value)} aria-label="Sede" className="h-9 rounded-full border-0 bg-white px-3 text-sm text-text-main">
            <option value="">Todas las sedes</option>
            {sedesFiltro.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          {filtroSede && descargando && <span className="rounded-full bg-white/20 px-3 py-1 text-sm font-medium">📍 {filtroSede}</span>}
          <span className="flex-1" />
          <div className="relative" data-no-exportar>
            <button
              onClick={() => setMenuDescarga((v) => !v)}
              disabled={!!descargando}
              aria-haspopup="menu"
              aria-expanded={menuDescarga}
              className="flex h-9 items-center gap-2 rounded-full bg-white/15 px-4 text-sm font-medium hover:bg-white/30 disabled:opacity-70"
              title="Descargar el calendario de este mes"
            >
              {descargando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              {descargando ? 'Preparando…' : 'Descargar'}
            </button>
            {menuDescarga && (
              <div role="menu" className="absolute right-0 z-20 mt-1 w-48 overflow-hidden rounded-lg border border-linea bg-white text-sm text-text-main shadow-lg">
                <button role="menuitem" onClick={() => descargar('foto')} className="flex w-full items-center gap-2 px-3 py-2.5 text-left hover:bg-fondo">
                  <FileImage className="h-4 w-4 text-[#2e7d32]" /> 📷 Foto (PNG)
                </button>
                <button role="menuitem" onClick={() => descargar('pdf')} className="flex w-full items-center gap-2 border-t border-linea px-3 py-2.5 text-left hover:bg-fondo">
                  <FileText className="h-4 w-4 text-[#d32f2f]" /> 📄 PDF
                </button>
              </div>
            )}
          </div>
          {admin && !programando && (
            <button data-no-exportar onClick={() => setProgramando(true)} className="flex h-9 items-center gap-2 rounded-full bg-white px-4 text-sm font-bold text-[#4a148c] shadow hover:bg-white/90">
              <CalendarPlus className="h-4 w-4" /> Programar inventario
            </button>
          )}
        </div>
        <div className="p-4">

        <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
          {(Object.keys(ESTADO_EVENTO) as EventoCalendario['estado'][]).map((k) => (
            <span key={k} className="flex items-center gap-1 text-text-secondary">
              <span aria-hidden="true">{ESTADO_EVENTO[k].e}</span> {ESTADO_EVENTO[k].t}
            </span>
          ))}
          {sedesFiltro.length > 0 && <span className="mx-1 h-3 w-px bg-linea" />}
          {sedesFiltro.map((s) => {
            const tm = temaDeSede(s);
            return (
              <button
                key={s}
                onClick={() => setFiltroSede(filtroSede === s ? '' : s)}
                className="flex items-center gap-1 rounded-full px-2 py-0.5 font-medium"
                style={{ background: tm.suave, color: tm.texto, outline: filtroSede === s ? `2px solid ${tm.de}` : 'none' }}
                title={filtroSede === s ? 'Ver todas las sedes' : `Ver solo ${s}`}
              >
                <span className="h-2 w-2 rounded-full" style={{ background: tm.de }} /> {tm.emoji} {corto(s)}
              </button>
            );
          })}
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
                  className={`flex min-h-[54px] flex-col items-stretch gap-0.5 border-b border-r border-linea p-1 text-left align-top transition-colors sm:min-h-[96px] ${
                    sel ? 'bg-[#ede7f6]' : fuera ? 'bg-[#fafafa]' : finde(f) ? 'bg-[#fcfaff] hover:bg-fondo' : 'bg-white hover:bg-fondo'
                  } ${f === hoy ? 'ring-2 ring-inset ring-[#7b1fa2]' : ''}`}
                >
                  <span className="flex items-center justify-between">
                    <span
                      className={`rounded-full px-1.5 text-[11px] tabular-nums ${
                        f === hoy ? 'bg-[#7b1fa2] font-bold text-white' : fuera ? 'text-[#b0bec5]' : 'text-text-secondary'
                      }`}
                    >
                      {Number(f.slice(8))}
                    </span>
                    {f === hoy && <span className="hidden text-[10px] font-bold text-[#7b1fa2] sm:inline">HOY ✨</span>}
                  </span>
                  {/* Celular: puntos de color. Pantalla grande: chips con la sede. */}
                  <span className="flex flex-wrap gap-0.5 sm:hidden">
                    {evs.map((e, i) => (
                      <span key={i} className="h-2 w-2 rounded-full" style={{ background: temaDeSede(e.sede).de }} />
                    ))}
                  </span>
                  <span className="hidden flex-col gap-0.5 sm:flex">
                    {evs.slice(0, 3).map((e, i) => {
                      const tm = temaDeSede(e.sede);
                      return (
                        <span
                          key={i}
                          className="truncate rounded px-1 py-px text-[10px] font-semibold"
                          style={{ background: tm.suave, color: tm.texto, borderLeft: `3px solid ${tm.de}`, opacity: e.estado === 'CERRADO' ? 0.75 : 1 }}
                          title={`${e.sede} · ${tipoTxt(e.tipo)} · ${ESTADO_EVENTO[e.estado].t}`}
                        >
                          {ESTADO_EVENTO[e.estado].e} {tm.emoji} {corto(e.sede)}
                        </span>
                      );
                    })}
                    {evs.length > 3 && <span className="text-[10px] text-text-secondary">+{evs.length - 3} más</span>}
                  </span>
                </button>
              );
            })}
          </div>
        )}
        {resumen.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {resumen.map((x) => (
              <span key={x.k} className="rounded-full px-3 py-1 text-xs font-medium" style={{ background: ESTADO_EVENTO[x.k].bg, color: ESTADO_EVENTO[x.k].fg }}>
                {ESTADO_EVENTO[x.k].e} {x.n} {ESTADO_EVENTO[x.k].t.toLowerCase()}
              </span>
            ))}
          </div>
        )}
        </div>
      </div>

      <div className="rounded border border-linea bg-white p-4 shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h3 className="text-[15px] font-medium text-tinta">
            {dia ? `${dia === hoy ? '✨ Hoy, ' : '🗓️ '}${dia === hoy ? fechaLarga(dia) : cap(fechaLarga(dia))}` : `🗓️ Todo ${mes.toLocaleDateString('es-CO', { month: 'long' })}`}
          </h3>
          {dia && (
            <button onClick={() => setDia(null)} className="flex items-center gap-1 text-xs text-text-secondary hover:text-text-main">
              <X className="h-3.5 w-3.5" /> Ver todo el mes
            </button>
          )}
        </div>
        {!agenda.length ? (
          <p className="py-6 text-center text-sm text-text-secondary">
            <span className="mb-1 block text-2xl" aria-hidden="true">☕</span>
            No hay inventarios {dia ? 'este día' : 'este mes'}.{admin ? ' Usa "Programar inventario" para agendar uno.' : ''}
          </p>
        ) : (
          <ul className="space-y-2">
            {agenda.map((e, i) => {
              const est = ESTADO_EVENTO[e.estado];
              const tm = temaDeSede(e.sede);
              const abrible = puedeContar && !e.conteo_id && e.programacion_id && e.estado !== 'PROGRAMADO' && sedes.includes(e.sede);
              const abribleAntes = puedeContar && !e.conteo_id && e.programacion_id && e.estado === 'PROGRAMADO' && e.fecha === hoy && sedes.includes(e.sede);
              return (
                <li
                  key={`${e.programacion_id}-${e.conteo_id}-${e.fecha}-${i}`}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border border-linea px-3 py-2.5"
                  style={{ borderLeft: `5px solid ${tm.de}`, background: `linear-gradient(90deg, ${tm.suave}, #ffffff 45%)` }}
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-lg" style={{ background: tm.suave }} aria-hidden="true">
                    {tm.emoji}
                  </span>
                  <span className="rounded-full px-2 py-0.5 text-[11px] font-medium" style={{ background: est.bg, color: est.fg }}>
                    {est.e} {est.t}
                  </span>
                  <div className="min-w-[180px] flex-1">
                    <p className="text-sm text-text-main">
                      <b style={{ color: tm.texto }}>{e.sede}</b> · {e.tipo === 'CICLICO' ? '🔁' : '📦'} {tipoTxt(e.tipo)}
                      {e.nombre ? ` · ${e.nombre}` : ''}
                    </p>
                    <p className="text-[11px] text-text-secondary">
                      {!dia && `${cap(fechaLarga(e.fecha))} · `}
                      {e.hora ? `🕖 ${hora12(e.hora)}` : 'Sin programar'}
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
      {puede('inv.robot') && <PanelRobot onCambio={cargar} />}
    </div>
  );
};
