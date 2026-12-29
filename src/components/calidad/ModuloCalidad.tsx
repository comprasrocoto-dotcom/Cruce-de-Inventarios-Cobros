/**
 * Módulo «Avisos de calidad»: registrar un producto con problema de calidad
 * (ítem o referencia, unidad, lote, fecha, motivo y foto) y llevar el
 * seguimiento hasta cerrarlo.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Building2, Camera, MessageSquareReply, CheckCircle2, Download, FileDown, ListChecks, Loader2, PlusCircle, RefreshCw, RotateCcw, Save, Search, ShieldAlert, Trash2, X } from 'lucide-react';
import * as XLSX from 'xlsx';
import { usePuede } from '../AuthGate';
import { ElegirFotos, VentanaSoportes } from '../FotosSoporte';
import { BuscadorProveedor, ListaProveedores, proveedoresGuardados } from './Proveedores';
import { MotivosCalidad } from './MotivosCalidad';
import { descargarPdfAviso, proveedorDelAviso } from '../../lib/pdfAviso';
import { supabase } from '../../lib/supabase';
import {
  borrarAviso,
  borrarFotoAviso,
  buscarItemsCalidad,
  cambiarEstadoAviso,
  guardarRespuestaAviso,
  leerAvisos,
  motivosCalidad,
  registrarAviso,
  sedesParaCalidad,
  subirFotosAviso,
  type AvisoCalidad,
} from '../../lib/calidad';

const COLOR = '#00796b';
const UNIDADES = ['UNIDADES', 'GRAMOS', 'KILOS', 'ML', 'LITROS', 'ONZA', 'COPA', 'PAQUETE', 'CAJA'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const hoyBogota = () => new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10);
const fechaCorta = (f: string | null) => (f ? `${Number(f.slice(8, 10))} ${MESES[Number(f.slice(5, 7)) - 1]} ${f.slice(0, 4)}` : '—');
const capitalizar = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();
const recordar = {
  leer: (k: string) => {
    try {
      return localStorage.getItem(k) ?? '';
    } catch {
      return '';
    }
  },
  guardar: (k: string, v: string) => {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* sin almacenamiento */
    }
  },
};

const Campo: React.FC<{ texto: string; obligatorio?: boolean; ayuda?: string; children: React.ReactNode; className?: string }> = ({ texto, obligatorio, ayuda, children, className }) => (
  <label className={`block text-sm ${className ?? ''}`}>
    <span className="mb-0.5 block text-[12px] font-medium text-text-secondary">
      {texto}
      {obligatorio && <span className="text-[#c62828]"> *</span>}
    </span>
    {children}
    {ayuda && <span className="mt-0.5 block text-[11px] text-text-secondary">{ayuda}</span>}
  </label>
);

const entrada = 'h-10 w-full rounded-sm border border-linea bg-white px-2.5';

// ------------------------------------------------------------- registrar

