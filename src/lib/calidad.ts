/**
 * Avisos de calidad: un producto que llegó o salió con problema de calidad
 * (ítem, unidad, lote, fecha, motivo y foto). Cada sede ve y registra los suyos;
 * el administrador los cierra con una nota cuando se resuelven.
 */
import { supabase } from './supabase';
import { borrarFotos, subirFoto } from './fotos';
import type { FotoSoporte } from '../components/FotosSoporte';

export interface AvisoCalidad {
  id: number;
  sede: string;
  fecha: string;
  codigo: string;
  item: string;
  unidad: string;
  lote: string;
  cantidad: number | null;
  motivo: string;
  proveedor: string;
  notas: string;
  estado: 'ABIERTO' | 'CERRADO';
  cierre_nota: string;
  cerrado_por: string;
  cerrado_en: string | null;
  creado_por: string;
  creado_en: string;
  /** Fotos de evidencia del aviso. */
  fotos: FotoSoporte[];
  /** Anexos de la respuesta del proveedor (PDF o fotos). */
  anexos: FotoSoporte[];
  respuesta: string;
  respuesta_fecha: string | null;
  respuesta_por: string;
}

export interface NuevoAviso {
  sede: string;
  fecha: string;
  codigo: string;
  item: string;
  unidad: string;
  lote: string;
  cantidad: number | null;
  motivo: string;
  proveedor: string;
  notas: string;
}

const lanzar = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};

export async function leerAvisos(): Promise<AvisoCalidad[]> {
  const { data, error } = await supabase.rpc('cruce_calidad_lista');
  lanzar(error);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => {
    const archivos = ((r.fotos as Record<string, unknown>[]) ?? []).map((f) => ({
      id: Number(f.id),
      ruta: String(f.ruta),
      nombre: String(f.nombre ?? ''),
      subido_por: String(f.subido_por ?? ''),
      subido_en: String(f.subido_en ?? ''),
      tipo: String(f.tipo ?? 'EVIDENCIA'),
    }));
    return {
    id: Number(r.id),
    sede: String(r.sede ?? ''),
    fecha: String(r.fecha ?? ''),
    codigo: String(r.codigo ?? ''),
    item: String(r.item ?? ''),
    unidad: String(r.unidad ?? ''),
    lote: String(r.lote ?? ''),
    cantidad: r.cantidad === null || r.cantidad === undefined ? null : Number(r.cantidad),
    motivo: String(r.motivo ?? ''),
    proveedor: String(r.proveedor ?? ''),
    notas: String(r.notas ?? ''),
    estado: r.estado === 'CERRADO' ? 'CERRADO' : 'ABIERTO',
    cierre_nota: String(r.cierre_nota ?? ''),
    cerrado_por: String(r.cerrado_por ?? ''),
    cerrado_en: (r.cerrado_en as string) ?? null,
    creado_por: String(r.creado_por ?? ''),
    creado_en: String(r.creado_en ?? ''),
    fotos: archivos.filter((f) => f.tipo !== 'RESPUESTA'),
    anexos: archivos.filter((f) => f.tipo === 'RESPUESTA'),
    respuesta: String(r.respuesta ?? ''),
    respuesta_fecha: (r.respuesta_fecha as string) ?? null,
    respuesta_por: String(r.respuesta_por ?? ''),
    };
  });
}

/** Guarda el texto y la fecha de la respuesta del proveedor. */
export async function guardarRespuestaAviso(id: number, texto: string, fecha: string | null) {
  const { error } = await supabase.rpc('cruce_calidad_respuesta', { p_id: id, p_texto: texto, p_fecha: fecha || null });
  lanzar(error);
}

export async function sedesParaCalidad(): Promise<string[]> {
  const { data, error } = await supabase.rpc('cruce_calidad_mis_sedes');
  lanzar(error);
  return ((data ?? []) as { sede: string }[]).map((r) => r.sede);
}

export async function buscarItemsCalidad(q: string, sede: string): Promise<{ codigo: string; nombre: string; unidad: string }[]> {
  const { data, error } = await supabase.rpc('cruce_calidad_productos', { p_q: q, p_sede: sede || null });
  lanzar(error);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({ codigo: String(r.codigo ?? ''), nombre: String(r.nombre ?? ''), unidad: String(r.unidad ?? '') }));
}

export interface MotivoCalidad {
  nombre: string;
  activo: boolean;
  usos: number;
}

/** Todos los motivos de Avisos de calidad (propios, no los de Bajas). */
export async function leerMotivosCalidad(): Promise<MotivoCalidad[]> {
  const { data, error } = await supabase.rpc('cruce_calidad_motivos_lista');
  lanzar(error);
  return ((data ?? []) as Record<string, unknown>[]).map((m) => ({ nombre: String(m.nombre), activo: m.activo === true, usos: Number(m.usos ?? 0) }));
}

