/**
 * Registro de bajas desde el Cruce (reemplaza a la app de Bajas anterior) y
 * administración de los motivos.
 *  - Sedes: las del Cruce de Inventarios (un usuario de sede solo ve las suyas).
 *  - Productos: inventarios de HioPOS + catálogo de artículos.
 *  - Motivos: los que crea el administrador en Configuración.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ElegirFotos } from '../FotosSoporte';
import { AlertTriangle, Check, Loader2, Pencil, Plus, Save, Search, Trash2, X } from 'lucide-react';
import {
  buscarProductosBaja,
  guardarMotivo,
  leerMotivos,
  registrarBajas,
  subirSoportes,
  sedesParaBajas,
  type LineaBaja,
  type MotivoBaja,
  type ProductoBaja,
} from '../../lib/bajas';

const hoyBogota = () => new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10);
const capitalizar = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();
const esUnidad = (u: string) => ['UNIDADES', 'UNIDAD', 'UND', 'UN'].includes(u.toUpperCase());

/** Guarda pequeñas preferencias del navegador (puede fallar en modo privado). */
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

interface Linea extends Omit<LineaBaja, 'cantidad'> {
  clave: number;
  cantidad: string;
}

const cantidadNum = (s: string) => {
  const n = Number(String(s).replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
};

// ------------------------------------------------------------- registrar

export const VistaRegistrar: React.FC<{ onGuardado: (msg: string) => Promise<void> }> = ({ onGuardado }) => {
  const [sedes, setSedes] = useState<string[] | null>(null);
  const [motivos, setMotivos] = useState<MotivoBaja[]>([]);
  const [sede, setSede] = useState(recordar.leer('bajas.sede'));
  const [fecha, setFecha] = useState(hoyBogota());
  const [encargado, setEncargado] = useState(recordar.leer('bajas.encargado'));
  const [lineas, setLineas] = useState<Linea[]>([]);
  // Tipo del reporte: se elige siempre antes de buscar productos.
  const [tipo, setTipo] = useState<'' | 'INSUMO' | 'VENTA'>('');
  const [buscar, setBuscar] = useState('');
  const [resultados, setResultados] = useState<ProductoBaja[] | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listo, setListo] = useState<{ reporte: string; n: number; sede: string; fotos: number } | null>(null);
  const [fotos, setFotos] = useState<File[]>([]);
  const contador = useRef(1);

  useEffect(() => {
    Promise.all([sedesParaBajas(), leerMotivos()])
      .then(([s, m]) => {
        setSedes(s);
        setMotivos(m.filter((x) => x.activo));
        setSede((actual) => (s.includes(actual) ? actual : s.length === 1 ? s[0] : ''));
      })
      .catch((e) => setError((e as Error).message));
  }, []);

  // Búsqueda de productos (espera a que la persona deje de escribir)
  useEffect(() => {
    const q = buscar.trim();
    if (q.length < 2 || !tipo) {
      setResultados(null);
      return;
    }
    setBuscando(true);
    const t = setTimeout(() => {
      buscarProductosBaja(q, sede, tipo)
        .then((r) => setResultados([...r].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))))
        .catch((e) => setError((e as Error).message))
        .finally(() => setBuscando(false));
    }, 300);
    return () => clearTimeout(t);
  }, [buscar, sede, tipo]);

  const agregar = (p: { nombre: string; codigo: string; unidad: string }) => {
    setLineas((ls) => [...ls, { clave: contador.current++, producto: p.nombre, codigo: p.codigo, unidad: p.unidad, cantidad: '', motivo: '', notas: '' }]);
    setBuscar('');
    setResultados(null);
    setListo(null);
  };
  const cambiar = (clave: number, campo: keyof Linea, valor: string) => setLineas((ls) => ls.map((l) => (l.clave === clave ? { ...l, [campo]: valor } : l)));
  const quitar = (clave: number) => setLineas((ls) => ls.filter((l) => l.clave !== clave));

  const problemas: string[] = [];
  if (!sede) problemas.push('Elige la sede.');
  if (!tipo) problemas.push('Elige si es Insumo o Producto de venta.');
  if (!encargado.trim()) problemas.push('Escribe el nombre del encargado.');
  if (!lineas.length) problemas.push('Agrega al menos un producto.');
  lineas.forEach((l) => {
    const n = cantidadNum(l.cantidad);
    if (!(n > 0)) problemas.push(`${l.producto}: escribe una cantidad mayor que cero.`);
    if (!l.motivo) problemas.push(`${l.producto}: elige el motivo.`);
  });

  const guardar = async () => {
    if (problemas.length || guardando) return;
    setGuardando(true);
    setError(null);
    try {
      const reporte = await registrarBajas(
        sede,
        fecha,
        encargado.trim(),
        lineas.map((l) => ({ producto: l.producto, codigo: l.codigo, unidad: l.unidad, cantidad: cantidadNum(l.cantidad), motivo: l.motivo, notas: l.notas.trim() })),
        tipo as 'INSUMO' | 'VENTA'
      );
      recordar.guardar('bajas.sede', sede);
      recordar.guardar('bajas.encargado', encargado.trim());
      let subidas = 0;
      if (fotos.length) {
        try {
          subidas = await subirSoportes(reporte, fotos);
        } catch (e) {
          setError(`La baja quedó guardada, pero la foto no subió: ${(e as Error).message}. Puedes agregarla en Detalle → 📷.`);
        }
      }
      setFotos([]);
      setListo({ reporte, n: lineas.length, sede, fotos: subidas });
      setLineas([]);
      setTipo(''); // la próxima baja vuelve a pedir el tipo
      await onGuardado(`Baja registrada en ${sede}: ${lineas.length} producto(s).`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setGuardando(false);
    }
  };

  if (!sedes && !error) {
    return (
      <div className="flex items-center gap-2 rounded border border-linea bg-white p-6 text-sm text-text-secondary">
        <Loader2 className="h-4 w-4 animate-spin" /> Cargando sedes y motivos…
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {error && <p className="rounded-sm bg-[#fdecea] px-3 py-2 text-sm text-[#b71c1c]">{error}</p>}
      {listo && (
        <p className="flex flex-wrap items-center gap-2 rounded-sm border border-[#c8e6c9] bg-[#e8f5e9] px-3 py-2 text-sm text-[#1b5e20]">
          <Check className="h-4 w-4" /> Guardado: {listo.n} producto(s) en {listo.sede}. Reporte <span className="font-mono text-[12px]">{listo.reporte.slice(0, 10)}</span>.
          {listo.fotos > 0 && ` ${listo.fotos} foto(s) de soporte.`}
          Puedes registrar otra baja.
        </p>
      )}
      {sedes && !sedes.length && (
        <p className="rounded-sm border border-[#ffe0b2] bg-[#fff8e1] px-3 py-2 text-sm text-[#8d5300]">
          No tienes sedes asignadas para registrar bajas. Pídele al administrador que te asigne una sede en Usuarios.
        </p>
      )}

      <section className="rounded border border-linea bg-white shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
        <div className="border-b border-linea px-4 py-2.5">
          <h3 className="text-[15px] font-medium text-tinta">🗑️ Nueva baja</h3>
        </div>
        <div className="grid gap-3 p-4 sm:grid-cols-3">
          <label className="text-sm">
            <span className="mb-1 block text-[12px] font-medium text-text-secondary">Sede</span>
            <select
              value={sede}
              onChange={(e) => setSede(e.target.value)}
              className="h-10 w-full rounded-sm border border-linea bg-white px-2"
              aria-label="Sede"
            >
              <option value="">Elige la sede…</option>
              {(sedes ?? []).map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-[12px] font-medium text-text-secondary">Fecha de la baja</span>
            <input type="date" value={fecha} max={hoyBogota()} onChange={(e) => setFecha(e.target.value)} className="h-10 w-full rounded-sm border border-linea px-2" />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-[12px] font-medium text-text-secondary">Encargado</span>
            <input
              value={encargado}
              onChange={(e) => setEncargado(e.target.value)}
              placeholder="Nombre de quien reporta"
              className="h-10 w-full rounded-sm border border-linea px-2"
            />
          </label>
        </div>

        {/* Tipo: obligatorio antes de buscar */}
        <div className="border-t border-linea p-4">
          <p className="mb-2 text-[12px] font-medium text-text-secondary">
            ¿Qué vas a dar de baja? <span className="text-[#c62828]">*</span>
          </p>
          <div role="radiogroup" aria-label="Tipo de baja" className="grid gap-2 sm:grid-cols-2">
            {(
              [
                ['INSUMO', '🥕', 'Insumo', 'Materia prima, sub-recetas, abarrotes, licores por onza…', '#00897b', '#e0f2f1'],
                ['VENTA', '🍽️', 'Producto de venta', 'Platos, bebidas y cócteles de la carta.', '#ef6c00', '#fff3e0'],
              ] as const
            ).map(([v, emoji, texto, ayuda, color, fondo]) => {
              const activo = tipo === v;
              const bloqueado = lineas.length > 0 && !activo;
              return (
                <button
                  key={v}
                  role="radio"
                  aria-checked={activo}
                  disabled={bloqueado}
                  onClick={() => {
                    setTipo(v);
                    setResultados(null);
                    setListo(null);
                  }}
                  title={bloqueado ? 'Quita los productos agregados para cambiar el tipo' : undefined}
                  className="flex items-start gap-3 rounded-lg border-2 p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-40"
                  style={{ borderColor: activo ? color : '#e0e0e0', background: activo ? fondo : 'white' }}
                >
                  <span className="text-[26px] leading-none" aria-hidden="true">
                    {emoji}
                  </span>
                  <span>
                    <span className="block text-[15px] font-bold" style={{ color: activo ? color : undefined }}>
                      {texto}
                    </span>
                    <span className="block text-[12px] text-text-secondary">{ayuda}</span>
                  </span>
                  {activo && <Check className="ml-auto h-5 w-5 shrink-0" style={{ color }} />}
                </button>
              );
            })}
          </div>
          {lineas.length > 0 && <p className="mt-1.5 text-[11px] text-text-secondary">Para cambiar el tipo, quita primero los productos agregados.</p>}
        </div>

        {/* Buscar producto */}
        <div className="border-t border-linea p-4">
          <label className="relative block">
            <span className="mb-1 block text-[12px] font-medium text-text-secondary">
              Agregar {tipo === 'VENTA' ? 'producto de venta' : tipo === 'INSUMO' ? 'insumo' : 'producto'}
            </span>
            <span className="flex items-center gap-2 rounded-sm border-2 border-[#c62828]/40 bg-white px-3 focus-within:border-[#c62828]">
              <Search className="h-4 w-4 shrink-0 text-text-secondary" />
              <input
                value={buscar}
                onChange={(e) => setBuscar(e.target.value)}
                disabled={!sede || !tipo}
                placeholder={
                  !sede
                    ? 'Primero elige la sede'
                    : !tipo
                      ? 'Primero elige si es Insumo o Producto de venta'
                      : tipo === 'INSUMO'
                        ? 'Busca el insumo por nombre o código (ej. solomito, PRO015)…'
                        : 'Busca el plato o bebida por nombre o código (ej. ceviche, ARR015)…'
                }
                className="h-10 w-full text-sm outline-none disabled:bg-white"
              />
              {buscando && <Loader2 className="h-4 w-4 animate-spin text-text-secondary" />}
            </span>
          </label>
          {resultados && (
            <ul className="mt-1 max-h-72 overflow-y-auto rounded border border-linea bg-white shadow-lg">
              {resultados.map((p) => (
                <li key={p.codigo}>
                  <button onClick={() => agregar(p)} className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-[#fff5f5]">
                    <span className="min-w-0">
                      <span className="font-medium">{p.nombre}</span>
                      <span className="block text-[11px] text-text-secondary">
                        {p.codigo}
                        {p.familia ? ` · ${p.familia}` : ''}
                      </span>
                    </span>
                    <span className="shrink-0 rounded-full bg-fondo px-2 py-0.5 text-[11px] text-text-secondary">{(p.unidad || 'sin unidad').toLowerCase()}</span>
                  </button>
                </li>
              ))}
              {!resultados.length && (
                <li className="px-3 py-2 text-sm text-text-secondary">
                  No encontré {tipo === 'INSUMO' ? 'insumos' : 'productos de venta'} con «{buscar.trim()}». Revisa que el tipo sea el correcto o pide que lo agreguen al catálogo.
                </li>
              )}
            </ul>
          )}
        </div>

        {/* Productos del reporte */}
        {lineas.length > 0 && (
          <div className="space-y-3 border-t border-linea p-4">
            {lineas.map((l, i) => {
              const n = cantidadNum(l.cantidad);
              const sospechosa = esUnidad(l.unidad) && n >= 100;
              return (
                <div key={l.clave} className="rounded border border-linea bg-[#fcfcfc] p-3">
                  <div className="mb-2 flex items-start justify-between gap-2">
                    <p className="text-sm">
                      <span className="mr-1 text-text-secondary">{i + 1}.</span>
                      <span className="font-medium">{l.producto}</span>
                      <span className="ml-1 text-[11px] text-text-secondary">{l.codigo || 'sin código'}</span>
                    </p>
                    <button onClick={() => quitar(l.clave)} aria-label={`Quitar ${l.producto}`} className="text-text-secondary hover:text-[#d32f2f]">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-[160px_220px_1fr]">
                    <label className="text-sm">
                      <span className="mb-0.5 block text-[11px] text-text-secondary">Cantidad</span>
                      <span className="flex items-center gap-1.5">
                        <input
                          value={l.cantidad}
                          onChange={(e) => cambiar(l.clave, 'cantidad', e.target.value)}
                          inputMode="decimal"
                          placeholder="0"
                          aria-label={`Cantidad de ${l.producto}`}
                          className={`h-9 w-24 rounded-sm border px-2 text-right ${sospechosa ? 'border-[#ef6c00] bg-[#fff3e0]' : 'border-linea'}`}
                        />
                        <span className="text-[12px] text-text-secondary">{(l.unidad || 'unid.').toLowerCase()}</span>
                      </span>
                    </label>
                    <label className="text-sm">
                      <span className="mb-0.5 block text-[11px] text-text-secondary">Motivo</span>
                      <select
                        value={l.motivo}
                        onChange={(e) => cambiar(l.clave, 'motivo', e.target.value)}
                        aria-label={`Motivo de ${l.producto}`}
                        className="h-9 w-full rounded-sm border border-linea bg-white px-2"
                      >
                        <option value="">Elige el motivo…</option>
                        {motivos.map((m) => (
                          <option key={m.nombre} value={m.nombre}>
                            {capitalizar(m.nombre)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-sm">
                      <span className="mb-0.5 block text-[11px] text-text-secondary">Notas (qué pasó)</span>
                      <input
                        value={l.notas}
                        onChange={(e) => cambiar(l.clave, 'notas', e.target.value)}
                        placeholder="Ej.: se cayó al piso, el cliente lo devolvió por…"
                        className="h-9 w-full rounded-sm border border-linea px-2"
                      />
                    </label>
                  </div>
                  {sospechosa && (
                    <p className="mt-1.5 flex items-center gap-1 text-[12px] text-[#a84300]">
                      <AlertTriangle className="h-3.5 w-3.5" /> Este producto se cuenta en <b>unidades</b>. ¿Seguro que son {l.cantidad} unidades y no gramos?
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 border-t border-linea p-4">
          <ElegirFotos archivos={fotos} onCambio={setFotos} disabled={guardando} />
          <button
            onClick={guardar}
            disabled={!!problemas.length || guardando}
            className="flex h-10 items-center gap-2 rounded-sm bg-[#c62828] px-5 text-sm font-bold text-white hover:bg-[#b71c1c] disabled:opacity-50"
          >
            {guardando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Guardar baja{lineas.length > 1 ? ` (${lineas.length} productos)` : ''}
          </button>
          {lineas.length > 0 && problemas.length > 0 && <span className="text-[12px] text-text-secondary">Falta: {problemas[0]}</span>}
        </div>
      </section>
    </div>
  );
};

// ------------------------------------------------------------- motivos

export const GestionMotivos: React.FC<{ onCambio: (msg: string) => Promise<void> }> = ({ onCambio }) => {
  const [motivos, setMotivos] = useState<MotivoBaja[] | null>(null);
  const [nuevo, setNuevo] = useState('');
  const [editando, setEditando] = useState<{ anterior: string; nombre: string } | null>(null);
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cargar = () => leerMotivos().then(setMotivos).catch((e) => setError((e as Error).message));
  useEffect(() => {
    cargar();
  }, []);

  const hacer = async (fn: () => Promise<void>, msg: string) => {
    setTrabajando(true);
    setError(null);
    try {
      await fn();
      await cargar();
      await onCambio(msg);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setTrabajando(false);
    }
  };

  return (
    <section className="rounded border border-linea bg-white shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
      <div className="border-b border-linea px-4 py-2.5">
        <h3 className="text-[15px] font-medium text-tinta">🏷️ Motivos de baja</h3>
      </div>
      <div className="space-y-3 p-4">
        <p className="text-sm text-text-secondary">
          Son las opciones que aparecen al registrar una baja. Un motivo <b>inactivo</b> ya no se puede elegir, pero sus bajas anteriores se
          conservan. Si cambias el nombre, también cambia en las bajas ya registradas.
        </p>
        {error && <p className="rounded-sm bg-[#fdecea] px-3 py-2 text-sm text-[#b71c1c]">{error}</p>}
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (nuevo.trim()) hacer(() => guardarMotivo(nuevo), `Motivo «${nuevo.trim().toUpperCase()}» creado.`).then(() => setNuevo(''));
          }}
        >
          <input
            value={nuevo}
            onChange={(e) => setNuevo(e.target.value)}
            placeholder="Nuevo motivo (ej. PRODUCTO QUEMADO)"
            aria-label="Nuevo motivo"
            className="h-9 min-w-0 flex-1 rounded-sm border border-linea px-2 text-sm uppercase sm:max-w-xs"
          />
          <button type="submit" disabled={!nuevo.trim() || trabajando} className="flex h-9 items-center gap-1.5 rounded-sm bg-[#c62828] px-4 text-sm font-medium text-white disabled:opacity-50">
            <Plus className="h-4 w-4" /> Crear motivo
          </button>
        </form>
        {!motivos ? (
          <p className="flex items-center gap-2 text-sm text-text-secondary">
            <Loader2 className="h-4 w-4 animate-spin" /> Cargando…
          </p>
        ) : (
          <ul className="divide-y divide-linea rounded border border-linea">
            {motivos.map((m) => (
              <li key={m.nombre} className={`flex flex-wrap items-center gap-2 px-3 py-2 text-sm ${m.activo ? '' : 'bg-fondo text-text-secondary'}`}>
                {editando?.anterior === m.nombre ? (
                  <form
                    className="flex flex-1 items-center gap-1"
                    onSubmit={(e) => {
                      e.preventDefault();
                      hacer(() => guardarMotivo(editando.nombre, m.activo, m.nombre), 'Motivo renombrado.').then(() => setEditando(null));
                    }}
                  >
                    <input
                      autoFocus
                      value={editando.nombre}
                      onChange={(e) => setEditando({ ...editando, nombre: e.target.value })}
                      aria-label="Nombre del motivo"
                      className="h-8 min-w-0 flex-1 rounded-sm border border-linea px-2 uppercase"
                    />
                    <button type="submit" disabled={trabajando} className="text-[#2e7d32]" aria-label="Guardar nombre">
                      <Check className="h-4 w-4" />
                    </button>
                    <button type="button" onClick={() => setEditando(null)} className="text-text-secondary" aria-label="Cancelar">
                      <X className="h-4 w-4" />
                    </button>
                  </form>
                ) : (
                  <>
                    <span className="flex-1 font-medium">{capitalizar(m.nombre)}</span>
                    <span className="text-[11px] text-text-secondary">{m.usos} baja(s)</span>
                    <button
                      onClick={() => setEditando({ anterior: m.nombre, nombre: m.nombre })}
                      className="text-text-secondary hover:text-[#1976d2]"
                      aria-label={`Cambiar nombre de ${m.nombre}`}
                      title="Cambiar nombre"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => hacer(() => guardarMotivo(m.nombre, !m.activo), m.activo ? `Motivo «${m.nombre}» desactivado.` : `Motivo «${m.nombre}» activado.`)}
                      disabled={trabajando}
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${m.activo ? 'bg-[#e8f5e9] text-[#1b5e20]' : 'bg-[#eeeeee] text-[#616161]'}`}
                      title={m.activo ? 'Desactivar' : 'Activar'}
                    >
                      {m.activo ? 'Activo' : 'Inactivo'}
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
};
