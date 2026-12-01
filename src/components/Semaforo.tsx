import React from 'react';
import { COLOR_LUZ, FONDO_LUZ, TEXTO_LUZ, type Luz } from '../utils/semaforo';

/** Punto de color + etiqueta. `soloPunto` para celdas estrechas. */
export const Semaforo: React.FC<{ luz: Luz; etiqueta?: string; soloPunto?: boolean; title?: string }> = ({ luz, etiqueta, soloPunto, title }) =>
  soloPunto ? (
    <span title={title ?? etiqueta} aria-label={etiqueta} className="inline-block h-3 w-3 rounded-full align-middle" style={{ background: COLOR_LUZ[luz] }} />
  ) : (
    <span
      title={title}
      className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap"
      style={{ background: FONDO_LUZ[luz], color: TEXTO_LUZ[luz] }}
    >
      <span className="h-2.5 w-2.5 rounded-full" style={{ background: COLOR_LUZ[luz] }} />
      {etiqueta}
    </span>
  );

/** Las tres luces, la activa encendida (para el KPI de nivel). */
export const SemaforoTriple: React.FC<{ luz: Luz }> = ({ luz }) => (
  <span className="inline-flex items-center gap-1 rounded-full bg-[#263238] px-1.5 py-1" aria-label={`Semáforo ${luz}`}>
    {(['rojo', 'amarillo', 'verde'] as Luz[]).map((l) => (
      <span key={l} className="h-3 w-3 rounded-full" style={{ background: COLOR_LUZ[l], opacity: l === luz ? 1 : 0.22 }} />
    ))}
  </span>
);
