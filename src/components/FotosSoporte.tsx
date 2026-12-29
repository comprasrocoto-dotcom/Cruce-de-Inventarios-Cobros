/**
 * Fotos de soporte (Bajas y Avisos de calidad): elegir antes de guardar, ver, agregar
 * (cámara o galería) y borrar. Los archivos quedan en el almacenamiento privado de
 * Supabase y se ven con enlaces temporales.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Camera, FileText, Loader2, Trash2, X } from 'lucide-react';
import { enlaceFoto } from '../lib/fotos';

export interface FotoSoporte {
  id: number;
  ruta: string;
  nombre: string;
  subido_por: string;
  subido_en: string;
  tipo?: string;
}

const ACEPTA = 'image/*,application/pdf';

/** Botón para elegir fotos antes de guardar la baja (se suben al guardar). */
export const ElegirFotos: React.FC<{ archivos: File[]; onCambio: (a: File[]) => void; disabled?: boolean }> = ({ archivos, onCambio, disabled }) => {
  const ref = useRef<HTMLInputElement>(null);
  const [vistas, setVistas] = useState<string[]>([]);
  useEffect(() => {
    const urls = archivos.map((a) => (a.type.startsWith('image/') ? URL.createObjectURL(a) : ''));
    setVistas(urls);
    return () => urls.forEach((u) => u && URL.revokeObjectURL(u));
  }, [archivos]);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input
        ref={ref}
        type="file"
        accept={ACEPTA}
        multiple
        hidden
        onChange={(e) => {
          const nuevos: File[] = Array.from(e.target.files ?? []);
          if (nuevos.length) onCambio([...archivos, ...nuevos].slice(0, 10));
          e.target.value = '';
        }}
      />
      <button
        type="button"
        disabled={disabled}
        onClick={() => ref.current?.click()}
        className="flex h-10 items-center gap-2 rounded-sm border border-linea bg-white px-3 text-sm font-medium hover:bg-[#fafafa] disabled:opacity-50"
      >
        <Camera className="h-4 w-4" /> Foto de soporte{archivos.length ? ` (${archivos.length})` : ''}
      </button>
      {archivos.map((a, i) => (
        <span key={i} className="relative">
          {vistas[i] ? (
            <img src={vistas[i]} alt={a.name} className="h-10 w-10 rounded-sm border border-linea object-cover" />
          ) : (
            <span className="flex h-10 w-10 items-center justify-center rounded-sm border border-linea bg-[#fafafa]" title={a.name}>
              <FileText className="h-4 w-4 text-text-secondary" />
            </span>
          )}
          <button
            type="button"
            onClick={() => onCambio(archivos.filter((_, j) => j !== i))}
            aria-label={`Quitar ${a.name}`}
            className="absolute -top-1.5 -right-1.5 rounded-full bg-white text-text-secondary shadow hover:text-[#d32f2f]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </span>
      ))}
    </div>
  );
};

/** Miniatura que pide su enlace temporal al aparecer. */
const Miniatura: React.FC<{ s: FotoSoporte; onAbrir: (url: string) => void }> = ({ s, onAbrir }) => {
  const [url, setUrl] = useState<string | null>(null);
  const [fallo, setFallo] = useState(false);
  const esPdf = s.ruta.toLowerCase().endsWith('.pdf');
  useEffect(() => {
    let vivo = true;
    enlaceFoto(s.ruta)
      .then((u) => vivo && setUrl(u))
      .catch(() => vivo && setFallo(true));
    return () => {
      vivo = false;
    };
  }, [s.ruta]);
  if (fallo) return <span className="flex h-24 w-24 items-center justify-center rounded-sm border border-linea text-[11px] text-text-secondary">No disponible</span>;
  if (!url) return <span className="flex h-24 w-24 items-center justify-center rounded-sm border border-linea"><Loader2 className="h-4 w-4 animate-spin text-text-secondary" /></span>;
  return (
    <button type="button" onClick={() => (esPdf ? window.open(url, '_blank', 'noopener') : onAbrir(url))} title={s.nombre} className="block">
      {esPdf ? (
        <span className="flex h-24 w-24 flex-col items-center justify-center gap-1 rounded-sm border border-linea bg-[#fafafa] text-[11px] text-text-secondary">
          <FileText className="h-6 w-6" /> PDF
        </span>
      ) : (
        <img src={url} alt={s.nombre || 'Soporte'} className="h-24 w-24 rounded-sm border border-linea object-cover hover:opacity-90" />
      )}
    </button>
  );
};

