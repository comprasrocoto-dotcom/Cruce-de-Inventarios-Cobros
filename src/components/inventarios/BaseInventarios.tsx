/**
 * Base de inventarios (administrador y editor):
 *  1. Centro de costo de cada referencia: se sube la base (Referencia + Departamento)
 *     y la app pone el área (Bar, Cocina, Aseo, Empaque) a cada producto, también en
 *     los inventarios que estén abiertos.
 *  2. Lista del inventario cíclico por marca (ROCOTO, MALANGA…): se sube el archivo
 *     de HioPOS con los productos que se cuentan cada semana.
 */
import React, { useEffect, useState } from 'react';
import { ArrowLeft, Loader2, Upload } from 'lucide-react';
import {
  AREAS,
  contarCentros,
  guardarCentros,
  guardarCiclico,
  leerBaseCentros,
  leerCiclicos,
  leerStockHioPOS,
} from '../../lib/conteos';

const COLOR_AREA: Record<string, string> = { Bar: '#6a1b9a', Cocina: '#ef6c00', Aseo: '#00838f', Empaque: '#5d4037' };

const Tarjeta: React.FC<{ titulo: string; children: React.ReactNode }> = ({ titulo, children }) => (
  <div className="rounded border border-linea bg-white p-5 shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
    <h3 className="mb-1 text-[16px] font-medium text-tinta">{titulo}</h3>
    {children}
  </div>
);

const Subir: React.FC<{ texto: string; ocupado: boolean; onArchivo: (f: File) => void }> = ({ texto, ocupado, onArchivo }) => (
  <label className="mt-3 flex cursor-pointer items-center gap-3 rounded border border-dashed border-marca bg-marca-suave/40 px-4 py-3 text-sm text-tinta hover:bg-marca-suave">
    {ocupado ? <Loader2 className="h-5 w-5 animate-spin text-marca" /> : <Upload className="h-5 w-5 text-marca" />}
    {texto}
    <input
      type="file"
      accept=".xlsx,.xls,.csv,.txt"
      className="sr-only"
      onChange={(e) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (f) onArchivo(f);
      }}
    />
  </label>
);

