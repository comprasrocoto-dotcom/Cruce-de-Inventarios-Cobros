/**
 * Módulo de Bajas: las bajas se registran aquí (base propia en Supabase, con
 * las sedes del Cruce y motivos administrables) y se devuelven valorizadas y
 * clasificadas en Insumo / Venta según el listado de insumos.
 * El historial de la app de Bajas anterior se puede importar una vez.
 */
import * as XLSX from 'xlsx';
import { supabase } from './supabase';
import { borrarFotos, subirFoto } from './fotos';


export type TipoBaja = 'INSUMO' | 'VENTA' | 'SIN_CLASIFICAR';
export type FuenteCosto = 'INVENTARIO' | 'CATALOGO' | 'COSTO_DUDOSO' | 'SIN_COSTO';

export interface Baja {
  id: number;
  reporte_id: string;
  origen: string;
  creado_por: string;
  fecha: string | null;
  sede: string;
  encargado: string;
  producto: string;
  codigo: string;
  unidad: string;
  cantidad: number;
  motivo: string;
  notas: string;
  numero_baja: string;
  tipo: TipoBaja;
  familia: string;
  costo_unitario: number | null;
  fuente_costo: FuenteCosto;
  precio_venta: number | null;
  /** 'CANTIDAD' = cantidad en unidades sospechosamente alta (no suma al valor). */
  alerta: string;
  /** cantidad × costo (null si no hay costo confiable o la cantidad es dudosa). */
  valor: number | null;
}

export interface InfoBajas {
  ultima: string | null;
  por: string | null;
  filas: number | null;
  insumos: number;
  catalogo: number;
  total: number;
  importadas: number;
}

const num = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));

export async function leerBajas(): Promise<Baja[]> {
  const { data, error } = await supabase.rpc('cruce_bajas_lista');
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => {
    const cantidad = Number(r.cantidad) || 0;
    const costo = num(r.costo_unitario);
    return {
      id: Number(r.id),
      reporte_id: String(r.reporte_id ?? ''),
      origen: String(r.origen ?? ''),
      creado_por: String(r.creado_por ?? ''),
      fecha: (r.fecha as string) ?? null,
      sede: String(r.sede ?? ''),
      encargado: String(r.encargado ?? ''),
      producto: String(r.producto ?? ''),
      codigo: String(r.codigo ?? ''),
      unidad: String(r.unidad ?? ''),
      cantidad,
      motivo: String(r.motivo ?? '') || 'SIN MOTIVO',
      notas: String(r.notas ?? ''),
      numero_baja: String(r.numero_baja ?? ''),
      tipo: (r.tipo as TipoBaja) ?? 'SIN_CLASIFICAR',
      familia: String(r.familia ?? ''),
      costo_unitario: costo,
      fuente_costo: (r.fuente_costo as FuenteCosto) ?? 'SIN_COSTO',
      precio_venta: num(r.precio_venta),
      alerta: String(r.alerta ?? ''),
      valor: costo === null || r.alerta === 'CANTIDAD' ? null : cantidad * costo,
    };
  });
}

export async function infoBajas(): Promise<InfoBajas | null> {
  const { data, error } = await supabase.rpc('cruce_bajas_info');
  if (error) throw new Error(error.message);
  return (data as InfoBajas) ?? null;
}

// ---------------------------------------------------------------- CSV

/** Parser CSV con comillas (RFC 4180). Detecta ";" o "," por la primera línea. */
export function parsearCsv(texto: string, sep?: string): string[][] {
  const t = texto.replace(/^﻿/, '');
  const s = sep ?? ((t.split('\n')[0].match(/;/g)?.length ?? 0) > (t.split('\n')[0].match(/,/g)?.length ?? 0) ? ';' : ',');
  const filas: string[][] = [];
  let fila: string[] = [];
  let campo = '';
  let q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) {
      if (c === '"') {
        if (t[i + 1] === '"') {
          campo += '"';
          i++;
        } else q = false;
      } else campo += c;
    } else if (c === '"' && campo === '') q = true; // comilla solo abre al inicio del campo
    else if (c === s) {
      fila.push(campo);
      campo = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      fila.push(campo);
      filas.push(fila);
      fila = [];
      campo = '';
    } else campo += c;
  }
  if (campo !== '' || fila.length) {
    fila.push(campo);
    filas.push(fila);
  }
  return filas.filter((f) => f.some((x) => x.trim() !== ''));
}

