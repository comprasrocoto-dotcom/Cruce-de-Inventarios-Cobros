/**
 * Empareja el nombre de un licor del inventario (HioPOS) con el nombre que trae
 * la tabla de pesos, que a veces se escribe distinto: "CAMPARI 750" ↔
 * "CAMPARI 750 ML", "BUCHANANS DELUXE AGED 12 YEARS 0.750L", "RON ZACAPA 23
 * AÑOS 70OML" ↔ "RON ZACAPA 23 AÑOS 700ML".
 *
 * Regla: primero el nombre exacto; si no, se comparan las palabras (sin
 * tildes ni medidas) y el tamaño de la botella. Solo se acepta si las palabras
 * coinciden en buena parte y el tamaño no contradice.
 */

const SOBRAN = new Set(['X', 'ML', 'CC', 'L', 'CL', 'M', 'DE', 'LA', 'EL', 'Y', 'BOT', 'BOTELLA', 'ORIGINAL', 'LICOR', 'VINO', 'WHISKY', 'WHISKEY', 'TEQ', 'TEQUILA', 'ANOS', 'YEARS', 'AGED', 'YO', 'TTO', 'TINTO']);

const sinTildes = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Tamaño en ml que se lee del nombre (o null). */
export const tamanoMl = (nombre: string): number | null => {
  const s = sinTildes(nombre.toUpperCase()).replace(/(\d)O(ML)/g, '$10$2'); // 70OML → 700ML
  let m = s.match(/(\d+(?:[.,]\d+)?)\s*(ML|CC|M)\b/);
  if (m) return Math.round(Number(m[1].replace(',', '.')));
  m = s.match(/(\d+(?:[.,]\d+)?)\s*CL\b/);
  if (m) return Math.round(Number(m[1].replace(',', '.')) * 10);
  m = s.match(/(\d+(?:[.,]\d+)?)\s*(L|LT|LTS)\b/);
  if (m) {
    const n = Number(m[1].replace(',', '.'));
    return Math.round(n <= 5 ? n * 1000 : n); // 0,75L → 750; 1000L (mal escrito) → 1000
  }
  m = s.match(/(?:X|\*)\s*(\d{3,4})\b/) ?? s.match(/\b(350|375|500|700|750|970|980|990|1000|1500|1750)\b/);
  return m ? Number(m[1]) : null;
};

export const palabras = (nombre: string) => {
  const t = tamanoMl(nombre);
  return new Set(
    sinTildes(nombre.toUpperCase())
      .replace(/(\d)O(ML)/g, '$10$2')
      .replace(/[^A-Z0-9 ]/g, ' ')
      .split(/\s+/)
      .map((w) => w.replace(/^(\d+)(YO|ANOS)$/, '$1'))
      .filter((w) => w && !SOBRAN.has(w) && !/^\d+(ML|CC|L|CL|M|LT)$/.test(w) && !/^0\d*L?$/.test(w) && !(t && /^\d+$/.test(w) && Math.abs(Number(w) - t) < 1))
  );
};

/** Clave exacta normalizada. */
export const claveLicor = (nombre: string) => sinTildes(nombre.toUpperCase()).replace(/[^A-Z0-9]/g, '');

export function emparejarLicor<T>(articulo: string, pesos: Map<string, T>): { peso: T; nombre: string; exacto: boolean } | null {
  const exacto = pesos.get(articulo.toUpperCase());
  if (exacto) return { peso: exacto, nombre: articulo.toUpperCase(), exacto: true };
  const clave = claveLicor(articulo);
  const pa = palabras(articulo);
  const ta = tamanoMl(articulo);
  let mejor: { peso: T; nombre: string; puntaje: number } | null = null;
  for (const [nombre, peso] of pesos) {
    if (claveLicor(nombre) === clave) return { peso, nombre, exacto: false };
    const tb = tamanoMl(nombre);
    if (ta && tb && Math.abs(ta - tb) > 60) continue; // otra presentación
    const pb = palabras(nombre);
    if (!pa.size || !pb.size) continue;
    let comunes = 0;
    for (const w of pa) if (pb.has(w)) comunes++;
    const puntaje = comunes / Math.max(pa.size, pb.size);
    const cubre = comunes / Math.min(pa.size, pb.size);
    // Todas las palabras del nombre más corto están en el otro, y o bien son 2+ palabras o el tamaño coincide.
    const ok = cubre === 1 && (comunes >= 2 || (ta !== null && tb !== null)) || puntaje >= 0.75;
    if (ok && (!mejor || puntaje > mejor.puntaje)) mejor = { peso, nombre, puntaje };
  }
  return mejor ? { peso: mejor.peso, nombre: mejor.nombre, exacto: false } : null;
}
