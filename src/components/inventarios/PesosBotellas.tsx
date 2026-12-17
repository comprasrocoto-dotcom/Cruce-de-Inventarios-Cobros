/**
 * Pesos de botellas para la calculadora de licores. Basta el peso de la botella
 * vacía (1 g de licor = 1 ml); el peso llena y los ml son opcionales. Todos los
 * ven; administrador y editor los editan o suben el archivo completo.
 */
import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { ArrowLeft, Loader2, Save, Search, Trash2, Upload, X } from 'lucide-react';
import { usePuede } from '../AuthGate';
import { borrarPeso, buscarCatalogo, contenidoBotella, G_POR_ONZA, guardarLicor, guardarPesos, leerPesos, type PesoLicor } from '../../lib/conteos';
import { parsearCSV, sinTildes } from '../../lib/subirInventario';

/** Lee el archivo de pesos: columnas Referencia/Licor, Unidad de medida (opcional), Peso vacío, y opcionales Peso lleno y ml. */
async function leerArchivoPesos(file: File): Promise<PesoLicor[]> {
  let m: unknown[][];
  if (/\.csv$|\.txt$/i.test(file.name)) m = parsearCSV((await file.text()).replace(/^\uFEFF/, ''));
  else {
    const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
    m = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' });
  }
  const iEnc = m.findIndex((f) => f.some((c) => /peso vac/.test(sinTildes(String(c ?? '')))));
  if (iEnc < 0) throw new Error('No encontré la columna "Peso vacío".');
  const enc = m[iEnc].map((c) => sinTildes(String(c ?? '')));
  const col = (re: RegExp) => enc.findIndex((c) => re.test(c));
  const iArt = col(/^(referencia|licor|articulo|descripcion)$/);
  const iVac = col(/peso vac/);
  const iLle = col(/peso llen/);
  const iMl = col(/^(ml|contenido|contenido ml|mililitros)$/);
  const iUni = col(/unidad/);
  if (iArt < 0) throw new Error('No encontré la columna del licor ("Referencia" o "Licor").');
  const n = (v: unknown) => {
    const t = String(v ?? '').trim();
    const x = typeof v === 'number' ? v : Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t);
    return Number.isFinite(x) && x > 0 ? x : null;
  };
  const porNombre = new Map<string, PesoLicor>();
  for (const f of m.slice(iEnc + 1)) {
    const articulo = String(f[iArt] ?? '').replace(/\s+/g, ' ').trim().toUpperCase();
    const vac = n(f[iVac]);
    if (!articulo || !vac) continue;
    const lle = iLle >= 0 ? n(f[iLle]) : null;
    porNombre.set(articulo, {
      articulo,
      peso_vacio_g: vac,
      peso_lleno_g: lle && lle > vac ? lle : null,
      contenido_ml: iMl >= 0 ? n(f[iMl]) : null,
      unidad: iUni >= 0 ? String(f[iUni] ?? '').trim().toUpperCase() || null : null,
    });
  }
  return [...porNombre.values()];
}

const fmt = (n: number) => n.toLocaleString('es-CO', { maximumFractionDigits: 2 });

/** Unidades de medida de los licores en HioPOS. */
const UNIDADES = ['ONZA', 'COPA', 'ML', 'GRAMOS', 'UNIDADES'];
const VACIO = { original: null as string | null, codigo: '', articulo: '', unidad: 'ONZA', vacio: '', lleno: '', ml: '' };
type Sugerencia = { articulo: string; codigo: string | null; subarticulo: string | null };

