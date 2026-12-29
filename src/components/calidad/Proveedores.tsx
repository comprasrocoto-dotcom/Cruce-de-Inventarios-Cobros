/**
 * Proveedores: buscador para elegir el proveedor en un aviso de calidad y
 * listado completo con buscador (contactos, NIT, marcas). Quien gestiona los
 * avisos puede reemplazar el listado subiendo el Excel de proveedores.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Mail, Phone, Search, Upload, X } from 'lucide-react';
import * as XLSX from 'xlsx';
import { usePuede } from '../AuthGate';
import { cargarProveedores, leerProveedores, nombreProveedor, normalizar, textoBusquedaProveedor, type Proveedor } from '../../lib/calidad';

// Se lee una vez por sesión y se comparte entre el buscador y el listado.
let cache: Promise<Proveedor[]> | null = null;
const traer = (refrescar = false) => {
  if (!cache || refrescar) cache = leerProveedores().catch((e) => {
    cache = null;
    throw e;
  });
  return cache;
};

/** El listado de proveedores (se lee una vez por sesión). */
export const proveedoresGuardados = () => traer();

const filtrar = (lista: Proveedor[], q: string) => {
  const palabras = normalizar(q.trim()).split(/\s+/).filter(Boolean);
  if (!palabras.length) return lista;
  return lista.filter((p) => {
    const t = textoBusquedaProveedor(p);
    return palabras.every((w) => t.includes(w));
  });
};

/** Campo «Proveedor» con buscador. Devuelve el nombre elegido (o escrito a mano). */
export const BuscadorProveedor: React.FC<{ valor: string; onCambio: (v: string) => void; disabled?: boolean }> = ({ valor, onCambio, disabled }) => {
  const [lista, setLista] = useState<Proveedor[] | null>(null);
  const [q, setQ] = useState('');
  const [abierto, setAbierto] = useState(false);
  const caja = useRef<HTMLDivElement>(null);

  useEffect(() => {
    traer().then(setLista).catch(() => setLista([]));
  }, []);
  useEffect(() => {
    const fuera = (e: MouseEvent) => caja.current && !caja.current.contains(e.target as Node) && setAbierto(false);
    document.addEventListener('mousedown', fuera);
    return () => document.removeEventListener('mousedown', fuera);
  }, []);

  const resultados = useMemo(() => filtrar(lista ?? [], q).slice(0, 40), [lista, q]);

  if (valor) {
    return (
      <span className="flex h-10 items-center justify-between gap-2 rounded-sm border border-[#80cbc4] bg-[#e0f2f1] px-2.5 text-sm">
        <span className="min-w-0 truncate font-medium" title={valor}>
          {valor}
        </span>
        <button type="button" onClick={() => onCambio('')} disabled={disabled} aria-label="Cambiar proveedor" className="text-text-secondary hover:text-[#c62828]">
          <X className="h-4 w-4" />
        </button>
      </span>
    );
  }

  return (
    <div ref={caja} className="relative">
      <Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-text-secondary" />
      <input
        value={q}
        disabled={disabled}
        onChange={(e) => {
          setQ(e.target.value);
          setAbierto(true);
        }}
        onFocus={() => setAbierto(true)}
        placeholder={lista ? `Buscar entre ${lista.length} proveedores: nombre, NIT, asesor…` : 'Cargando proveedores…'}
        className="h-10 w-full rounded-sm border border-linea bg-white pr-2.5 pl-8"
        aria-label="Buscar proveedor"
      />
      {abierto && (
        <div className="absolute z-30 mt-1 max-h-72 w-full overflow-auto rounded-sm border border-linea bg-white shadow-lg">
          {!lista ? (
            <p className="flex items-center gap-2 p-3 text-sm text-text-secondary">
              <Loader2 className="h-4 w-4 animate-spin" /> Cargando…
            </p>
          ) : (
            <>
              {resultados.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    onCambio(nombreProveedor(p));
                    setQ('');
                    setAbierto(false);
                  }}
                  className="block w-full border-b border-linea/60 px-3 py-2 text-left text-sm last:border-0 hover:bg-[#e0f2f1]"
                >
                  <span className="block font-medium">{p.nombre_comercial || p.razon_social}</span>
                  <span className="block text-[11px] text-text-secondary">
                    {p.nombre_comercial && p.nombre_comercial !== p.razon_social ? `${p.razon_social} · ` : ''}
                    {p.nit ? `NIT ${p.nit}` : 'sin NIT'}
                    {p.asesor && ` · ${p.asesor}`}
                  </span>
                </button>
              ))}
              {!resultados.length && <p className="px-3 py-2 text-sm text-text-secondary">No hay proveedores con «{q}».</p>}
              {q.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    onCambio(q.trim().toUpperCase());
                    setQ('');
                    setAbierto(false);
                  }}
                  className="w-full px-3 py-2 text-left text-sm text-[#00796b] hover:bg-[#e0f2f1]"
                >
                  No está en el listado: usar «{q.trim().toUpperCase()}»
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
};

/** Lee el Excel de proveedores (mismas columnas que el archivo de proveedores). */
async function leerExcel(archivo: File): Promise<Omit<Proveedor, 'id'>[]> {
  const wb = XLSX.read(await archivo.arrayBuffer());
  const filas = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[wb.SheetNames[0]], { defval: '' });
  const col = (f: Record<string, unknown>, ...nombres: string[]) => {
    for (const k of Object.keys(f)) if (nombres.some((n) => normalizar(k).trim() === normalizar(n))) return String(f[k] ?? '').trim();
    return '';
  };
  return filas
    .map((f) => ({
      razon_social: col(f, 'Razón social', 'Razon social', 'Proveedor'),
      nombre_comercial: col(f, 'Nombre comercial'),
      nit: col(f, 'NIT'),
      telefono: col(f, 'Teléfono / WhatsApp', 'Telefono', 'Teléfono'),
      telefono2: col(f, 'Teléfono 2', 'Telefono 2'),
      correo: col(f, 'Correo', 'Email'),
      asesor: col(f, 'Asesor'),
      marcas: col(f, 'Marcas'),
      articulos: Number(col(f, 'Artículos en el catálogo', 'Articulos en el catalogo')) || 0,
    }))
    .filter((p) => p.razon_social);
}