export const BaseInventarios: React.FC<{ onVolver: () => void }> = ({ onVolver }) => {
  const [centros, setCentros] = useState<Record<string, number> | null>(null);
  const [ciclicos, setCiclicos] = useState<Awaited<ReturnType<typeof leerCiclicos>> | null>(null);
  const [marca, setMarca] = useState('ROCOTO');
  const [ocupado, setOcupado] = useState<'base' | 'ciclico' | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cargar = () => {
    contarCentros().then(setCentros).catch((e) => setError((e as Error).message));
    leerCiclicos().then(setCiclicos).catch((e) => setError((e as Error).message));
  };
  useEffect(cargar, []);

  const correr = async (cual: 'base' | 'ciclico', fn: () => Promise<string>) => {
    setOcupado(cual);
    setError(null);
    setAviso(null);
    try {
      setAviso(await fn());
      cargar();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setOcupado(null);
    }
  };

  const subirBase = (f: File) =>
    correr('base', async () => {
      const { filas, sinArea } = await leerBaseCentros(f);
      if (!filas.length) throw new Error('El archivo no trae referencias con centro de costo.');
      const n = await guardarCentros(filas);
      return `Listo: ${filas.length} referencias con su centro de costo.${n ? ` Se actualizaron ${n} productos de inventarios abiertos.` : ''}${sinArea ? ` ${sinArea} filas sin centro de costo se saltaron.` : ''}`;
    });

  const subirCiclico = (f: File) =>
    correr('ciclico', async () => {
      if (!marca.trim()) throw new Error('Escribe la marca (ej.: ROCOTO o MALANGA).');
      const filas = await leerStockHioPOS(f);
      const n = await guardarCiclico(
        marca,
        filas.filter((x) => x.codigo).map((x) => ({ codigo: x.codigo!, articulo: x.articulo }))
      );
      return `Lista cíclica de ${marca.trim().toUpperCase()}: ${n} productos (reemplaza la anterior).`;
    });

  const total = centros ? (Object.values(centros) as number[]).reduce((a, b) => a + b, 0) : 0;
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <button onClick={onVolver} className="flex h-9 items-center gap-1 rounded-sm border border-linea bg-white px-3 text-sm text-text-secondary hover:text-text-main">
          <ArrowLeft className="h-4 w-4" /> Inventarios
        </button>
        <div>
          <h2 className="text-[19px] font-medium text-tinta">Base y cíclicos</h2>
          <p className="text-xs text-text-secondary">Lo que se sube aquí decide qué cuenta cada área y qué entra en el inventario cíclico.</p>
        </div>
      </div>
      {aviso && <p className="rounded-sm bg-[#e8f5e9] px-3 py-2 text-sm text-[#1b5e20]">{aviso}</p>}
      {error && <p className="rounded-sm bg-[#fdecea] px-3 py-2 text-sm text-[#b71c1c]">{error}</p>}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Tarjeta titulo="Centro de costo por referencia">
          <p className="text-xs text-text-secondary">
            Sube la base de inventarios (Excel o CSV con <b>Referencia</b>, <b>Artículo</b> y <b>Departamento</b> o <b>Centro de costos</b>).
            Cada producto queda en Bar, Cocina, Aseo o Empaque y cada usuario cuenta solo sus áreas (se asignan en Usuarios).
          </p>
          {centros === null ? (
            <Loader2 className="mt-3 h-5 w-5 animate-spin text-marca" />
          ) : (
            <div className="mt-3 flex flex-wrap gap-2">
              {AREAS.map((a) => (
                <span key={a} className="rounded-full px-2.5 py-1 text-xs font-medium text-white" style={{ background: COLOR_AREA[a] }}>
                  {a}: {centros[a] ?? 0}
                </span>
              ))}
              <span className="px-1 py-1 text-xs text-text-secondary">{total} referencias</span>
            </div>
          )}
          <Subir texto="Subir base de inventarios" ocupado={ocupado === 'base'} onArchivo={subirBase} />
        </Tarjeta>

        <Tarjeta titulo="Lista del inventario cíclico">
          <p className="text-xs text-text-secondary">
            Una lista por marca: la sede usa la de la marca con la que empieza su nombre (ROCOTO LAURELES → ROCOTO). Sube el
            archivo de HioPOS con los productos del cíclico; reemplaza la lista de esa marca.
          </p>
          {ciclicos === null ? (
            <Loader2 className="mt-3 h-5 w-5 animate-spin text-marca" />
          ) : (
            <div className="mt-3 flex flex-wrap gap-2">
              {[...ciclicos.entries()].map(([m, l]) => (
                <span key={m} className="rounded-full bg-[#ede7f6] px-2.5 py-1 text-xs font-medium text-[#4527a0]">
                  {m}: {l.length} productos
                </span>
              ))}
              {!ciclicos.size && <span className="text-xs text-text-secondary">Aún no hay listas.</span>}
            </div>
          )}
          <label className="mt-3 block text-xs text-text-secondary">
            Marca
            <input
              list="marcas-ciclico"
              value={marca}
              onChange={(e) => setMarca(e.target.value)}
              className="mt-1 block h-9 w-56 rounded-sm border border-linea bg-white px-2.5 text-sm uppercase"
            />
            <datalist id="marcas-ciclico">
              {[...(ciclicos?.keys() ?? [])].map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
          </label>
          <Subir texto={`Subir lista cíclica de ${marca.trim().toUpperCase() || '…'}`} ocupado={ocupado === 'ciclico'} onArchivo={subirCiclico} />
        </Tarjeta>
      </div>
    </div>
  );
};
