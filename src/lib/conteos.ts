/**
 * Módulo de Inventarios: cada sede cuenta su inventario en la app.
 *
 * Flujo:
 *  1. Se ABRE el inventario subiendo el stock de HioPOS a la fecha (el teórico).
 *  2. La sede CUENTA: cada conteo se SUMA a lo ya contado (bodega + barra,
 *     varias botellas, etc.). Apenas un artículo tiene conteo, quien cuenta ve
 *     su semáforo (calculado en la base: nunca recibe el teórico ni la
 *     diferencia). Cada cantidad guardada se puede corregir. Cada
 *     usuario cuenta solo las áreas que tiene asignadas (Bar, Cocina, Aseo,
 *     Empaque; sin áreas = todas). Los licores se cuentan pesando la botella.
 *     El inventario puede ser COMPLETO o CÍCLICO (solo la lista semanal).
 *  3. Al CERRAR queda bloqueado, la sede ve sus novedades y el inventario pasa
 *     al Cruce como un documento "APP / n" (entra a confiabilidad y cobros).
 *  4. Solo se cierra con todo contado y, cerrado, nadie lo puede reabrir.
 *  5. Calendario: administrador/editor programan inventarios por sede (una vez
 *     o cada semana). El día que toca, la sede lo abre subiendo el stock.
 * Todas las reglas (permisos por sede, bloqueo al cerrar, teórico oculto) viven
 * en la base (funciones cruce_conteo_* y RLS); esta capa solo las llama.
 */
import * as XLSX from 'xlsx';
import { supabase } from './supabase';
import { aNumero, leerArchivoInventario, parsearCSV, sinTildes, type Formato } from './subirInventario';
import { emparejarLicor, palabras, tamanoMl } from './emparejarLicor';

export interface ConteoResumen {
  id: number;
  sede: string;
  fecha: string;
  nombre: string;
  estado: 'ABIERTO' | 'CERRADO';
  tipo: 'COMPLETO' | 'CICLICO';
  creado_por: string;
  creado_en: string;
  cerrado_por: string | null;
  cerrado_en: string | null;
  reabierto_por: string | null;
  reabierto_en: string | null;
  articulos: number;
  contados: number;
  /** Subida a HioPOS: LISTO (cerrado, esperando la orden "Cargar al ERP") · PENDIENTE (en cola del robot) · REVISAR (el robot lo dejó sin finalizar) · SUBIDO · ERROR · MANUAL (subido a mano). */
  pos_estado: 'LISTO' | 'PENDIENTE' | 'REVISAR' | 'SUBIDO' | 'ERROR' | 'MANUAL' | null;
  pos_documento: string | null;
  pos_subido_en: string | null;
  pos_error: string | null;
  /** Suma de todas las cantidades contadas (como el total del documento en HioPOS). */
  total_contado: number;
}

export interface ItemConteo {
  id: number;
  codigo: string | null;
  articulo: string;
  subarticulo: string | null;
  familia: string | null;
  subfamilia: string | null;
  centro_costos: string | null;
  costo_unitario: number;
  agregado: boolean;
  /** Código de barras en HioPOS (lo guarda el bot); si no hay, se usa la referencia. */
  barras?: string | null;
  /** Material de empaque / aseo: se cuenta pero no tiene diferencias ni ajuste en HioPOS. */
  solo_conteo?: boolean;
}

export interface RegistroConteo {
  id: number;
  item_id: number;
  cantidad: number;
  detalle: Record<string, unknown> | null;
  registrado_por: string;
  registrado_en: string;
  cantidad_original?: number | null;
  corregido_por?: string | null;
  corregido_en?: string | null;
}

export interface PesoLicor {
  articulo: string;
  peso_vacio_g: number;
  /** Opcional: con la botella llena el cálculo es exacto; sin ella, 1 g de licor = 1 ml. */
  peso_lleno_g: number | null;
  /** Opcional: si falta se lee del nombre (700 ML, 0,75L…). */
  contenido_ml: number | null;
  unidad?: string | null;
  /** Referencia (código) de HioPOS: si está, la calculadora empareja por ella antes que por el nombre. */
  codigo?: string | null;
}

export const AREAS = ['Bar', 'Cocina', 'Aseo', 'Empaque'] as const;
export type Area = (typeof AREAS)[number];

/** Fila del stock de HioPOS lista para abrir el inventario. */
export interface FilaStock {
  articulo: string;
  codigo: string | null;
  subarticulo: string | null;
  familia: string | null;
  subfamilia: string | null;
  centro_costos: string | null;
  proveedor: string | null;
  costo_unitario: number;
  teorico: number;
  almacen: string | null;
  /** Fecha del stock cuando el archivo la trae (informe de inventario de HioPOS). */
  fecha?: string;
}

const err = (e: { message: string } | null) => {
  if (e) throw new Error(e.message);
};

// ---------- Lectura del stock de HioPOS ----------