/** Ventana con las fotos de un reporte de baja o de un aviso de calidad. */
export const VentanaSoportes: React.FC<{
  titulo: string;
  soportes: FotoSoporte[];
  puedeSubir: boolean;
  puedeBorrarTodo: boolean;
  miCorreo: string;
  /** Sube los archivos; devuelve cuántos subieron. */
  subir: (archivos: File[]) => Promise<number>;
  borrar: (id: number) => Promise<void>;
  onCambio: (msg: string) => Promise<void>;
  onCerrar: () => void;
  vacio?: string;
  /** Título de la ventana (por defecto «Fotos de soporte»). */
  tituloVentana?: string;
  textoAgregar?: string;
  /** Contenido extra arriba de las fotos (ej.: el texto de la respuesta). */
  encabezado?: React.ReactNode;
}> = ({ titulo, soportes, puedeSubir, puedeBorrarTodo, miCorreo, subir: subirFn, borrar: borrarFn, onCambio, onCerrar, vacio, tituloVentana, textoAgregar, encabezado }) => {
  const ref = useRef<HTMLInputElement>(null);
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [grande, setGrande] = useState<string | null>(null);
  const [confirmar, setConfirmar] = useState<number | null>(null);

  const subir = async (archivos: File[]) => {
    if (!archivos.length) return;
    setTrabajando(true);
    setError(null);
    try {
      const n = await subirFn(archivos);
      await onCambio(`${n} archivo(s) agregado(s).`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setTrabajando(false);
    }
  };
  const borrar = async (id: number) => {
    setTrabajando(true);
    setError(null);
    try {
      await borrarFn(id);
      setConfirmar(null);
      await onCambio('Soporte eliminado.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setTrabajando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3" onClick={onCerrar}>
      <div role="dialog" aria-label="Fotos de soporte" className="max-h-[90vh] w-full max-w-xl overflow-auto rounded bg-white p-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h3 className="font-bold">{tituloVentana ?? 'Fotos de soporte'}</h3>
            <p className="text-[12px] text-text-secondary">{titulo}</p>
          </div>
          <button onClick={onCerrar} aria-label="Cerrar" className="text-text-secondary hover:text-text-primary">
            <X className="h-5 w-5" />
          </button>
        </div>
        {error && <p className="mb-3 rounded-sm bg-[#fdecea] px-3 py-2 text-sm text-[#b71c1c]">{error}</p>}
        {encabezado}
        {!soportes.length ? (
          <p className="rounded-sm border border-dashed border-linea p-6 text-center text-sm text-text-secondary">{vacio ?? 'Todavía no tiene fotos de soporte.'}</p>
        ) : (
          <div className="flex flex-wrap gap-3">
            {soportes.map((s) => (
              <div key={s.id} className="w-24">
                <Miniatura s={s} onAbrir={setGrande} />
                <p className="mt-1 truncate text-[10px] text-text-secondary" title={`${s.subido_por} · ${new Date(s.subido_en).toLocaleString('es-CO')}`}>
                  {new Date(s.subido_en).toLocaleDateString('es-CO')} · {s.subido_por.split('@')[0]}
                </p>
                {(puedeBorrarTodo || (miCorreo && s.subido_por === miCorreo)) &&
                  (confirmar === s.id ? (
                    <span className="flex gap-2 text-[11px]">
                      <button onClick={() => borrar(s.id)} disabled={trabajando} className="font-medium text-[#d32f2f]">
                        Borrar
                      </button>
                      <button onClick={() => setConfirmar(null)} className="text-text-secondary underline">
                        No
                      </button>
                    </span>
                  ) : (
                    <button onClick={() => setConfirmar(s.id)} className="flex items-center gap-1 text-[11px] text-text-secondary hover:text-[#d32f2f]">
                      <Trash2 className="h-3 w-3" /> Borrar
                    </button>
                  ))}
              </div>
            ))}
          </div>
        )}
        {puedeSubir && (
          <div className="mt-4 border-t border-linea pt-3">
            <input
              ref={ref}
              type="file"
              accept={ACEPTA}
              multiple
              hidden
              onChange={(e) => {
                const a: File[] = Array.from(e.target.files ?? []);
                e.target.value = '';
                subir(a);
              }}
            />
            <button
              onClick={() => ref.current?.click()}
              disabled={trabajando}
              className="flex h-10 items-center gap-2 rounded-sm bg-[#c62828] px-4 text-sm font-bold text-white hover:bg-[#b71c1c] disabled:opacity-50"
            >
              {trabajando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />} {textoAgregar ?? 'Agregar foto'}
            </button>
            <p className="mt-1.5 text-[11px] text-text-secondary">Desde el celular puedes tomar la foto con la cámara. Las fotos se guardan privadas: solo las ven quienes tienen acceso a esa sede.</p>
          </div>
        )}
      </div>
      {grande && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-3" onClick={(e) => { e.stopPropagation(); setGrande(null); }}>
          <img src={grande} alt="Soporte" className="max-h-full max-w-full rounded" />
        </div>
      )}
    </div>
  );
};