const NuevoAvisoForm: React.FC<{ onGuardado: (msg: string) => Promise<void> }> = ({ onGuardado }) => {
  const [sedes, setSedes] = useState<string[] | null>(null);
  const [motivos, setMotivos] = useState<string[]>([]);
  const [sede, setSede] = useState(recordar.leer('calidad.sede'));
  const [fecha, setFecha] = useState(hoyBogota());
  const [item, setItem] = useState<{ codigo: string; nombre: string } | null>(null);
  const [buscar, setBuscar] = useState('');
  const [resultados, setResultados] = useState<{ codigo: string; nombre: string; unidad: string }[] | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [unidad, setUnidad] = useState('');
  const [lote, setLote] = useState('');
  const [cantidad, setCantidad] = useState('');
  const [motivo, setMotivo] = useState('');
  const [proveedor, setProveedor] = useState('');
  const [notas, setNotas] = useState('');
  const [fotos, setFotos] = useState<File[]>([]);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const turno = useRef(0);

  useEffect(() => {
    Promise.all([sedesParaCalidad(), motivosCalidad()])
      .then(([s, m]) => {
        setSedes(s);
        setMotivos(m);
        if (s.length === 1) setSede(s[0]);
        else if (!s.includes(sede)) setSede('');
      })
      .catch((e) => setError((e as Error).message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const q = buscar.trim();
    if (q.length < 2 || item) {
      setResultados(null);
      return;
    }
    const mio = ++turno.current;
    setBuscando(true);
    const t = setTimeout(() => {
      buscarItemsCalidad(q, sede)
        .then((r) => mio === turno.current && setResultados(r))
        .catch(() => mio === turno.current && setResultados([]))
        .finally(() => mio === turno.current && setBuscando(false));
    }, 300);
    return () => clearTimeout(t);
  }, [buscar, sede, item]);

  const elegir = (codigo: string, nombre: string, u: string) => {
    setItem({ codigo, nombre });
    setBuscar('');
    setResultados(null);
    if (u) setUnidad(UNIDADES.includes(u.toUpperCase()) ? u.toUpperCase() : u.toUpperCase());
  };

  const cant = cantidad.trim() ? Number(cantidad.replace(',', '.')) : null;
  const falta = [
    !sede && 'la sede',
    !fecha && 'la fecha',
    !item && 'el ítem o referencia',
    !unidad && 'la unidad de medida',
    !lote.trim() && 'el lote',
    !motivo && 'el motivo',
    cant !== null && !(cant > 0) && 'una cantidad válida',
    !fotos.length && 'la foto',
  ].filter(Boolean) as string[];

  const guardar = async () => {
    if (falta.length || guardando || !item) return;
    setGuardando(true);
    setError(null);
    try {
      const id = await registrarAviso({ sede, fecha, codigo: item.codigo, item: item.nombre, unidad, lote, cantidad: cant, motivo, proveedor, notas });
      recordar.guardar('calidad.sede', sede);
      let subidas = 0;
      try {
        subidas = await subirFotosAviso(id, fotos);
      } catch (e) {
        setError(`El aviso N° ${id} quedó guardado, pero la foto no subió: ${(e as Error).message}. Agrégala desde la lista (📷).`);
      }
      setItem(null);
      setUnidad('');
      setLote('');
      setCantidad('');
      setMotivo('');
      setProveedor('');
      setNotas('');
      setFotos([]);
      await onGuardado(`Aviso de calidad N° ${id} guardado${subidas ? ` con ${subidas} foto(s)` : ''}.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setGuardando(false);
    }
  };

  if (!sedes && !error) {
    return (
      <div className="flex items-center gap-2 rounded border border-linea bg-white p-6 text-sm text-text-secondary">
        <Loader2 className="h-4 w-4 animate-spin" /> Cargando…
      </div>
    );
  }

  return (
    <section className="rounded border border-linea bg-white shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
      <div className="border-b border-linea px-4 py-2.5">
        <h3 className="text-[15px] font-medium">Nuevo aviso de calidad</h3>
      </div>
      <div className="space-y-4 p-4">
        {error && <p className="rounded-sm bg-[#fdecea] px-3 py-2 text-sm text-[#b71c1c]">{error}</p>}
        {sedes && !sedes.length && (
          <p className="rounded-sm border border-[#ffe0b2] bg-[#fff8e1] px-3 py-2 text-sm text-[#8d5300]">
            No tienes sedes asignadas. Pídele al administrador que te asigne una sede en Usuarios.
          </p>
        )}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Campo texto="Sede" obligatorio>
            <select value={sede} onChange={(e) => setSede(e.target.value)} className={entrada}>
              <option value="">Elige la sede…</option>
              {(sedes ?? []).map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </Campo>
          <Campo texto="Fecha" obligatorio>
            <input type="date" value={fecha} max={hoyBogota()} onChange={(e) => setFecha(e.target.value)} className={entrada} />
          </Campo>
          <Campo texto="Ítem o referencia" obligatorio className="sm:col-span-2">
            {item ? (
              <span className="flex h-10 items-center justify-between gap-2 rounded-sm border border-[#80cbc4] bg-[#e0f2f1] px-2.5">
                <span className="min-w-0 truncate">
                  <b>{item.nombre}</b> {item.codigo && <span className="text-[12px] text-text-secondary">· {item.codigo}</span>}
                </span>
                <button type="button" onClick={() => setItem(null)} aria-label="Cambiar ítem" className="text-text-secondary hover:text-[#c62828]">
                  <X className="h-4 w-4" />
                </button>
              </span>
            ) : (
              <span className="relative block">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-text-secondary" />
                <input
                  value={buscar}
                  onChange={(e) => setBuscar(e.target.value)}
                  placeholder="Escribe el nombre o la referencia…"
                  className={`${entrada} pl-8`}
                />
                {buscando && <Loader2 className="absolute top-1/2 right-2.5 h-4 w-4 -translate-y-1/2 animate-spin text-text-secondary" />}
              </span>
            )}
          </Campo>
        </div>
        {!item && resultados && (
          <div className="max-h-64 overflow-auto rounded-sm border border-linea">
            {resultados.map((r) => (
              <button
                key={r.codigo + r.nombre}
                type="button"
                onClick={() => elegir(r.codigo, r.nombre, r.unidad)}
                className="flex w-full items-center justify-between gap-3 border-b border-linea/60 px-3 py-2 text-left text-sm last:border-0 hover:bg-[#e0f2f1]"
              >
                <span>
                  {r.nombre} <span className="text-[11px] text-text-secondary">{r.codigo}</span>
                </span>
                <span className="text-[11px] text-text-secondary">{r.unidad.toLowerCase()}</span>
              </button>
            ))}
            <button
              type="button"
              onClick={() => elegir('', buscar.trim().toUpperCase(), '')}
              className="w-full px-3 py-2 text-left text-sm text-[#00796b] hover:bg-[#e0f2f1]"
            >
              {resultados.length ? 'No está en la lista: ' : 'No se encontró. '}usar «{buscar.trim().toUpperCase()}» como ítem
            </button>
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Campo texto="Unidad de medida" obligatorio>
            <select value={unidad} onChange={(e) => setUnidad(e.target.value)} className={entrada}>
              <option value="">Elige…</option>
              {[...new Set([...UNIDADES, ...(unidad ? [unidad] : [])])].map((u) => (
                <option key={u} value={u}>
                  {capitalizar(u)}
                </option>
              ))}
            </select>
          </Campo>
          <Campo texto="Lote" obligatorio ayuda="Si el producto no trae lote, escribe SIN LOTE.">
            <input value={lote} onChange={(e) => setLote(e.target.value)} placeholder="Ej.: L2412-08" className={`${entrada} uppercase`} />
          </Campo>
          <Campo texto="Cantidad afectada" ayuda="Opcional.">
            <input value={cantidad} onChange={(e) => setCantidad(e.target.value)} inputMode="decimal" placeholder="Ej.: 2" className={entrada} />
          </Campo>
          <Campo texto="Motivo" obligatorio>
            <select value={motivo} onChange={(e) => setMotivo(e.target.value)} className={entrada}>
              <option value="">Elige el motivo…</option>
              {motivos.map((m) => (
                <option key={m} value={m}>
                  {capitalizar(m)}
                </option>
              ))}
            </select>
          </Campo>
          <Campo texto="Proveedor" ayuda="Opcional. Busca por nombre, NIT o asesor." className="sm:col-span-2">
            <BuscadorProveedor valor={proveedor} onCambio={setProveedor} disabled={guardando} />
          </Campo>
          <Campo texto="Notas (qué pasó)" className="sm:col-span-2">
            <input value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="Ej.: llegó con mal olor, empaque inflado, vencido el…" className={entrada} />
          </Campo>
        </div>
        <Campo texto="Foto" obligatorio ayuda="Desde el celular abre la cámara. Puedes poner varias.">
          <ElegirFotos archivos={fotos} onCambio={setFotos} disabled={guardando} />
        </Campo>
      </div>
      <div className="flex flex-wrap items-center gap-3 border-t border-linea p-4">
        <button
          onClick={guardar}
          disabled={!!falta.length || guardando}
          className="flex h-10 items-center gap-2 rounded-sm px-5 text-sm font-bold text-white disabled:opacity-50"
          style={{ background: COLOR }}
        >
          {guardando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Guardar aviso
        </button>
        {falta.length > 0 && <span className="text-[12px] text-text-secondary">Falta: {falta.join(', ')}.</span>}
      </div>
    </section>
  );
};

// ------------------------------------------------------------- respuesta del proveedor

const FormRespuesta: React.FC<{ aviso: AvisoCalidad; puedeEditar: boolean; onGuardado: (msg: string) => Promise<void> }> = ({ aviso, puedeEditar, onGuardado }) => {
  const [texto, setTexto] = useState(aviso.respuesta);
  const [fecha, setFecha] = useState(aviso.respuesta_fecha ?? (aviso.respuesta ? '' : hoyBogota()));
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cambio = texto.trim() !== aviso.respuesta || (fecha || null) !== (aviso.respuesta_fecha || null);
  const guardar = async () => {
    setGuardando(true);
    setError(null);
    try {
      await guardarRespuestaAviso(aviso.id, texto, fecha || null);
      await onGuardado('Respuesta del proveedor guardada.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setGuardando(false);
    }
  };
  return (
    <div className="mb-4 space-y-2 rounded-sm border border-linea bg-[#fafafa] p-3">
      {error && <p className="rounded-sm bg-[#fdecea] px-3 py-2 text-sm text-[#b71c1c]">{error}</p>}
      <label className="block text-sm">
        <span className="mb-0.5 block text-[12px] font-medium text-text-secondary">¿Qué respondió el proveedor?</span>
        <textarea
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          disabled={!puedeEditar}
          rows={3}
          placeholder="Ej.: repone 2 kg el viernes / emite nota crédito por $35.000 / no acepta porque…"
          className="w-full rounded-sm border border-linea bg-white p-2"
        />
      </label>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">
          <span className="mb-0.5 block text-[12px] font-medium text-text-secondary">Fecha de la respuesta</span>
          <input type="date" value={fecha} max={hoyBogota()} onChange={(e) => setFecha(e.target.value)} disabled={!puedeEditar} className="h-9 rounded-sm border border-linea bg-white px-2" />
        </label>
        {puedeEditar && (
          <button onClick={guardar} disabled={!cambio || guardando} className="flex h-9 items-center gap-2 rounded-sm px-4 text-sm font-bold text-white disabled:opacity-50" style={{ background: COLOR }}>
            {guardando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Guardar respuesta
          </button>
        )}
        {aviso.respuesta_por && <span className="text-[11px] text-text-secondary">Registrada por {aviso.respuesta_por.split('@')[0]}</span>}
      </div>
      <p className="pt-1 text-[12px] font-medium text-text-secondary">Documentos que envió el proveedor (PDF o fotos):</p>
    </div>
  );
};

// ------------------------------------------------------------- lista

const ListaAvisos: React.FC<{
  avisos: AvisoCalidad[];
  onCambio: (msg: string) => Promise<void>;
}> = ({ avisos, onCambio }) => {
  const puede = usePuede();
  const gestiona = puede('calidad.gestionar');
  const subeFotos = puede('calidad.registrar') || gestiona;
  const [sede, setSede] = useState('');
  const [estado, setEstado] = useState<'' | 'ABIERTO' | 'CERRADO' | 'SIN_RESPUESTA'>('');
  const [buscar, setBuscar] = useState('');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [verFotos, setVerFotos] = useState<number | null>(null);
  const [verRespuesta, setVerRespuesta] = useState<number | null>(null);
  const [cerrando, setCerrando] = useState<{ id: number; nota: string } | null>(null);
  const [confirmar, setConfirmar] = useState<number | null>(null);
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [miCorreo, setMiCorreo] = useState('');
  const [haciendoPdf, setHaciendoPdf] = useState<number | null>(null);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setMiCorreo(data.session?.user.email ?? ''));
  }, []);

  const pdf = async (a: AvisoCalidad) => {
    setHaciendoPdf(a.id);
    setError(null);
    try {
      const lista = await proveedoresGuardados().catch(() => []);
      await descargarPdfAviso(a, proveedorDelAviso(a, lista));
    } catch (e) {
      setError(`No se pudo crear el PDF: ${(e as Error).message}`);
    } finally {
      setHaciendoPdf(null);
    }
  };

  const sedes = useMemo(() => [...new Set(avisos.map((a) => a.sede))].sort(), [avisos]);
  const q = buscar.trim().toLowerCase();
  const visibles = avisos.filter(
    (a) =>
      (!sede || a.sede === sede) &&
      (!estado || (estado === 'SIN_RESPUESTA' ? !a.respuesta && !a.anexos.length : a.estado === estado)) &&
      (!desde || a.fecha >= desde) &&
      (!hasta || a.fecha <= hasta) &&
      (!q || [a.item, a.codigo, a.lote, a.motivo, a.proveedor, a.notas, a.respuesta, String(a.id)].some((x) => x.toLowerCase().includes(q)))
  );

  const hacer = async (fn: () => Promise<void>, msg: string) => {
    setTrabajando(true);
    setError(null);
    try {
      await fn();
      await onCambio(msg);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setTrabajando(false);
    }
  };

  const excel = () => {
    const filas = visibles.map((a) => ({
      'N°': a.id,
      Fecha: a.fecha,
      Sede: a.sede,
      Referencia: a.codigo,
      Ítem: a.item,
      Unidad: a.unidad,
      Lote: a.lote,
      Cantidad: a.cantidad ?? '',
      Motivo: a.motivo,
      Proveedor: a.proveedor,
      Notas: a.notas,
      Fotos: a.fotos.length,
      Estado: a.estado === 'CERRADO' ? 'Cerrado' : 'Abierto',
      'Respuesta del proveedor': a.respuesta,
      'Fecha respuesta': a.respuesta_fecha ?? '',
      'Anexos respuesta': a.anexos.length,
      'Nota de cierre': a.cierre_nota,
      'Registrado por': a.creado_por,
    }));
    const ws = XLSX.utils.json_to_sheet(filas);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Avisos de calidad');
    XLSX.writeFile(wb, `Avisos de calidad ${desde || 'inicio'} a ${hasta || hoyBogota()}${sede ? ' ' + sede : ''}.xlsx`);
  };

  const enFotos = avisos.find((a) => a.id === verFotos);
  const enRespuesta = avisos.find((a) => a.id === verRespuesta);

  return (
    <section className="rounded border border-linea bg-white shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
      <div className="flex flex-wrap items-center gap-2 border-b border-linea px-4 py-2.5">
        <h3 className="mr-auto text-[15px] font-medium">Avisos ({visibles.length})</h3>
        <button onClick={excel} disabled={!visibles.length} className="flex h-8 items-center gap-1.5 rounded-sm border border-linea px-3 text-[13px] hover:bg-[#fafafa] disabled:opacity-50">
          <Download className="h-3.5 w-3.5" /> Excel
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-b border-linea px-4 py-2.5 text-sm">
        <select value={sede} onChange={(e) => setSede(e.target.value)} aria-label="Sede" className="h-9 rounded-sm border border-linea bg-white px-2">
          <option value="">Todas las sedes</option>
          {sedes.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <select value={estado} onChange={(e) => setEstado(e.target.value as typeof estado)} aria-label="Estado" className="h-9 rounded-sm border border-linea bg-white px-2">
          <option value="">Abiertos y cerrados</option>
          <option value="ABIERTO">Solo abiertos</option>
          <option value="CERRADO">Solo cerrados</option>
          <option value="SIN_RESPUESTA">Sin respuesta del proveedor</option>
        </select>
        <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} aria-label="Desde" className="h-9 rounded-sm border border-linea px-2" />
        <span className="text-text-secondary">a</span>
        <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} aria-label="Hasta" className="h-9 rounded-sm border border-linea px-2" />
        <span className="relative ml-auto">
          <Search className="pointer-events-none absolute top-1/2 left-2 h-4 w-4 -translate-y-1/2 text-text-secondary" />
          <input value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Ítem, lote, proveedor…" className="h-9 w-56 rounded-sm border border-linea pr-2 pl-7" />
        </span>
      </div>
      {error && <p className="mx-4 mt-3 rounded-sm bg-[#fdecea] px-3 py-2 text-sm text-[#b71c1c]">{error}</p>}
      {!visibles.length ? (
        <p className="p-8 text-center text-sm text-text-secondary">{avisos.length ? 'No hay avisos con estos filtros.' : 'Todavía no hay avisos de calidad.'}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] text-sm">
            <thead>
              <tr className="bg-[#e0f2f1] text-left text-[11px] font-bold tracking-wide text-[#004d40] uppercase">
                <th className="py-2 pr-2 pl-4">N° · Fecha</th>
                <th className="px-2 py-2">Ítem / referencia</th>
                <th className="px-2 py-2">Lote</th>
                <th className="px-2 py-2 text-right">Cantidad</th>
                <th className="px-2 py-2">Motivo</th>
                <th className="px-2 py-2">Notas</th>
                <th className="px-2 py-2">Foto / PDF</th>
                <th className="px-2 py-2">Respuesta</th>
                <th className="py-2 pr-4 pl-2">Estado</th>
              </tr>
            </thead>
            <tbody>
              {visibles.map((a) => (
                <tr key={a.id} className="border-b border-linea/70 align-top hover:bg-[#fafafa]">
                  <td className="py-2.5 pr-2 pl-4 whitespace-nowrap">
                    <span className="block font-medium">
                      N° {a.id} · {fechaCorta(a.fecha)}
                    </span>
                    <span className="block text-[11px] text-text-secondary">{a.sede}</span>
                  </td>
                  <td className="px-2 py-2.5">
                    <span className="block leading-snug font-medium">{a.item}</span>
                    <span className="text-[11px] text-text-secondary">
                      {a.codigo || 'sin referencia'} · {a.unidad.toLowerCase()}
                      {a.proveedor && ` · ${a.proveedor}`}
                    </span>
                  </td>
                  <td className="px-2 py-2.5 font-mono text-[12px]">{a.lote}</td>
                  <td className="px-2 py-2.5 text-right whitespace-nowrap">
                    {a.cantidad === null ? '—' : a.cantidad.toLocaleString('es-CO')} <span className="text-[11px] text-text-secondary">{a.cantidad === null ? '' : a.unidad.toLowerCase()}</span>
                  </td>
                  <td className="px-2 py-2.5">{capitalizar(a.motivo)}</td>
                  <td className="max-w-[220px] px-2 py-2.5 text-[12px] text-text-secondary">
                    <span className="line-clamp-3" title={a.notas}>
                      {a.notas || '—'}
                    </span>
                    <span className="mt-0.5 block text-[10px]">por {a.creado_por.split('@')[0]}</span>
                  </td>
                  <td className="px-2 py-2.5">
                    <button
                      onClick={() => setVerFotos(a.id)}
                      aria-label={a.fotos.length ? `Ver fotos (${a.fotos.length})` : 'Agregar foto'}
                      className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[12px] font-medium whitespace-nowrap ${a.fotos.length ? 'bg-[#e0f2f1] text-[#004d40]' : 'bg-[#fff3e0] text-[#a84300]'}`}
                    >
                      <Camera className="h-3.5 w-3.5" /> {a.fotos.length || 'Sin foto'}
                    </button>
                    <button
                      onClick={() => pdf(a)}
                      disabled={haciendoPdf !== null}
                      title="Descargar el aviso en PDF para enviar al proveedor"
                      className="mt-1.5 flex items-center gap-1 rounded border border-linea px-2 py-1 text-[12px] font-medium whitespace-nowrap text-[#00796b] hover:bg-[#e0f2f1] disabled:opacity-50"
                    >
                      {haciendoPdf === a.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileDown className="h-3.5 w-3.5" />} PDF
                    </button>
                  </td>
                  <td className="max-w-[180px] px-2 py-2.5">
                    {a.respuesta || a.anexos.length ? (
                      <button onClick={() => setVerRespuesta(a.id)} className="block text-left" title="Ver o editar la respuesta del proveedor">
                        <span className="inline-flex items-center gap-1 rounded bg-[#e8f5e9] px-2 py-0.5 text-[12px] font-medium text-[#1b5e20]">
                          <MessageSquareReply className="h-3.5 w-3.5" /> Respondió{a.anexos.length ? ` · ${a.anexos.length} anexo(s)` : ''}
                        </span>
                        {a.respuesta && <span className="mt-1 line-clamp-2 block text-[11px] text-text-secondary">{a.respuesta}</span>}
                      </button>
                    ) : (
                      <button
                        onClick={() => setVerRespuesta(a.id)}
                        className="inline-flex items-center gap-1 rounded border border-dashed border-[#ffb74d] px-2 py-1 text-[12px] font-medium whitespace-nowrap text-[#a84300] hover:bg-[#fff3e0]"
                      >
                        <MessageSquareReply className="h-3.5 w-3.5" /> {subeFotos ? 'Anexar respuesta' : 'Sin respuesta'}
                      </button>
                    )}
                  </td>
                  <td className="py-2.5 pr-4 pl-2">
                    {a.estado === 'CERRADO' ? (
                      <span className="inline-flex items-center gap-1 rounded bg-[#e8f5e9] px-2 py-0.5 text-[12px] font-medium text-[#1b5e20]" title={a.cierre_nota}>
                        <CheckCircle2 className="h-3.5 w-3.5" /> Cerrado
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded bg-[#fff3e0] px-2 py-0.5 text-[12px] font-medium text-[#a84300]">
                        <AlertTriangle className="h-3.5 w-3.5" /> Abierto
                      </span>
                    )}
                    {a.estado === 'CERRADO' && a.cierre_nota && <span className="mt-1 block max-w-[180px] text-[11px] text-text-secondary">{a.cierre_nota}</span>}
                    {gestiona && (
                      <span className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px]">
                        {cerrando?.id === a.id ? (
                          <form
                            className="flex w-full flex-col gap-1"
                            onSubmit={(e) => {
                              e.preventDefault();
                              hacer(() => cambiarEstadoAviso(a.id, 'CERRADO', cerrando.nota), `Aviso N° ${a.id} cerrado.`).then(() => setCerrando(null));
                            }}
                          >
                            <input
                              autoFocus
                              value={cerrando.nota}
                              onChange={(e) => setCerrando({ ...cerrando, nota: e.target.value })}
                              placeholder="¿Cómo se resolvió?"
                              className="h-7 w-44 rounded-sm border border-linea px-1.5 text-xs"
                            />
                            <span className="flex gap-2">
                              <button type="submit" disabled={trabajando} className="font-medium text-[#2e7d32]">
                                Cerrar aviso
                              </button>
                              <button type="button" onClick={() => setCerrando(null)} className="text-text-secondary underline">
                                Cancelar
                              </button>
                            </span>
                          </form>
                        ) : a.estado === 'ABIERTO' ? (
                          <button onClick={() => setCerrando({ id: a.id, nota: '' })} className="font-medium text-[#00796b] hover:underline">
                            Cerrar
                          </button>
                        ) : (
                          <button
                            onClick={() => hacer(() => cambiarEstadoAviso(a.id, 'ABIERTO'), `Aviso N° ${a.id} reabierto.`)}
                            disabled={trabajando}
                            className="flex items-center gap-0.5 text-text-secondary hover:text-[#00796b]"
                          >
                            <RotateCcw className="h-3 w-3" /> Reabrir
                          </button>
                        )}
                        {cerrando?.id !== a.id &&
                          (confirmar === a.id ? (
                            <>
                              <button onClick={() => hacer(() => borrarAviso(a), `Aviso N° ${a.id} eliminado.`).then(() => setConfirmar(null))} disabled={trabajando} className="font-medium text-[#d32f2f]">
                                Eliminar
                              </button>
                              <button onClick={() => setConfirmar(null)} className="text-text-secondary underline">
                                No
                              </button>
                            </>
                          ) : (
                            <button onClick={() => setConfirmar(a.id)} aria-label="Eliminar aviso" title="Eliminar aviso" className="text-text-secondary hover:text-[#d32f2f]">
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          ))}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {enFotos && (
        <VentanaSoportes
          titulo={`Aviso N° ${enFotos.id} · ${enFotos.item} · lote ${enFotos.lote}`}
          soportes={enFotos.fotos}
          puedeSubir={subeFotos}
          puedeBorrarTodo={gestiona}
          miCorreo={miCorreo}
          subir={(f) => subirFotosAviso(enFotos.id, f)}
          borrar={borrarFotoAviso}
          vacio="Este aviso todavía no tiene foto."
          onCambio={onCambio}
          onCerrar={() => setVerFotos(null)}
        />
      )}
      {enRespuesta && (
        <VentanaSoportes
          tituloVentana="Respuesta del proveedor"
          titulo={`Aviso N° ${enRespuesta.id} · ${enRespuesta.item}${enRespuesta.proveedor ? ` · ${enRespuesta.proveedor}` : ''}`}
          soportes={enRespuesta.anexos}
          puedeSubir={subeFotos}
          puedeBorrarTodo={gestiona}
          miCorreo={miCorreo}
          subir={(f) => subirFotosAviso(enRespuesta.id, f, 'RESPUESTA')}
          borrar={borrarFotoAviso}
          vacio="Todavía no hay documentos de la respuesta."
          textoAgregar="Anexar documento o foto"
          encabezado={<FormRespuesta key={`${enRespuesta.id}-${enRespuesta.respuesta}-${enRespuesta.respuesta_fecha}`} aviso={enRespuesta} puedeEditar={subeFotos} onGuardado={onCambio} />}
          onCambio={onCambio}
          onCerrar={() => setVerRespuesta(null)}
        />
      )}
    </section>
  );
};

// ------------------------------------------------------------- módulo

export const ModuloCalidad: React.FC = () => {
  const puede = usePuede();
  const [vista, setVista] = useState<'nuevo' | 'lista' | 'proveedores' | 'motivos'>(puede('calidad.ver') ? 'lista' : 'nuevo');
  const [avisos, setAvisos] = useState<AvisoCalidad[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);

  const cargar = async () => {
    setCargando(true);
    try {
      setAvisos(puede('calidad.ver') ? await leerAvisos() : []);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setCargando(false);
    }
  };
  useEffect(() => {
    cargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const abiertos = (avisos ?? []).filter((a) => a.estado === 'ABIERTO').length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-lg px-4 py-3 text-white shadow" style={{ background: 'linear-gradient(120deg, #004d40, #00796b 50%, #26a69a)' }}>
        <ShieldAlert className="h-7 w-7" />
        <div className="min-w-0">
          <h2 className="text-[19px] leading-tight font-bold">Avisos de calidad</h2>
          <p className="text-[12px] text-white/85">
            {avisos ? `${avisos.length} aviso(s) · ${abiertos} abierto(s)` : 'Cargando…'}
          </p>
        </div>
        <span className="flex-1" />
        {puede('calidad.registrar') && vista !== 'nuevo' && (
          <button onClick={() => setVista('nuevo')} className="flex h-9 items-center gap-2 rounded-full bg-white px-4 text-sm font-bold text-[#00796b] shadow hover:bg-white/90">
            <PlusCircle className="h-4 w-4" /> Nuevo aviso
          </button>
        )}
        {puede('calidad.ver') && vista !== 'lista' && (
          <button onClick={() => setVista('lista')} className="flex h-9 items-center gap-2 rounded-full bg-white/15 px-4 text-sm font-medium hover:bg-white/30">
            Ver avisos
          </button>
        )}
        {puede('calidad.gestionar') && vista !== 'motivos' && (
          <button onClick={() => setVista('motivos')} className="flex h-9 items-center gap-2 rounded-full bg-white/15 px-4 text-sm font-medium hover:bg-white/30">
            <ListChecks className="h-4 w-4" /> Motivos
          </button>
        )}
        {vista !== 'proveedores' && (
          <button onClick={() => setVista('proveedores')} className="flex h-9 items-center gap-2 rounded-full bg-white/15 px-4 text-sm font-medium hover:bg-white/30">
            <Building2 className="h-4 w-4" /> Proveedores
          </button>
        )}
        <button onClick={cargar} title="Volver a cargar" aria-label="Volver a cargar" className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 hover:bg-white/30">
          <RefreshCw className={`h-4 w-4 ${cargando ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {error && <p className="rounded-sm bg-[#fdecea] px-3 py-2 text-sm text-[#b71c1c]">{error}</p>}
      {aviso && (
        <p className="flex items-center justify-between gap-2 rounded-sm bg-[#e8f5e9] px-3 py-2 text-sm text-[#1b5e20]">
          {aviso}
          <button onClick={() => setAviso(null)} className="text-xs underline">
            Cerrar
          </button>
        </p>
      )}

      {vista === 'proveedores' && <ListaProveedores />}
      {vista === 'motivos' && puede('calidad.gestionar') && <MotivosCalidad />}
      {vista === 'nuevo' && puede('calidad.registrar') && (
        <NuevoAvisoForm
          onGuardado={async (msg) => {
            await cargar();
            setAviso(msg);
            if (puede('calidad.ver')) setVista('lista');
          }}
        />
      )}
      {vista === 'lista' && puede('calidad.ver') && (
        avisos === null ? (
          <div className="flex items-center gap-2 rounded border border-linea bg-white p-6 text-sm text-text-secondary">
            <Loader2 className="h-4 w-4 animate-spin" /> Cargando avisos…
          </div>
        ) : (
          <ListaAvisos
            avisos={avisos}
            onCambio={async (msg) => {
              await cargar();
              setAviso(msg);
            }}
          />
        )
      )}
    </div>
  );
};
