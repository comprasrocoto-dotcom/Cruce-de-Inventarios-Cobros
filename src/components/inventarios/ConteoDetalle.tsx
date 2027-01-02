/**
 * Un inventario de una sede.
 *  - ABIERTO: se cuenta artículo por artículo; cada cantidad se SUMA a lo ya
 *    contado. Cada usuario ve y cuenta solo sus áreas (Bar, Cocina, Aseo,
 *    Empaque). Apenas un artículo tiene conteo se ve SOLO lo contado y su
 *    semáforo (ni teórico ni diferencia). Cada cantidad guardada se puede
 *    corregir (queda la original). Licores con calculadora.
 *  - CERRADO: nadie de la sede puede modificarlo; se ven las novedades con los
 *    mismos márgenes del cobro y el nivel de confiabilidad. Solo se cierra
 *    con todo contado y, una vez cerrado, nadie lo puede volver a abrir.
 *    Reporte: novedades, faltantes, sobrantes y confiabilidad por referencia.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { ArrowLeft, Calculator, Check, ChevronDown, ChevronRight, Download, Loader2, Lock, Pencil, Plus, Search, X } from 'lucide-react';
import { usePuede, useRol } from '../AuthGate';
import { supabase } from '../../lib/supabase';
import {
  agregarArticulo,
  borrarRegistro,
  buscarCatalogo,
  cerrarConteo,
  corregirRegistro,
  descargarCsvPos,
  leerDetalle,
  leerPesos,
  misAreas,
  sumarConteo,
  unidadCalc,
  pesoDeArticulo,
  pesosDeArticulo,
  type DetalleConteo,
  type ItemConteo,
  type PesoLicor,
} from '../../lib/conteos';
import { CONFIG_MARGENES_DEFAULT, esConfigMargenes, margenLinea, type ConfigMargenes } from '../../utils/confiabilidad';
import { ETIQUETA_ARTICULO, ETIQUETA_NIVEL, colorNivel, luzArticulo, luzNivel, type Luz } from '../../utils/semaforo';
import { Semaforo, SemaforoTriple } from '../Semaforo';
import { emparejarLicor } from '../../lib/emparejarLicor';
import { CalculadoraLicor } from './CalculadoraLicor';
import { EstadoChip } from './EstadoChip';

const fmt = (n: number) => n.toLocaleString('es-CO', { maximumFractionDigits: 2 });
const pesos = (n: number) => `${n < 0 ? '−' : ''}$${Math.abs(Math.round(n)).toLocaleString('es-CO')}`;
const hora = (s: string) => new Date(s).toLocaleString('es-CO', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
const num = (s: string) => Number(String(s).replace(',', '.'));

/**
 * Columnas de la tabla de conteo: Familia · Referencia · Producto · Unidad · Semáforo · Contado · Contar.
 * Se acomoda al ancho de la pantalla: en pantallas angostas va en dos renglones; desde 1024 px en columnas
 * (la familia se muestra bajo el producto) y desde 1280 px con la columna Familia.
 */
const COLS =
  'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 lg:grid-cols-[76px_minmax(0,1fr)_84px_104px_104px_236px] xl:grid-cols-[120px_80px_minmax(0,1fr)_92px_116px_110px_236px]';
const familiaDe = (i: ItemConteo) => i.subfamilia || i.familia || 'Sin familia';