/** Motivos activos, para elegir al registrar. */
export async function motivosCalidad(): Promise<string[]> {
  return (await leerMotivosCalidad()).filter((m) => m.activo).map((m) => m.nombre);
}

/** Crea, renombra (anterior) o activa/desactiva un motivo. */
export async function guardarMotivoCalidad(nombre: string, activo: boolean, anterior?: string) {
  const { error } = await supabase.rpc('cruce_calidad_motivo_guardar', { p_nombre: nombre, p_activo: activo, p_anterior: anterior ?? null });
  lanzar(error);
}

/** Guarda el aviso y devuelve su número. */
export async function registrarAviso(a: NuevoAviso): Promise<number> {
  const { data, error } = await supabase.rpc('cruce_calidad_registrar', {
    p_sede: a.sede,
    p_fecha: a.fecha,
    p_codigo: a.codigo,
    p_item: a.item,
    p_unidad: a.unidad,
    p_lote: a.lote,
    p_cantidad: a.cantidad,
    p_motivo: a.motivo,
    p_proveedor: a.proveedor,
    p_notas: a.notas,
  });
  lanzar(error);
  return Number(data);
}

/** Sube fotos de evidencia o anexos de la respuesta del proveedor (tipo RESPUESTA). */
export async function subirFotosAviso(aviso: number, archivos: File[], tipo: 'EVIDENCIA' | 'RESPUESTA' = 'EVIDENCIA'): Promise<number> {
  let n = 0;
  for (const a of archivos) {
    const ruta = await subirFoto(`calidad/${aviso}`, a);
    const { error } = await supabase.rpc('cruce_calidad_foto_agregar', { p_aviso: aviso, p_ruta: ruta, p_nombre: a.name, p_tipo: tipo });
    if (error) {
      await borrarFotos([ruta]);
      throw new Error(error.message);
    }
    n++;
  }
  return n;
}

export async function borrarFotoAviso(id: number) {
  const { data, error } = await supabase.rpc('cruce_calidad_foto_borrar', { p_id: id });
  lanzar(error);
  if (data) await borrarFotos([String(data)]);
}

export async function cambiarEstadoAviso(id: number, estado: 'ABIERTO' | 'CERRADO', nota = '') {
  const { error } = await supabase.rpc('cruce_calidad_estado', { p_id: id, p_estado: estado, p_nota: nota });
  lanzar(error);
}

/** Borra el aviso con sus fotos (los archivos primero: después ya no se podría). */
export async function borrarAviso(aviso: AvisoCalidad) {
  await borrarFotos([...aviso.fotos, ...aviso.anexos].map((f) => f.ruta));
  const { error } = await supabase.rpc('cruce_calidad_borrar', { p_id: aviso.id });
  lanzar(error);
}

// ------------------------------------------------- proveedores

export interface Proveedor {
  id: number;
  razon_social: string;
  nombre_comercial: string;
  nit: string;
  telefono: string;
  telefono2: string;
  correo: string;
  asesor: string;
  marcas: string;
  articulos: number;
}

export async function leerProveedores(): Promise<Proveedor[]> {
  const { data, error } = await supabase.rpc('cruce_proveedores_lista');
  lanzar(error);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    id: Number(r.id),
    razon_social: String(r.razon_social ?? ''),
    nombre_comercial: String(r.nombre_comercial ?? ''),
    nit: String(r.nit ?? ''),
    telefono: String(r.telefono ?? ''),
    telefono2: String(r.telefono2 ?? ''),
    correo: String(r.correo ?? ''),
    asesor: String(r.asesor ?? ''),
    marcas: String(r.marcas ?? ''),
    articulos: Number(r.articulos ?? 0),
  }));
}

/** Nombre con el que se guarda el proveedor en el aviso. */
export const nombreProveedor = (p: Proveedor) =>
  p.nombre_comercial && p.nombre_comercial.toUpperCase() !== p.razon_social.toUpperCase() ? `${p.nombre_comercial} — ${p.razon_social}` : p.razon_social;

/** Sin tildes y en minúscula, para buscar. */
export const normalizar = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export const textoBusquedaProveedor = (p: Proveedor) =>
  normalizar([p.razon_social, p.nombre_comercial, p.nit, p.asesor, p.marcas, p.telefono, p.correo].join(' '));

/** Reemplaza el listado con las filas del Excel de proveedores. Devuelve cuántos quedaron. */
export async function cargarProveedores(filas: Omit<Proveedor, 'id'>[]): Promise<number> {
  const { data, error } = await supabase.rpc('cruce_proveedores_cargar', { p_filas: filas });
  lanzar(error);
  return Number(data);
}