/** Listado de proveedores con buscador. */
export const ListaProveedores: React.FC = () => {
  const puede = usePuede();
  const [lista, setLista] = useState<Proveedor[] | null>(null);
  const [q, setQ] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const archivo = useRef<HTMLInputElement>(null);

  useEffect(() => {
    traer()
      .then(setLista)
      .catch((e) => setError((e as Error).message));
  }, []);

  const visibles = useMemo(() => filtrar(lista ?? [], q), [lista, q]);

  const subir = async (f: File) => {
    setCargando(true);
    setError(null);
    setAviso(null);
    try {
      const filas = await leerExcel(f);
      if (!filas.length) throw new Error('No encontré proveedores en el archivo. Revisa que tenga la columna «Razón social».');
      const n = await cargarProveedores(filas);
      setLista(await traer(true));
      setAviso(`Listado actualizado: ${n} proveedores.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setCargando(false);
    }
  };

  return (
    <section className="rounded border border-linea bg-white shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
      <div className="flex flex-wrap items-center gap-2 border-b border-linea px-4 py-2.5">
        <h3 className="mr-auto text-[15px] font-medium">Proveedores {lista && `(${q ? `${visibles.length} de ` : ''}${lista.length})`}</h3>
        {puede('calidad.gestionar') && (
          <>
            <input ref={archivo} type="file" accept=".xlsx,.xls,.csv" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) subir(f); }} />
            <button
              onClick={() => archivo.current?.click()}
              disabled={cargando}
              title="Reemplaza el listado con el Excel de proveedores (columnas: Razón social, Nombre comercial, NIT, Teléfono / WhatsApp, Teléfono 2, Correo, Asesor, Marcas)"
              className="flex h-8 items-center gap-1.5 rounded-sm border border-linea px-3 text-[13px] hover:bg-[#fafafa] disabled:opacity-50"
            >
              {cargando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />} Actualizar desde Excel
            </button>
          </>
        )}
      </div>
      <div className="border-b border-linea px-4 py-2.5">
        <span className="relative block max-w-md">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-text-secondary" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            autoFocus
            placeholder="Buscar por nombre, NIT, asesor, teléfono, correo o marca…"
            className="h-10 w-full rounded-sm border border-linea pr-2.5 pl-8 text-sm"
          />
        </span>
      </div>
      {error && <p className="mx-4 mt-3 rounded-sm bg-[#fdecea] px-3 py-2 text-sm text-[#b71c1c]">{error}</p>}
      {aviso && <p className="mx-4 mt-3 rounded-sm bg-[#e8f5e9] px-3 py-2 text-sm text-[#1b5e20]">{aviso}</p>}
      {!lista ? (
        !error && (
          <p className="flex items-center gap-2 p-6 text-sm text-text-secondary">
            <Loader2 className="h-4 w-4 animate-spin" /> Cargando proveedores…
          </p>
        )
      ) : !visibles.length ? (
        <p className="p-8 text-center text-sm text-text-secondary">{lista.length ? `No hay proveedores con «${q}».` : 'Todavía no hay proveedores cargados.'}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[880px] text-sm">
            <thead>
              <tr className="bg-[#e0f2f1] text-left text-[11px] font-bold tracking-wide text-[#004d40] uppercase">
                <th className="py-2 pr-2 pl-4">Proveedor</th>
                <th className="px-2 py-2">NIT</th>
                <th className="px-2 py-2">Contacto</th>
                <th className="px-2 py-2">Asesor</th>
                <th className="py-2 pr-4 pl-2">Marcas</th>
              </tr>
            </thead>
            <tbody>
              {visibles.map((p) => (
                <tr key={p.id} className="border-b border-linea/70 align-top hover:bg-[#fafafa]">
                  <td className="py-2.5 pr-2 pl-4">
                    <span className="block leading-snug font-medium">{p.nombre_comercial || p.razon_social}</span>
                    {p.nombre_comercial && p.nombre_comercial !== p.razon_social && <span className="text-[11px] text-text-secondary">{p.razon_social}</span>}
                  </td>
                  <td className="px-2 py-2.5 font-mono text-[12px] whitespace-nowrap">{p.nit || '—'}</td>
                  <td className="px-2 py-2.5 text-[12px]">
                    {[p.telefono, p.telefono2].filter((t, i, a) => t && a.indexOf(t) === i).map((t) => (
                      <a key={t} href={`tel:${t.replace(/\s/g, '')}`} className="flex items-center gap-1 whitespace-nowrap text-[#00796b] hover:underline">
                        <Phone className="h-3 w-3" /> {t}
                      </a>
                    ))}
                    {p.correo && (
                      <a href={`mailto:${p.correo}`} className="flex items-center gap-1 break-all text-[#00796b] hover:underline">
                        <Mail className="h-3 w-3 shrink-0" /> {p.correo}
                      </a>
                    )}
                    {!p.telefono && !p.telefono2 && !p.correo && <span className="text-text-secondary">—</span>}
                  </td>
                  <td className="px-2 py-2.5 text-[12px]">{p.asesor || '—'}</td>
                  <td className="py-2.5 pr-4 pl-2 text-[12px] text-text-secondary">{p.marcas || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
