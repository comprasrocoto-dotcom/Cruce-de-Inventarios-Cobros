/**
 * Pesos de botellas para la calculadora de licores. Basta el peso de la botella
 * vacía (1 g de licor = 1 ml); el peso llena y los ml son opcionales. Todos los
 * ven; administrador y editor los editan o suben el archivo completo.
 */
import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { ArrowLeft, Loader2, Save, Search, Trash2, Upload } from 'lucide-react';
import { useRol } from '../AuthGate';
import { borrarPeso, buscarCatalogo, contenidoBotella, guardarPeso, guardarPesos, leerPesos, ML_POR_ONZA, type PesoLicor } from '../../lib/conteos';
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

export const PesosBotellas: React.FC<{ onVolver: () => void }> = ({ onVolver }) => {
  const rol = useRol();
  const editable = rol === 'admin' || rol === 'editor';
  const [pesos, setPesos] = useState<PesoLicor[] | null>(null);
  const [filtro, setFiltro] = useState('');
  const [nuevo, setNuevo] = useState({ articulo: '', vacio: '', lleno: '', ml: '' });
  const [sugerencias, setSugerencias] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const cargar = () =>
    leerPesos()
      .then((m) => setPesos([...m.values()].sort((a, b) => a.articulo.localeCompare(b.articulo))))
      .catch((e) => setError((e as Error).message));
  useEffect(() => {
    cargar();
  }, []);

  useEffect(() => {
    if (!editable || nuevo.articulo.trim().length < 2) return setSugerencias([]);
    const t = setTimeout(() => {
      buscarCatalogo(nuevo.articulo)
        .then((r) => setSugerencias(r.map((x) => x.articulo)))
        .catch(() => setSugerencias([]));
    }, 250);
    return () => clearTimeout(t);
  }, [nuevo.articulo, editable]);

  const visibles = useMemo(
    () => (pesos ?? []).filter((p) => !filtro || p.articulo.includes(filtro.toUpperCase())),
    [pesos, filtro]
  );

  const n = (s: string) => Number(String(s).replace(',', '.'));
  const guardarNuevo = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setAviso(null);
    const p: PesoLicor = {
      articulo: nuevo.articulo.trim().toUpperCase(),
      peso_vacio_g: n(nuevo.vacio),
      peso_lleno_g: nuevo.lleno.trim() ? n(nuevo.lleno) : null,
      contenido_ml: nuevo.ml.trim() ? n(nuevo.ml) : null,
    };
    if (!p.articulo) return setError('Escribe el licor.');
    if (!(p.peso_vacio_g > 0)) return setError('Escribe el peso de la botella vacía en gramos.');
    if (p.peso_lleno_g !== null && !(p.peso_lleno_g > p.peso_vacio_g)) return setError('La botella llena debe pesar más que la vacía (o deja ese campo vacío).');
    if (p.contenido_ml !== null && !(p.contenido_ml > 0)) return setError('Los mililitros deben ser mayores que 0 (o deja ese campo vacío).');
    try {
      await guardarPeso(p);
      setNuevo({ articulo: '', vacio: '', lleno: '', ml: '' });
      setAviso(`Guardado: ${p.articulo}.`);
      cargar();
    } catch (er) {
      setError((er as Error).message);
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
            La calculadora resta el peso de la botella vacía: 1 g de licor = 1 ml; onzas = ml ÷ 29,57; copas = ml ÷ 150. Si además está el peso llena, el cálculo es exacto.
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
        <form onSubmit={guardarNuevo} className="space-y-2 rounded border border-linea bg-white p-4 shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
          <p className="text-sm font-medium text-tinta">Agregar o actualizar un licor</p>
          <div className="flex flex-wrap items-end gap-2">
            <label className="relative min-w-[260px] flex-1 text-xs text-text-secondary">
              Licor (como está en HioPOS)
              <input list="licores-sugeridos" value={nuevo.articulo} onChange={(e) => setNuevo({ ...nuevo, articulo: e.target.value })} className={`mt-1 w-full ${campo}`} />
              <datalist id="licores-sugeridos">
                {sugerencias.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </label>
            <label className="text-xs text-text-secondary">
              Vacía (g) *
              <input inputMode="decimal" value={nuevo.vacio} onChange={(e) => setNuevo({ ...nuevo, vacio: e.target.value })} className={`mt-1 block w-24 ${campo}`} />
            </label>
            <label className="text-xs text-text-secondary">
              Llena (g), opcional
              <input inputMode="decimal" value={nuevo.lleno} onChange={(e) => setNuevo({ ...nuevo, lleno: e.target.value })} className={`mt-1 block w-24 ${campo}`} />
            </label>
            <label className="text-xs text-text-secondary">
              Ml, opcional
              <input inputMode="decimal" value={nuevo.ml} onChange={(e) => setNuevo({ ...nuevo, ml: e.target.value })} className={`mt-1 block w-24 ${campo}`} />
            </label>
            <button type="submit" className="flex h-9 items-center gap-1.5 rounded-sm bg-marca px-4 text-sm font-medium text-white hover:bg-marca-hover">
              <Save className="h-4 w-4" /> Guardar
            </button>
          </div>
          <p className="text-[11px] text-text-secondary">
            Pesa la botella vacía con su tapa. Los ml se leen del nombre si no los escribes. Si el licor ya existe, se actualiza.
          </p>
        </form>
      )}
      {aviso && <p className="rounded-sm bg-[#e8f5e9] px-3 py-2 text-sm text-[#1b5e20]">{aviso}</p>}
      {error && <p className="rounded-sm bg-[#fdecea] px-3 py-2 text-sm text-[#b71c1c]">{error}</p>}

      <div className="rounded border border-linea bg-white p-4 shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
        <label className="mb-3 flex max-w-sm items-center gap-2 rounded-sm border border-linea px-2.5">
          <Search className="h-4 w-4 text-text-secondary" />
          <input value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Buscar licor" className="h-9 flex-1 border-0 text-sm outline-none" />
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
                <th className="px-3 py-2">Licor</th>
                <th className="px-3 py-2 text-right">Vacía (g)</th>
                <th className="px-3 py-2 text-right">Llena (g)</th>
                <th className="px-3 py-2">Unidad</th>
                <th className="px-3 py-2 text-right">Ml</th>
                <th className="px-3 py-2 text-right">Onzas por botella</th>
                {editable && <th className="px-3 py-2" />}
              </tr>
            </thead>
            <tbody>
              {visibles.map((p) => (
                <tr key={p.articulo} className="border-b border-linea">
                  <td className="px-3 py-2">{p.articulo}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{fmt(p.peso_vacio_g)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{p.peso_lleno_g ? fmt(p.peso_lleno_g) : '—'}</td>
                  <td className="px-3 py-2 text-xs text-text-secondary">{p.unidad ?? ''}</td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {(() => {
                      const c = contenidoBotella(p, p.articulo);
                      return c ? (p.contenido_ml ? fmt(c) : <span title="Leído del nombre">{fmt(c)}*</span>) : '—';
                    })()}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{(() => { const c = contenidoBotella(p, p.articulo); return c ? fmt(c / ML_POR_ONZA) : '—'; })()}</td>
                  {editable && (
                    <td className="px-3 py-2 text-right">
                      <button
                        onClick={() => setNuevo({ articulo: p.articulo, vacio: String(p.peso_vacio_g), lleno: p.peso_lleno_g ? String(p.peso_lleno_g) : '', ml: p.contenido_ml ? String(p.contenido_ml) : '' })}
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
