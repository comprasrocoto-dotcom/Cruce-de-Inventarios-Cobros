/**
 * Cuadro del robot de HioPOS (en el Calendario, solo administrador/editor).
 * Desde aquí se le dan las órdenes al robot del PC, como en el banco de facturas:
 *  1) "Cargar inventarios desde HioPOS": baja la base de stock de HioPOS y abre los conteos programados.
 *  2) "Cargar conteos al ERP": sube a HioPOS los inventarios cerrados (Importar líneas → Finalizar → Regularizar).
 */
import React, { useEffect, useState } from 'react';
import { Bot, Download, Loader2, RefreshCw, Rocket } from 'lucide-react';
import {
  leerCalendario,
  leerColaRobot,
  leerLogBot,
  ordenCargarErp,
  ordenCargarInventarios,
  type ColaRobot,
  type EventoCalendario,
  type LogBot,
} from '../../lib/conteos';
import { EstadoRobot } from './EstadoRobot';

const hoyBogota = () => new Date(Date.now() - 5 * 3600 * 1000).toISOString().slice(0, 10);
const fechaCorta = (f: string) => new Date(`${f}T12:00:00`).toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short' });
const tipoTxt = (t: string) => (t === 'CICLICO' ? 'Cíclico' : 'Completo');

export const PanelRobot: React.FC<{ onCambio?: () => void }> = ({ onCambio }) => {
  const [porAbrir, setPorAbrir] = useState<EventoCalendario[] | null>(null);
  const [cola, setCola] = useState<ColaRobot | null>(null);
  const [log, setLog] = useState<LogBot[] | null>(null);
  const [selAbrir, setSelAbrir] = useState<Set<string>>(new Set());
  const [selErp, setSelErp] = useState<Set<number>>(new Set());
  const [confirmar, setConfirmar] = useState<'abrir' | 'erp' | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cargar = async () => {
    setError(null);
    try {
      const hoy = hoyBogota();
      const hace7 = new Date(new Date(`${hoy}T12:00:00`).getTime() - 7 * 864e5).toISOString().slice(0, 10);
      const [ev, c, l] = await Promise.all([leerCalendario(hace7, hoy), leerColaRobot(), leerLogBot()]);
      const pend = ev.filter((e) => e.programacion_id && !e.conteo_id).reverse();
      setPorAbrir(pend);
      setSelAbrir(new Set(pend.filter((e) => e.fecha === hoy).map((e) => `${e.programacion_id}|${e.fecha}`)));
      setCola(c);
      setSelErp(new Set((c?.por_cargar_erp ?? []).filter((x) => x.estado === 'LISTO').map((x) => x.id)));
      setLog(l);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  useEffect(() => {
    cargar();
    const id = setInterval(cargar, 30000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ejecutar = async () => {
    setOcupado(true);
    setError(null);
    try {
      if (confirmar === 'abrir') {
        const items = [...selAbrir].map((k) => ({ programacion_id: Number(k.split('|')[0]), fecha: k.split('|')[1] }));
        const n = await ordenCargarInventarios(items);
        setAviso(`Orden enviada: el robot va a bajar el stock de HioPOS y abrir ${n} inventario(s). Tarda menos de un minuto por sede.`);
      } else if (confirmar === 'erp') {
        const n = await ordenCargarErp([...selErp]);
        setAviso(`Orden enviada: el robot va a cargar ${n} inventario(s) en HioPOS.`);
      }
      setConfirmar(null);
      await cargar();
      onCambio?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setOcupado(false);
    }
  };

  const toggle = <T,>(s: Set<T>, v: T) => {
    const n = new Set(s);
    if (n.has(v)) n.delete(v);
    else n.add(v);
    return n;
  };
  const cuando = (s: string) => new Date(s).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const caja = 'rounded border border-linea p-3';
  const porErp = cola?.por_cargar_erp ?? [];

  return (
    <div className="space-y-3 rounded border border-linea bg-white p-4 shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="flex items-center gap-2 text-[15px] font-medium text-tinta">
          <Bot className="h-4 w-4" /> Robot de HioPOS
        </h3>
        <EstadoRobot />
        <span className="flex-1" />
        {cola && (cola.en_cola_abrir > 0 || cola.en_cola_erp > 0) && (
          <span className="text-xs text-[#0d47a1]">
            En cola: {cola.en_cola_abrir} por abrir · {cola.en_cola_erp} por cargar al ERP
          </span>
        )}
        <button onClick={cargar} aria-label="Actualizar" className="flex h-8 w-8 items-center justify-center rounded-sm border border-linea text-text-secondary hover:text-text-main">
          <RefreshCw className="h-3.5 w-3.5" />
        </button>
      </div>
      <p className="text-xs text-text-secondary">
        El robot corre en el PC (C:\robot-hiopos\ROBOT_INVENTARIOS) y toma las órdenes de aquí en menos de 30 segundos. Los inventarios
        programados también se abren solos al llegar su hora.
      </p>
      {aviso && <p className="rounded-sm bg-[#e8f5e9] px-3 py-2 text-sm text-[#1b5e20]">{aviso}</p>}
      {error && <p className="rounded-sm bg-[#fdecea] px-3 py-2 text-sm text-[#b71c1c]">{error}</p>}

      <div className="grid gap-3 lg:grid-cols-2">
        {/* 1) Cargar inventarios desde HioPOS */}
        <div className={caja}>
          <p className="mb-1 text-sm font-medium text-tinta">1. Cargar inventarios (base de HioPOS)</p>
          <p className="mb-2 text-xs text-text-secondary">Baja el stock de cada sede desde HioPOS y abre el conteo en la web (cíclico: solo la lista).</p>
          {porAbrir === null ? (
            <Loader2 className="h-4 w-4 animate-spin text-marca" />
          ) : !porAbrir.length ? (
            <p className="text-sm text-text-secondary">No hay inventarios programados por abrir (hoy ni en los últimos 7 días).</p>
          ) : (
            <ul className="mb-2 max-h-48 space-y-1 overflow-y-auto text-sm">
              {porAbrir.map((e) => {
                const k = `${e.programacion_id}|${e.fecha}`;
                return (
                  <li key={k}>
                    <label className="flex items-center gap-2">
                      <input type="checkbox" checked={selAbrir.has(k)} onChange={() => setSelAbrir(toggle(selAbrir, k))} />
                      <span>
                        <b>{e.sede}</b> · {tipoTxt(e.tipo)} · <span className="text-text-secondary">{fechaCorta(e.fecha)}</span>
                        {e.estado === 'VENCIDO' && <span className="ml-1 text-[11px] text-[#b71c1c]">(atrasado)</span>}
                        {e.estado === 'PROGRAMADO' && <span className="ml-1 text-[11px] text-text-secondary">(aún no es la hora)</span>}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
          <button
            onClick={() => setConfirmar('abrir')}
            disabled={!selAbrir.size || ocupado}
            className="flex h-9 items-center gap-2 rounded-sm bg-[#283593] px-4 text-sm font-medium text-white hover:bg-[#1a237e] disabled:opacity-50"
          >
            <Download className="h-4 w-4" /> Iniciar carga de inventarios ({selAbrir.size})
          </button>
        </div>

        {/* 2) Cargar conteos al ERP */}
        <div className={caja}>
          <p className="mb-1 text-sm font-medium text-tinta">2. Cargar conteos al ERP (HioPOS)</p>
          <p className="mb-2 text-xs text-text-secondary">
            Inventarios cerrados: Importar líneas → Finalizar (cíclico: «No», completo: «Sí») → Regularizar. El primero queda sin finalizar para
            revisarlo.
          </p>
          {cola === null ? (
            <Loader2 className="h-4 w-4 animate-spin text-marca" />
          ) : !porErp.length ? (
            <p className="text-sm text-text-secondary">No hay inventarios cerrados esperando cargarse al ERP.</p>
          ) : (
            <ul className="mb-2 max-h-48 space-y-1 overflow-y-auto text-sm">
              {porErp.map((x) => (
                <li key={x.id}>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={selErp.has(x.id)} onChange={() => setSelErp(toggle(selErp, x.id))} />
                    <span>
                      #{x.id} <b>{x.sede}</b> · {tipoTxt(x.tipo)} · <span className="text-text-secondary">{fechaCorta(x.fecha)}</span>
                      {x.serie && <span className="ml-1 text-[11px] text-text-secondary">serie {x.serie}</span>}
                      {x.estado === 'ERROR' && (
                        <span className="ml-1 text-[11px] text-[#b71c1c]" title={x.error ?? ''}>
                          (falló: {String(x.error ?? '').slice(0, 60)})
                        </span>
                      )}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
          <button
            onClick={() => setConfirmar('erp')}
            disabled={!selErp.size || ocupado}
            className="flex h-9 items-center gap-2 rounded-sm bg-[#ef6c00] px-4 text-sm font-medium text-white hover:bg-[#e65100] disabled:opacity-50"
          >
            <Rocket className="h-4 w-4" /> Cargar al ERP ({selErp.size})
          </button>
        </div>
      </div>

      {confirmar && (
        <div className="flex flex-wrap items-center gap-3 rounded border-2 border-[#ef6c00] bg-[#fff8f1] p-3" role="alertdialog">
          <p className="flex-1 text-sm">
            {confirmar === 'abrir'
              ? `¿Iniciar la carga de ${selAbrir.size} inventario(s) desde HioPOS? El robot baja el stock y abre los conteos.`
              : `¿Cargar ${selErp.size} inventario(s) al ERP? El robot los importa en HioPOS, los finaliza y los regulariza.`}
          </p>
          <button onClick={ejecutar} disabled={ocupado} className="flex h-9 items-center gap-2 rounded-sm bg-marca px-4 text-sm font-medium text-white disabled:opacity-50">
            {ocupado && <Loader2 className="h-4 w-4 animate-spin" />} Sí, dar la orden
          </button>
          <button onClick={() => setConfirmar(null)} className="h-9 px-3 text-sm text-text-secondary">
            Cancelar
          </button>
        </div>
      )}

      <div>
        <p className="mb-1 text-xs font-medium text-text-secondary">Últimos movimientos</p>
        {log === null ? (
          <Loader2 className="h-4 w-4 animate-spin text-marca" />
        ) : !log.length ? (
          <p className="text-sm text-text-secondary">Todavía no ha hecho nada.</p>
        ) : (
          <ul className="max-h-56 divide-y divide-linea overflow-y-auto text-sm">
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
    </div>
  );
};