/** Encabezado normalizado → campo. Acepta el informe de stock y el de inventario de HioPOS. */
const SINONIMOS: [keyof FilaStock | 'ignorar', string[]][] = [
  ['articulo', ['articulo', 'art culo', 'descripcion', 'descripci n', 'producto', 'nombre articulo', 'nombre']],
  ['codigo', ['cod barras', 'c d barras', 'codigo', 'c digo', 'referencia', 'ref', 'codigo de barras']],
  ['subarticulo', ['subarticulo', 'subart culo', 'unidad', 'unidad de medida', 'formato', 'um']],
  ['familia', ['familia']],
  ['subfamilia', ['subfamilia']],
  ['centro_costos', ['centro de costos', 'centro de costo', 'centro costos', 'cc']],
  ['proveedor', ['proveedor']],
  ['costo_unitario', ['coste linea', 'coste l nea', 'coste', 'costo', 'coste medio', 'costo unitario', 'coste unitario', 'ultimo coste', 'precio coste']],
  ['teorico', ['stock a fecha', 'stock fecha', 'stock', 'stock actual', 'stock teorico', 'existencias', 'existencia', 'cantidad', 'uds', 'unidades']],
  ['almacen', ['almacen', 'almac n', 'sede', 'bodega']],
];
const CAMPO_DE = new Map<string, keyof FilaStock>();
for (const [campo, nombres] of SINONIMOS) for (const n of nombres) if (campo !== 'ignorar') CAMPO_DE.set(n, campo);

const texto = (v: unknown) => {
  const s = String(v ?? '').trim();
  return s || null;
};

/** Detecta si los números vienen en formato colombiano (1.234,5) o internacional (1,234.5). */
const detectarFormato = (valores: unknown[]): Formato => {
  let co = 0;
  let int = 0;
  for (const v of valores) {
    if (typeof v === 'number') continue;
    const s = String(v ?? '').trim();
    if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s) || /^-?\d+,\d+$/.test(s)) co++;
    else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s) || /^-?\d+\.\d{1,2}$/.test(s) || /^-?\d+\.\d{4,}$/.test(s)) int++;
  }
  return int > co ? 'INT' : 'CO';
};

const matrizAFilas = (matriz: unknown[][], esTexto: boolean): FilaStock[] => {
  // El encabezado es la primera fila que tenga la columna del artículo.
  const iEnc = matriz.findIndex((f) => f.some((c) => CAMPO_DE.get(sinTildes(String(c ?? ''))) === 'articulo'));
  if (iEnc < 0) throw new Error('No encontré la columna del artículo en el archivo (Artículo / Descripción).');
  const enc = (matriz[iEnc] as unknown[]).map((h) => CAMPO_DE.get(sinTildes(String(h ?? ''))));
  // Si una columna aparece dos veces (ej. "Stock" y "Stock a Fecha") gana la primera.
  const usados = new Set<string>();
  const cols = enc.map((c) => (c && !usados.has(c) ? (usados.add(c), c) : undefined));
  if (!cols.includes('teorico')) throw new Error('No encontré la columna del stock (Stock a Fecha / Stock / Existencias).');
  const crudas = matriz.slice(iEnc + 1).map((f) => {
    const o: Record<string, unknown> = {};
    cols.forEach((c, i) => {
      if (c) o[c] = (f as unknown[])[i];
    });
    return o;
  });
  const formato: Formato = esTexto ? detectarFormato(crudas.flatMap((o) => [o.teorico, o.costo_unitario])) : 'INT';
  // HioPOS a veces pega la unidad al final de la descripción ("ABSOLUT 700 ML ONZA").
  const sinUnidad = (art: string, u: string | null) =>
    u && art.toUpperCase().endsWith(' ' + u.toUpperCase()) ? art.slice(0, -u.length - 1).trim() : art;
  const filas = crudas
    .filter((o) => texto(o.articulo))
    .map((o) => ({
      articulo: sinUnidad(texto(o.articulo)!.replace(/\s+/g, ' '), texto(o.subarticulo)),
      codigo: texto(o.codigo),
      subarticulo: texto(o.subarticulo),
      familia: texto(o.familia),
      subfamilia: texto(o.subfamilia),
      centro_costos: texto(o.centro_costos),
      proveedor: texto(o.proveedor),
      costo_unitario: aNumero(o.costo_unitario, formato) || 0,
      teorico: aNumero(o.teorico, formato),
      almacen: texto(o.almacen),
    }));
  const malas = filas.filter((f) => !Number.isFinite(f.teorico));
  if (malas.length) throw new Error(`${malas.length} filas tienen el stock con un número inválido (ej.: ${malas[0].articulo}).`);
  // Fila de totales sin artículo real
  return filas.filter((f) => !/^total/i.test(f.articulo));
};

/**
 * Lee el stock de HioPOS (CSV o Excel). Sirve el informe de stock por almacén y
 * también el informe de inventario de 13 columnas (toma el "Stock a Fecha").
 */
