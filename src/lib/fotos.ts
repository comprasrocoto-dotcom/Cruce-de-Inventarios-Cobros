/**
 * Fotos de soporte (Bajas y Avisos de calidad). Se guardan en el almacenamiento
 * privado «cruce-soportes» de Supabase y se ven con enlaces temporales.
 * Carpetas: bajas/<reporte>/… y calidad/<aviso>/…
 */
import { supabase } from './supabase';

const BUCKET = 'cruce-soportes';

/** Achica una foto del celular (máx. 1600 px, JPEG) para que suba rápido. Los PDF y lo que no se pueda leer van tal cual. */
async function achicarFoto(archivo: File): Promise<Blob> {
  if (!archivo.type.startsWith('image/') || archivo.size < 400_000) return archivo;
  try {
    const img = await createImageBitmap(archivo);
    const escala = Math.min(1, 1600 / Math.max(img.width, img.height));
    const lienzo = document.createElement('canvas');
    lienzo.width = Math.round(img.width * escala);
    lienzo.height = Math.round(img.height * escala);
    lienzo.getContext('2d')!.drawImage(img, 0, 0, lienzo.width, lienzo.height);
    const blob = await new Promise<Blob | null>((ok) => lienzo.toBlob(ok, 'image/jpeg', 0.82));
    return blob && blob.size < archivo.size ? blob : archivo;
  } catch {
    return archivo;
  }
}

/** Sube un archivo a la carpeta y devuelve su ruta. */
export async function subirFoto(carpeta: string, a: File): Promise<string> {
  const cuerpo = await achicarFoto(a);
  const achicada = cuerpo !== a;
  const ext = a.type === 'application/pdf' ? 'pdf' : achicada ? 'jpg' : (a.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
  const ruta = `${carpeta}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET).upload(ruta, cuerpo, { contentType: achicada ? 'image/jpeg' : a.type || 'image/jpeg', upsert: false });
  if (error) throw new Error(`No se pudo subir «${a.name}»: ${error.message}`);
  return ruta;
}

/** Enlace temporal (1 hora) para ver la foto. */
export async function enlaceFoto(ruta: string): Promise<string> {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(ruta, 3600);
  if (error || !data) throw new Error(error?.message ?? 'No se pudo abrir la foto');
  return data.signedUrl;
}

export async function borrarFotos(rutas: string[]) {
  if (rutas.length) await supabase.storage.from(BUCKET).remove(rutas);
}