/** Número en formato colombiano o estándar: "12.417,33" · "62.000" · "0,5" · "3.5". */
export function numeroCO(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let s = String(v ?? '').replace(/[$\s]/g, '').trim();
  if (!s) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const sinTildes = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

// ------------------------------------------------------ registrar

export interface ProductoBaja {
  codigo: string;
  nombre: string;
  unidad: string;
  familia: string;
  costo: number | null;
}
export interface MotivoBaja {
  nombre: string;
  activo: boolean;
  usos: number;
}
export interface LineaBaja {
  producto: string;
  codigo: string;
  unidad: string;
  cantidad: number;
  motivo: string;
  notas: string;
}

const lanzar = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};

/** Sedes del Cruce donde el usuario puede registrar bajas. */
export async function sedesParaBajas(): Promise<string[]> {
  const { data, error } = await supabase.rpc('cruce_bajas_mis_sedes');
  lanzar(error);
  return ((data ?? []) as { sede: string }[]).map((x) => x.sede);
}

export async function leerMotivos(): Promise<MotivoBaja[]> {
  const { data, error } = await supabase.rpc('cruce_bajas_motivos_lista');
  lanzar(error);
  return ((data ?? []) as MotivoBaja[]).map((m) => ({ ...m, usos: Number(m.usos) || 0 }));
}

/** Crea un motivo, lo activa/desactiva o lo renombra (si viene `anterior`). */
export async function guardarMotivo(nombre: string, activo = true, anterior?: string) {
  const { error } = await supabase.rpc('cruce_bajas_motivo_guardar', { p_nombre: nombre, p_activo: activo, p_anterior: anterior ?? null });
  lanzar(error);
}

export async function buscarProductosBaja(q: string, sede: string, tipo: 'INSUMO' | 'VENTA'): Promise<ProductoBaja[]> {
  const { data, error } = await supabase.rpc('cruce_bajas_productos', { p_q: q, p_sede: sede || null, p_tipo: tipo });
  lanzar(error);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    codigo: String(r.codigo ?? ''),
    nombre: String(r.nombre ?? ''),
    unidad: String(r.unidad ?? ''),
    familia: String(r.familia ?? ''),
    costo: num(r.costo),
  }));
}

/** Guarda un reporte (varios productos) y devuelve su número de reporte. */
export async function registrarBajas(sede: string, fecha: string, encargado: string, lineas: LineaBaja[], tipo: 'INSUMO' | 'VENTA'): Promise<string> {
  const { data, error } = await supabase.rpc('cruce_bajas_registrar', { p_sede: sede, p_fecha: fecha, p_encargado: encargado, p_items: lineas, p_tipo: tipo });
  lanzar(error);
  return String(data);
}

export async function borrarBaja(id: number) {
  const { error } = await supabase.rpc('cruce_bajas_borrar', { p_id: id });
  lanzar(error);
}

/** N° de baja (documento de HioPOS) para todo un reporte. */
/** El mismo N° de baja para varios registros a la vez (texto vacío lo quita). Devuelve cuántos cambió. */
export async function ponerNumeroBajaLote(ids: number[], numero: string): Promise<number> {
  const { data, error } = await supabase.rpc('cruce_bajas_numero_lote', { p_ids: ids, p_numero: numero });
  lanzar(error);
  return Number(data ?? 0);
}

export async function ponerNumeroBaja(reporte: string, numero: string) {
  const { error } = await supabase.rpc('cruce_bajas_numero', { p_reporte: reporte, p_numero: numero });
  lanzar(error);
}

// ------------------------------------------------- CSV para el POS

/**
 * Archivo para descargar las bajas en HioPOS: una fila por baja, sin
 * encabezado, «código;cantidad» (igual que la app de Bajas anterior).
 *  - Insumo → código de barras de HioPOS (si no tiene uno distinto, su referencia).
 *  - Producto de venta → referencia.
 * Las bajas con cantidad dudosa se dejan por fuera.
 */