export async function leerStockHioPOS(file: File): Promise<FilaStock[]> {
  // 1) ¿Es el informe de inventario de 13 columnas? (validado por el lector del Cruce)
  try {
    const todas = await leerArchivoInventario(file);
    if (todas.length) {
      // Si trae varios inventarios de un almacén, vale solo el más reciente
      // (sumar fechas distintas duplicaría el teórico).
      const ultima = new Map<string, string>();
      for (const l of todas) if ((ultima.get(l.almacen) ?? '') < l.fecha) ultima.set(l.almacen, l.fecha);
      const lineas = todas.filter((l) => l.fecha === ultima.get(l.almacen));
      return lineas.map((l) => ({
        fecha: l.fecha,
        articulo: l.articulo,
        codigo: l.codigo,
        subarticulo: l.subarticulo,
        familia: l.familia,
        subfamilia: l.subfamilia,
        centro_costos: l.centro_costos,
        proveedor: l.proveedor,
        costo_unitario: l.costo_unitario,
        teorico: l.stock_fecha,
        almacen: l.almacen,
      }));
    }
  } catch {
    /* no es ese formato: se lee como informe de stock */
  }
  // 2) Informe de stock genérico
  if (/\.csv$|\.txt$/i.test(file.name)) {
    return matrizAFilas(parsearCSV((await file.text()).replace(/^﻿/, '')), true);
  }
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
  const hoja = wb.SheetNames[0];
  if (!hoja) throw new Error('El Excel no tiene hojas.');
  return matrizAFilas(XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[hoja], { header: 1, raw: true, defval: '' }), false);
}

/** Si el archivo trae varios almacenes, deja solo el de la sede. */
export const filtrarPorSede = (filas: FilaStock[], sede: string) => {
  const almacenes = [...new Set(filas.map((f) => f.almacen).filter(Boolean))] as string[];
  if (!almacenes.length) return filas;
  const norm = sinTildes(sede);
  const mias = filas.filter((f) => f.almacen && sinTildes(f.almacen) === norm);
  if (!mias.length) throw new Error(`El archivo no trae la sede ${sede}. Trae: ${almacenes.join(', ')}.`);
  return mias;
};

// ---------- Operaciones ----------

export async function listarConteos(): Promise<ConteoResumen[]> {
  const { data, error } = await supabase.rpc('cruce_conteos_lista');
  err(error);
  return (data ?? []).map((c: ConteoResumen) => ({
    ...c,
    articulos: Number(c.articulos),
    contados: Number(c.contados),
    total_contado: Number(c.total_contado ?? 0),
  }));
}

// ---------- Calendario / programación de inventarios ----------

/** Una ocurrencia del calendario: un inventario programado (o uno hecho sin programar). */
export interface EventoCalendario {
  programacion_id: number | null;
  sede: string;
  tipo: 'COMPLETO' | 'CICLICO';
  fecha: string;
  hora: string | null;
  nombre: string;
  repetir: 'NO' | 'SEMANAL' | null;
  conteo_id: number | null;
  /** PROGRAMADO (aún no llega la hora) · PENDIENTE (toca hoy y no se ha abierto) · VENCIDO (pasó y no se hizo) · ABIERTO · CERRADO */
  estado: 'PROGRAMADO' | 'PENDIENTE' | 'VENCIDO' | 'ABIERTO' | 'CERRADO';
  contados: number;
  articulos: number;
}

export async function leerCalendario(desde: string, hasta: string): Promise<EventoCalendario[]> {
  const { data, error } = await supabase.rpc('cruce_calendario', { p_desde: desde, p_hasta: hasta });
  err(error);
  return (data ?? []).map((e: EventoCalendario) => ({
    ...e,
    programacion_id: e.programacion_id == null ? null : Number(e.programacion_id),
    conteo_id: e.conteo_id == null ? null : Number(e.conteo_id),
    contados: Number(e.contados ?? 0),
    articulos: Number(e.articulos ?? 0),
  }));
}

export async function programarInventario(p: {
  sedes: string[];
  tipo: 'COMPLETO' | 'CICLICO';
  fecha: string;
  hora: string;
  repetir: 'NO' | 'SEMANAL';
  hasta: string | null;
  nombre: string;
}): Promise<number> {
  const { data, error } = await supabase.rpc('cruce_programacion_crear', {
    p_sedes: p.sedes,
    p_tipo: p.tipo,
    p_fecha: p.fecha,
    p_hora: p.hora,
    p_repetir: p.repetir,
    p_hasta: p.hasta,
    p_nombre: p.nombre,
  });
  err(error);
  return Number(data);
}

/** Quita la programación (toda la serie). Los inventarios ya hechos se conservan. */
export async function borrarProgramacion(id: number) {
  const { error } = await supabase.rpc('cruce_programacion_borrar', { p_id: id });
  err(error);
}

export async function vincularProgramacion(conteoId: number, programacionId: number, fecha: string) {
  const { error } = await supabase.rpc('cruce_conteo_vincular', { p_conteo: conteoId, p_programacion: programacionId, p_fecha: fecha });
  err(error);
}

