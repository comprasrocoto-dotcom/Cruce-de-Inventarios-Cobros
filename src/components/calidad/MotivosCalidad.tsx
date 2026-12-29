/** Motivos de Avisos de calidad: crear, renombrar y activar/desactivar (propios, no los de Bajas). */
import React, { useEffect, useState } from 'react';
import { Check, Loader2, Pencil, Plus, X } from 'lucide-react';
import { guardarMotivoCalidad, leerMotivosCalidad, type MotivoCalidad } from '../../lib/calidad';

const capitalizar = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();

export const MotivosCalidad: React.FC = () => {
  const [motivos, setMotivos] = useState<MotivoCalidad[] | null>(null);
  const [nuevo, setNuevo] = useState('');
  const [editando, setEditando] = useState<{ anterior: string; nombre: string } | null>(null);
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cargar = () => leerMotivosCalidad().then(setMotivos).catch((e) => setError((e as Error).message));
  useEffect(() => {
    cargar();
  }, []);

  const hacer = async (fn: () => Promise<void>) => {
    setTrabajando(true);
    setError(null);
    try {
      await fn();
      await cargar();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setTrabajando(false);
    }
  };

  return (
    <section className="rounded border border-linea bg-white shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
      <div className="border-b border-linea px-4 py-2.5">
        <h3 className="text-[15px] font-medium">Motivos de los avisos de calidad</h3>
        <p className="text-[12px] text-text-secondary">Son propios de este módulo: cambiarlos no afecta los motivos de Bajas. Desactiva los que no quieras ver al registrar.</p>
      </div>
      <div className="space-y-3 p-4">
        {error && <p className="rounded-sm bg-[#fdecea] px-3 py-2 text-sm text-[#b71c1c]">{error}</p>}
        <form
          className="flex max-w-lg gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (nuevo.trim()) hacer(() => guardarMotivoCalidad(nuevo, true)).then(() => setNuevo(''));
          }}
        >
          <input value={nuevo} onChange={(e) => setNuevo(e.target.value)} placeholder="Nuevo motivo, ej.: producto congelado y descongelado" className="h-10 flex-1 rounded-sm border border-linea px-2.5 text-sm" />
          <button type="submit" disabled={!nuevo.trim() || trabajando} className="flex h-10 items-center gap-1.5 rounded-sm bg-[#00796b] px-4 text-sm font-bold text-white disabled:opacity-50">
            <Plus className="h-4 w-4" /> Agregar
          </button>
        </form>
        {!motivos ? (
          <p className="flex items-center gap-2 text-sm text-text-secondary">
            <Loader2 className="h-4 w-4 animate-spin" /> Cargando…
          </p>
        ) : (
          <ul className="max-w-2xl divide-y divide-linea rounded-sm border border-linea">
            {motivos.map((m) => (
              <li key={m.nombre} className={`flex items-center gap-3 px-3 py-2 text-sm ${m.activo ? '' : 'bg-[#fafafa] text-text-secondary'}`}>
                {editando?.anterior === m.nombre ? (
                  <form
                    className="flex flex-1 gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      hacer(() => guardarMotivoCalidad(editando.nombre, m.activo, m.nombre)).then(() => setEditando(null));
                    }}
                  >
                    <input autoFocus value={editando.nombre} onChange={(e) => setEditando({ ...editando, nombre: e.target.value })} className="h-8 flex-1 rounded-sm border border-linea px-2" />
                    <button type="submit" aria-label="Guardar nombre" disabled={trabajando} className="text-[#2e7d32]">
                      <Check className="h-4 w-4" />
                    </button>
                    <button type="button" aria-label="Cancelar" onClick={() => setEditando(null)} className="text-text-secondary">
                      <X className="h-4 w-4" />
                    </button>
                  </form>
                ) : (
                  <>
                    <span className={`flex-1 ${m.activo ? '' : 'line-through'}`}>{capitalizar(m.nombre)}</span>
                    <span className="text-[11px] text-text-secondary">{m.usos ? `${m.usos} aviso(s)` : ''}</span>
                    <button onClick={() => setEditando({ anterior: m.nombre, nombre: m.nombre })} aria-label={`Renombrar ${m.nombre}`} className="text-text-secondary hover:text-[#00796b]">
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <label className="flex cursor-pointer items-center gap-1.5 text-[12px]">
                      <input type="checkbox" checked={m.activo} disabled={trabajando} onChange={(e) => hacer(() => guardarMotivoCalidad(m.nombre, e.target.checked))} />
                      Activo
                    </label>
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