/** Una cantidad guardada: se puede corregir (si hubo error al digitar) o quitar. */
const RegistroFila: React.FC<{
  r: DetalleConteo['registros'][number];
  puedeContar: boolean;
  onCorregir: (id: number, cantidad: number) => Promise<void>;
  onBorrar: (id: number) => Promise<void>;
}> = ({ r, puedeContar, onCorregir, onBorrar }) => {
  const [editando, setEditando] = useState(false);
  const [valor, setValor] = useState(String(r.cantidad));
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const guardar = async () => {
    const n = num(valor);
    if (valor.trim() === '' || !Number.isFinite(n) || n < 0) return setError('Cantidad no válida');
    setOcupado(true);
    setError(null);
    try {
      await onCorregir(r.id, n);
      setEditando(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setOcupado(false);
    }
  };
  return (
    <li className="flex flex-wrap items-center gap-2 text-xs text-text-secondary">
      {editando ? (
        <>
          <input
            autoFocus
            inputMode="decimal"
            value={valor}
            onChange={(e) => setValor(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') guardar();
              if (e.key === 'Escape') setEditando(false);
            }}
            aria-label="Cantidad corregida"
            className="h-8 w-24 rounded-sm border border-marca px-2 text-right text-sm tabular-nums"
          />
          <button onClick={guardar} disabled={ocupado} className="flex h-8 items-center gap-1 rounded-sm bg-marca px-2.5 font-medium text-white disabled:opacity-50">
            {ocupado ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />} Guardar
          </button>
          <button onClick={() => setEditando(false)} className="h-8 px-1.5">
            Cancelar
          </button>
        </>
      ) : (
        <span className="w-16 text-right font-medium tabular-nums text-text-main">+{fmt(r.cantidad)}</span>
      )}
      <span>
        {hora(r.registrado_en)} · {r.registrado_por}
        {r.corregido_en && r.cantidad_original != null && (
          <span className="ml-1 text-[#6a1b9a]">
            · corregido de {fmt(r.cantidad_original)} por {r.corregido_por}
          </span>
        )}
        {r.detalle?.calculadora ? (
          <span className="ml-1 text-[#a84300]">
            · calculadora{Number(r.detalle.botellas_cerradas) ? `: ${String(r.detalle.botellas_cerradas)} cerradas +` : ':'}
            {(r.detalle.pesos_g as number[] | undefined)?.length ? ` pesadas ${(r.detalle.pesos_g as number[]).map((g) => `${fmt(g)} g`).join(', ')}` : ''}
          </span>
        ) : null}
      </span>
      {error && <span className="text-[#d32f2f]">{error}</span>}
      {puedeContar && !editando && (
        <span className="ml-auto flex gap-1">
          <button
            onClick={() => {
              setValor(String(r.cantidad));
              setEditando(true);
            }}
            className="flex h-7 items-center gap-1 rounded-sm border border-linea px-2 text-marca hover:bg-marca-suave"
            title="Corregir esta cantidad"
          >
            <Pencil className="h-3.5 w-3.5" /> Corregir
          </button>
          <button onClick={() => onBorrar(r.id)} className="flex h-7 items-center rounded-sm border border-linea px-1.5 hover:text-[#d32f2f]" title="Quitar este conteo" aria-label="Quitar este conteo">
            <X className="h-3.5 w-3.5" />
          </button>
        </span>
      )}
    </li>
  );
};

/** Fila de conteo de un artículo (inventario abierto). */
const FilaConteo: React.FC<{
  item: ItemConteo;
  contado: number | undefined;
  registros: DetalleConteo['registros'];
  teorico?: number;
  /** Semáforo del artículo ya contado (sin teórico ni diferencia). */
  luz?: Luz;
  conCalculadora: boolean;
  puedeContar: boolean;
  onSumar: (cantidad: number) => Promise<void>;
  onCalculadora: () => void;
  onBorrar: (id: number) => Promise<void>;
  onCorregir: (id: number, cantidad: number) => Promise<void>;
}> = ({ item, contado, registros, teorico, luz, conCalculadora, puedeContar, onSumar, onCalculadora, onBorrar, onCorregir }) => {
  const [valor, setValor] = useState('');
  const [abierto, setAbierto] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sumar = async () => {
    const n = num(valor);
    if (valor.trim() === '' || !Number.isFinite(n) || n < 0) return setError('Cantidad no válida');
    setOcupado(true);
    setError(null);
    try {
      await onSumar(n);
      setValor('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div
      className={`border-b border-linea px-3 py-2.5 ${contado === undefined ? '' : 'bg-[#f1f8fe]/60'}`}
      style={luz ? { boxShadow: `inset 4px 0 0 ${luz === 'verde' ? '#2e7d32' : luz === 'amarillo' ? '#f9a825' : '#d32f2f'}` } : undefined}
    >
      <div className={COLS}>
        <span className="hidden truncate text-xs text-text-secondary xl:block" title={familiaDe(item)}>
          {familiaDe(item)}
        </span>
        <span className="hidden break-all text-xs tabular-nums text-text-secondary lg:block">{item.codigo ?? '—'}</span>
        <button onClick={() => setAbierto(!abierto)} className="flex min-w-0 items-start gap-1.5 text-left" aria-expanded={abierto}>
          {registros.length ? (
            abierto ? <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-text-secondary" /> : <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-text-secondary" />
          ) : (
            <span className="w-4 shrink-0" />
          )}
          <span className="min-w-0">
            <span className="block break-words text-sm font-medium text-text-main">
              {item.articulo}
              {item.agregado && <span className="ml-1.5 whitespace-nowrap rounded-full bg-[#fff3e0] px-1.5 py-0.5 text-[10px] text-[#a84300]">agregado</span>}
              {item.solo_conteo && (
                <span className="ml-1.5 whitespace-nowrap rounded-full bg-[#eceff1] px-1.5 py-0.5 text-[10px] text-[#455a64]" title="Material de empaque o aseo: se cuenta, pero no genera diferencias ni ajuste en HioPOS">
                  solo conteo
                </span>
              )}
            </span>
            <span className="block text-[11px] text-text-secondary lg:hidden">
              {[familiaDe(item), item.codigo, item.subarticulo].filter(Boolean).join(' · ')}
            </span>
            <span className="hidden text-[11px] text-text-secondary lg:block xl:hidden">{familiaDe(item)}</span>
          </span>
        </button>
        <span className="hidden break-words text-xs text-text-secondary lg:block">{item.subarticulo ?? '—'}</span>
        <span className="justify-self-start">{luz ? <Semaforo luz={luz} etiqueta={ETIQUETA_ARTICULO[luz]} /> : <span className="hidden text-xs text-text-muted lg:inline">—</span>}</span>
        <span className="text-right text-[11px] text-text-secondary">
          <span className={`block text-sm font-bold tabular-nums ${contado === undefined ? 'text-text-muted' : 'text-tinta-2'}`}>
            {contado === undefined ? '—' : fmt(contado)}
          </span>
          {teorico !== undefined && !item.solo_conteo && <span className="block tabular-nums">Teórico {fmt(teorico)}</span>}
          {registros.length > 0 && (
            <button onClick={() => setAbierto(!abierto)} className="text-[11px] text-marca hover:underline">
              {abierto ? 'Ocultar' : registros.length > 1 ? `Ver / corregir (${registros.length})` : 'Ver / corregir'}
            </button>
          )}
        </span>
        {puedeContar ? (
          <div className="col-span-full flex items-center justify-end gap-1.5 lg:col-span-1">
            <input
              inputMode="decimal"
              value={valor}
              onChange={(e) => setValor(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  sumar();
                }
              }}
              placeholder="Cantidad"
              aria-label={`Cantidad de ${item.articulo}`}
              className="h-9 w-24 rounded-sm border border-linea px-2 text-right text-sm tabular-nums"
            />
            <button
              onClick={sumar}
              disabled={ocupado}
              className="flex h-9 items-center gap-1 rounded-sm bg-marca px-3 text-sm font-medium text-white hover:bg-marca-hover disabled:opacity-50"
              title="Suma esta cantidad a lo ya contado"
            >
              {ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              Sumar
            </button>
            {conCalculadora ? (
              <button
                onClick={onCalculadora}
                className="flex h-9 items-center rounded-sm border border-[#ef6c00] px-2.5 text-[#ef6c00] hover:bg-[#fff3e0]"
                title="Calculadora de licores: pesar botellas"
                aria-label={`Calculadora para ${item.articulo}`}
              >
                <Calculator className="h-4 w-4" />
              </button>
            ) : (
              <span className="hidden w-[38px] lg:block" />
            )}
          </div>
        ) : (
          <span className="hidden lg:block" />
        )}
      </div>
      {error && <p className="mt-1 pl-6 text-xs text-[#d32f2f]">{error}</p>}
      {abierto && registros.length > 0 && (
        <ul className="mt-2 space-y-1 pl-6">
          {registros.map((r) => (
            <RegistroFila key={r.id} r={r} puedeContar={puedeContar} onCorregir={onCorregir} onBorrar={onBorrar} />
          ))}
        </ul>
      )}
    </div>
  );
};

/** Agregar un artículo que no venía en el stock de HioPOS (teórico 0). */
const AgregarArticulo: React.FC<{ conteoId: number; onListo: () => void }> = ({ conteoId, onListo }) => {
  const [articulo, setArticulo] = useState('');
  const [unidad, setUnidad] = useState('UNIDADES');
  const [sug, setSug] = useState<Awaited<ReturnType<typeof buscarCatalogo>>>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (articulo.trim().length < 2) return setSug([]);
    const t = setTimeout(() => buscarCatalogo(articulo).then(setSug).catch(() => setSug([])), 250);
    return () => clearTimeout(t);
  }, [articulo]);
  const elegido = sug.find((s) => s.articulo === articulo);
  const agregar = async () => {
    setError(null);
    try {
      await agregarArticulo(conteoId, elegido ? { ...elegido, subarticulo: elegido.subarticulo ?? unidad } : { articulo: articulo.trim().toUpperCase(), subarticulo: unidad });
      onListo();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <div className="flex flex-wrap items-end gap-2 rounded border border-linea bg-fondo p-3">
      <label className="min-w-[260px] flex-1 text-xs text-text-secondary">
        Artículo que no está en la lista (queda con teórico 0)
        <input list="catalogo-conteo" value={articulo} onChange={(e) => setArticulo(e.target.value)} className="mt-1 h-9 w-full rounded-sm border border-linea bg-white px-2.5 text-sm" />
        <datalist id="catalogo-conteo">
          {sug.map((s) => (
            <option key={s.articulo} value={s.articulo}>
              {s.subarticulo ?? ''}
            </option>
          ))}
        </datalist>
      </label>
      {!elegido && (
        <label className="text-xs text-text-secondary">
          Unidad
          <select value={unidad} onChange={(e) => setUnidad(e.target.value)} className="mt-1 block h-9 rounded-sm border border-linea bg-white px-2 text-sm">
            {['UNIDADES', 'ONZA', 'GRAMOS', 'COPA'].map((u) => (
              <option key={u}>{u}</option>
            ))}
          </select>
        </label>
      )}
      <button onClick={agregar} disabled={articulo.trim().length < 2} className="h-9 rounded-sm bg-marca px-3 text-sm font-medium text-white disabled:opacity-50">
        Agregar
      </button>
      {error && <p className="w-full text-xs text-[#d32f2f]">{error}</p>}
    </div>
  );
};

export const ConteoDetalle: React.FC<{ id: number; onVolver: () => void }> = ({ id, onVolver }) => {
  const rol = useRol();
  const [d, setD] = useState<DetalleConteo | null>(null);
  const [pesosBotella, setPesosBotella] = useState<Map<string, PesoLicor>>(new Map());
  const [margenes, setMargenes] = useState<ConfigMargenes>(CONFIG_MARGENES_DEFAULT);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [filtro, setFiltro] = useState<'todos' | 'pendientes' | 'contados'>('todos');
  const [area, setArea] = useState('');
  const [familia, setFamilia] = useState('');
  const [areasMias, setAreasMias] = useState<string[] | null>(null);
  const [calc, setCalc] = useState<ItemConteo | null>(null);
  const [agregando, setAgregando] = useState(false);
  const [confirmarCierre, setConfirmarCierre] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [verTeorico, setVerTeorico] = useState(false);
  const [vistaReporte, setVistaReporte] = useState<'novedades' | 'faltantes' | 'sobrantes' | 'todas'>('novedades');
  const [recienCerrado, setRecienCerrado] = useState(false);

  const puede = usePuede();
  const puedeContar = puede('inv.contar');
  const puedeGuardarPeso = puede('inv.pesos');

  const cargar = useCallback(
    () =>
      leerDetalle(id)
        .then(setD)
        .catch((e) => setError((e as Error).message)),
    [id]
  );
  useEffect(() => {
    cargar();
    misAreas().then(setAreasMias).catch(() => setAreasMias([]));
    leerPesos().then(setPesosBotella).catch(() => undefined);
    supabase
      .from('cruce_configuracion')
      .select('margenes')
      .eq('id', 1)
      .maybeSingle()
      .then(({ data }) => {
        if (data && esConfigMargenes(data.margenes)) setMargenes(data.margenes);
      });
  }, [cargar]);

  const contado = useMemo(() => {
    const m = new Map<number, number>();
    for (const r of d?.registros ?? []) m.set(r.item_id, (m.get(r.item_id) ?? 0) + r.cantidad);
    return m;
  }, [d]);
  const regsPorItem = useMemo(() => {
    const m = new Map<number, DetalleConteo['registros']>();
    for (const r of d?.registros ?? []) m.set(r.item_id, [...(m.get(r.item_id) ?? []), r]);
    return m;
  }, [d]);

  if (error)
    return (
      <div className="space-y-3">
        <button onClick={onVolver} className="flex h-9 items-center gap-1 rounded-sm border border-linea bg-white px-3 text-sm">
          <ArrowLeft className="h-4 w-4" /> Inventarios
        </button>
        <p className="rounded-sm bg-[#fdecea] px-3 py-2 text-sm text-[#b71c1c]">{error}</p>
      </div>
    );
  if (!d)
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-7 w-7 animate-spin text-marca" />
      </div>
    );

  const { conteo } = d;
  const abierto = conteo.estado === 'ABIERTO';
  // Áreas: el usuario con áreas asignadas solo ve las suyas (los artículos sin área los ve cualquiera).
  const mias = areasMias ?? [];
  const permitido = (i: ItemConteo) => !mias.length || !i.centro_costos || mias.includes(i.centro_costos);
  const itemsMios = d.items.filter(permitido);
  const areasPresentes = [...new Set(itemsMios.map((i) => i.centro_costos ?? 'Sin área'))].sort();
  const deArea = itemsMios.filter((i) => !area || (i.centro_costos ?? 'Sin área') === area);
  const familias = [...new Set(deArea.map(familiaDe))].sort();
  const items = deArea.filter((i) => !familia || familiaDe(i) === familia);
  const nContados = items.filter((i) => contado.has(i.id)).length;
  const avanceArea = areasPresentes.map((a) => {
    const del = itemsMios.filter((i) => (i.centro_costos ?? 'Sin área') === a);
    return { a, total: del.length, contados: del.filter((i) => contado.has(i.id)).length };
  });
  const qn = q.trim().toUpperCase();
  const lista = items.filter(
    (i) =>
      (!qn || i.articulo.toUpperCase().includes(qn) || (i.codigo ?? '').toUpperCase().includes(qn)) &&
      (filtro === 'todos' || (filtro === 'contados' ? contado.has(i.id) : !contado.has(i.id)))
  );
  const pesoDe = (i: ItemConteo) => pesoDeArticulo(pesosBotella, i.articulo, i.codigo);
  const conCalc = (i: ItemConteo) => ['ONZA', 'ML', 'COPA'].includes(unidadCalc(i.subarticulo)) || !!pesoDe(i);

  // ----- Evaluación por artículo (en vivo mientras se cuenta; completa al cerrar) -----
  const evaluadas = items
    .filter((i) => !abierto && !i.solo_conteo)
    .map((i) => {
      const teo = d.teorico.get(i.id) ?? 0;
      const fis = contado.get(i.id) ?? 0;
      const dif = fis - teo;
      const margen = margenLinea(i.subarticulo, teo, margenes);
      const exceso = Math.max(0, Math.abs(dif) - margen);
      const fuera = exceso > 1e-9 ? Math.sign(dif) * exceso : 0;
      return {
        i,
        teo,
        fis,
        dif,
        margen,
        fuera,
        valorFuera: fuera * i.costo_unitario,
        cuenta: !(teo === 0 && fis === 0),
        // Confiabilidad de la referencia: 100% dentro del margen; si se sale, baja según cuánto se sale frente a lo manejado.
        confRef: fuera === 0 ? 100 : Math.max(0, 100 * (1 - Math.abs(fuera) / Math.max(Math.abs(teo), fis, 1e-9))),
        alerta: teo < 0 ? 'Teórico negativo' : teo > 0 && fis === 0 ? 'Físico en 0' : null,
      };
    })
    .filter((x) => x.cuenta);
  const conDif = evaluadas.filter((x) => x.fuera !== 0);
  const nivel = evaluadas.length ? (1 - conDif.length / evaluadas.length) * 100 : 0;
  const faltante = conDif.filter((x) => x.fuera < 0).reduce((s, x) => s + x.valorFuera, 0);
  const sobrante = conDif.filter((x) => x.fuera > 0).reduce((s, x) => s + x.valorFuera, 0);
  const cuentaLuz: Record<Luz, number> = { verde: 0, amarillo: 0, rojo: 0 };
  evaluadas.forEach((x) => cuentaLuz[luzArticulo(x.fuera)]++);
  // En vivo (abierto): semáforo que manda la base, solo de lo contado en las áreas visibles.
  const lucesVivas = items.map((i) => d.luces.get(i.id)).filter(Boolean) as Luz[];
  const cuentaViva: Record<Luz, number> = { verde: 0, amarillo: 0, rojo: 0 };
  lucesVivas.forEach((l) => cuentaViva[l]++);
  const nivelVivo = lucesVivas.length ? (cuentaViva.verde / lucesVivas.length) * 100 : 0;
  const tablaNovedades = (
    vistaReporte === 'todas'
      ? [...evaluadas]
      : vistaReporte === 'faltantes'
        ? conDif.filter((x) => x.fuera < 0)
        : vistaReporte === 'sobrantes'
          ? conDif.filter((x) => x.fuera > 0)
          : [...conDif]
  ).sort((a, b) => (vistaReporte === 'todas' ? a.confRef - b.confRef : 0) || Math.abs(b.valorFuera) - Math.abs(a.valorFuera) || Math.abs(b.fuera) - Math.abs(a.fuera));
  // Pendientes por contar (todas las áreas): sin esto no se puede cerrar.
  const pendientes = [...new Set(d.items.map((i) => i.centro_costos ?? 'Sin área'))]
    .map((a) => ({ a, n: d.items.filter((i) => (i.centro_costos ?? 'Sin área') === a && !contado.has(i.id)).length }))
    .filter((x) => x.n > 0);
  const nPendientes = pendientes.reduce((s, x) => s + x.n, 0);

  const descargar = () => {
    const filas = items.map((i) => {
      const e = evaluadas.find((x) => x.i.id === i.id);
      return {
        Sede: conteo.sede,
        Fecha: conteo.fecha,
        Código: i.codigo ?? '',
        Artículo: i.articulo,
        Unidad: i.subarticulo ?? '',
        Subfamilia: i.subfamilia ?? '',
        'Centro de costo': i.centro_costos ?? '',
        ...(d.teorico.size ? { Teórico: i.solo_conteo ? '' : d.teorico.get(i.id) ?? 0 } : {}),
        Contado: contado.get(i.id) ?? 0,
        ...(d.teorico.size
          ? { Semáforo: i.solo_conteo ? 'Solo conteo' : e ? ETIQUETA_ARTICULO[luzArticulo(e.fuera)] : '', Diferencia: e?.dif ?? 0, Margen: e?.margen ?? 0, 'Fuera del margen': e?.fuera ?? 0, 'Costo fuera del margen': Math.round(e?.valorFuera ?? 0) }
          : {}),
      };
    });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filas), 'Conteo');
    XLSX.writeFile(wb, `Inventario ${conteo.sede} ${conteo.fecha}.xlsx`);
  };

  const accion = async (fn: () => Promise<unknown>) => {
    setOcupado(true);
    setError(null);
    try {
      await fn();
      await cargar();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div className="space-y-4 pb-32">
      {/* Encabezado */}
      <div className="flex flex-wrap items-center gap-3">
        <button onClick={onVolver} className="flex h-9 items-center gap-1 rounded-sm border border-linea bg-white px-3 text-sm text-text-secondary hover:text-text-main">
          <ArrowLeft className="h-4 w-4" /> Inventarios
        </button>
        <div className="min-w-0 flex-1">
          <h2 className="flex flex-wrap items-center gap-2 text-[19px] font-medium text-tinta">
            {conteo.sede} <EstadoChip estado={conteo.estado} />
            {conteo.tipo === 'CICLICO' && <span className="rounded-full bg-[#ede7f6] px-2 py-0.5 text-[11px] font-medium text-[#4527a0]">Cíclico</span>}
            {mias.length > 0 && <span className="rounded-full bg-fondo px-2 py-0.5 text-[11px] text-text-secondary">Tus áreas: {mias.join(', ')}</span>}
          </h2>
          <p className="text-xs text-text-secondary">
            {new Date(`${conteo.fecha}T12:00:00`).toLocaleDateString('es-CO', { dateStyle: 'long' })}
            {conteo.nombre && ` · ${conteo.nombre}`} · abierto por {conteo.creado_por}
            {conteo.cerrado_en && ` · cerrado por ${conteo.cerrado_por} el ${hora(conteo.cerrado_en)}`}
            {conteo.reabierto_en && ` · reabierto por ${conteo.reabierto_por} el ${hora(conteo.reabierto_en)}`}
          </p>
        </div>
        {puede('inv.descargar') && (<>
        <button
          onClick={() => descargarCsvPos(id, `POS ${conteo.sede} ${conteo.fecha}`).catch((e) => setError((e as Error).message))}
          className="flex h-9 items-center gap-1.5 rounded-sm border border-linea bg-white px-3 text-sm text-text-secondary hover:text-text-main"
          title="Archivo CSV para subir al POS: código de barras y contado"
        >
          <Download className="h-4 w-4" /> CSV POS
        </button>
        <button onClick={descargar} className="flex h-9 items-center gap-1.5 rounded-sm border border-linea bg-white px-3 text-sm text-text-secondary hover:text-text-main">
          <Download className="h-4 w-4" /> Excel
        </button>
        </>)}
      </div>
      {error && <p className="rounded-sm bg-[#fdecea] px-3 py-2 text-sm text-[#b71c1c]">{error}</p>}

      {/* Avance y áreas */}
      <div className="rounded border border-linea bg-white p-4 shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
        <div className="mb-3 flex flex-wrap items-end gap-3">
          <label className="text-xs text-text-secondary">
            Centro de costos
            <select
              value={area}
              onChange={(e) => {
                setArea(e.target.value);
                setFamilia('');
              }}
              className="mt-1 block h-9 min-w-[200px] rounded-sm border border-linea bg-white px-2 text-sm text-text-main"
            >
              <option value="">{mias.length ? 'Mis áreas' : 'Todos'} ({itemsMios.filter((i) => contado.has(i.id)).length}/{itemsMios.length})</option>
              {avanceArea.map((x) => (
                <option key={x.a} value={x.a}>
                  {x.a} ({x.contados}/{x.total})
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs text-text-secondary">
            Familia
            <select value={familia} onChange={(e) => setFamilia(e.target.value)} className="mt-1 block h-9 min-w-[220px] rounded-sm border border-linea bg-white px-2 text-sm text-text-main">
              <option value="">Todas ({familias.length})</option>
              {familias.map((f) => {
                const del = deArea.filter((i) => familiaDe(i) === f);
                return (
                  <option key={f} value={f}>
                    {f} ({del.filter((i) => contado.has(i.id)).length}/{del.length})
                  </option>
                );
              })}
            </select>
          </label>
          {(area || familia) && (
            <button onClick={() => { setArea(''); setFamilia(''); }} className="h-9 px-2 text-xs text-marca hover:underline">
              Quitar filtros
            </button>
          )}
        </div>
        <div className="mb-1 flex justify-between text-sm">
          <span className="text-text-secondary">Artículos contados{[area, familia].filter(Boolean).length ? ` · ${[area, familia].filter(Boolean).join(' · ')}` : ''}</span>
          <span className="font-bold tabular-nums text-tinta-2">
            {nContados} de {items.length}
          </span>
        </div>
        <div className="h-2.5 overflow-hidden rounded-full bg-[#eceff1]">
          <div className="h-full rounded-full bg-marca" style={{ width: `${items.length ? (nContados / items.length) * 100 : 0}%` }} />
        </div>
        {abierto && lucesVivas.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-linea pt-3 text-xs">
            <span className="font-medium text-text-main">Así va lo contado:</span>
            <SemaforoTriple luz={luzNivel(nivelVivo)} />
            <span className="font-bold tabular-nums" style={{ color: colorNivel(nivelVivo) }}>
              {nivelVivo.toFixed(1)}% {ETIQUETA_NIVEL[luzNivel(nivelVivo)]}
            </span>
            {(['verde', 'amarillo', 'rojo'] as Luz[]).map((l) => (
              <Semaforo key={l} luz={l} etiqueta={`${ETIQUETA_ARTICULO[l]}: ${cuentaViva[l]}`} />
            ))}
          </div>
        )}
      </div>

      {/* Resultado (cerrado) */}
      {!abierto && !puede('inv.reporte') && (
        <p className="rounded border border-linea bg-white px-4 py-3 text-sm text-text-secondary">
          🔒 Inventario cerrado. El reporte de resultados no está habilitado para tu usuario.
        </p>
      )}
      {!abierto && puede('inv.reporte') && (
        <>
          {recienCerrado && (
            <div className="flex flex-wrap items-center gap-4 rounded border-2 p-4" style={{ borderColor: colorNivel(nivel), background: '#fff' }} role="status">
              <SemaforoTriple luz={luzNivel(nivel)} />
              <div className="flex-1">
                <p className="text-[17px] font-bold" style={{ color: colorNivel(nivel) }}>
                  Inventario cerrado · Confiabilidad {nivel.toFixed(1)}% ({ETIQUETA_NIVEL[luzNivel(nivel)]})
                </p>
                <p className="text-sm text-text-secondary">
                  {evaluadas.length - conDif.length} de {evaluadas.length} referencias dentro del margen · {cuentaLuz.rojo} faltantes ({pesos(faltante)}) ·{' '}
                  {cuentaLuz.amarillo} sobrantes ({pesos(sobrante)}). Abajo está el reporte completo.
                </p>
              </div>
              <button onClick={() => setRecienCerrado(false)} className="text-sm text-text-secondary hover:text-text-main" aria-label="Cerrar aviso">
                <X className="h-5 w-5" />
              </button>
            </div>
          )}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {[
              { t: 'Nivel de confiabilidad', v: `${nivel.toFixed(1)}%`, c: colorNivel(nivel) },
              { t: 'Referencias con diferencia', v: `${conDif.length} de ${evaluadas.length}`, c: '#1565c0' },
              { t: 'Faltante fuera del margen', v: pesos(faltante), c: '#d32f2f' },
              { t: 'Sobrante fuera del margen', v: pesos(sobrante), c: '#2e7d32' },
            ].map((k) => (
              <div key={k.t} className="rounded border border-linea bg-white p-4" style={{ borderTop: `4px solid ${k.c}` }}>
                <p className="text-[11px] font-bold uppercase tracking-wide" style={{ color: k.c }}>
                  {k.t}
                </p>
                <p className="mt-1 flex items-center gap-2 text-[22px] font-bold tabular-nums" style={{ color: k.c }}>
                  {k.v}
                  {k.t === 'Nivel de confiabilidad' && <SemaforoTriple luz={luzNivel(nivel)} />}
                </p>
                {k.t === 'Nivel de confiabilidad' && <p className="text-[11px] font-medium" style={{ color: k.c }}>{ETIQUETA_NIVEL[luzNivel(nivel)]}</p>}
              </div>
            ))}
          </div>
          <div className="rounded border border-linea bg-white p-4 shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-[16px] font-medium text-tinta">
                <Lock className="h-4 w-4" /> Reporte del inventario
              </h3>
              <div className="inline-flex flex-wrap overflow-hidden rounded-sm border border-linea text-sm" role="tablist">
                {(
                  [
                    ['novedades', `Novedades (${conDif.length})`],
                    ['faltantes', `Faltantes (${cuentaLuz.rojo})`],
                    ['sobrantes', `Sobrantes (${cuentaLuz.amarillo})`],
                    ['todas', `Confiabilidad por referencia (${evaluadas.length})`],
                  ] as const
                ).map(([v, t]) => (
                  <button
                    key={v}
                    role="tab"
                    aria-selected={vistaReporte === v}
                    onClick={() => setVistaReporte(v)}
                    className={`h-9 px-3 ${vistaReporte === v ? 'bg-marca font-medium text-white' : 'bg-white text-text-secondary hover:bg-marca-suave'}`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
            <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
              {(['verde', 'amarillo', 'rojo'] as Luz[]).map((l) => (
                <Semaforo key={l} luz={l} etiqueta={`${ETIQUETA_ARTICULO[l]}: ${cuentaLuz[l]}`} />
              ))}
              <span className="text-text-secondary">· Rojo se cobra; amarillo es sobrante a revisar.</span>
            </div>
            <p className="mb-3 text-xs text-text-secondary">
              Inventario cerrado: no se puede modificar ni volver a abrir. Ya está en el Cruce como el documento "APP / {id}". Diferencia = contado −
              teórico; solo cuenta como novedad lo que se sale del margen: unidades y copas exactas, onzas máximo 2 por encima o 2 por debajo,
              gramos 2,5% del teórico. Confiabilidad de la referencia: 100% si está dentro del margen; si no, baja según lo que se sale frente a
              lo manejado (el mayor entre teórico y contado).
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs">
                    <th className="px-2 py-1.5">Semáforo</th>
                    <th className="px-2 py-1.5">Referencia</th>
                    <th className="px-2 py-1.5">Artículo</th>
                    <th className="px-2 py-1.5 text-right">Teórico</th>
                    <th className="px-2 py-1.5 text-right">Contado</th>
                    <th className="px-2 py-1.5 text-right">Diferencia</th>
                    <th className="px-2 py-1.5 text-right">Margen</th>
                    <th className="px-2 py-1.5 text-right">Fuera del margen</th>
                    <th className="px-2 py-1.5 text-right">Costo</th>
                    <th className="px-2 py-1.5 text-right">Confiabilidad</th>
                    <th className="px-2 py-1.5">Revisar</th>
                  </tr>
                </thead>
                <tbody>
                  {tablaNovedades.map((x) => (
                    <tr key={x.i.id} className="border-b border-linea">
                      <td className="px-2 py-1.5">
                        <Semaforo luz={luzArticulo(x.fuera)} etiqueta={ETIQUETA_ARTICULO[luzArticulo(x.fuera)]} />
                      </td>
                      <td className="px-2 py-1.5 text-xs tabular-nums text-text-secondary">{x.i.codigo ?? '—'}</td>
                      <td className="px-2 py-1.5">
                        {x.i.articulo}
                        <span className="block text-[11px] text-text-secondary">{[x.i.subarticulo, familiaDe(x.i)].filter(Boolean).join(' · ')}</span>
                      </td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{fmt(x.teo)}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{fmt(x.fis)}</td>
                      <td className={`px-2 py-1.5 text-right tabular-nums ${x.dif < 0 ? 'text-[#d32f2f]' : x.dif > 0 ? 'text-[#2e7d32]' : ''}`}>{fmt(x.dif)}</td>
                      <td className="px-2 py-1.5 text-right whitespace-nowrap tabular-nums">{x.margen ? `±${fmt(x.margen)}` : 'Exacto'}</td>
                      <td className={`px-2 py-1.5 text-right font-bold tabular-nums ${x.fuera < 0 ? 'text-[#d32f2f]' : x.fuera > 0 ? 'text-[#2e7d32]' : 'text-text-secondary'}`}>
                        {x.fuera ? fmt(x.fuera) : 'OK'}
                      </td>
                      <td className="px-2 py-1.5 text-right whitespace-nowrap tabular-nums">{x.valorFuera ? pesos(x.valorFuera) : '—'}</td>
                      <td className="px-2 py-1.5 text-right font-bold tabular-nums" style={{ color: colorNivel(x.confRef) }}>
                        {x.confRef.toFixed(0)}%
                      </td>
                      <td className="px-2 py-1.5">
                        {x.alerta && <span className="rounded-full bg-[#fff3e0] px-2 py-0.5 text-[10px] font-medium whitespace-nowrap text-[#a84300]">{x.alerta}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!tablaNovedades.length && (
                <p className="py-6 text-center text-sm text-[#2e7d32]">
                  {vistaReporte === 'faltantes' ? 'Sin faltantes.' : vistaReporte === 'sobrantes' ? 'Sin sobrantes.' : 'Sin novedades: todo quedó dentro del margen.'}
                </p>
              )}
            </div>
          </div>
        </>
      )}

      {/* Conteo (abierto) */}
      {abierto && (
        <div className="rounded border border-linea bg-white shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
          <div className="flex flex-wrap items-center gap-2 border-b border-linea p-3">
            <label className="flex min-w-[220px] flex-1 items-center gap-2 rounded-sm border border-linea px-2.5">
              <Search className="h-4 w-4 text-text-secondary" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar artículo o código" className="h-9 flex-1 border-0 text-sm outline-none" />
            </label>
            <div className="inline-flex overflow-hidden rounded-sm border border-linea" role="group">
              {(
                [
                  ['todos', 'Todos'],
                  ['pendientes', 'Sin contar'],
                  ['contados', 'Contados'],
                ] as const
              ).map(([v, t]) => (
                <button key={v} onClick={() => setFiltro(v)} aria-pressed={filtro === v} className={`h-9 px-3 text-sm ${filtro === v ? 'bg-marca text-white' : 'bg-white text-text-secondary hover:bg-marca-suave'}`}>
                  {t}
                </button>
              ))}
            </div>
            {puedeContar && rol !== 'sede' && (
              <button onClick={() => setAgregando(!agregando)} className="h-9 rounded-sm border border-marca px-3 text-sm text-marca hover:bg-marca-suave">
                + Artículo no listado
              </button>
            )}
            {rol !== 'sede' && d.teorico.size > 0 && (
              <label className="flex items-center gap-1.5 text-xs text-text-secondary" title="Muestra también el teórico de lo que aún no se ha contado (la sede no lo ve)">
                <input type="checkbox" checked={verTeorico} onChange={(e) => setVerTeorico(e.target.checked)} /> Ver teórico
              </label>
            )}
          </div>
          {agregando && (
            <div className="border-b border-linea p-3">
              <AgregarArticulo
                conteoId={id}
                onListo={() => {
                  setAgregando(false);
                  cargar();
                }}
              />
            </div>
          )}
          {!puedeContar && <p className="border-b border-linea bg-fondo px-3 py-2 text-xs text-text-secondary">Tu rol es de consulta: puedes ver el avance pero no contar.</p>}
          <div className={`${COLS} hidden border-b border-linea bg-fondo px-3 py-2 text-[11px] font-medium uppercase tracking-wide text-text-secondary lg:grid`}>
            <span className="hidden xl:block">Familia</span>
            <span>Referencia</span>
            <span className="pl-5">Producto</span>
            <span>Unidad</span>
            <span>Semáforo</span>
            <span className="text-right">Contado</span>
            <span className="text-right">{puedeContar ? 'Contar' : ''}</span>
          </div>
          {!lista.length && <p className="py-8 text-center text-sm text-text-secondary">No hay productos con estos filtros.</p>}
          <div>
            {lista.map((i) => (
              <FilaConteo
                key={i.id}
                item={i}
                contado={contado.get(i.id)}
                registros={regsPorItem.get(i.id) ?? []}
                teorico={verTeorico ? d.teorico.get(i.id) ?? 0 : undefined}
                luz={contado.has(i.id) ? d.luces.get(i.id) : undefined}
                puedeContar={puedeContar}
                conCalculadora={puedeContar && conCalc(i)}
                onSumar={async (n) => {
                  await sumarConteo(i.id, n);
                  await cargar();
                }}
                onCalculadora={() => setCalc(i)}
                onBorrar={(rid) => accion(() => borrarRegistro(rid))}
                onCorregir={async (rid, n) => {
                  await corregirRegistro(rid, n);
                  await cargar();
                }}
              />
            ))}
            {!lista.length && <p className="py-8 text-center text-sm text-text-secondary">No hay artículos con ese filtro.</p>}
          </div>
        </div>
      )}

      {/* Barra de cierre */}
      {abierto && puedeContar && (
        <div className="fixed right-0 bottom-0 left-14 z-30 border-t border-linea bg-white/95 px-4 pt-3 pb-14 shadow-[0_-2px_8px_rgba(0,0,0,0.06)] backdrop-blur sm:pr-[400px] sm:pb-3 lg:pl-8">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3">
            {confirmarCierre ? (
              <>
                <p className="text-sm text-text-main">
                  Se cierra el inventario de todas las áreas. <b>Después nadie lo puede modificar ni volver a abrir.</b>
                </p>
                <div className="flex gap-2">
                  <button onClick={() => setConfirmarCierre(false)} className="h-10 px-3 text-sm text-text-secondary">
                    Seguir contando
                  </button>
                  <button
                    onClick={() =>
                      accion(async () => {
                        await cerrarConteo(id);
                        setConfirmarCierre(false);
                        setRecienCerrado(true);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      })
                    }
                    disabled={ocupado}
                    className="flex h-10 items-center gap-2 rounded-sm bg-[#d32f2f] px-4 text-sm font-medium text-white disabled:opacity-50"
                  >
                    {ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />}
                    Sí, cerrar inventario
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="text-sm text-text-secondary">
                  {nPendientes > 0 ? (
                    <span className="text-[#d32f2f]">
                      Para cerrar hay que contar todo. Faltan {nPendientes}: {pendientes.map((x) => `${x.a} ${x.n}`).join(' · ')}. Si no hay, escribe 0.
                    </span>
                  ) : (
                    <span className="text-[#2e7d32]">Todo contado: ya se puede cerrar.</span>
                  )}
                </p>
                <button
                  onClick={() => setConfirmarCierre(true)}
                  disabled={nPendientes > 0}
                  title={nPendientes > 0 ? 'Faltan artículos por contar' : undefined}
                  className="flex h-10 items-center gap-2 rounded-sm bg-carbon px-4 text-sm font-medium text-white hover:bg-black disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Lock className="h-4 w-4" /> Cerrar inventario
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {calc && (
        <CalculadoraLicor
          item={calc}
          sede={conteo.sede}
          peso={pesoDe(calc)}
          opciones={pesosDeArticulo(pesosBotella, calc.articulo, calc.codigo)}
          puedeGuardarPeso={puedeGuardarPeso}
          onSumar={async (cantidad, detalle) => {
            await sumarConteo(calc.id, cantidad, detalle);
            await cargar();
          }}
          onPesoGuardado={() => leerPesos().then(setPesosBotella)}
          onCerrar={() => setCalc(null)}
        />
      )}
    </div>
  );
};