export async function todasLasSedes(): Promise<string[]> {
  const { data, error } = await supabase.rpc('cruce_sedes_todas');
  err(error);
  return (data ?? []).map((x: { sede: string }) => x.sede);
}

export async function misSedes(): Promise<string[]> {
  const { data, error } = await supabase.rpc('cruce_mis_sedes');
  err(error);
  return (data ?? []).map((x: { sede: string }) => x.sede);
}

export async function abrirConteo(sede: string, fecha: string, nombre: string, archivo: string, filas: FilaStock[], tipo: 'COMPLETO' | 'CICLICO' = 'COMPLETO'): Promise<number> {
  const items = filas.map(({ almacen: _a, fecha: _f, ...f }) => f);
  const { data, error } = await supabase.rpc('cruce_conteo_abrir', {
    p_sede: sede,
    p_fecha: fecha,
    p_nombre: nombre,
    p_archivo: archivo,
    p_items: items,
    p_tipo: tipo,
  });
  err(error);
  return Number(data);
}

export interface DetalleConteo {
  conteo: ConteoResumen;
  items: ItemConteo[];
  registros: RegistroConteo[];
  /** Teórico por artículo: la sede no lo recibe mientras el inventario está abierto. */
  teorico: Map<number, number>;
  /** Semáforo de cada artículo contado (lo calcula la base con los márgenes del cobro). */
  luces: Map<number, 'verde' | 'amarillo' | 'rojo'>;
}

const todo = async <T,>(consulta: (desde: number, hasta: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) => {
  const filas: T[] = [];
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await consulta(desde, desde + 999);
    err(error);
    filas.push(...(data ?? []));
    if (!data || data.length < 1000) return filas;
  }
};

export async function leerDetalle(id: number): Promise<DetalleConteo> {
  const lista = await listarConteos();
  const conteo = lista.find((c) => c.id === id);
  if (!conteo) throw new Error('El inventario no existe o no tienes acceso.');
  const [items, registros] = await Promise.all([
    todo<ItemConteo>((a, b) => supabase.from('cruce_conteo_items').select('*').eq('conteo_id', id).order('articulo').range(a, b)),
    todo<RegistroConteo>((a, b) => supabase.from('cruce_conteo_registros').select('*').eq('conteo_id', id).order('id').range(a, b)),
  ]);
  const ids = items.map((i) => i.id);
  const teorico = new Map<number, number>();
  for (let k = 0; k < ids.length; k += 300) {
    const { data, error } = await supabase.from('cruce_conteo_teorico').select('item_id, teorico').in('item_id', ids.slice(k, k + 300));
    err(error);
    for (const t of data ?? []) teorico.set(Number(t.item_id), Number(t.teorico));
  }
  const luces = new Map<number, 'verde' | 'amarillo' | 'rojo'>();
  if (conteo.estado === 'ABIERTO') {
    const { data, error } = await supabase.rpc('cruce_conteo_semaforo', { p_conteo: id });
    err(error);
    for (const x of (data ?? []) as { item_id: number; luz: 'verde' | 'amarillo' | 'rojo' }[]) luces.set(Number(x.item_id), x.luz);
  }
  return {
    conteo,
    items: items.map((i) => ({ ...i, costo_unitario: Number(i.costo_unitario) })),
    registros: registros.map((r) => ({ ...r, cantidad: Number(r.cantidad), cantidad_original: r.cantidad_original == null ? null : Number(r.cantidad_original) })),
    teorico,
    luces,
  };
}

export async function sumarConteo(itemId: number, cantidad: number, detalle?: Record<string, unknown>) {
  const { error } = await supabase.rpc('cruce_conteo_sumar', { p_item: itemId, p_cantidad: cantidad, p_detalle: detalle ?? null });
  err(error);
}

/**
 * Archivo para subir al POS (HioPOS → Inventarios → Importar líneas): solo
 * "Codigo de barras" y "Contado", separado por ";", con PUNTO decimal y
 * UTF-8 con BOM (lo que HioPOS propone por defecto al parsear). Lo no contado sale en 0.
 */
