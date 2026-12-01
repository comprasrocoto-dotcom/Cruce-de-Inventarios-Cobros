/**
 * Calculadora de licores: la sede pesa cada botella abierta y la app resta el
 * peso de la botella vacía y lo convierte a la unidad del artículo (1 g de
 * licor = 1 ml; onzas = ml ÷ 29,57; copas = ml ÷ 150; gramos = peso neto).
 * Si además se conoce el peso de la botella llena, el cálculo es exacto.
 * Las botellas cerradas se cuentan enteras. El total se SUMA al conteo.
 */
import React, { useMemo, useState } from 'react';
import { Calculator, Loader2, Plus, X } from 'lucide-react';
import { botellaLlena, calcularBotella, contenidoBotella, guardarPeso, unidadCalc, type ItemConteo, type PesoLicor } from '../../lib/conteos';

const num = (s: string) => {
  const n = Number(String(s).replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
};
const fmt = (n: number) => n.toLocaleString('es-CO', { maximumFractionDigits: 2 });
const NOMBRE_UNIDAD: Record<string, string> = { ONZA: 'onzas', ML: 'ml', GRAMOS: 'g', UNIDADES: 'botellas', COPA: 'copas (150 ml)', OTRA: '' };

export const CalculadoraLicor: React.FC<{
  item: ItemConteo;
  peso: PesoLicor | undefined;
  puedeGuardarPeso: boolean;
  onSumar: (cantidad: number, detalle: Record<string, unknown>) => Promise<void>;
  onPesoGuardado: () => void;
  onCerrar: () => void;
}> = ({ item, peso, puedeGuardarPeso, onSumar, onPesoGuardado, onCerrar }) => {
  const unidad = unidadCalc(item.subarticulo);
  const [vacio, setVacio] = useState(peso ? String(peso.peso_vacio_g) : '');
  const [lleno, setLleno] = useState(peso?.peso_lleno_g ? String(peso.peso_lleno_g) : '');
  const [ml, setMl] = useState(() => {
    const c = peso ? contenidoBotella(peso, item.articulo) : contenidoBotella({ contenido_ml: null }, item.articulo);
    return c ? String(c) : '';
  });
  const [guardarParaTodos, setGuardarParaTodos] = useState(!peso && puedeGuardarPeso);
  const [cerradas, setCerradas] = useState('');
  const [pesoActual, setPesoActual] = useState('');
  const [pesos, setPesos] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  // Solo el peso de la botella vacía es obligatorio; llena y ml son opcionales.
  const datos: PesoLicor | null = useMemo(() => {
    const v = num(vacio);
    const l = lleno.trim() ? num(lleno) : null;
    const c = ml.trim() ? num(ml) : null;
    if (!(v > 0) || (l !== null && !(l > v)) || (c !== null && !(c > 0))) return null;
    return { articulo: (peso?.articulo ?? item.articulo).toUpperCase(), peso_vacio_g: v, peso_lleno_g: l, contenido_ml: c };
  }, [vacio, lleno, ml, item.articulo, peso?.articulo]);

  const abiertas = datos ? pesos.map((g) => ({ g, ...calcularBotella(datos, g, unidad, item.articulo) })) : [];
  const nCerradas = Math.max(0, Math.floor(num(cerradas) || 0));
  const porLlena = datos ? botellaLlena(datos, unidad, item.articulo) : NaN;
  const faltaContenido = (nCerradas > 0 || unidad === 'UNIDADES') && !Number.isFinite(porLlena) || abiertas.some((a) => !Number.isFinite(a.valor));
  const total = Math.round(((nCerradas ? nCerradas * (porLlena || 0) : 0) + abiertas.reduce((s, a) => s + (Number.isFinite(a.valor) ? a.valor : 0), 0)) * 100) / 100;

  const agregarPeso = () => {
    const g = num(pesoActual);
    if (!(g > 0)) return setError('Escribe el peso de la botella en gramos.');
    if (datos && g < datos.peso_vacio_g * 0.9) return setError('Ese peso es menor que la botella vacía: revisa la báscula o los datos.');
    setError(null);
    setPesos([...pesos, g]);
    setPesoActual('');
  };

  const sumar = async () => {
    if (!datos) return setError('Falta el peso de la botella vacía (y si escribes la llena, debe pesar más que la vacía).');
    if (unidad === 'OTRA') return setError(`La calculadora no convierte a "${item.subarticulo}". Cuenta este artículo a mano.`);
    if (faltaContenido) return setError('Escribe cuántos ml trae la botella: hace falta para las botellas cerradas.');
    if (!nCerradas && !pesos.length) return setError('Agrega al menos una botella (cerrada o pesada).');
    setOcupado(true);
    setError(null);
    try {
      if (guardarParaTodos && puedeGuardarPeso) {
        await guardarPeso(datos);
        onPesoGuardado();
      }
      await onSumar(total, {
        calculadora: true,
        botellas_cerradas: nCerradas,
        pesos_g: pesos,
        peso_vacio_g: datos.peso_vacio_g,
        peso_lleno_g: datos.peso_lleno_g,
        contenido_ml: datos.contenido_ml,
        regla: datos.peso_lleno_g ? 'llena-vacia' : '1g=1ml',
      });
      onCerrar();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setOcupado(false);
    }
  };

  const campo = 'mt-1 h-9 w-full rounded-sm border border-linea bg-white px-2.5 text-sm tabular-nums';
  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-black/40 px-4 py-8" onClick={onCerrar}>
      <div
        role="dialog"
        aria-label="Calculadora de licores"
        className="w-full max-w-lg rounded border border-linea bg-white shadow-xl"
        style={{ borderTop: '4px solid #ef6c00' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-linea px-5 py-3">
          <div>
            <h3 className="flex items-center gap-2 text-[16px] font-medium text-tinta">
              <Calculator className="h-5 w-5 text-[#ef6c00]" /> Calculadora de licores
            </h3>
            <p className="text-xs text-text-secondary">
              {item.articulo} · se cuenta en {NOMBRE_UNIDAD[unidad] || item.subarticulo}
            </p>
          </div>
          <button onClick={onCerrar} aria-label="Cerrar" className="text-text-secondary hover:text-text-main">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {/* Datos de la botella */}
          <div className="rounded border border-linea bg-fondo p-3">
            <p className="mb-2 text-xs font-medium text-text-main">
              Datos de la botella {peso ? `(registrados${peso.articulo !== item.articulo.toUpperCase() ? ` como "${peso.articulo}"` : ''})` : '(no registrados: escribe al menos el peso vacía)'}
            </p>
            <div className="grid grid-cols-3 gap-2">
              <label className="text-[11px] text-text-secondary">
                Vacía (g) *
                <input inputMode="decimal" value={vacio} onChange={(e) => setVacio(e.target.value)} readOnly={!!peso && !puedeGuardarPeso} className={campo} />
              </label>
              <label className="text-[11px] text-text-secondary">
                Llena (g), opcional
                <input inputMode="decimal" value={lleno} onChange={(e) => setLleno(e.target.value)} readOnly={!!peso && !puedeGuardarPeso} placeholder="—" className={campo} />
              </label>
              <label className="text-[11px] text-text-secondary">
                Contenido (ml)
                <input inputMode="decimal" value={ml} onChange={(e) => setMl(e.target.value)} readOnly={!!peso && !puedeGuardarPeso} className={campo} />
              </label>
            </div>
            {datos && (
              <p className="mt-2 text-[11px] text-text-secondary">
                {datos.peso_lleno_g ? 'Cálculo exacto con el peso de la botella llena.' : 'Se toma 1 g de licor = 1 ml.'}
                {Number.isFinite(porLlena) && ` Botella llena = ${fmt(porLlena)} ${NOMBRE_UNIDAD[unidad]}.`}
              </p>
            )}
            {puedeGuardarPeso && (
              <label className="mt-2 flex items-center gap-2 text-[11px] text-text-secondary">
                <input type="checkbox" checked={guardarParaTodos} onChange={(e) => setGuardarParaTodos(e.target.checked)} />
                Guardar estos datos para todas las sedes
              </label>
            )}
          </div>

          {/* Botellas cerradas */}
          <label className="block text-xs text-text-secondary">
            Botellas cerradas (llenas)
            <input inputMode="numeric" value={cerradas} onChange={(e) => setCerradas(e.target.value)} placeholder="0" className={campo} />
          </label>

          {/* Botellas abiertas */}
          <div>
            <p className="text-xs text-text-secondary">Peso de cada botella abierta (g), con la tapa como se pesó la vacía</p>
            <div className="mt-1 flex gap-2">
              <input
                inputMode="decimal"
                autoFocus
                value={pesoActual}
                onChange={(e) => setPesoActual(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    agregarPeso();
                  }
                }}
                placeholder="Ej.: 812"
                className="h-9 flex-1 rounded-sm border border-linea px-2.5 text-sm tabular-nums"
              />
              <button type="button" onClick={agregarPeso} className="flex h-9 items-center gap-1 rounded-sm border border-marca px-3 text-sm text-marca hover:bg-marca-suave">
                <Plus className="h-4 w-4" /> Agregar
              </button>
            </div>
            {pesos.length > 0 && (
              <table className="mt-2 w-full text-xs">
                <thead>
                  <tr className="text-left">
                    <th className="px-2 py-1">Peso</th>
                    <th className="px-2 py-1 text-right">− vacía</th>
                    <th className="px-2 py-1 text-right">Queda</th>
                    <th className="px-2 py-1" />
                  </tr>
                </thead>
                <tbody>
                  {pesos.map((g, i) => {
                    const a = abiertas[i];
                    return (
                      <tr key={i} className="border-b border-linea">
                        <td className="px-2 py-1 tabular-nums">{fmt(g)} g</td>
                        <td className="px-2 py-1 text-right tabular-nums">{a ? `${fmt(a.neto)} g` : '—'}</td>
                        <td className="px-2 py-1 text-right font-medium tabular-nums">{a && Number.isFinite(a.valor) ? `${fmt(a.valor)} ${NOMBRE_UNIDAD[unidad]}` : '—'}</td>
                        <td className="px-2 py-1 text-right">
                          <button onClick={() => setPesos(pesos.filter((_, k) => k !== i))} aria-label="Quitar peso" className="text-text-secondary hover:text-[#d32f2f]">
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          {error && <p className="rounded-sm bg-[#fdecea] px-3 py-2 text-sm text-[#b71c1c]">{error}</p>}

          <div className="flex items-center justify-between gap-3 rounded bg-[#fff3e0] px-4 py-3">
            <div>
              <p className="text-[11px] text-[#a84300]">Total a sumar</p>
              <p className="text-xl font-bold tabular-nums text-[#a84300]">
                {fmt(total)} {NOMBRE_UNIDAD[unidad]}
              </p>
            </div>
            <button
              onClick={sumar}
              disabled={ocupado || !datos || (!nCerradas && !pesos.length)}
              className="flex h-10 items-center gap-2 rounded-sm bg-[#ef6c00] px-4 text-sm font-medium text-white hover:bg-[#e65100] disabled:opacity-50"
            >
              {ocupado && <Loader2 className="h-4 w-4 animate-spin" />}
              Sumar al conteo
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
