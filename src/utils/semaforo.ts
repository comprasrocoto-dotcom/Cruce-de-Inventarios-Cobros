/**
 * Semáforo de confiabilidad, el mismo en toda la app.
 *
 * Por nivel (%):   Verde ≥ 95 "Confiable" · Amarillo 80–95 "Aceptable" · Rojo < 80 "Crítico".
 * Por artículo:    Verde = dentro del margen (unidades y copas exactas, onzas ±2,
 *                  gramos ±2,5% del teórico) · Amarillo = sobrante fuera del margen ·
 *                  Rojo = faltante fuera del margen (se cobra).
 */
export type Luz = 'verde' | 'amarillo' | 'rojo';

export const COLOR_LUZ: Record<Luz, string> = { verde: '#2e7d32', amarillo: '#f9a825', rojo: '#d32f2f' };
export const FONDO_LUZ: Record<Luz, string> = { verde: '#e8f5e9', amarillo: '#fff8e1', rojo: '#fdecea' };
export const TEXTO_LUZ: Record<Luz, string> = { verde: '#1b5e20', amarillo: '#8d6e00', rojo: '#b71c1c' };

export const luzNivel = (n: number): Luz => (n >= 95 ? 'verde' : n >= 80 ? 'amarillo' : 'rojo');
export const ETIQUETA_NIVEL: Record<Luz, string> = { verde: 'Confiable', amarillo: 'Aceptable', rojo: 'Crítico' };

/** `fuera` = cantidad que se sale del margen, con signo (negativo = faltante). */
export const luzArticulo = (fuera: number): Luz => (fuera < 0 ? 'rojo' : fuera > 0 ? 'amarillo' : 'verde');
export const ETIQUETA_ARTICULO: Record<Luz, string> = { verde: 'En margen', amarillo: 'Sobrante', rojo: 'Faltante' };

export const colorNivel = (n: number) => COLOR_LUZ[luzNivel(n)];
export const fondoNivel = (n: number) => FONDO_LUZ[luzNivel(n)];
