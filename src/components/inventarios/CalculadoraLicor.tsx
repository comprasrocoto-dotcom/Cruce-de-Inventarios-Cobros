/**
 * Calculadora de licores: la sede pesa cada botella abierta y la app resta el
 * peso de la botella vacía y lo convierte con la fórmula del negocio:
 * 1 oz = 31,25 g · 1 copa = 150 ml (vino) · cerveza/barril 1 ml = 1,01 g.
 * Solo se pesan botellas destapadas (las cerradas se cuentan aparte). El total se SUMA al conteo.
 */
import React, { useMemo, useState } from 'react';
import { Calculator, Loader2, Plus, X } from 'lucide-react';
import { calcularBotella, contenidoBotella, guardarLicor, unidadCalc, type ItemConteo, type PesoLicor } from '../../lib/conteos';

const num = (s: string) => {
  const n = Number(String(s).replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
};
const fmt = (n: number) => n.toLocaleString('es-CO', { maximumFractionDigits: 2 });
const NOMBRE_UNIDAD: Record<string, string> = { ONZA: 'onzas', ML: 'ml', GRAMOS: 'g', UNIDADES: 'botellas', COPA: 'copas (150 ml)', OTRA: '' };

/** Colores y emoji de cada sede (la calculadora se viste con los de la sede que cuenta). */
interface Tema {
  emoji: string;
  de: string; // color principal (botones, total)
  a: string; // segundo color del degradado
  suave: string; // fondo claro
  texto: string; // texto oscuro sobre el fondo claro
}
const TEMAS: { clave: RegExp; tema: Tema }[] = [
  { clave: /AMSTERDAM/, tema: { emoji: '🌷', de: '#c62828', a: '#ef6c00', suave: '#fff3e0', texto: '#8e2a0b' } },
  { clave: /LAURELES/, tema: { emoji: '🌿', de: '#2e7d32', a: '#7cb342', suave: '#f1f8e9', texto: '#1b5e20' } },
  { clave: /PROVENZA/, tema: { emoji: '🍇', de: '#6a1b9a', a: '#ab47bc', suave: '#f3e5f5', texto: '#4a148c' } },
  { clave: /DISTRITO VERA|VERA/, tema: { emoji: '🌺', de: '#ad1457', a: '#ec407a', suave: '#fce4ec', texto: '#880e4f' } },
  { clave: /MALANGA/, tema: { emoji: '🌴', de: '#00695c', a: '#26a69a', suave: '#e0f2f1', texto: '#004d40' } },
  { clave: /PLANTA|PRODUCCI/, tema: { emoji: '🏭', de: '#1565c0', a: '#42a5f5', suave: '#e3f2fd', texto: '#0d47a1' } },
];
const OTROS: Tema[] = [
  { emoji: '🌶️', de: '#d84315', a: '#ffa726', suave: '#fbe9e7', texto: '#bf360c' },
  { emoji: '🍋', de: '#827717', a: '#c0ca33', suave: '#f9fbe7', texto: '#5f5a0c' },
  { emoji: '🌊', de: '#0277bd', a: '#29b6f6', suave: '#e1f5fe', texto: '#01579b' },
];
export function temaDeSede(sede: string | undefined): Tema {
  const s = (sede ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  const t = TEMAS.find((x) => x.clave.test(s));
  if (t) return t.tema;
  let h = 0;
  for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return OTROS[h % OTROS.length];
}
/** Emoji según el licor. */
function emojiLicor(articulo: string, unidad: string) {
  const a = articulo.toUpperCase();
  if (/CERVEZA|BARRIL|CLUB COLOMBIA|AGUILA|CORONA|STELLA|HEINEKEN/.test(a)) return '🍺';
  if (/CHAMPA|ESPUMOSO|PROSECCO|CAVA/.test(a)) return '🍾';
  if (unidad === 'COPA' || /VINO|MALBEC|CABERNET|MERLOT|SAUVIGNON|CHARDONNAY|ROSADO|TINTO/.test(a)) return '🍷';
  if (/GINEBRA|GIN\b|VODKA|ABSOLUT|SMIRNOFF|GORDON|TANQUERAY|BOMBAY|HENDRICK|APEROL|CAMPARI|VERMOUTH|MARTINI/.test(a)) return '🍸';
  if (/TEQUILA|MEZCAL|PISCO|AGUARDIENTE/.test(a)) return '🌵';
  if (/WHISK|RON\b|BRANDY|COGNAC|BUCHANAN|JOHNNIE|OLD PARR/.test(a)) return '🥃';
  return '🍶';
}
/** Mensajito según cuánto queda en la botella. */
const humor = (p: number) => (p >= 0.85 ? 'casi llena 😎' : p >= 0.5 ? 'va por la mitad 🙂' : p >= 0.2 ? 'se está acabando 😬' : 'últimos tragos 🫣');

/** Botellita que se llena según lo que queda. */
const Botella: React.FC<{ pct: number; color: string }> = ({ pct, color }) => {
  const p = Math.max(0, Math.min(1, pct));
  return (
    <svg width="18" height="34" viewBox="0 0 18 34" aria-hidden="true" className="shrink-0">
      <defs>
        <clipPath id="cuerpo">
          <path d="M6 1h6v6c0 1 4 3 4 7v16a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V14c0-4 4-6 4-7z" />
        </clipPath>
      </defs>
      <g clipPath="url(#cuerpo)">
        <rect x="0" y="0" width="18" height="34" fill="#eceff1" />
        <rect x="0" y={34 - 26 * p} width="18" height={26 * p} fill={color} opacity="0.85" />
      </g>
      <path d="M6 1h6v6c0 1 4 3 4 7v16a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V14c0-4 4-6 4-7z" fill="none" stroke="#90a4ae" strokeWidth="1.2" />
    </svg>
  );
};

export const CalculadoraLicor: React.FC<{
  item: ItemConteo;
  sede?: string;
  peso: PesoLicor | undefined;
  /** Todas las botellas de la misma referencia (700, 750, 1750 ml…), para elegir cuál se pesa. */
  opciones?: PesoLicor[];
  puedeGuardarPeso: boolean;
  onSumar: (cantidad: number, detalle: Record<string, unknown>) => Promise<void>;
  onPesoGuardado: () => void;
  onCerrar: () => void;
}> = ({ item, sede, peso: pesoInicial, opciones = [], puedeGuardarPeso, onSumar, onPesoGuardado, onCerrar }) => {
  const unidad = unidadCalc(item.subarticulo);
  // Botella que se está pesando ahora (se puede cambiar si la referencia tiene varias presentaciones)
  const [peso, setPeso] = useState<PesoLicor | undefined>(pesoInicial ?? opciones[0]);
  const varias = opciones.length > 1;
  const tema = temaDeSede(sede);
  const licor = emojiLicor(item.articulo, unidad);
  const [vacio, setVacio] = useState(peso ? String(peso.peso_vacio_g) : '');
  const [ml, setMl] = useState(() => {
    const c = peso ? contenidoBotella(peso, item.articulo) : contenidoBotella({ contenido_ml: null }, item.articulo);
    return c ? String(c) : '';
  });
  const [guardarParaTodos, setGuardarParaTodos] = useState(!peso && puedeGuardarPeso);
  const [pesoActual, setPesoActual] = useState('');
  // Cada botella pesada guarda con qué datos de botella se calculó
  const [pesos, setPesos] = useState<{ g: number; datos: PesoLicor }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  // Solo el peso de la botella vacía es obligatorio; llena y ml son opcionales.
  const datos: PesoLicor | null = useMemo(() => {
    const v = num(vacio);
    const c = ml.trim() ? num(ml) : null;
    if (!(v > 0) || (c !== null && !(c > 0))) return null;
    return { articulo: (peso?.articulo ?? item.articulo).toUpperCase(), peso_vacio_g: v, peso_lleno_g: null, contenido_ml: c };
  }, [vacio, ml, item.articulo, peso?.articulo]);

  const elegirBotella = (articulo: string) => {
    const p = opciones.find((o) => o.articulo === articulo);
    if (!p) return;
    setPeso(p);
    setVacio(String(p.peso_vacio_g));
    const c = contenidoBotella(p, p.articulo);
    setMl(c ? String(c) : '');
    setError(null);
  };
  const etiqueta = (p: PesoLicor) => {
    const c = contenidoBotella(p, p.articulo);
    return `${c ? `${fmt(c)} ml` : 'sin ml'} · vacía ${fmt(p.peso_vacio_g)} g — ${p.articulo}`;
  };

  const abiertas = pesos.map((x) => ({ g: x.g, nombre: x.datos.articulo, ...calcularBotella(x.datos, x.g, unidad, x.datos.articulo) }));
  const faltaContenido = abiertas.some((a) => !Number.isFinite(a.valor));
  const total = Math.round(abiertas.reduce((s, a) => s + (Number.isFinite(a.valor) ? a.valor : 0), 0) * 100) / 100;
  // Cuánto queda de cada botella (si se sabe cuántos ml trae): para la botellita y el mensajito
  const pctDe = (mlQueda: number, d: PesoLicor) => {
    const mlB = contenidoBotella(d, d.articulo);
    return mlB ? mlQueda / mlB : null;
  };

  const agregarPeso = () => {
    const g = num(pesoActual);
    if (!(g > 0)) return setError('Escribe el peso de la botella en gramos.');
    if (!datos) return setError('Falta el peso de la botella vacía.');
    if (g < datos.peso_vacio_g * 0.9) return setError('Ese peso es menor que la botella vacía: revisa la báscula o los datos.');
    setError(null);
    setPesos([...pesos, { g, datos }]);
    setPesoActual('');
  };

  const sumar = async () => {
    if (!datos) return setError('Falta el peso de la botella vacía.');
    if (unidad === 'OTRA') return setError(`La calculadora no convierte a "${item.subarticulo}". Cuenta este artículo a mano.`);
    if (faltaContenido) return setError('Escribe cuántos ml trae la botella.');
    if (!pesos.length) return setError('Agrega al menos una botella pesada.');
    setOcupado(true);
    setError(null);
    try {
      if (guardarParaTodos && puedeGuardarPeso) {
        await guardarLicor(peso?.articulo ?? null, {
          ...datos,
          codigo: peso?.codigo ?? item.codigo ?? null,
          unidad: peso?.unidad ?? unidad,
        });
        onPesoGuardado();
      }
      await onSumar(total, {
        calculadora: true,
        pesos_g: pesos.map((x) => x.g),
        ...(new Set(pesos.map((x) => x.datos.articulo)).size > 1 || varias
          ? { botellas: pesos.map((x) => ({ g: x.g, botella: x.datos.articulo, peso_vacio_g: x.datos.peso_vacio_g, contenido_ml: x.datos.contenido_ml })) }
          : {}),
        peso_vacio_g: datos.peso_vacio_g,
        peso_lleno_g: datos.peso_lleno_g,
        contenido_ml: datos.contenido_ml,
        regla: '1oz=31.25g; copa=150ml; cerveza 1ml=1.01g',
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
        className="w-full max-w-lg overflow-hidden rounded-lg bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative flex items-start justify-between gap-3 px-5 py-4 text-white" style={{ background: `linear-gradient(120deg, ${tema.de}, ${tema.a})` }}>
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white/20 text-[28px] leading-none" aria-hidden="true">
              {licor}
            </span>
            <div className="min-w-0">
              <h3 className="flex items-center gap-2 text-[17px] font-bold">
                <Calculator className="h-5 w-5" /> Calculadora de licores
              </h3>
              <p className="truncate text-xs text-white/90">{item.articulo}</p>
              <p className="mt-0.5 text-[11px] text-white/85">
                {tema.emoji} {sede ?? 'Sede'} · se cuenta en <b>{NOMBRE_UNIDAD[unidad] || item.subarticulo}</b>
              </p>
            </div>
          </div>
          <button onClick={onCerrar} aria-label="Cerrar" className="rounded-full p-1 text-white/90 hover:bg-white/20 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {/* Datos de la botella */}
          <div className="rounded-lg border p-3" style={{ background: tema.suave, borderColor: `${tema.de}33` }}>
            {varias && (
              <label className="mb-2 block text-[11px] text-text-secondary">
                🍾 ¿Qué botella vas a pesar? ({opciones.length} presentaciones de esta referencia)
                <select
                  value={peso?.articulo ?? ''}
                  onChange={(e) => elegirBotella(e.target.value)}
                  className="mt-1 h-10 w-full rounded-sm border-2 bg-white px-2 text-sm font-medium text-text-main"
                  style={{ borderColor: tema.de }}
                >
                  {opciones.map((o) => (
                    <option key={o.articulo} value={o.articulo}>
                      {etiqueta(o)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <p className="mb-2 text-xs font-medium" style={{ color: tema.texto }}>
              🍾 Datos de la botella {peso ? `(registrados${peso.articulo !== item.articulo.toUpperCase() ? ` como "${peso.articulo}"` : ''})` : '(no registrados: escribe al menos el peso vacía)'}
            </p>
            <div className={`grid gap-2 ${unidad === 'UNIDADES' ? 'grid-cols-2' : 'grid-cols-1'}`}>
              <label className="text-[11px] text-text-secondary">
                🫙 Vacía (g) *
                <input inputMode="decimal" value={vacio} onChange={(e) => setVacio(e.target.value)} readOnly={!!peso && !puedeGuardarPeso} className={campo} />
              </label>
              {unidad === 'UNIDADES' && (
              <label className="text-[11px] text-text-secondary">
                💧 Contenido (ml)
                <input inputMode="decimal" value={ml} onChange={(e) => setMl(e.target.value)} readOnly={!!peso && !puedeGuardarPeso} className={campo} />
              </label>
              )}
            </div>
            {datos && (
              <p className="mt-2 text-[11px] text-text-secondary">
                1 oz = 31,25 g · 1 copa = 150 ml · cerveza/barril 1 ml = 1,01 g.
              </p>
            )}
            {puedeGuardarPeso && (
              <label className="mt-2 flex items-center gap-2 text-[11px] text-text-secondary">
                <input type="checkbox" checked={guardarParaTodos} onChange={(e) => setGuardarParaTodos(e.target.checked)} />
                Guardar estos datos para todas las sedes
              </label>
            )}
          </div>


          {/* Botellas abiertas */}
          <div>
            <p className="text-xs text-text-secondary">⚖️ Pesa cada botella destapada (g). Pon la báscula en ceros (TARA) antes de ponerla.</p>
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
              <button
                type="button"
                onClick={agregarPeso}
                className="flex h-9 items-center gap-1 rounded-sm px-3 text-sm font-medium text-white shadow-sm hover:brightness-110"
                style={{ background: tema.de }}
              >
                <Plus className="h-4 w-4" /> Agregar
              </button>
            </div>
            {pesos.length > 0 && (
              <ul className="mt-2 space-y-1.5">
                {pesos.map(({ g, datos: d }, i) => {
                  const a = abiertas[i];
                  const pct = a ? pctDe(a.ml, d) : null;
                  return (
                    <li key={i} className="flex items-center gap-3 rounded-lg border border-linea px-3 py-2 text-xs">
                      {pct !== null ? <Botella pct={pct} color={tema.de} /> : <span className="text-lg">{licor}</span>}
                      <div className="min-w-0 flex-1">
                        <p className="tabular-nums text-text-secondary">
                          Botella {i + 1}: {fmt(g)} g − vacía = <b className="text-text-main">{a ? `${fmt(a.neto)} g` : '—'}</b>
                        </p>
                        {varias && (
                          <p className="truncate text-[11px] text-text-secondary">
                            {(() => {
                              const c = contenidoBotella(d, d.articulo);
                              return `${c ? `${fmt(c)} ml · ` : ''}${d.articulo}`;
                            })()}
                          </p>
                        )}
                        {pct !== null && <p className="text-[11px] text-text-secondary">{Math.round(Math.max(0, pct) * 100)}% · {humor(pct)}</p>}
                      </div>
                      <span className="whitespace-nowrap text-sm font-bold tabular-nums" style={{ color: tema.texto }}>
                        {a && Number.isFinite(a.valor) ? `${fmt(a.valor)} ${NOMBRE_UNIDAD[unidad]}` : '—'}
                      </span>
                      <button onClick={() => setPesos(pesos.filter((_, k) => k !== i))} aria-label="Quitar peso" className="text-text-secondary hover:text-[#d32f2f]">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {!pesos.length && (
              <p className="mt-3 rounded-lg border border-dashed border-linea py-4 text-center text-xs text-text-secondary">
                {licor} Aún no hay botellas pesadas. Escribe el peso y pulsa Enter.
              </p>
            )}
          </div>

          {error && <p className="rounded-sm bg-[#fdecea] px-3 py-2 text-sm text-[#b71c1c]">{error}</p>}

          <div className="flex items-center justify-between gap-3 rounded-lg px-4 py-3" style={{ background: tema.suave, border: `1px solid ${tema.de}33` }}>
            <div>
              <p className="text-[11px]" style={{ color: tema.texto }}>
                {pesos.length ? `🥂 Total de ${pesos.length} botella${pesos.length === 1 ? '' : 's'}` : 'Total a sumar'}
              </p>
              <p className="text-2xl font-extrabold tabular-nums" style={{ color: tema.texto }}>
                {fmt(total)} <span className="text-sm font-semibold">{NOMBRE_UNIDAD[unidad]}</span>
              </p>
            </div>
            <button
              onClick={sumar}
              disabled={ocupado || !datos || !pesos.length}
              className="flex h-11 items-center gap-2 rounded-full px-5 text-sm font-bold text-white shadow-md transition hover:scale-[1.03] hover:brightness-110 disabled:scale-100 disabled:opacity-50"
              style={{ background: `linear-gradient(120deg, ${tema.de}, ${tema.a})` }}
            >
              {ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : <span aria-hidden="true">✅</span>}
              Sumar al conteo
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
