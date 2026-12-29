/**
 * Módulo de Bajas: estadísticas de los reportes de la app de Bajas.
 *  - Separa Insumos y Venta (según el listado de insumos que sube el administrador).
 *  - Productos con más bajas (veces, cantidad y valor).
 *  - Evaluación por sede y por motivo (bajas, cobros, devoluciones...).
 */
import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Pencil,
  X,
  ChevronDown,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Loader2,
  Package,
  PlusCircle,
  RefreshCw,
  Search,
  Settings2,
  Store,
  Tags,
  Trash2,
  Upload,
  Wallet,
} from 'lucide-react';
import { GestionMotivos, VistaRegistrar } from './RegistrarBaja';
import { VentanaSoportes } from '../FotosSoporte';
import { supabase } from '../../lib/supabase';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import * as XLSX from 'xlsx';
import { usePuede } from '../AuthGate';
import {
  borrarBaja,
  descargarCsvPosBajas,
  extraerCatalogo,
  extraerInsumos,
  guardarCatalogo,
  guardarInsumos,
  infoBajas,
  leerArchivoTabla,
  leerBajas,
  leerSoportes,
  subirSoportes,
  borrarSoporte,
  type SoporteBaja,
  ponerNumeroBaja,
  ponerNumeroBajaLote,
  importarAppBajas,
  type Baja,
  type InfoBajas,
  type TipoBaja,
} from '../../lib/bajas';

// ------------------------------------------------------------ utilidades

const pesos = (v: number) => '$ ' + Math.round(v).toLocaleString('es-CO');
const pesosCorto = (v: number) =>
  Math.abs(v) >= 1e6 ? `$ ${(v / 1e6).toLocaleString('es-CO', { maximumFractionDigits: 1 })} M` : Math.abs(v) >= 1e3 ? `$ ${Math.round(v / 1e3)} mil` : pesos(v);
const cant = (v: number) => v.toLocaleString('es-CO', { maximumFractionDigits: 2 });
const pct = (a: number, b: number) => (b ? `${((a / b) * 100).toLocaleString('es-CO', { maximumFractionDigits: 1 })} %` : '—');

const hoyBogota = () => new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10);
const NOMBRE_MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const etiquetaMes = (m: string) => `${NOMBRE_MES[Number(m.slice(5, 7)) - 1]} ${m.slice(2, 4)}`;

const TIPOS: Record<TipoBaja, { texto: string; color: string; fondo: string; emoji: string }> = {
  INSUMO: { texto: 'Insumo', color: '#00897b', fondo: '#e0f2f1', emoji: '🥕' },
  VENTA: { texto: 'Venta', color: '#ef6c00', fondo: '#fff3e0', emoji: '🍽️' },
  SIN_CLASIFICAR: { texto: 'Sin clasificar', color: '#757575', fondo: '#eeeeee', emoji: '❔' },
};

const EMOJI_MOTIVO: Record<string, string> = {
  BAJA: '🗑️',
  COBRO: '💵',
  'DEVOLUCION DEL CLIENTE': '↩️',
  'ACCIDENTE LABORAL': '⚠️',
  FOTOS: '📸',
  CAPACITACION: '🎓',
  VENCIMIENTO: '⏰',
  ROTACION: '🔄',
  'DAÑO DE NEVERA': '🧊',
  'PRUEBA DE CALIDAD': '🧪',
  MERMA: '📉',
};
const emojiMotivo = (m: string) => EMOJI_MOTIVO[m] ?? '•';
/** Por qué una baja no suma valor. */
const razonSinValor = (b: Baja) =>
  b.alerta === 'CANTIDAD' ? '⚠️ cantidad dudosa' : b.fuente_costo === 'COSTO_DUDOSO' ? '⚠️ costo dudoso' : 'sin costo';
const ayudaSinValor = (b: Baja) =>
  b.alerta === 'CANTIDAD'
    ? 'Cantidad de 100 o más en un artículo por unidades: casi siempre son gramos. Elimínala en Detalle y regístrala de nuevo con la cantidad correcta.'
    : b.fuente_costo === 'COSTO_DUDOSO'
      ? 'El costo de HioPOS es mayor al doble del precio de venta'
      : 'Sin costo en HioPOS';
const capitalizar = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();
/** "2026-12-09" → "9 dic 2026" */
const fechaCorta = (f: string | null) => (f ? `${Number(f.slice(8, 10))} ${NOMBRE_MES[Number(f.slice(5, 7)) - 1]} ${f.slice(0, 4)}` : '—');
const sedeCorta = (s: string) =>
  s.replace(/^ROCOTO /, 'Rocoto ').replace(/^MALANGA DISTRITO VERA$/, 'Malanga D. Vera').replace(/^MALANGA$/, 'Malanga').replace(/^PLANTA PRODUCCIÓN ROCOTO$/, 'Planta Rocoto')
   .replace(/^Rocoto (\w)(\w*)$/, (_m, a: string, b: string) => `Rocoto ${a}${b.toLowerCase()}`);

const PALETA_SEDES = ['#c62828', '#1565c0', '#2e7d32', '#6a1b9a', '#00838f', '#ef6c00', '#5d4037', '#ad1457'];

type Metrica = 'valor' | 'veces';

interface Grupo {
  clave: string;
  veces: number;
  cantidad: number;
  valor: number;
  sinCosto: number;
  porTipo: Record<TipoBaja, number>;
  porTipoValor: Record<TipoBaja, number>;
  filas: Baja[];
}

function agrupar(filas: Baja[], clave: (b: Baja) => string): Grupo[] {
  const m = new Map<string, Grupo>();
  for (const b of filas) {
    const k = clave(b);
    let g = m.get(k);
    if (!g) {
      g = {
        clave: k,
        veces: 0,
        cantidad: 0,
        valor: 0,
        sinCosto: 0,
        porTipo: { INSUMO: 0, VENTA: 0, SIN_CLASIFICAR: 0 },
        porTipoValor: { INSUMO: 0, VENTA: 0, SIN_CLASIFICAR: 0 },
        filas: [],
      };
      m.set(k, g);
    }
    g.veces++;
    g.cantidad += b.cantidad;
    g.valor += b.valor ?? 0;
    if (b.valor === null) g.sinCosto++;
    g.porTipo[b.tipo]++;
    g.porTipoValor[b.tipo] += b.valor ?? 0;
    g.filas.push(b);
  }
  return [...m.values()];
}

const masFrecuente = (filas: Baja[], clave: (b: Baja) => string) => {
  const g = agrupar(filas, clave).sort((a, b) => b.veces - a.veces)[0];
  return g ? { clave: g.clave, veces: g.veces } : null;
};

// --------------------------------------------------------- componentes

const ChipTipo: React.FC<{ tipo: TipoBaja }> = ({ tipo }) => (
  <span
    className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap"
    style={{ color: TIPOS[tipo].color, background: TIPOS[tipo].fondo }}
  >
    <span aria-hidden="true">{TIPOS[tipo].emoji}</span> {TIPOS[tipo].texto}
  </span>
);

const Tarjeta: React.FC<{ titulo: string; valor: string; detalle?: React.ReactNode; color: string; icono: React.ElementType }> = ({
  titulo,
  valor,
  detalle,
  color,
  icono: Icono,
}) => (
  <div className="relative overflow-hidden rounded border bg-white p-4 shadow-[0_1px_3px_rgba(0,0,0,0.06)]" style={{ borderColor: `${color}40`, borderTop: `4px solid ${color}` }}>
    <div className="flex items-start justify-between gap-2">
      <p className="text-[11px] font-bold tracking-wide uppercase" style={{ color }}>
        {titulo}
      </p>
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full" style={{ background: `${color}18`, color }}>
        <Icono className="h-4 w-4" />
      </span>
    </div>
    <p className="mt-1 text-[18px] leading-tight font-bold whitespace-nowrap text-text-main sm:text-[22px]">{valor}</p>
    {detalle && <div className="mt-1 text-[12px] text-text-secondary">{detalle}</div>}
  </div>
);

const Seccion: React.FC<{ titulo: React.ReactNode; extra?: React.ReactNode; children: React.ReactNode }> = ({ titulo, extra, children }) => (
  <section className="rounded border border-linea bg-white shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-linea px-4 py-2.5">
      <h3 className="text-[15px] font-medium text-tinta">{titulo}</h3>
      {extra}
    </div>
    <div className="p-4">{children}</div>
  </section>
);