export async function descargarCsvPosBajas(bajas: Baja[], nombreArchivo: string): Promise<{ filas: number; omitidas: number }> {
  const validas = bajas.filter((b) => b.codigo && b.cantidad > 0 && b.alerta !== 'CANTIDAD');
  const insumos = [...new Set(validas.filter((b) => b.tipo !== 'VENTA').map((b) => b.codigo.toUpperCase()))];
  const barras = new Map<string, string>();
  for (let k = 0; k < insumos.length; k += 300) {
    const { data, error } = await supabase.from('cruce_pos_barras').select('codigo, barras').in('codigo', insumos.slice(k, k + 300));
    if (error) throw new Error(error.message);
    for (const b of (data ?? []) as { codigo: string; barras: string }[]) barras.set(b.codigo, b.barras);
  }
  const n = (x: number) => String(Math.round(x * 1000) / 1000);
  const lineas = validas.map((b) => {
    const cod = b.codigo.toUpperCase();
    return `${b.tipo === 'VENTA' ? cod : barras.get(cod) || cod};${n(b.cantidad)}`;
  });
  if (!lineas.length) throw new Error('No hay bajas para descargar con estos filtros.');
  const url = URL.createObjectURL(new Blob([lineas.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${nombreArchivo.replace(/[\\/:*?"<>|]+/g, ' ').trim()}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return { filas: lineas.length, omitidas: bajas.length - validas.length };
}

// ------------------------------------- importar la app de Bajas anterior

/**
 * Importa el historial de la app de Bajas anterior (solo agrega lo que no
 * esté). Lo hace el servidor (función cruce-bajas-sync) leyendo el Apps Script
 * de esa app, porque la hoja de Google no es pública.
 */
export async function importarAppBajas(): Promise<number> {
  const { data, error } = await supabase.functions.invoke('cruce-bajas-sync', { body: {} });
  if (error) {
    let msg = error.message;
    try {
      const cuerpo = await (error as { context?: Response }).context?.json();
      if (cuerpo?.error) msg = cuerpo.error;
    } catch {
      /* sin detalle */
    }
    throw new Error(msg);
  }
  if ((data as { error?: string })?.error) throw new Error((data as { error: string }).error);
  return Number((data as { filas?: number })?.filas) || 0;
}

// ---------------------------------------------------- subir listados

/** Corrige texto con tildes dañadas por doble codificación ("CÃ³d. Barras" → "Cód. Barras"). */
export function arreglarTexto(s: string): string {
  if (!/[ÃÂ]/.test(s)) return s;
  try {
    const bytes = Uint8Array.from([...s].map((c) => c.charCodeAt(0)));
    if ([...s].some((c) => c.charCodeAt(0) > 255)) return s;
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return s;
  }
}

/** Lee un Excel o CSV y devuelve las filas de cada hoja como texto. */
export async function leerArchivoTabla(archivo: File): Promise<string[][][]> {
  if (/\.(csv|txt)$/i.test(archivo.name)) return [parsearCsv(await archivo.text()).map((f) => f.map(arreglarTexto))];
  const wb = XLSX.read(await archivo.arrayBuffer(), { type: 'array' });
  return wb.SheetNames.map((nombre) =>
    XLSX.utils
      .sheet_to_json<unknown[]>(wb.Sheets[nombre], { header: 1, raw: false, defval: '' })
      .map((f) => (f as unknown[]).map((x) => arreglarTexto(String(x ?? ''))))
  );
}

/** Busca la fila de encabezados (la primera con una columna de código). */
function encabezados(filas: string[][], patron: RegExp) {
  const i = filas.findIndex((f) => f.some((x) => patron.test(sinTildes(x))));
  return i;
}

/**
 * Listado de insumos: en cada hoja busca la columna de código (Referencia,
 * Cód. Barras o Código) y la de artículo. Si el archivo trae varias hojas, las une.
 */
export function extraerInsumos(hojas: string[][][]): { codigo: string; articulo: string; unidad: string }[] {
  const patronCodigo = /^(referencia|cod\.? ?barras|codigo|cod\.?)$/;
  const vistos = new Set<string>();
  const out: { codigo: string; articulo: string; unidad: string }[] = [];
  for (const filas of hojas) {
    const h = encabezados(filas, patronCodigo);
    if (h < 0) continue;
    const enc = filas[h].map(sinTildes);
    // Preferimos "Referencia"; si no, "Cód. Barras"; si no, "Código".
    const ic = ['referencia', 'cod. barras', 'cod barras', 'codigo', 'cod.', 'cod'].map((n) => enc.indexOf(n)).find((i) => i >= 0)!;
    const ia = enc.findIndex((x) => /^(articulo|nombre|producto|descripcion)$/.test(x));
    const iu = enc.findIndex((x) => /^(subarticulo|unidad|unidad medida|unidad de medida)$/.test(x));
    for (const f of filas.slice(h + 1)) {
      const codigo = (f[ic] ?? '').trim().toUpperCase();
      if (!codigo || vistos.has(codigo)) continue;
      vistos.add(codigo);
      out.push({ codigo, articulo: ia >= 0 ? (f[ia] ?? '').trim() : '', unidad: iu >= 0 ? (f[iu] ?? '').trim().toUpperCase() : '' });
    }
  }
  if (!out.length) throw new Error('No encontré la columna de código (Referencia, Cód. Barras o Código).');
  return out;
}

export async function guardarInsumos(lista: { codigo: string; articulo: string; unidad?: string }[], reemplazar: boolean): Promise<number> {
  const { data, error } = await supabase.rpc('cruce_bajas_insumos_cargar', { p_filas: lista, p_reemplazar: reemplazar });
  if (error) throw new Error(error.message);
  return Number(data) || 0;
}

/** Catálogo de artículos exportado de HioPOS (Referencia; Nombre; Precio; Coste; Familia...). */
export function extraerCatalogo(hojas: string[][][]) {
  const filas = hojas.find((f) => encabezados(f, /^referencia$/) >= 0) ?? [];
  const h = encabezados(filas, /^referencia$/);
  if (h < 0) throw new Error('No encontré la columna "Referencia" del catálogo de HioPOS.');
  const enc = filas[h].map(sinTildes);
  const i = (n: string) => enc.indexOf(n);
  const [ic, inom, ifam, igr, ipre, icos, iuni] = [i('referencia'), i('nombre'), i('familia'), i('grupo almacen'), i('precio'), i('coste'), i('subarticulo')];
  if (icos < 0) throw new Error('El archivo no trae la columna "Coste".');
  const mapa = new Map<string, { codigo: string; nombre: string; familia: string; grupo: string; precio: number | null; coste: number | null; unidad: string }>();
  for (const f of filas.slice(h + 1)) {
    const codigo = (f[ic] ?? '').trim().toUpperCase();
    if (!codigo) continue;
    const d = {
      codigo,
      nombre: inom >= 0 ? (f[inom] ?? '').trim() : '',
      familia: ifam >= 0 ? (f[ifam] ?? '').trim() : '',
      grupo: igr >= 0 ? (f[igr] ?? '').trim() : '',
      precio: ipre >= 0 ? numeroCO(f[ipre]) : null,
      coste: numeroCO(f[icos]),
      unidad: iuni >= 0 ? (f[iuni] ?? '').trim().toUpperCase() : '',
    };
    const prev = mapa.get(codigo);
    // Si el código viene en dos archivos, queda el que tiene precio de venta.
    if (!prev || (!(prev.precio ?? 0) && (d.precio ?? 0) > 0)) mapa.set(codigo, d);
  }
  return [...mapa.values()];
}

export async function guardarCatalogo(lista: ReturnType<typeof extraerCatalogo>): Promise<number> {
  let n = 0;
  for (let i = 0; i < lista.length; i += 800) {
    const { data, error } = await supabase.rpc('cruce_bajas_catalogo_cargar', { p_filas: lista.slice(i, i + 800) });
    if (error) throw new Error(error.message);
    n += Number(data) || 0;
  }
  return n;
}

// ------------------------------------------------- fotos de soporte

/** Foto (o PDF) de soporte de un reporte de baja (almacenamiento privado, carpeta bajas/<reporte>/). */
export interface SoporteBaja {
  id: number;
  reporte_id: string;
  ruta: string;
  nombre: string;
  subido_por: string;
  subido_en: string;
}

/** Todos los soportes que el usuario puede ver, agrupados por reporte. */
export async function leerSoportes(): Promise<Map<string, SoporteBaja[]>> {
  const { data, error } = await supabase.rpc('cruce_bajas_soportes_lista');
  lanzar(error);
  const m = new Map<string, SoporteBaja[]>();
  for (const r of (data ?? []) as Record<string, unknown>[]) {
    const s: SoporteBaja = {
      id: Number(r.id),
      reporte_id: String(r.reporte_id),
      ruta: String(r.ruta),
      nombre: String(r.nombre ?? ''),
      subido_por: String(r.subido_por ?? ''),
      subido_en: String(r.subido_en ?? ''),
    };
    m.set(s.reporte_id, [...(m.get(s.reporte_id) ?? []), s]);
  }
  return m;
}

/** Sube varias fotos al reporte. Devuelve cuántas subieron. */
export async function subirSoportes(reporte: string, archivos: File[]): Promise<number> {
  let n = 0;
  for (const a of archivos) {
    const ruta = await subirFoto(`bajas/${reporte}`, a);
    const { error } = await supabase.rpc('cruce_bajas_soporte_agregar', { p_reporte: reporte, p_ruta: ruta, p_nombre: a.name });
    if (error) {
      await borrarFotos([ruta]);
      throw new Error(error.message);
    }
    n++;
  }
  return n;
}

export { enlaceFoto as enlaceSoporte } from './fotos';

export async function borrarSoporte(id: number) {
  const { data, error } = await supabase.rpc('cruce_bajas_soporte_borrar', { p_id: id });
  lanzar(error);
  if (data) await borrarFotos([String(data)]);
}
