/**
 * Módulo de Bajas: lee los reportes de la app de Bajas (Google Sheet, hoja
 * "Reportes"), los guarda en Supabase y los devuelve valorizados y
 * clasificados en Insumo / Venta según el listado de insumos que sube el
 * administrador.
 */
import * as XLSX from 'xlsx';
import { supabase } from './supabase';

/** Hoja de la app de Bajas (la misma que usa github.com/comprasrocoto-dotcom/Bajas). */
const SHEET_ID = '1EFtVAYEgpmsYkL4CgpAubo-LqjRvBAKBGmr3g-tekDA';
const urlHoja = (hoja: string) =>
  `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(hoja)}`;

export type TipoBaja = 'INSUMO' | 'VENTA' | 'SIN_CLASIFICAR';
export type FuenteCosto = 'INVENTARIO' | 'CATALOGO' | 'COSTO_DUDOSO' | 'SIN_COSTO';

export interface Baja {
  fila: number;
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
}

const num = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));

export async function leerBajas(): Promise<Baja[]> {
  const { data, error } = await supabase.rpc('cruce_bajas_lista');
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => {
    const cantidad = Number(r.cantidad) || 0;
    const costo = num(r.costo_unitario);
    return {
      fila: Number(r.fila),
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
    } else if (c === '"') q = true;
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

// ------------------------------------------------- sincronizar la hoja

/** Trae la hoja "Reportes" de la app de Bajas y la guarda completa en Supabase. */
export async function sincronizarBajas(): Promise<number> {
  const r = await fetch(urlHoja('Reportes'), { cache: 'no-store' });
  if (!r.ok) throw new Error(`No se pudo leer la hoja de Bajas (${r.status}).`);
  const filas = parsearCsv(await r.text(), ',');
  if (filas.length < 2) throw new Error('La hoja de Bajas llegó vacía.');
  const enc = filas[0].map(sinTildes);
  const col = (...nombres: string[]) => enc.findIndex((h) => nombres.some((n) => h === n || h.startsWith(n)));
  const c = {
    fecha: col('fecha reporte'),
    sede: col('restaurante', 'sede'),
    encargado: col('encargado'),
    producto: col('producto'),
    codigo: col('codigo'),
    unidad: col('unidad'),
    cantidad: col('cantidad'),
    vencimiento: col('vencimiento'),
    motivo: col('motivo'),
    notas: col('notas'),
    registro: col('fecha registro'),
    nb: col('numero de bajas', 'numero de baja'),
    reporte: col('reporteid'),
  };
  if (c.producto < 0 || c.cantidad < 0 || c.sede < 0) throw new Error('La hoja de Bajas cambió de formato (faltan columnas).');
  const v = (f: string[], i: number) => (i >= 0 ? (f[i] ?? '').trim() : '');
  const datos = filas
    .slice(1)
    .map((f, i) => ({
      fila: i + 2,
      fecha: v(f, c.fecha),
      sede: v(f, c.sede),
      encargado: v(f, c.encargado),
      producto: v(f, c.producto),
      codigo: v(f, c.codigo),
      unidad: v(f, c.unidad),
      cantidad: numeroCO(v(f, c.cantidad)) ?? 0,
      vencimiento: v(f, c.vencimiento),
      motivo: v(f, c.motivo),
      notas: v(f, c.notas),
      fecha_registro: v(f, c.registro),
      numero_baja: v(f, c.nb),
      // ReporteID va en la columna O, que no tiene encabezado.
      reporte_id: c.reporte >= 0 ? v(f, c.reporte) : (f[14] ?? '').trim(),
    }))
    .filter((d) => d.producto || d.codigo);
  const { data, error } = await supabase.rpc('cruce_bajas_cargar', { p_filas: datos });
  if (error) throw new Error(error.message);
  return Number(data) || 0;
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
export function extraerInsumos(hojas: string[][][]): { codigo: string; articulo: string }[] {
  const patronCodigo = /^(referencia|cod\.? ?barras|codigo|cod\.?)$/;
  const vistos = new Set<string>();
  const out: { codigo: string; articulo: string }[] = [];
  for (const filas of hojas) {
    const h = encabezados(filas, patronCodigo);
    if (h < 0) continue;
    const enc = filas[h].map(sinTildes);
    // Preferimos "Referencia"; si no, "Cód. Barras"; si no, "Código".
    const ic = ['referencia', 'cod. barras', 'cod barras', 'codigo', 'cod.', 'cod'].map((n) => enc.indexOf(n)).find((i) => i >= 0)!;
    const ia = enc.findIndex((x) => /^(articulo|nombre|producto|descripcion)$/.test(x));
    for (const f of filas.slice(h + 1)) {
      const codigo = (f[ic] ?? '').trim().toUpperCase();
      if (!codigo || vistos.has(codigo)) continue;
      vistos.add(codigo);
      out.push({ codigo, articulo: ia >= 0 ? (f[ia] ?? '').trim() : '' });
    }
  }
  if (!out.length) throw new Error('No encontré la columna de código (Referencia, Cód. Barras o Código).');
  return out;
}

export async function guardarInsumos(lista: { codigo: string; articulo: string }[], reemplazar: boolean): Promise<number> {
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
  const [ic, inom, ifam, igr, ipre, icos] = [i('referencia'), i('nombre'), i('familia'), i('grupo almacen'), i('precio'), i('coste')];
  if (icos < 0) throw new Error('El archivo no trae la columna "Coste".');
  const mapa = new Map<string, { codigo: string; nombre: string; familia: string; grupo: string; precio: number | null; coste: number | null }>();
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