export const PesosBotellas: React.FC<{ onVolver: () => void }> = ({ onVolver }) => {
  const editable = usePuede()('inv.pesos');
  const [pesos, setPesos] = useState<PesoLicor[] | null>(null);
  const [filtro, setFiltro] = useState('');
  const [nuevo, setNuevo] = useState(VACIO);
  const [sugerencias, setSugerencias] = useState<Sugerencia[]>([]);
  const [verSug, setVerSug] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const cargar = () =>
    leerPesos()
      .then((m) => setPesos([...m.values()].sort((a, b) => a.articulo.localeCompare(b.articulo))))
      .catch((e) => setError((e as Error).message));
  useEffect(() => {
    cargar();
  }, []);

  // Sugerencias del catálogo de HioPOS mientras se escribe la referencia o el nombre
  const [buscarEn, setBuscarEn] = useState('');
  useEffect(() => {
    if (!editable || buscarEn.trim().length < 2) return setSugerencias([]);
    const t = setTimeout(() => {
      buscarCatalogo(buscarEn)
        .then((r) => setSugerencias(r.slice(0, 12).map((x) => ({ articulo: x.articulo, codigo: x.codigo, subarticulo: x.subarticulo }))))
        .catch(() => setSugerencias([]));
    }, 250);
    return () => clearTimeout(t);
  }, [buscarEn, editable]);
  const elegir = (s: Sugerencia) => {
    const u = (s.subarticulo ?? '').toUpperCase();
    setNuevo((n) => ({
      ...n,
      articulo: s.articulo.toUpperCase(),
      codigo: (s.codigo ?? n.codigo).toUpperCase(),
      unidad: UNIDADES.find((x) => u.includes(x.slice(0, 4))) ?? n.unidad,
    }));
    setVerSug(false);
  };

  const visibles = useMemo(() => {
    const f = filtro.trim().toUpperCase();
    return (pesos ?? []).filter((p) => !f || p.articulo.includes(f) || (p.codigo ?? '').includes(f));
  }, [pesos, filtro]);

  const n = (s: string) => Number(String(s).replace(',', '.'));
  const guardarNuevo = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setAviso(null);
    const p: PesoLicor = {
      articulo: nuevo.articulo.replace(/\s+/g, ' ').trim().toUpperCase(),
      codigo: nuevo.codigo.trim().toUpperCase() || null,
      unidad: nuevo.unidad || null,
      peso_vacio_g: n(nuevo.vacio),
      peso_lleno_g: nuevo.lleno.trim() ? n(nuevo.lleno) : null,
      contenido_ml: nuevo.ml.trim() ? n(nuevo.ml) : null,
    };
    if (!p.articulo) return setError('Escribe el licor.');
    if (!(p.peso_vacio_g > 0)) return setError('Escribe el peso de la botella vacía en gramos.');
    if (p.peso_lleno_g !== null && !(p.peso_lleno_g > p.peso_vacio_g)) return setError('La botella llena debe pesar más que la vacía (o deja ese campo vacío).');
    if (p.contenido_ml !== null && !(p.contenido_ml > 0)) return setError('Los mililitros deben ser mayores que 0 (o deja ese campo vacío).');
    setGuardando(true);
    try {
      await guardarLicor(nuevo.original, p);
      const renombrado = nuevo.original && nuevo.original !== p.articulo;
      setNuevo(VACIO);
      setAviso(renombrado ? `Actualizado: ${nuevo.original} → ${p.articulo}.` : `Guardado: ${p.articulo}${p.codigo ? ` (${p.codigo})` : ''}.`);
      cargar();
    } catch (er) {
      setError((er as Error).message);
    } finally {
      setGuardando(false);
    }
  };

  const [subiendo, setSubiendo] = useState(false);
  const subirArchivo = async (f: File | undefined) => {
    if (!f) return;
    setError(null);
    setAviso(null);
    setSubiendo(true);
    try {
      const lista = await leerArchivoPesos(f);
      if (!lista.length) throw new Error('El archivo no trae licores con peso vacío.');
      await guardarPesos(lista);
      setAviso(`Listo: ${lista.length} licores guardados desde "${f.name}".`);
      cargar();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSubiendo(false);
    }
  };

  const campo = 'h-9 rounded-sm border border-linea bg-white px-2.5 text-sm tabular-nums';
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <button onClick={onVolver} className="flex h-9 items-center gap-1 rounded-sm border border-linea bg-white px-3 text-sm text-text-secondary hover:text-text-main">
          <ArrowLeft className="h-4 w-4" /> Inventarios
        </button>
        <div>
          <h2 className="text-[19px] font-medium text-tinta">Pesos de botellas</h2>
          <p className="text-xs text-text-secondary">
            La calculadora resta el peso de la botella vacía y convierte: 1 oz = 31,25 g · 1 copa = 150 ml (vino) · cerveza/barril 1 ml = 1,01 g.
          </p>
        </div>
      </div>

      {editable && (
        <label className="flex cursor-pointer items-center gap-3 rounded border border-dashed border-marca bg-marca-suave/40 p-4 text-sm text-tinta">
          {subiendo ? <Loader2 className="h-5 w-5 animate-spin text-marca" /> : <Upload className="h-5 w-5 text-marca" />}
          <span>
            <b>Subir archivo de pesos</b> (Excel o CSV con Referencia, Unidad de medida y Peso vacío). Actualiza los que ya existen.
          </span>
          <input type="file" accept=".xlsx,.xls,.csv,.txt" className="hidden" onChange={(e) => subirArchivo(e.target.files?.[0])} />
        </label>
      )}
      {editable && (
        <form
          onSubmit={guardarNuevo}
          className={`space-y-2 rounded border bg-white p-4 shadow-[0_1px_3px_rgba(0,0,0,0.06)] ${nuevo.original ? 'border-[#1976d2]' : 'border-linea'}`}
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium text-tinta">{nuevo.original ? `Editando: ${nuevo.original}` : 'Agregar un licor nuevo'}</p>
            {nuevo.original && (
              <button type="button" onClick={() => setNuevo(VACIO)} className="flex items-center gap-1 text-xs text-text-secondary hover:text-text-main">
                <X className="h-3.5 w-3.5" /> Cancelar edición
              </button>
            )}
          </div>
          <div className="relative flex flex-wrap items-end gap-2">
            <label className="text-xs text-text-secondary">
              Referencia
              <input
                value={nuevo.codigo}
                onChange={(e) => {
                  setNuevo({ ...nuevo, codigo: e.target.value.toUpperCase() });
                  setBuscarEn(e.target.value);
                  setVerSug(true);
                }}
                placeholder="Ej: LIC026"
                className={`mt-1 block w-28 uppercase ${campo}`}
              />
            </label>
            <label className="min-w-[240px] flex-1 text-xs text-text-secondary">
              Licor (como está en HioPOS) *
              <input
                value={nuevo.articulo}
                onChange={(e) => {
                  setNuevo({ ...nuevo, articulo: e.target.value });
                  setBuscarEn(e.target.value);
                  setVerSug(true);
                }}
                onBlur={() => setTimeout(() => setVerSug(false), 200)}
                className={`mt-1 w-full uppercase ${campo}`}
              />
            </label>
            <label className="text-xs text-text-secondary">
              Unidad de medida *
              <select value={nuevo.unidad} onChange={(e) => setNuevo({ ...nuevo, unidad: e.target.value })} className={`mt-1 block w-32 ${campo}`}>
                {UNIDADES.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs text-text-secondary">
              Vacía (g) *
              <input inputMode="decimal" value={nuevo.vacio} onChange={(e) => setNuevo({ ...nuevo, vacio: e.target.value })} className={`mt-1 block w-24 ${campo}`} />
            </label>
            <label className="text-xs text-text-secondary">
              Ml, opcional
              <input inputMode="decimal" value={nuevo.ml} onChange={(e) => setNuevo({ ...nuevo, ml: e.target.value })} className={`mt-1 block w-24 ${campo}`} />
            </label>
            <button
              type="submit"
              disabled={guardando}
              className="flex h-9 items-center gap-1.5 rounded-sm bg-marca px-4 text-sm font-medium text-white hover:bg-marca-hover disabled:opacity-60"
            >
              {guardando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              {nuevo.original ? 'Guardar cambios' : 'Crear'}
            </button>
            {verSug && sugerencias.length > 0 && (
              <ul className="absolute top-full left-0 z-20 mt-1 max-h-64 w-full max-w-xl overflow-y-auto rounded border border-linea bg-white shadow-lg">
                {sugerencias.map((x) => (
                  <li key={`${x.codigo}-${x.articulo}`}>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => elegir(x)}
                      className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-[#e3f2fd]"
                    >
                      <span className="w-20 shrink-0 text-xs text-text-secondary">{x.codigo ?? '—'}</span>
                      <span className="flex-1">{x.articulo}</span>
                      <span className="text-[11px] text-text-secondary">{x.subarticulo ?? ''}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <p className="text-[11px] text-text-secondary">
            Escribe la referencia o el nombre y elige el licor de la lista: se llenan solos la referencia, el nombre y la unidad. Pesa la botella vacía con su
            tapa. Los ml se leen del nombre si no los escribes. Con la referencia, la calculadora encuentra el licor aunque el nombre cambie.
          </p>
        </form>
      )}
      {aviso && <p className="rounded-sm bg-[#e8f5e9] px-3 py-2 text-sm text-[#1b5e20]">{aviso}</p>}
      {error && <p className="rounded-sm bg-[#fdecea] px-3 py-2 text-sm text-[#b71c1c]">{error}</p>}

      <div className="rounded border border-linea bg-white p-4 shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
        <label className="mb-3 flex max-w-sm items-center gap-2 rounded-sm border border-linea px-2.5">
          <Search className="h-4 w-4 text-text-secondary" />
          <input value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Buscar licor o referencia" className="h-9 flex-1 border-0 text-sm outline-none" />
        </label>
        {pesos === null ? (
          <div className="flex justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-marca" />
          </div>
        ) : !visibles.length ? (
          <p className="py-8 text-center text-sm text-text-secondary">
            Todavía no hay pesos registrados. {editable ? 'Agrega el primero arriba.' : 'Pídele a un administrador que los registre.'}
          </p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs">
                <th className="px-3 py-2">Referencia</th>
                <th className="px-3 py-2">Licor</th>
                <th className="px-3 py-2 text-right">Vacía (g)</th>
                <th className="px-3 py-2">Unidad</th>
                <th className="px-3 py-2 text-right">Ml</th>
                <th className="px-3 py-2 text-right">Onzas por botella</th>
                {editable && <th className="px-3 py-2" />}
              </tr>
            </thead>
            <tbody>
              {visibles.map((p) => (
                <tr key={p.articulo} className={`border-b border-linea ${nuevo.original === p.articulo ? 'bg-[#e3f2fd]' : ''}`}>
                  <td className="px-3 py-2 text-xs whitespace-nowrap">{p.codigo ?? <span className="text-[#a84300]">sin ref.</span>}</td>
                  <td className="px-3 py-2">{p.articulo}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{fmt(p.peso_vacio_g)}</td>
                  <td className="px-3 py-2 text-xs text-text-secondary">{p.unidad ?? <span className="text-[#a84300]">sin unidad</span>}</td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {(() => {
                      const c = contenidoBotella(p, p.articulo);
                      return c ? (p.contenido_ml ? fmt(c) : <span title="Leído del nombre">{fmt(c)}*</span>) : '—';
                    })()}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{(() => { const c = contenidoBotella(p, p.articulo); return c ? fmt(c / G_POR_ONZA) : '—'; })()}</td>
                  {editable && (
                    <td className="px-3 py-2 text-right">
                      <button
                        onClick={() => {
                          setNuevo({
                            original: p.articulo,
                            codigo: p.codigo ?? '',
                            articulo: p.articulo,
                            unidad: p.unidad ?? 'ONZA',
                            vacio: String(p.peso_vacio_g),
                            lleno: p.peso_lleno_g ? String(p.peso_lleno_g) : '',
                            ml: p.contenido_ml ? String(p.contenido_ml) : '',
                          });
                          setAviso(null);
                          setError(null);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="mr-2 text-xs text-marca hover:underline"
                      >
                        Editar
                      </button>
                      <button
                        onClick={() => borrarPeso(p.articulo).then(cargar).catch((e) => setError((e as Error).message))}
                        aria-label={`Borrar ${p.articulo}`}
                        className="text-[#d32f2f]"
                      >
                        <Trash2 className="inline h-3.5 w-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