export async function descargarCsvPos(id: number, nombreArchivo: string) {
  const d = await leerDetalle(id);
  const suma = new Map<number, number>();
  for (const r of d.registros) suma.set(r.item_id, (suma.get(r.item_id) ?? 0) + r.cantidad);
  const n = (x: number) => String(Math.round(x * 1000) / 1000);
  // Código de barras de HioPOS (lo actualiza el bot); algunas referencias tienen un código de barras distinto.
  const conCodigo = d.items.filter((i) => i.codigo);
  const barras = new Map<string, string>();
  const refs = [...new Set(conCodigo.filter((i) => !i.barras).map((i) => i.codigo!.toUpperCase()))];
  for (let k = 0; k < refs.length; k += 300) {
    const { data, error } = await supabase.from('cruce_pos_barras').select('codigo, barras').in('codigo', refs.slice(k, k + 300));
    err(error);
    for (const b of data ?? []) barras.set(b.codigo, b.barras);
  }
  const lineas = [
    'Codigo de barras;Contado',
    // Las de solo conteo van con su mismo teórico: así HioPOS no registra ajuste.
    ...conCodigo.map((i) => `${i.barras || barras.get(i.codigo!.toUpperCase()) || i.codigo};${n(i.solo_conteo ? d.teorico.get(i.id) ?? 0 : suma.get(i.id) ?? 0)}`),
  ];
  const url = URL.createObjectURL(new Blob(['\uFEFF' + lineas.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${nombreArchivo.replace(/[\\/:*?"<>|]+/g, ' ').trim()}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Estado de subida a HioPOS: PENDIENTE (que lo suba el bot) o MANUAL (ya se subió a mano). */
export async function marcarPos(id: number, estado: 'PENDIENTE' | 'MANUAL') {
  const { error } = await supabase.rpc('cruce_pos_marcar', { p_conteo: id, p_estado: estado });
  err(error);
}

/** Estado del robot de inventarios que corre en el PC (último latido). */
export interface EstadoRobot {
  host: string;
  en: string;
  estado: string;
  detalle: string | null;
  version: string | null;
  hace_seg: number;
}
export async function estadoRobot(): Promise<EstadoRobot | null> {
  const { data, error } = await supabase.rpc('cruce_bot_estado');
  err(error);
  return ((data ?? []) as EstadoRobot[])[0] ?? null;
}
/** Pide al robot del PC que abra ya un inventario programado (baja el stock de HioPOS). */
export async function pedirAbrirRobot(programacionId: number, fecha: string) {
  const { error } = await supabase.rpc('cruce_bot_pedir_abrir', { p_programacion: programacionId, p_fecha: fecha });
  err(error);
}
/** Pide al robot del PC que suba (o reintente) a HioPOS un inventario cerrado. */
export async function pedirSubirRobot(conteoId: number) {
  const { error } = await supabase.rpc('cruce_bot_pedir_subir', { p_conteo: conteoId });
  err(error);
}

/** Lo que espera orden o está en cola del robot (solo administrador/editor). */
export interface ColaRobot {
  por_cargar_erp: { id: number; sede: string; tipo: 'COMPLETO' | 'CICLICO'; fecha: string; estado: string; error: string | null; serie: string | null; cerrado_en: string }[];
  en_cola_erp: number;
  en_cola_abrir: number;
}
export async function leerColaRobot(): Promise<ColaRobot | null> {
  const { data, error } = await supabase.rpc('cruce_bot_cola');
  err(error);
  return (data as ColaRobot) ?? null;
}
/** Orden al robot: cargar a HioPOS (ERP) estos inventarios cerrados. */
export async function ordenCargarErp(ids: number[]): Promise<number> {
  const { data, error } = await supabase.rpc('cruce_bot_cargar_erp', { p_conteos: ids });
  err(error);
  return Number(data);
}
/** Orden al robot: bajar el stock de HioPOS y abrir estos inventarios programados. */
export async function ordenCargarInventarios(items: { programacion_id: number; fecha: string }[]): Promise<number> {
  const { data, error } = await supabase.rpc('cruce_bot_cargar_inventarios', { p_items: items });
  err(error);
  return Number(data);
}

export interface LogBot {
  id: number;
  en: string;
  accion: string;
  conteo_id: number | null;
  ok: boolean;
  detalle: string | null;
}
/** Últimos movimientos del bot de HioPOS (solo administrador/editor). */
export async function leerLogBot(): Promise<LogBot[]> {
  const { data, error } = await supabase.rpc('cruce_bot_log_ultimos');
  err(error);
  return (data ?? []) as LogBot[];
}

/** Corrige una cantidad ya guardada (queda la cantidad original y quién la corrigió). */
export async function corregirRegistro(id: number, cantidad: number) {
  const { error } = await supabase.rpc('cruce_conteo_corregir_registro', { p_registro: id, p_cantidad: cantidad });
  err(error);
}

export async function borrarRegistro(id: number) {
  const { error } = await supabase.rpc('cruce_conteo_borrar_registro', { p_registro: id });
  err(error);
}

export async function agregarArticulo(conteoId: number, a: { articulo: string; subarticulo: string; codigo?: string | null; familia?: string | null; subfamilia?: string | null; centro_costos?: string | null; costo_unitario?: number }) {
  const { data, error } = await supabase.rpc('cruce_conteo_agregar_item', {
    p_conteo: conteoId,
    p_articulo: a.articulo,
    p_subarticulo: a.subarticulo,
    p_codigo: a.codigo ?? null,
    p_familia: a.familia ?? null,
    p_subfamilia: a.subfamilia ?? null,
    p_centro_costos: a.centro_costos ?? null,
    p_costo: a.costo_unitario ?? 0,
  });
  err(error);
  return Number(data);
}

export async function buscarCatalogo(q: string) {
  const { data, error } = await supabase.rpc('cruce_catalogo', { p_q: q });
  err(error);
  return (data ?? []) as { articulo: string; codigo: string | null; subarticulo: string | null; familia: string | null; subfamilia: string | null; centro_costos: string | null; costo_unitario: number }[];
}

export async function cerrarConteo(id: number) {
  const { data, error } = await supabase.rpc('cruce_conteo_cerrar', { p_conteo: id });
  err(error);
  return data as { carga_id: number; filas: number };
}

export async function reabrirConteo(id: number) {
  const { error } = await supabase.rpc('cruce_conteo_reabrir', { p_conteo: id });
  err(error);
}

export async function eliminarConteo(id: number) {
  const { error } = await supabase.rpc('cruce_conteo_eliminar', { p_conteo: id });
  err(error);
}

// ---------- Pesos de botellas ----------

const numONulo = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));

export async function leerPesos(): Promise<Map<string, PesoLicor>> {
  const { data, error } = await supabase.from('cruce_licores_peso').select('articulo, codigo, peso_vacio_g, peso_lleno_g, contenido_ml, unidad');
  err(error);
  return new Map(
    (data ?? []).map((p) => [
      p.articulo,
      {
        articulo: p.articulo,
        codigo: p.codigo ?? null,
        peso_vacio_g: Number(p.peso_vacio_g),
        peso_lleno_g: numONulo(p.peso_lleno_g),
        contenido_ml: numONulo(p.contenido_ml),
        unidad: p.unidad ?? null,
      },
    ])
  );
}

/** Carga masiva de pesos (archivo con Referencia/Licor, Unidad y Peso vacío). */
export async function guardarPesos(lista: PesoLicor[]) {
  const { data: u } = await supabase.auth.getUser();
  const yo = u.user?.email?.toLowerCase();
  for (let k = 0; k < lista.length; k += 200) {
    const { error } = await supabase.from('cruce_licores_peso').upsert(
      lista.slice(k, k + 200).map((p) => ({ ...p, articulo: p.articulo.toUpperCase(), actualizado_por: yo, updated_at: new Date().toISOString() })),
      { onConflict: 'articulo' }
    );
    err(error);
  }
}

export async function guardarPeso(p: PesoLicor) {
  const { data: u } = await supabase.auth.getUser();
  const { error } = await supabase.from('cruce_licores_peso').upsert(
    { ...p, articulo: p.articulo.toUpperCase(), actualizado_por: u.user?.email?.toLowerCase(), updated_at: new Date().toISOString() },
    { onConflict: 'articulo' }
  );
  err(error);
}

/**
 * Guarda un licor completo (referencia, nombre, unidad y pesos). Con `original`
 * distinto del nombre nuevo, lo renombra sin dejar el anterior duplicado.
 */
export async function guardarLicor(original: string | null, p: PesoLicor) {
  const { error } = await supabase.rpc('cruce_licor_peso_guardar', {
    p_original: original,
    p_articulo: p.articulo,
    p_codigo: p.codigo ?? null,
    p_unidad: p.unidad ?? null,
    p_vacio: p.peso_vacio_g,
    p_lleno: p.peso_lleno_g,
    p_ml: p.contenido_ml,
  });
  err(error);
}

/**
 * Las botellas registradas para un artículo. Una referencia puede tener varias
 * presentaciones (700, 750, 1750 ml…): van todas, primero la que mejor coincide
 * con el nombre. Sin referencia registrada, se busca por el nombre.
 */
export function pesosDeArticulo(pesos: Map<string, PesoLicor>, articulo: string, codigo: string | null | undefined): PesoLicor[] {
  const c = (codigo ?? '').trim().toUpperCase();
  const todas = [...pesos.values()];
  const mismaRef = c ? todas.filter((p) => (p.codigo ?? '').toUpperCase() === c) : [];
  const porNombre = emparejarLicor(articulo, pesos)?.peso;
  // Otras presentaciones del mismo licor: comparten las 2 primeras palabras de la marca
  // (sin medidas): "RON BACARDI CARTA BLANCA SUPERIOR 980 ML" ↔ "RON BACARDI … 700 ML", "… 1750 ML".
  const marca = [...palabras(articulo)].slice(0, 2);
  const hermanas = marca.length
    ? todas.filter((p) => {
        const w = palabras(p.articulo);
        return marca.every((m) => w.has(m));
      })
    : [];
  const pri = porNombre ?? mismaRef[0] ?? null;
  // Sin una botella que coincida con el artículo no se adivina: se escriben los datos a mano.
  if (!pri) return [];
  const ml = (p: PesoLicor) => contenidoBotella(p, p.articulo) ?? 0;
  const resto = [...new Set([...mismaRef, ...hermanas])].filter((p) => p !== pri).sort((a, b) => ml(a) - ml(b) || a.articulo.localeCompare(b.articulo));
  return [pri, ...resto];
}

/** El peso de un artículo: primero por su referencia, si no por el nombre. */
export function pesoDeArticulo(pesos: Map<string, PesoLicor>, articulo: string, codigo: string | null | undefined): PesoLicor | undefined {
  return pesosDeArticulo(pesos, articulo, codigo)[0];
}

export async function borrarPeso(articulo: string) {
  const { error } = await supabase.from('cruce_licores_peso').delete().eq('articulo', articulo.toUpperCase());
  err(error);
}

// ---------- Centros de costo por referencia (base de inventarios) ----------

const AREA_DE: Record<string, Area> = { BAR: 'Bar', COCINA: 'Cocina', 'MATERIAL DE ASEO': 'Aseo', ASEO: 'Aseo', 'MATERIAL DE EMPAQUE': 'Empaque', EMPAQUE: 'Empaque' };
export const areaDe = (v: unknown): Area | null => AREA_DE[String(v ?? '').trim().toUpperCase().replace(/\s+/g, ' ')] ?? null;

/** Lee la base (Excel/CSV con Referencia, Artículo y Departamento o Centro de costos). */
export async function leerBaseCentros(file: File) {
  let matriz: unknown[][];
  if (/\.csv$|\.txt$/i.test(file.name)) matriz = parsearCSV((await file.text()).replace(/^\uFEFF/, ''));
  else {
    const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
    matriz = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' });
  }
  const iEnc = matriz.findIndex((f) => f.some((c) => sinTildes(String(c ?? '')) === 'referencia'));
  if (iEnc < 0) throw new Error('No encontré la columna "Referencia".');
  const enc = matriz[iEnc].map((c) => sinTildes(String(c ?? '')));
  const iRef = enc.indexOf('referencia');
  const iArt = enc.findIndex((c) => c === 'articulo' || c === 'descripcion');
  const iCc = enc.findIndex((c) => ['departamento', 'centro de costos', 'centro de costo', 'area'].includes(c));
  const iFam = enc.indexOf('familia');
  const iSub = enc.indexOf('subfamilia');
  if (iCc < 0) throw new Error('No encontré la columna del centro de costo ("Departamento" o "Centro de costos").');
  const porRef = new Map<string, FilaBase>();
  let sinArea = 0;
  for (const f of matriz.slice(iEnc + 1)) {
    const codigo = String(f[iRef] ?? '').trim().toUpperCase();
    if (!codigo) continue;
    const area = areaDe(f[iCc]);
    if (!area) {
      sinArea++;
      continue;
    }
    const may = (i: number) => (i >= 0 ? texto(f[i])?.replace(/\s+/g, ' ').toUpperCase() ?? null : null);
    porRef.set(codigo, { codigo, articulo: iArt >= 0 ? texto(f[iArt]) : null, centro_costos: area, familia: may(iFam), subfamilia: may(iSub) });
  }
  return { filas: [...porRef.values()], sinArea };
}

export interface FilaBase {
  codigo: string;
  articulo: string | null;
  centro_costos: Area;
  familia: string | null;
  subfamilia: string | null;
}

export async function guardarCentros(filas: FilaBase[]) {
  const { data: u } = await supabase.auth.getUser();
  const yo = u.user?.email?.toLowerCase();
  for (let k = 0; k < filas.length; k += 300) {
    const { error } = await supabase
      .from('cruce_centros_ref')
      .upsert(filas.slice(k, k + 300).map((f) => ({ ...f, actualizado_por: yo, updated_at: new Date().toISOString() })), { onConflict: 'codigo' });
    err(error);
  }
  const { data, error } = await supabase.rpc('cruce_aplicar_centros');
  err(error);
  return Number(data);
}

export async function contarCentros(): Promise<Record<string, number>> {
  const { data, error } = await supabase.from('cruce_centros_ref').select('centro_costos').range(0, 9999);
  err(error);
  const r: Record<string, number> = {};
  for (const x of data ?? []) r[x.centro_costos] = (r[x.centro_costos] ?? 0) + 1;
  return r;
}

// ---------- Áreas del usuario ----------

export async function misAreas(): Promise<Area[]> {
  const { data, error } = await supabase.rpc('cruce_mis_areas');
  err(error);
  return (data ?? []) as Area[];
}

export async function areasDeUsuarios(): Promise<Map<string, Area[]>> {
  const { data, error } = await supabase.from('cruce_accesos_areas').select('email, area');
  err(error);
  const m = new Map<string, Area[]>();
  for (const r of data ?? []) m.set(r.email, [...(m.get(r.email) ?? []), r.area as Area]);
  return m;
}

export async function guardarAreas(email: string, areas: Area[]) {
  const e = email.toLowerCase();
  const { error } = await supabase.from('cruce_accesos_areas').delete().eq('email', e);
  err(error);
  if (areas.length) {
    const { error: e2 } = await supabase.from('cruce_accesos_areas').insert(areas.map((area) => ({ email: e, area })));
    err(e2);
  }
}

// ---------- Inventario cíclico ----------

/** Marca de la sede: la marca de la lista cíclica con la que empieza su nombre (ROCOTO, MALANGA…). */
export const marcaDeSede = (sede: string, marcas: string[]) =>
  [...marcas].sort((a, b) => b.length - a.length).find((m) => sinTildes(sede).startsWith(sinTildes(m))) ?? null;

export async function leerCiclicos(): Promise<Map<string, { codigo: string; articulo: string | null }[]>> {
  const { data, error } = await supabase.from('cruce_ciclicos').select('marca, codigo, articulo').order('articulo').range(0, 9999);
  err(error);
  const m = new Map<string, { codigo: string; articulo: string | null }[]>();
  for (const r of data ?? []) m.set(r.marca, [...(m.get(r.marca) ?? []), { codigo: r.codigo, articulo: r.articulo }]);
  return m;
}

/** Reemplaza la lista cíclica de una marca con las referencias del archivo. */
export async function guardarCiclico(marca: string, filas: { codigo: string; articulo: string | null }[]) {
  const m = marca.trim().toUpperCase();
  const unicas = [...new Map(filas.filter((f) => f.codigo).map((f) => [f.codigo.toUpperCase(), { marca: m, codigo: f.codigo.toUpperCase(), articulo: f.articulo }])).values()];
  if (!unicas.length) throw new Error('El archivo no trae referencias.');
  const { error } = await supabase.from('cruce_ciclicos').delete().eq('marca', m);
  err(error);
  for (let k = 0; k < unicas.length; k += 300) {
    const { error: e2 } = await supabase.from('cruce_ciclicos').insert(unicas.slice(k, k + 300));
    err(e2);
  }
  return unicas.length;
}

/** Deja del stock solo los productos del cíclico (por referencia; si no hay, por nombre). */
export function filtrarCiclico(filas: FilaStock[], lista: { codigo: string; articulo: string | null }[]) {
  const refs = new Set(lista.map((l) => l.codigo.toUpperCase()));
  const nombres = new Set(lista.map((l) => (l.articulo ?? '').toUpperCase()).filter(Boolean));
  return filas.filter((f) => (f.codigo && refs.has(f.codigo.toUpperCase())) || nombres.has(f.articulo.toUpperCase()));
}

// ---------- Calculadora de licores ----------

export const ML_POR_ONZA = 29.5735;
/** Constantes del negocio para la calculadora (01/12/2026). */
export const G_POR_ONZA = 31.25;
export const ML_POR_COPA = 150;
export const G_POR_ML_CERVEZA = 1.01;
export const esCerveza = (articulo: string) => /CERVEZA|BARRIL|HEINIKEN|HEINEKEN/i.test(articulo);

/** Unidad del artículo para la calculadora. */
export const unidadCalc = (subarticulo: string | null): 'ONZA' | 'ML' | 'GRAMOS' | 'UNIDADES' | 'COPA' | 'OTRA' => {
  const u = (subarticulo ?? '').toUpperCase();
  if (u.includes('ONZ')) return 'ONZA';
  if (u.includes('COPA')) return 'COPA';
  if (/\bML\b|MILI/.test(u)) return 'ML';
  if (u.includes('GRAM')) return 'GRAMOS';
  if (u.includes('UNID')) return 'UNIDADES';
  return 'OTRA';
};

/** Mililitros de la botella: el dato guardado o, si falta, el que dice el nombre. */
export const contenidoBotella = (peso: Pick<PesoLicor, 'contenido_ml'>, articulo: string) => peso.contenido_ml ?? tamanoMl(articulo);

/**
 * Cantidad que queda en una botella abierta según su peso (fórmula del negocio):
 *   licor (g) = peso de la botella destapada − peso de la botella vacía
 *   onzas = g ÷ 31,25 · copas = g ÷ 150 (1 g de vino = 1 ml) · gramos = g
 *   ml = g (cerveza/barril: g ÷ 1,01) · botellas = ml ÷ contenido
 */
export function calcularBotella(peso: PesoLicor, pesoActual: number, unidad: ReturnType<typeof unidadCalc>, articulo = peso.articulo) {
  const neto = Math.max(0, pesoActual - peso.peso_vacio_g);
  const ml = esCerveza(articulo) ? neto / G_POR_ML_CERVEZA : neto;
  const contenido = contenidoBotella(peso, articulo);
  const valor =
    unidad === 'ONZA' ? neto / G_POR_ONZA : unidad === 'COPA' ? neto / ML_POR_COPA : unidad === 'GRAMOS' ? neto : unidad === 'UNIDADES' ? (contenido ? ml / contenido : NaN) : ml;
  return { neto, ml, valor: Math.round(valor * 100) / 100 };
}

/** Cantidad de una botella llena (cerrada) en la unidad del artículo; NaN si no se sabe el contenido. */
export const botellaLlena = (peso: PesoLicor, unidad: ReturnType<typeof unidadCalc>, articulo = peso.articulo) => {
  if (unidad === 'UNIDADES') return 1;
  const c = contenidoBotella(peso, articulo);
  if (!c) return NaN;
  const g = esCerveza(articulo) ? c * G_POR_ML_CERVEZA : c; // gramos de licor de la botella llena
  const v = unidad === 'ONZA' ? g / G_POR_ONZA : unidad === 'COPA' ? c / ML_POR_COPA : unidad === 'GRAMOS' ? g : c;
  return Math.round(v * 100) / 100;
};