const Segmentado = <T extends string>({ valor, opciones, onChange, etiqueta }: { valor: T; opciones: [T, string][]; onChange: (v: T) => void; etiqueta: string }) => (
  <div role="radiogroup" aria-label={etiqueta} className="inline-flex max-w-full overflow-x-auto rounded-full border border-linea bg-white text-xs">
    {opciones.map(([v, t]) => (
      <button
        key={v}
        role="radio"
        aria-checked={valor === v}
        onClick={() => onChange(v)}
        className={`px-3 py-1.5 font-medium whitespace-nowrap ${valor === v ? 'bg-[#c62828] text-white' : 'text-text-secondary hover:bg-fondo'}`}
      >
        {t}
      </button>
    ))}
  </div>
);

const tooltipValor = (metrica: Metrica) => (v: unknown) => (metrica === 'valor' ? pesos(Number(v)) : `${v} registro(s)`);

// ------------------------------------------------------------- módulo

type Vista = 'registrar' | 'sedes' | 'productos' | 'motivos' | 'detalle' | 'config';

export const ModuloBajas: React.FC = () => {
  const puede = usePuede();
  const [bajas, setBajas] = useState<Baja[] | null>(null);
  const [info, setInfo] = useState<InfoBajas | null>(null);
  const [sincronizando, setSincronizando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [vista, setVista] = useState<Vista>(puede('bajas.ver') ? 'sedes' : 'registrar');
  const [metrica, setMetrica] = useState<Metrica>('valor');

  // Filtros
  const [periodo, setPeriodo] = useState<'todo' | 'mes' | 'anterior' | '3m' | 'rango'>('todo');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [sede, setSede] = useState('');
  const [tipo, setTipo] = useState<'' | TipoBaja>('');
  const [motivo, setMotivo] = useState('');
  // Estado en el ERP: pendiente = todavía sin N° de baja; ingresada = ya tiene N° de baja.
  const [estado, setEstado] = useState<'' | 'pendiente' | 'ingresada'>('');

  const cargar = async () => {
    const [i, b] = await Promise.all([infoBajas(), leerBajas()]);
    setInfo(i);
    setBajas(b);
    return i;
  };

  /** Trae el historial de la app de Bajas anterior (solo agrega lo que falte). */
  const importar = async (silencioso = false) => {
    setSincronizando(true);
    setError(null);
    try {
      const n = await importarAppBajas();
      await cargar();
      if (!silencioso || n) setAviso(n ? `Listo: ${n} baja(s) importadas de la app de Bajas anterior.` : 'No había bajas nuevas en la app anterior.');
    } catch (e) {
      setError(`No se pudo importar de la app de Bajas anterior: ${(e as Error).message}`);
    } finally {
      setSincronizando(false);
    }
  };

  useEffect(() => {
    cargar()
      .then((i) => {
        // La primera vez, el administrador trae el historial de la app anterior.
        if (puede('bajas.actualizar') && i && !i.importadas) importar(true);
      })
      .catch((e) => setError((e as Error).message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Rango de fechas según el periodo
  const [fDesde, fHasta] = useMemo(() => {
    const hoy = hoyBogota();
    const ini = (y: number, m: number) => new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
    const fin = (y: number, m: number) => new Date(Date.UTC(y, m + 1, 0)).toISOString().slice(0, 10);
    const y = Number(hoy.slice(0, 4));
    const m = Number(hoy.slice(5, 7)) - 1;
    if (periodo === 'mes') return [ini(y, m), hoy];
    if (periodo === 'anterior') return [ini(y, m - 1), fin(y, m - 1)];
    if (periodo === '3m') return [ini(y, m - 2), hoy];
    if (periodo === 'rango') return [desde, hasta];
    return ['', ''];
  }, [periodo, desde, hasta]);

  const sedes = useMemo(() => [...new Set((bajas ?? []).map((b) => b.sede))].filter(Boolean).sort(), [bajas]);
  const motivos = useMemo(() => {
    const g = agrupar(bajas ?? [], (b) => b.motivo).sort((a, b) => b.veces - a.veces);
    return g.map((x) => x.clave);
  }, [bajas]);
  const colorSede = (s: string) => PALETA_SEDES[Math.max(0, sedes.indexOf(s)) % PALETA_SEDES.length];

  const filtradas = useMemo(
    () =>
      (bajas ?? []).filter(
        (b) =>
          (!fDesde || (b.fecha ?? '') >= fDesde) &&
          (!fHasta || (b.fecha ?? '') <= fHasta) &&
          (!sede || b.sede === sede) &&
          (!tipo || b.tipo === tipo) &&
          (!motivo || b.motivo === motivo) &&
          (!estado || (estado === 'ingresada') === !!b.numero_baja.trim())
      ),
    [bajas, fDesde, fHasta, sede, tipo, motivo, estado]
  );

  const sinClasificar = (bajas ?? []).some((b) => b.tipo === 'SIN_CLASIFICAR');
  const tiposVisibles: TipoBaja[] = sinClasificar ? ['SIN_CLASIFICAR'] : ['INSUMO', 'VENTA'];

  // KPIs
  const tot = useMemo(() => {
    const g = agrupar(filtradas, () => 'x')[0];
    const cobros = filtradas.filter((b) => b.motivo === 'COBRO');
    return {
      veces: g?.veces ?? 0,
      valor: g?.valor ?? 0,
      sinCosto: g?.sinCosto ?? 0,
      porTipo: g?.porTipo ?? { INSUMO: 0, VENTA: 0, SIN_CLASIFICAR: 0 },
      porTipoValor: g?.porTipoValor ?? { INSUMO: 0, VENTA: 0, SIN_CLASIFICAR: 0 },
      cobros: cobros.length,
      cobrosValor: cobros.reduce((s, b) => s + (b.valor ?? 0), 0),
      productos: new Set(filtradas.map((b) => b.codigo || b.producto)).size,
      pendientes: filtradas.filter((b) => !b.numero_baja.trim()).length,
    };
  }, [filtradas]);

  const descargarCsvPos = async () => {
    setError(null);
    try {
      const r = await descargarCsvPosBajas(filtradas, `Bajas POS ${sede} ${fDesde || 'inicio'} a ${fHasta || hoyBogota()}`);
      setAviso(
        `CSV para el POS descargado: ${r.filas} baja(s) de ${sede}.` +
          (r.omitidas ? ` ${r.omitidas} con cantidad dudosa o sin código no se incluyeron.` : '')
      );
    } catch (e) {
      setError((e as Error).message);
    }
  };

  // Excel completo (se conserva por si se necesita más adelante)
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const descargarExcel = () => {
    const filas = filtradas.map((b) => ({
      Fecha: b.fecha ?? '',
      Sede: b.sede,
      Código: b.codigo,
      Producto: b.producto,
      Tipo: TIPOS[b.tipo].texto,
      Familia: b.familia,
      Cantidad: b.cantidad,
      Unidad: b.unidad,
      Motivo: b.motivo,
      'Costo unitario': b.costo_unitario ?? '',
      Valor: b.valor ?? '',
      'Fuente del costo': b.fuente_costo,
      Encargado: b.encargado,
      'N° de baja': b.numero_baja,
      Notas: b.notas,
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filas), 'Bajas');
    const porSede = agrupar(filtradas, (b) => b.sede).map((g) => ({ Sede: g.clave, Registros: g.veces, Valor: Math.round(g.valor) }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(porSede), 'Por sede');
    const porProd = agrupar(filtradas, (b) => b.codigo || b.producto)
      .sort((a, b) => b.valor - a.valor)
      .map((g) => ({
        Código: g.filas[0].codigo,
        Producto: g.filas[0].producto,
        Tipo: TIPOS[g.filas[0].tipo].texto,
        Veces: g.veces,
        Cantidad: g.cantidad,
        Unidad: g.filas[0].unidad,
        Valor: Math.round(g.valor),
        'Motivo principal': masFrecuente(g.filas, (b) => b.motivo)?.clave ?? '',
      }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(porProd), 'Por producto');
    XLSX.writeFile(wb, `Bajas ${fDesde || 'inicio'} a ${fHasta || hoyBogota()}${sede ? ' ' + sede : ''}.xlsx`);
  };

  if (!bajas && !error) {
    return (
      <div className="flex items-center gap-2 rounded border border-linea bg-white p-6 text-sm text-text-secondary">
        <Loader2 className="h-4 w-4 animate-spin" /> Cargando bajas…
      </div>
    );
  }

  const pestañas: [Vista, string, React.ElementType][] = [];
  if (puede('bajas.registrar')) pestañas.push(['registrar', 'Registrar baja', PlusCircle]);
  if (puede('bajas.ver'))
    pestañas.push(['sedes', 'Por sede', Store], ['productos', 'Productos', Package], ['motivos', 'Motivos', Tags], ['detalle', 'Detalle', FileSpreadsheet]);
  if (puede('bajas.actualizar')) pestañas.push(['config', 'Configuración', Settings2]);
  const esAnalisis = vista === 'sedes' || vista === 'productos' || vista === 'motivos' || vista === 'detalle';

  return (
    <div className="space-y-4">
      {/* Encabezado */}
      <div
        className="flex flex-wrap items-center gap-3 rounded-lg px-4 py-3 text-white shadow"
        style={{ background: 'linear-gradient(120deg, #b71c1c, #c62828 45%, #ef6c00)' }}
      >
        <span className="text-[26px]" aria-hidden="true">
          🗑️
        </span>
        <div className="min-w-0">
          <h2 className="text-[19px] leading-tight font-bold">Bajas</h2>
          <p className="text-[12px] text-white/85">
            {(bajas ?? []).length.toLocaleString('es-CO')} baja(s) registradas
            {info?.importadas ? ` · ${info.importadas} traídas de la app anterior` : ''}
          </p>
        </div>
        <span className="flex-1" />
        {puede('bajas.registrar') && vista !== 'registrar' && (
          <button
            onClick={() => setVista('registrar')}
            className="flex h-9 items-center gap-2 rounded-full bg-white px-4 text-sm font-bold text-[#b71c1c] shadow hover:bg-white/90"
          >
            <PlusCircle className="h-4 w-4" /> Registrar baja
          </button>
        )}
        <button
          onClick={() => cargar().catch((e) => setError((e as Error).message))}
          title="Volver a cargar"
          aria-label="Volver a cargar"
          className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 hover:bg-white/30"
        >
          <RefreshCw className={`h-4 w-4 ${sincronizando ? 'animate-spin' : ''}`} />
        </button>
        {puede('bajas.ver') && (
        <button
          onClick={descargarCsvPos}
          disabled={!filtradas.length || !sede}
          title={
            !sede
              ? 'Elige una sede en los filtros: el archivo del POS es por sede'
              : 'Insumos con código de barras y productos de venta con referencia; formato código;cantidad'
          }
          className="flex h-9 items-center gap-2 rounded-full bg-white px-4 text-sm font-bold text-[#b71c1c] shadow hover:bg-white/90 disabled:opacity-60"
        >
          <Download className="h-4 w-4" /> CSV para POS
        </button>
        )}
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
      {sinClasificar && esAnalisis && (
        <p className="flex flex-wrap items-center gap-2 rounded-sm border border-[#ffe0b2] bg-[#fff8e1] px-3 py-2 text-sm text-[#8d5300]">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          Falta el listado de insumos: por ahora no se puede separar Insumos de Venta.
          {puede('bajas.actualizar') ? (
            <button onClick={() => setVista('config')} className="font-medium underline">
              Subir el listado
            </button>
          ) : (
            ' Pídele al administrador que lo suba.'
          )}
        </p>
      )}

      {/* Pestañas */}
      <div role="tablist" className="flex flex-wrap gap-1 border-b border-linea">
        {pestañas.map(([v, t, Icono]) => (
          <button
            key={v}
            role="tab"
            aria-selected={vista === v}
            onClick={() => setVista(v)}
            className={`-mb-px flex items-center gap-1.5 border-b-2 px-4 py-2 text-sm font-medium ${
              vista === v ? 'border-[#c62828] text-[#c62828]' : 'border-transparent text-text-secondary hover:text-text-main'
            }`}
          >
            <Icono className="h-4 w-4" /> {t}
          </button>
        ))}
      </div>

      {esAnalisis && (
      <>
      {/* Filtros */}
      <div className="flex flex-wrap items-center gap-2 rounded border border-linea bg-white p-3">
        <Segmentado
          etiqueta="Periodo"
          valor={periodo}
          onChange={setPeriodo}
          opciones={[
            ['todo', 'Todo'],
            ['mes', 'Este mes'],
            ['anterior', 'Mes anterior'],
            ['3m', 'Últimos 3 meses'],
            ['rango', 'Rango'],
          ]}
        />
        {periodo === 'rango' && (
          <span className="flex items-center gap-1 text-xs text-text-secondary">
            <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} aria-label="Desde" className="h-8 rounded-sm border border-linea px-2 text-sm" />
            a
            <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} aria-label="Hasta" className="h-8 rounded-sm border border-linea px-2 text-sm" />
          </span>
        )}
        <select value={sede} onChange={(e) => setSede(e.target.value)} aria-label="Sede" className="h-8 rounded-sm border border-linea bg-white px-2 text-sm">
          <option value="">Todas las sedes</option>
          {sedes.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        {!sinClasificar && (
          <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoBaja | '')} aria-label="Tipo" className="h-8 rounded-sm border border-linea bg-white px-2 text-sm">
            <option value="">Insumos y venta</option>
            <option value="INSUMO">🥕 Solo insumos</option>
            <option value="VENTA">🍽️ Solo venta</option>
          </select>
        )}
        <select value={motivo} onChange={(e) => setMotivo(e.target.value)} aria-label="Motivo" className="h-8 rounded-sm border border-linea bg-white px-2 text-sm">
          <option value="">Todos los motivos</option>
          {motivos.map((m) => (
            <option key={m} value={m}>
              {emojiMotivo(m)} {capitalizar(m)}
            </option>
          ))}
        </select>
        <select
          value={estado}
          onChange={(e) => setEstado(e.target.value as '' | 'pendiente' | 'ingresada')}
          aria-label="Estado en el ERP"
          title="Pendiente = todavía sin N° de baja. Ingresada = ya tiene N° de baja del ERP."
          className={`h-8 rounded-sm border bg-white px-2 text-sm ${estado ? 'border-[#1976d2] text-[#0d47a1]' : 'border-linea'}`}
        >
          <option value="">Todos los estados</option>
          <option value="pendiente">⏳ Pendientes de subir al ERP</option>
          <option value="ingresada">✅ Ingresadas al ERP</option>
        </select>
        {(periodo !== 'todo' || sede || tipo || motivo || estado) && (
          <button
            onClick={() => {
              setPeriodo('todo');
              setSede('');
              setTipo('');
              setMotivo('');
              setEstado('');
            }}
            className="text-xs text-[#1976d2] underline"
          >
            Quitar filtros
          </button>
        )}
        <span className="flex-1" />
        <Segmentado
          etiqueta="Medir por"
          valor={metrica}
          onChange={setMetrica}
          opciones={[
            ['valor', '💲 Valor'],
            ['veces', '# Registros'],
          ]}
        />
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tarjeta
          titulo="Bajas registradas"
          valor={tot.veces.toLocaleString('es-CO')}
          color="#c62828"
          icono={Trash2}
          detalle={`${tot.productos} producto(s) distintos · ${tot.pendientes ? `⏳ ${tot.pendientes} pendiente(s) de subir al ERP` : '✅ todas ingresadas al ERP'}`}
        />
        <Tarjeta
          titulo="Valor estimado"
          valor={pesos(tot.valor)}
          color="#6a1b9a"
          icono={Wallet}
          detalle={tot.sinCosto ? `${tot.sinCosto} registro(s) sin costo o con cantidad dudosa no suman` : 'Todos los registros tienen costo'}
        />
        {sinClasificar ? (
          <Tarjeta titulo="Insumos / Venta" valor="Sin clasificar" color="#757575" icono={Package} detalle="Falta el listado de insumos" />
        ) : (
          <Tarjeta
            titulo="Insumos / Venta"
            valor={`${tot.porTipo.INSUMO} / ${tot.porTipo.VENTA}`}
            color="#00897b"
            icono={Package}
            detalle={
              <>
                🥕 {pesosCorto(tot.porTipoValor.INSUMO)} · 🍽️ {pesosCorto(tot.porTipoValor.VENTA)}
              </>
            }
          />
        )}
        <Tarjeta
          titulo="Cobros"
          valor={tot.cobros.toLocaleString('es-CO')}
          color="#ef6c00"
          icono={Wallet}
          detalle={`${pesos(tot.cobrosValor)} · ${pct(tot.cobros, tot.veces)} de los registros`}
        />
      </div>
      </>
      )}

      {vista === 'registrar' && puede('bajas.registrar') && (
        <VistaRegistrar
          onGuardado={async (msg) => {
            await cargar();
            setAviso(msg);
          }}
        />
      )}
      {!esAnalisis ? null : !filtradas.length ? (
        <p className="rounded border border-linea bg-white p-6 text-center text-sm text-text-secondary">No hay bajas con estos filtros.</p>
      ) : (
        <>
          {vista === 'sedes' && <VistaSedes filas={filtradas} metrica={metrica} tipos={tiposVisibles} motivos={motivos} colorSede={colorSede} />}
          {vista === 'productos' && <VistaProductos filas={filtradas} metrica={metrica} />}
          {vista === 'motivos' && <VistaMotivos filas={filtradas} metrica={metrica} tipos={tiposVisibles} />}
          {vista === 'detalle' && (
            <VistaDetalle
              filas={filtradas}
              editable={puede('bajas.actualizar')}
              puedeSubirFotos={puede('bajas.registrar') || puede('bajas.actualizar')}
              onCambio={async (msg) => {
                await cargar();
                setAviso(msg);
              }}
            />
          )}
        </>
      )}
      {vista === 'config' && puede('bajas.actualizar') && (
        <VistaConfig
          info={info}
          bajas={bajas ?? []}
          importando={sincronizando}
          onImportar={() => importar(false)}
          onCambio={async (msg) => {
            await cargar();
            setAviso(msg);
          }}
        />
      )}
    </div>
  );
};

// ------------------------------------------------------------- por sede

const VistaSedes: React.FC<{ filas: Baja[]; metrica: Metrica; tipos: TipoBaja[]; motivos: string[]; colorSede: (s: string) => string }> = ({
  filas,
  metrica,
  tipos,
  motivos,
  colorSede,
}) => {
  const grupos = agrupar(filas, (b) => b.sede).sort((a, b) => (metrica === 'valor' ? b.valor - a.valor : b.veces - a.veces));
  const total = agrupar(filas, () => 'x')[0];
  const motivosUsados = motivos.filter((m) => filas.some((b) => b.motivo === m));
  const datos = grupos.map((g) => ({
    sede: g.clave,
    ...Object.fromEntries(tipos.map((t) => [TIPOS[t].texto, metrica === 'valor' ? Math.round(g.porTipoValor[t]) : g.porTipo[t]])),
  }));
  // Tendencia mensual por sede
  const meses = [...new Set<string>(filas.map((b) => (b.fecha ?? '').slice(0, 7)).filter(Boolean))].sort();
  const sedes = grupos.map((g) => g.clave);
  const tendencia = meses.map((m) => {
    const fila: Record<string, string | number> = { mes: etiquetaMes(m) };
    for (const s of sedes) {
      const fs = filas.filter((b) => b.sede === s && (b.fecha ?? '').startsWith(m));
      fila[s] = metrica === 'valor' ? Math.round(fs.reduce((a, b) => a + (b.valor ?? 0), 0)) : fs.length;
    }
    return fila;
  });

  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-2">
        <Seccion titulo={metrica === 'valor' ? '💲 Valor de las bajas por sede' : '# Registros por sede'}>
          <div className="h-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={datos} layout="vertical" margin={{ left: 10, right: 20 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                <XAxis type="number" tickFormatter={(v) => (metrica === 'valor' ? pesosCorto(v) : String(v))} fontSize={11} />
                <YAxis type="category" dataKey="sede" width={150} fontSize={11} />
                <Tooltip formatter={tooltipValor(metrica)} />
                {tipos.length > 1 && <Legend />}
                {tipos.map((t) => (
                  <Bar isAnimationActive={false} key={t} dataKey={TIPOS[t].texto} stackId="a" fill={TIPOS[t].color} radius={t === tipos[tipos.length - 1] ? [0, 4, 4, 0] : 0} />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Seccion>
        <Seccion titulo={metrica === 'valor' ? '📈 Valor por mes y sede' : '📈 Registros por mes y sede'}>
          <div className="h-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={tendencia} margin={{ left: 10, right: 20 }}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="mes" fontSize={11} />
                <YAxis tickFormatter={(v) => (metrica === 'valor' ? pesosCorto(v) : String(v))} fontSize={11} width={70} />
                <Tooltip formatter={tooltipValor(metrica)} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                {sedes.map((s) => (
                  <Line isAnimationActive={false} key={s} dataKey={s} stroke={colorSede(s)} strokeWidth={2} dot={{ r: 3 }} />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Seccion>
      </div>

      <Seccion titulo="🏪 Motivos por sede" extra={<span className="text-[11px] text-text-secondary">Cada celda: registros y valor</span>}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-linea text-left text-[11px] text-text-secondary uppercase">
                <th className="py-2 pr-3">Sede</th>
                {motivosUsados.map((m) => (
                  <th key={m} className={`px-2 py-2 text-right ${m === 'COBRO' ? 'text-[#ef6c00]' : ''}`} title={m}>
                    <span aria-hidden="true">{emojiMotivo(m)}</span> {capitalizar(m)}
                  </th>
                ))}
                <th className="px-2 py-2 text-right">Total</th>
                <th className="px-2 py-2 text-right">Valor</th>
                <th className="py-2 pl-2 text-right">% valor</th>
              </tr>
            </thead>
            <tbody>
              {grupos.map((g) => (
                <tr key={g.clave} className="border-b border-linea/70">
                  <td className="py-2 pr-3 font-medium whitespace-nowrap">
                    <span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full align-middle" style={{ background: colorSede(g.clave) }} />
                    {g.clave}
                  </td>
                  {motivosUsados.map((m) => {
                    const fs = g.filas.filter((b) => b.motivo === m);
                    const v = fs.reduce((a, b) => a + (b.valor ?? 0), 0);
                    return (
                      <td key={m} className={`px-2 py-2 text-right ${m === 'COBRO' && fs.length ? 'bg-[#fff3e0]' : ''}`}>
                        {fs.length ? (
                          <>
                            <span className="font-medium">{fs.length}</span>
                            <span className="block text-[10px] whitespace-nowrap text-text-secondary">{pesosCorto(v)}</span>
                          </>
                        ) : (
                          <span className="text-text-secondary/50">·</span>
                        )}
                      </td>
                    );
                  })}
                  <td className="px-2 py-2 text-right font-bold">{g.veces}</td>
                  <td className="px-2 py-2 text-right font-bold whitespace-nowrap">{pesos(g.valor)}</td>
                  <td className="py-2 pl-2 text-right whitespace-nowrap text-text-secondary">{pct(g.valor, total?.valor ?? 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Seccion>
    </div>
  );
};

// ----------------------------------------------------------- productos

const VistaProductos: React.FC<{ filas: Baja[]; metrica: Metrica }> = ({ filas, metrica }) => {
  const [orden, setOrden] = useState<'valor' | 'veces' | 'cantidad'>(metrica);
  const [abierto, setAbierto] = useState<string | null>(null);
  const [buscar, setBuscar] = useState('');
  const [mostrar, setMostrar] = useState(50);
  useEffect(() => setOrden(metrica), [metrica]);
  const grupos = agrupar(filas, (b) => b.codigo || b.producto).sort((a, b) =>
    orden === 'valor' ? b.valor - a.valor || b.veces - a.veces : orden === 'veces' ? b.veces - a.veces || b.valor - a.valor : b.cantidad - a.cantidad
  );
  const top = grupos.slice(0, 12).map((g) => ({
    nombre: g.filas[0].producto.length > 28 ? g.filas[0].producto.slice(0, 27) + '…' : g.filas[0].producto,
    v: orden === 'valor' ? Math.round(g.valor) : orden === 'veces' ? g.veces : g.cantidad,
    color: TIPOS[g.filas[0].tipo].color,
  }));
  const q = buscar.trim().toLowerCase();
  const visibles = grupos.filter((g) => !q || g.filas[0].producto.toLowerCase().includes(q) || g.clave.toLowerCase().includes(q));

  return (
    <div className="space-y-4">
      <Seccion
        titulo="🏆 Productos con más bajas"
        extra={
          <Segmentado
            etiqueta="Ordenar por"
            valor={orden}
            onChange={setOrden}
            opciones={[
              ['valor', 'Valor'],
              ['veces', 'Veces'],
              ['cantidad', 'Cantidad'],
            ]}
          />
        }
      >
        <div style={{ height: Math.max(220, top.length * 30) }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={top} layout="vertical" margin={{ left: 10, right: 30 }}>
              <CartesianGrid strokeDasharray="3 3" horizontal={false} />
              <XAxis type="number" tickFormatter={(v) => (orden === 'valor' ? pesosCorto(v) : cant(v))} fontSize={11} />
              <YAxis type="category" dataKey="nombre" width={210} fontSize={11} />
              <Tooltip formatter={(v) => (orden === 'valor' ? pesos(Number(v)) : orden === 'veces' ? `${v} vez/veces` : cant(Number(v)))} />
              <Bar isAnimationActive={false} dataKey="v" name={orden === 'valor' ? 'Valor' : orden === 'veces' ? 'Veces' : 'Cantidad'} radius={[0, 4, 4, 0]}>
                {top.map((d, i) => (
                  <Cell key={i} fill={d.color} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <p className="mt-1 text-[11px] text-text-secondary">
          Color de la barra: <span style={{ color: TIPOS.INSUMO.color }}>■ insumo</span> · <span style={{ color: TIPOS.VENTA.color }}>■ venta</span> ·{' '}
          <span style={{ color: TIPOS.SIN_CLASIFICAR.color }}>■ sin clasificar</span>. «Cantidad» mezcla unidades (gramos, unidades, onzas).
        </p>
      </Seccion>

      <Seccion
        titulo={`📋 Todos los productos (${grupos.length})`}
        extra={
          <label className="flex items-center gap-1.5 rounded-sm border border-linea px-2">
            <Search className="h-3.5 w-3.5 text-text-secondary" />
            <input value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar producto o código" className="h-8 w-52 text-sm outline-none" />
          </label>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-sm">
            <thead>
              <tr className="border-b border-linea text-left text-[11px] text-text-secondary uppercase">
                <th className="w-8 py-2">#</th>
                <th className="py-2">Producto</th>
                <th className="px-2 py-2">Tipo</th>
                <th className="px-2 py-2 text-right">Veces</th>
                <th className="px-2 py-2 text-right">Cantidad</th>
                <th className="px-2 py-2 text-right">Valor</th>
                <th className="px-2 py-2">Motivo principal</th>
                <th className="py-2 pl-2">Sedes</th>
              </tr>
            </thead>
            <tbody>
              {visibles.slice(0, mostrar).map((g) => {
                const f0 = g.filas[0];
                const mot = masFrecuente(g.filas, (b) => b.motivo);
                const porSede = agrupar(g.filas, (b) => b.sede).sort((a, b) => b.veces - a.veces);
                const unidades = [...new Set(g.filas.map((b) => b.unidad))];
                const abiertoEste = abierto === g.clave;
                return (
                  <React.Fragment key={g.clave}>
                    <tr className="cursor-pointer border-b border-linea/70 hover:bg-fondo" onClick={() => setAbierto(abiertoEste ? null : g.clave)}>
                      <td className="py-2 text-text-secondary">{grupos.indexOf(g) + 1}</td>
                      <td className="py-2">
                        <span className="flex items-center gap-1">
                          {abiertoEste ? <ChevronDown className="h-3.5 w-3.5 shrink-0" /> : <ChevronRight className="h-3.5 w-3.5 shrink-0" />}
                          <span className="font-medium">{f0.producto}</span>
                        </span>
                        <span className="ml-[18px] block text-[11px] text-text-secondary">
                          {f0.codigo}
                          {f0.familia ? ` · ${f0.familia}` : ''}
                        </span>
                      </td>
                      <td className="px-2 py-2">
                        <ChipTipo tipo={f0.tipo} />
                      </td>
                      <td className="px-2 py-2 text-right font-bold">{g.veces}</td>
                      <td className="px-2 py-2 text-right whitespace-nowrap">
                        {cant(g.cantidad)} <span className="text-[11px] text-text-secondary">{unidades.join('/').toLowerCase()}</span>
                      </td>
                      <td className="px-2 py-2 text-right whitespace-nowrap">
                        {g.sinCosto === g.veces ? (
                          <span className="text-[11px] text-text-secondary" title={ayudaSinValor(f0)}>
                            {razonSinValor(f0)}
                          </span>
                        ) : (
                          pesos(g.valor)
                        )}
                      </td>
                      <td className="px-2 py-2 whitespace-nowrap">
                        {mot && (
                          <>
                            {emojiMotivo(mot.clave)} {capitalizar(mot.clave)} <span className="text-[11px] text-text-secondary">({pct(mot.veces, g.veces)})</span>
                          </>
                        )}
                      </td>
                      <td className="py-2 pl-2">
                        <span className="flex flex-wrap gap-1">
                          {porSede.map((s) => (
                            <span key={s.clave} className="rounded-full bg-fondo px-1.5 py-0.5 text-[10px] whitespace-nowrap text-text-secondary" title={s.clave}>
                              {s.clave.replace(/^ROCOTO /, 'R. ').replace(/^MALANGA /, 'M. ').replace('DISTRITO VERA', 'D. VERA').replace('PLANTA DE PRODUCCION', 'PLANTA')} {s.veces}
                            </span>
                          ))}
                        </span>
                      </td>
                    </tr>
                    {abiertoEste && (
                      <tr className="border-b border-linea bg-[#fafafa]">
                        <td colSpan={8} className="px-4 py-3">
                          <ul className="space-y-1.5 text-[12px]">
                            {g.filas.map((b) => (
                              <li key={b.id} className="flex flex-wrap gap-x-3">
                                <span className="w-20 text-text-secondary">{b.fecha}</span>
                                <span className="w-44 font-medium">{b.sede}</span>
                                <span className="w-36">
                                  {emojiMotivo(b.motivo)} {capitalizar(b.motivo)}
                                </span>
                                <span className="w-28 text-right">
                                  {cant(b.cantidad)} {b.unidad.toLowerCase()}
                                </span>
                                <span className="w-24 text-right">{b.valor === null ? '—' : pesos(b.valor)}</span>
                                <span className="min-w-0 flex-1 text-text-secondary">
                                  {b.encargado ? `${b.encargado}: ` : ''}
                                  {b.notas}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
          {visibles.length > mostrar && (
            <button onClick={() => setMostrar((m) => m + 100)} className="mt-3 text-sm text-[#1976d2] underline">
              Ver más ({visibles.length - mostrar} productos restantes)
            </button>
          )}
        </div>
      </Seccion>
    </div>
  );
};

// ------------------------------------------------------------- motivos

const VistaMotivos: React.FC<{ filas: Baja[]; metrica: Metrica; tipos: TipoBaja[] }> = ({ filas, metrica, tipos }) => {
  const grupos = agrupar(filas, (b) => b.motivo).sort((a, b) => (metrica === 'valor' ? b.valor - a.valor : b.veces - a.veces));
  const total = agrupar(filas, () => 'x')[0];
  const datos = grupos.map((g) => ({
    motivo: `${emojiMotivo(g.clave)} ${capitalizar(g.clave)}`,
    ...Object.fromEntries(tipos.map((t) => [TIPOS[t].texto, metrica === 'valor' ? Math.round(g.porTipoValor[t]) : g.porTipo[t]])),
  }));
  const meses = [...new Set<string>(filas.map((b) => (b.fecha ?? '').slice(0, 7)).filter(Boolean))].sort();
  const porMes = meses.map((m) => {
    const fs = filas.filter((b) => (b.fecha ?? '').startsWith(m));
    return {
      mes: etiquetaMes(m),
      ...Object.fromEntries(
        tipos.map((t) => {
          const ft = fs.filter((b) => b.tipo === t);
          return [TIPOS[t].texto, metrica === 'valor' ? Math.round(ft.reduce((a, b) => a + (b.valor ?? 0), 0)) : ft.length];
        })
      ),
    };
  });
  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-2">
        <Seccion titulo={metrica === 'valor' ? '💲 Valor por motivo' : '# Registros por motivo'}>
          <div style={{ height: Math.max(260, datos.length * 30) }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={datos} layout="vertical" margin={{ left: 10, right: 20 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                <XAxis type="number" tickFormatter={(v) => (metrica === 'valor' ? pesosCorto(v) : String(v))} fontSize={11} />
                <YAxis type="category" dataKey="motivo" width={170} fontSize={11} />
                <Tooltip formatter={tooltipValor(metrica)} />
                {tipos.length > 1 && <Legend />}
                {tipos.map((t) => (
                  <Bar isAnimationActive={false} key={t} dataKey={TIPOS[t].texto} stackId="a" fill={TIPOS[t].color} />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Seccion>
        <Seccion titulo={metrica === 'valor' ? '📅 Valor por mes' : '📅 Registros por mes'}>
          <div className="h-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={porMes} margin={{ left: 10, right: 20 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="mes" fontSize={11} />
                <YAxis tickFormatter={(v) => (metrica === 'valor' ? pesosCorto(v) : String(v))} fontSize={11} width={70} />
                <Tooltip formatter={tooltipValor(metrica)} />
                {tipos.length > 1 && <Legend />}
                {tipos.map((t) => (
                  <Bar isAnimationActive={false} key={t} dataKey={TIPOS[t].texto} stackId="a" fill={TIPOS[t].color} />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Seccion>
      </div>
      <Seccion titulo="🏷️ Resumen por motivo">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b border-linea text-left text-[11px] text-text-secondary uppercase">
                <th className="py-2">Motivo</th>
                <th className="px-2 py-2 text-right">Registros</th>
                <th className="px-2 py-2 text-right">% registros</th>
                <th className="px-2 py-2 text-right">Valor</th>
                <th className="px-2 py-2 text-right">% valor</th>
                <th className="px-2 py-2">Producto que más se repite</th>
                <th className="py-2 pl-2">Sede con más</th>
              </tr>
            </thead>
            <tbody>
              {grupos.map((g) => {
                const p = masFrecuente(g.filas, (b) => b.producto);
                const s = masFrecuente(g.filas, (b) => b.sede);
                return (
                  <tr key={g.clave} className={`border-b border-linea/70 ${g.clave === 'COBRO' ? 'bg-[#fff8f0]' : ''}`}>
                    <td className="py-2 font-medium whitespace-nowrap">
                      {emojiMotivo(g.clave)} {capitalizar(g.clave)}
                    </td>
                    <td className="px-2 py-2 text-right font-bold">{g.veces}</td>
                    <td className="px-2 py-2 text-right text-text-secondary">{pct(g.veces, total?.veces ?? 0)}</td>
                    <td className="px-2 py-2 text-right whitespace-nowrap">{pesos(g.valor)}</td>
                    <td className="px-2 py-2 text-right text-text-secondary">{pct(g.valor, total?.valor ?? 0)}</td>
                    <td className="px-2 py-2">
                      {p?.clave} <span className="text-[11px] text-text-secondary">({p?.veces})</span>
                    </td>
                    <td className="py-2 pl-2 whitespace-nowrap">
                      {s?.clave} <span className="text-[11px] text-text-secondary">({s?.veces})</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Seccion>
    </div>
  );
};

// ------------------------------------------------------------- detalle

const VistaDetalle: React.FC<{ filas: Baja[]; editable: boolean; puedeSubirFotos: boolean; onCambio: (msg: string) => Promise<void> }> = ({
  filas,
  editable,
  puedeSubirFotos,
  onCambio,
}) => {
  // Fotos de soporte por reporte
  const [soportes, setSoportes] = useState<Map<string, SoporteBaja[]>>(new Map());
  const [verFotos, setVerFotos] = useState<Baja | null>(null);
  const [miCorreo, setMiCorreo] = useState('');
  const cargarSoportes = () =>
    leerSoportes()
      .then(setSoportes)
      .catch(() => setSoportes(new Map()));
  useEffect(() => {
    cargarSoportes();
    supabase.auth.getSession().then(({ data }) => setMiCorreo(data.session?.user.email ?? ''));
  }, []);
  const [buscar, setBuscar] = useState('');
  const [mostrar, setMostrar] = useState(100);
  const [editNB, setEditNB] = useState<{ reporte: string; valor: string } | null>(null);
  const [confirmar, setConfirmar] = useState<number | null>(null);
  const [abiertas, setAbiertas] = useState<Set<number>>(new Set());
  // Selección para poner el mismo N° de baja a varios registros
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [numLote, setNumLote] = useState('');
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
  const q = buscar.trim().toLowerCase();
  const visibles = filas.filter(
    (b) => !q || [b.producto, b.codigo, b.encargado, b.notas, b.sede, b.motivo, b.numero_baja].some((x) => x.toLowerCase().includes(q))
  );
  // Solo cuentan los seleccionados que siguen a la vista (si cambian los filtros, no se arrastran ocultos).
  const elegidos = visibles.filter((b) => sel.has(b.id));
  const pendientesVis = visibles.filter((b) => !b.numero_baja.trim());
  const todosMarcados = visibles.length > 0 && elegidos.length === visibles.length;
  const alternar = (id: number) =>
    setSel((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const asignarLote = (numero: string) => {
    const ids = elegidos.map((b) => b.id);
    const limpio = numero.trim().toUpperCase();
    hacer(async () => {
      await ponerNumeroBajaLote(ids, limpio);
    }, limpio ? `N° de baja ${limpio} asignado a ${ids.length} registro(s).` : `Se quitó el N° de baja a ${ids.length} registro(s).`).then(() => {
      setSel(new Set());
      setNumLote('');
    });
  };
  return (
    <Seccion
      titulo={`🧾 Registros (${visibles.length})`}
      extra={
        <label className="flex items-center gap-1.5 rounded-sm border border-linea px-2">
          <Search className="h-3.5 w-3.5 text-text-secondary" />
          <input value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Producto, encargado, notas…" className="h-8 w-56 text-sm outline-none" />
        </label>
      }
    >
      {error && <p className="mb-2 rounded-sm bg-[#fdecea] px-3 py-2 text-sm text-[#b71c1c]">{error}</p>}
      {editable && (
        <div
          className={`sticky top-0 z-10 mb-3 flex flex-wrap items-center gap-2 rounded border px-3 py-2 text-sm ${
            elegidos.length ? 'border-[#1976d2] bg-[#e3f2fd]' : 'border-linea bg-[#fafafa]'
          }`}
        >
          {elegidos.length ? (
            <>
              <b className="text-[#0d47a1]">{elegidos.length} seleccionado(s)</b>
              <span className="text-text-secondary">→ N° de baja de HioPOS:</span>
              <form
                className="flex items-center gap-1.5"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (numLote.trim()) asignarLote(numLote);
                }}
              >
                <input
                  autoFocus
                  value={numLote}
                  onChange={(e) => setNumLote(e.target.value)}
                  placeholder="Ej: BAJARC180"
                  aria-label="N° de baja para los seleccionados"
                  className="h-8 w-36 rounded-sm border border-linea bg-white px-2 text-sm uppercase"
                />
                <button
                  type="submit"
                  disabled={trabajando || !numLote.trim()}
                  className="flex h-8 items-center gap-1 rounded-sm bg-[#1976d2] px-3 font-medium text-white hover:bg-[#1565c0] disabled:opacity-50"
                >
                  <Check className="h-4 w-4" /> Asignar
                </button>
              </form>
              {elegidos.some((b) => b.numero_baja.trim()) && (
                <button
                  onClick={() => asignarLote('')}
                  disabled={trabajando}
                  className="h-8 rounded-sm border border-linea bg-white px-2 text-text-secondary hover:text-[#b71c1c]"
                  title="Dejar los seleccionados otra vez como pendientes"
                >
                  Quitar N°
                </button>
              )}
              <button onClick={() => setSel(new Set())} className="ml-auto text-[#1976d2] underline">
                Limpiar selección
              </button>
            </>
          ) : (
            <>
              <span className="text-text-secondary">Marca las casillas para poner el mismo N° de baja a varios productos.</span>
              {pendientesVis.length > 0 && (
                <button
                  onClick={() => setSel(new Set(pendientesVis.map((b) => b.id)))}
                  className="rounded-sm border border-[#ffcc80] bg-[#fff3e0] px-2 py-1 text-[#a84300] hover:bg-[#ffe0b2]"
                >
                  ⏳ Seleccionar los {pendientesVis.length} pendientes
                </button>
              )}
            </>
          )}
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] text-sm">
          <thead>
            <tr className="border-b border-linea text-left text-[11px] text-text-secondary uppercase">
              {editable && (
                <th className="w-8 py-2">
                  <input
                    type="checkbox"
                    checked={todosMarcados}
                    ref={(el) => {
                      if (el) el.indeterminate = elegidos.length > 0 && !todosMarcados;
                    }}
                    onChange={() => setSel(todosMarcados ? new Set() : new Set(visibles.map((b) => b.id)))}
                    aria-label="Seleccionar todos los registros a la vista"
                    className="h-4 w-4 cursor-pointer accent-[#1976d2]"
                  />
                </th>
              )}
              <th className="w-[130px] py-2 pr-2">Fecha · Sede</th>
              <th className="px-2 py-2">Producto</th>
              <th className="w-[110px] px-2 py-2 text-right">Cantidad</th>
              <th className="w-[150px] px-2 py-2">Motivo</th>
              <th className="w-[100px] px-2 py-2 text-right">Valor</th>
              <th className="w-[140px] px-2 py-2">Encargado</th>
              <th className="w-[240px] py-2 pl-2">Notas</th>
              {editable && <th className="w-8 py-2" />}
            </tr>
          </thead>
          <tbody>
            {visibles.slice(0, mostrar).map((b) => (
              <tr key={b.id} className={`border-b border-linea/70 align-top ${sel.has(b.id) ? 'bg-[#e3f2fd]' : 'hover:bg-[#fafafa]'}`}>
                {editable && (
                  <td className="py-2.5">
                    <input
                      type="checkbox"
                      checked={sel.has(b.id)}
                      onChange={() => alternar(b.id)}
                      aria-label={`Seleccionar ${b.producto}`}
                      className="h-4 w-4 cursor-pointer accent-[#1976d2]"
                    />
                  </td>
                )}
                <td className="py-2.5 pr-2">
                  <span className="block font-medium whitespace-nowrap">{fechaCorta(b.fecha)}</span>
                  <span className="block text-[11px] leading-tight text-text-secondary" title={b.sede}>
                    {sedeCorta(b.sede)}
                  </span>
                </td>
                <td className="px-2 py-2.5">
                  <span className="block leading-snug font-medium">{b.producto}</span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-text-secondary">
                    {b.codigo || 'sin código'}
                    <ChipTipo tipo={b.tipo} />
                  </span>
                </td>
                <td className="px-2 py-2.5 text-right whitespace-nowrap">
                  <span className={b.alerta ? 'font-bold text-[#b71c1c]' : 'font-medium'}>{cant(b.cantidad)}</span>{' '}
                  <span className="text-[11px] text-text-secondary">{(b.unidad || '').toLowerCase()}</span>
                </td>
                <td className="px-2 py-2.5">
                  <span className="inline-flex items-center gap-1 leading-tight">
                    <span aria-hidden="true">{emojiMotivo(b.motivo)}</span> {capitalizar(b.motivo)}
                  </span>
                </td>
                <td className="px-2 py-2.5 text-right whitespace-nowrap">
                  {b.valor === null ? (
                    <span className={`text-[11px] ${b.alerta ? 'font-medium text-[#b71c1c]' : 'text-text-secondary'}`} title={ayudaSinValor(b)}>
                      {razonSinValor(b)}
                    </span>
                  ) : (
                    <span className="font-medium">{pesos(b.valor)}</span>
                  )}
                </td>
                <td className="px-2 py-2.5">
                  <span className="block leading-tight">{b.encargado || '—'}</span>
                  {editNB?.reporte === b.reporte_id ? (
                    <form
                      className="mt-1 flex items-center gap-1"
                      onSubmit={(e) => {
                        e.preventDefault();
                        hacer(() => ponerNumeroBaja(b.reporte_id, editNB.valor), 'N° de baja guardado para todo el reporte.').then(() => setEditNB(null));
                      }}
                    >
                      <input
                        autoFocus
                        value={editNB.valor}
                        onChange={(e) => setEditNB({ ...editNB, valor: e.target.value })}
                        aria-label="N° de baja"
                        className="h-7 w-20 rounded-sm border border-linea px-1.5 text-xs uppercase"
                      />
                      <button type="submit" disabled={trabajando} className="text-[#2e7d32]" aria-label="Guardar N° de baja">
                        <Check className="h-4 w-4" />
                      </button>
                      <button type="button" onClick={() => setEditNB(null)} className="text-text-secondary" aria-label="Cancelar">
                        <X className="h-4 w-4" />
                      </button>
                    </form>
                  ) : (
                    <span className="mt-0.5 flex items-center gap-1 text-[11px] text-text-secondary">
                      {b.numero_baja ? (
                        <span className="rounded bg-[#e8f5e9] px-1.5 py-0.5 font-medium text-[#1b5e20]" title="Ingresada al ERP">
                          ✅ {b.numero_baja}
                        </span>
                      ) : (
                        <span className="rounded bg-[#fff3e0] px-1.5 py-0.5 font-medium text-[#a84300]" title="Todavía sin N° de baja">
                          ⏳ Pendiente ERP
                        </span>
                      )}
                      {editable && (
                        <button
                          onClick={() => setEditNB({ reporte: b.reporte_id, valor: b.numero_baja })}
                          title="Poner el N° de baja de HioPOS (aplica a todo el reporte)"
                          aria-label="Editar N° de baja"
                          className="hover:text-[#1976d2]"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                      )}
                      {(() => {
                        const n = soportes.get(b.reporte_id)?.length ?? 0;
                        if (!n && !puedeSubirFotos) return null;
                        return (
                          <button
                            onClick={() => setVerFotos(b)}
                            title={n ? `Ver ${n} foto(s) de soporte del reporte` : 'Agregar foto de soporte al reporte'}
                            aria-label={n ? `Ver fotos de soporte (${n})` : 'Agregar foto de soporte'}
                            className={`ml-0.5 rounded px-1.5 py-0.5 font-medium ${n ? 'bg-[#e3f2fd] text-[#0d47a1]' : 'text-text-secondary/70 hover:text-[#1976d2]'}`}
                          >
                            📷{n ? ` ${n}` : '+'}
                          </button>
                        );
                      })()}
                    </span>
                  )}
                </td>
                <td className="py-2.5 pl-2 text-[12px] text-text-secondary">
                  {b.notas ? (
                    <>
                      <span className={abiertas.has(b.id) ? '' : 'line-clamp-2'} title={b.notas}>
                        {b.notas}
                      </span>
                      {b.notas.length > 70 && (
                        <button
                          onClick={() =>
                            setAbiertas((s) => {
                              const n = new Set(s);
                              if (n.has(b.id)) n.delete(b.id);
                              else n.add(b.id);
                              return n;
                            })
                          }
                          className="mt-0.5 block text-[11px] text-[#1976d2] hover:underline"
                        >
                          {abiertas.has(b.id) ? 'Ver menos' : 'Ver más'}
                        </button>
                      )}
                    </>
                  ) : (
                    <span className="text-text-secondary/50">—</span>
                  )}
                </td>
                {editable && (
                  <td className="py-2.5 text-right">
                    {confirmar === b.id ? (
                      <span className="flex flex-col items-end gap-1 text-[11px]">
                        <button
                          onClick={() => hacer(() => borrarBaja(b.id), `Baja de ${b.producto} eliminada.`).then(() => setConfirmar(null))}
                          disabled={trabajando}
                          className="rounded-sm bg-[#d32f2f] px-2 py-1 font-medium whitespace-nowrap text-white"
                        >
                          Eliminar
                        </button>
                        <button onClick={() => setConfirmar(null)} className="text-text-secondary underline">
                          No
                        </button>
                      </span>
                    ) : (
                      <button onClick={() => setConfirmar(b.id)} title="Eliminar esta baja" aria-label="Eliminar esta baja" className="text-text-secondary hover:text-[#d32f2f]">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {visibles.length > mostrar && (
        <button onClick={() => setMostrar((m) => m + 200)} className="mt-3 text-sm text-[#1976d2] underline">
          Ver más ({visibles.length - mostrar} restantes)
        </button>
      )}
      {verFotos && (
        <VentanaSoportes
          titulo={`${fechaCorta(verFotos.fecha)} · ${verFotos.sede} · ${filas.filter((x) => x.reporte_id === verFotos.reporte_id).length} producto(s) del reporte`}
          soportes={soportes.get(verFotos.reporte_id) ?? []}
          puedeSubir={puedeSubirFotos}
          puedeBorrarTodo={editable}
          miCorreo={miCorreo}
          subir={(a) => subirSoportes(verFotos.reporte_id, a)}
          borrar={borrarSoporte}
          vacio="Este reporte todavía no tiene fotos de soporte."
          onCambio={async (msg) => {
            await cargarSoportes();
            await onCambio(msg);
          }}
          onCerrar={() => setVerFotos(null)}
        />
      )}
    </Seccion>
  );
};

// ------------------------------------------------------- configuración

const VistaConfig: React.FC<{
  info: InfoBajas | null;
  bajas: Baja[];
  importando: boolean;
  onImportar: () => void;
  onCambio: (msg: string) => Promise<void>;
}> = ({ info, bajas, importando, onImportar, onCambio }) => {
  const [previa, setPrevia] = useState<{ lista: { codigo: string; articulo: string; unidad: string }[]; archivo: string } | null>(null);
  const [reemplazar, setReemplazar] = useState(true);
  const [trabajando, setTrabajando] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const codigosBajas = new Set(bajas.map((b) => b.codigo));
  const coincidencias = previa ? previa.lista.filter((x) => codigosBajas.has(x.codigo)).length : 0;
  const fuentes = agrupar(bajas, (b) => b.fuente_costo);
  const dudosas = bajas.filter((b) => b.alerta === 'CANTIDAD').sort((a, b) => b.cantidad - a.cantidad);
  const problemas = agrupar(
    bajas.filter((b) => b.valor === null && !b.alerta),
    (b) => b.codigo || b.producto
  ).sort((a, b) => b.veces - a.veces);

  const elegirInsumos = async (f: File | undefined) => {
    if (!f) return;
    setError(null);
    try {
      setPrevia({ lista: extraerInsumos(await leerArchivoTabla(f)), archivo: f.name });
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const guardar = async () => {
    if (!previa) return;
    setTrabajando('insumos');
    setError(null);
    try {
      const n = await guardarInsumos(previa.lista, reemplazar);
      setPrevia(null);
      await onCambio(`Listado de insumos guardado: ${n} códigos. Las bajas ya salen separadas en Insumos y Venta.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setTrabajando(null);
    }
  };
  const subirCatalogo = async (archivos: FileList | null) => {
    if (!archivos?.length) return;
    setTrabajando('catalogo');
    setError(null);
    try {
      let n = 0;
      for (const f of Array.from(archivos)) n += await guardarCatalogo(extraerCatalogo(await leerArchivoTabla(f)));
      await onCambio(`Catálogo actualizado: ${n} artículos con precio y costo.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setTrabajando(null);
    }
  };

  return (
    <div className="space-y-4">
      {error && <p className="rounded-sm bg-[#fdecea] px-3 py-2 text-sm text-[#b71c1c]">{error}</p>}
      <div className="grid gap-4 xl:grid-cols-2">
        <GestionMotivos onCambio={onCambio} />
        <Seccion titulo="📥 Historial de la app de Bajas anterior">
          <p className="text-sm text-text-secondary">
            Las bajas se registran ahora aquí, en <b>Registrar baja</b>. El historial de la app anterior se trae una sola vez; si alguna sede
            siguió usando la app vieja, puedes volver a traer lo nuevo (no se duplica).
          </p>
          <p className="mt-2 text-sm">
            Traídas: <b>{info?.importadas ?? 0}</b> baja(s)
            {info?.ultima ? ` · última vez ${new Date(info.ultima).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' })}` : ''}.
          </p>
          <button
            onClick={onImportar}
            disabled={importando}
            className="mt-3 flex items-center gap-2 rounded-sm border border-[#c62828] px-4 py-2 text-sm font-medium text-[#c62828] hover:bg-[#fff5f5] disabled:opacity-60"
          >
            {importando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Traer bajas de la app anterior
          </button>
        </Seccion>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <Seccion titulo="🥕 Listado de insumos">
          <p className="text-sm text-text-secondary">
            Cada baja cuyo código esté en este listado cuenta como <b style={{ color: TIPOS.INSUMO.color }}>Insumo</b>; las demás como{' '}
            <b style={{ color: TIPOS.VENTA.color }}>Venta</b>.
          </p>
          <p className="mt-2 text-sm">
            Hoy hay <b>{info?.insumos ?? 0}</b> códigos de insumo cargados.
          </p>
          <label className="mt-3 flex w-fit cursor-pointer items-center gap-2 rounded-sm bg-[#00897b] px-4 py-2 text-sm font-medium text-white hover:bg-[#00796b]">
            <Upload className="h-4 w-4" /> Elegir archivo (Excel o CSV)
            <input type="file" accept=".xlsx,.xls,.csv,.txt" className="hidden" onChange={(e) => elegirInsumos(e.target.files?.[0])} />
          </label>
          <p className="mt-1 text-[11px] text-text-secondary">Debe tener una columna Referencia, Cód. Barras o Código (con los códigos tipo ABA001, SUB147…).</p>
          {previa && (
            <div className="mt-3 space-y-2 rounded border border-[#b2dfdb] bg-[#f1f8f7] p-3 text-sm">
              <p>
                <b>{previa.archivo}</b>: {previa.lista.length} códigos. De los {codigosBajas.size} códigos que tienen bajas, <b>{coincidencias}</b> quedarían como
                insumo y <b>{codigosBajas.size - coincidencias}</b> como venta.
              </p>
              <p className="text-[12px] text-text-secondary">Ejemplos: {previa.lista.slice(0, 5).map((x) => `${x.codigo} ${x.articulo}`.trim()).join(' · ')}</p>
              <label className="flex items-center gap-2 text-[13px]">
                <input type="checkbox" checked={reemplazar} onChange={(e) => setReemplazar(e.target.checked)} />
                Reemplazar el listado actual (si lo desmarcas, se suman a los que ya hay)
              </label>
              <div className="flex gap-2">
                <button
                  onClick={guardar}
                  disabled={trabajando === 'insumos'}
                  className="flex items-center gap-1.5 rounded-sm bg-[#00897b] px-4 py-1.5 text-sm font-medium text-white disabled:opacity-60"
                >
                  {trabajando === 'insumos' && <Loader2 className="h-4 w-4 animate-spin" />} Guardar listado
                </button>
                <button onClick={() => setPrevia(null)} className="rounded-sm border border-linea px-3 py-1.5 text-sm">
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </Seccion>

        <Seccion titulo="🍽️ Catálogo de artículos (precios y costos)">
          <p className="text-sm text-text-secondary">
            El valor de cada baja usa el <b>costo del último inventario</b> de la sede. Si el artículo no está en los inventarios (platos, bebidas
            preparadas), usa el <b>Coste del catálogo de HioPOS</b>.
          </p>
          <p className="mt-2 text-sm">
            Hoy hay <b>{info?.catalogo ?? 0}</b> artículos en el catálogo.
          </p>
          <label className="mt-3 flex w-fit cursor-pointer items-center gap-2 rounded-sm bg-[#ef6c00] px-4 py-2 text-sm font-medium text-white hover:bg-[#e65100]">
            {trabajando === 'catalogo' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} Subir catálogo de HioPOS (CSV)
            <input type="file" accept=".csv,.txt,.xlsx" multiple className="hidden" onChange={(e) => subirCatalogo(e.target.files)} />
          </label>
          <p className="mt-1 text-[11px] text-text-secondary">El listado de artículos de HioPOS (como VENTAS_MALANGA.csv y VENTAS_ROCOTO.csv). Puedes subir varios a la vez.</p>
          <ul className="mt-3 space-y-1 text-[13px]">
            {(
              [
                ['INVENTARIO', '✅ Con costo del inventario'],
                ['CATALOGO', '🟠 Con costo del catálogo'],
                ['COSTO_DUDOSO', '⚠️ Costo dudoso (mayor al doble del precio de venta, no se suma)'],
                ['SIN_COSTO', '❌ Sin costo (no se suma)'],
              ] as const
            ).map(([k, t]) => (
              <li key={k} className="flex justify-between gap-2">
                <span>{t}</span>
                <b>{fuentes.find((f) => f.clave === k)?.veces ?? 0}</b>
              </li>
            ))}
          </ul>
        </Seccion>
      </div>

      {problemas.length > 0 && (
        <Seccion titulo={`⚠️ Productos con bajas que no suman valor (${problemas.length})`}>
          <ul className="grid gap-x-10 gap-y-1 text-[13px] md:grid-cols-2">
            {problemas.map((g) => (
              <li key={g.clave} className="flex justify-between gap-2 border-b border-linea/60 py-1">
                <span>
                  {g.filas[0].producto} <span className="text-[11px] text-text-secondary">{g.filas[0].codigo}</span>
                </span>
                <span className="whitespace-nowrap text-text-secondary">
                  {g.veces} reg. · {razonSinValor(g.filas[0])}
                </span>
              </li>
            ))}
          </ul>
        </Seccion>
      )}

      {dudosas.length > 0 && (
        <Seccion titulo={`⚠️ Cantidades dudosas para revisar (${dudosas.length})`}>
          <p className="mb-2 text-[12px] text-text-secondary">
            Son bajas de artículos por <b>unidades</b> con cantidad de 100 o más; casi siempre son gramos. No suman al valor. Para corregirlas, elimínalas en Detalle y vuelve a registrarlas con la cantidad correcta.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-[13px]">
              <thead>
                <tr className="border-b border-linea text-left text-[11px] text-text-secondary uppercase">
                  <th className="py-1.5">Fecha</th>
                  <th className="px-2 py-1.5">Sede</th>
                  <th className="px-2 py-1.5">Producto</th>
                  <th className="px-2 py-1.5 text-right">Cantidad</th>
                  <th className="px-2 py-1.5">Motivo</th>
                  <th className="py-1.5 pl-2">Encargado</th>
                </tr>
              </thead>
              <tbody>
                {dudosas.map((b) => (
                  <tr key={b.id} className="border-b border-linea/60">
                    <td className="py-1.5 whitespace-nowrap">{b.fecha}</td>
                    <td className="px-2 py-1.5 whitespace-nowrap">{b.sede}</td>
                    <td className="px-2 py-1.5">
                      {b.producto} <span className="text-[11px] text-text-secondary">{b.codigo}</span>
                    </td>
                    <td className="px-2 py-1.5 text-right font-bold whitespace-nowrap text-[#b71c1c]">
                      {cant(b.cantidad)} {b.unidad.toLowerCase()}
                    </td>
                    <td className="px-2 py-1.5">{capitalizar(b.motivo)}</td>
                    <td className="py-1.5 pl-2">{b.encargado}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Seccion>
      )}
    </div>
  );
};
