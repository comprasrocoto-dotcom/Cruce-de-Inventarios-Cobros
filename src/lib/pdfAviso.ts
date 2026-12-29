/**
 * PDF de un aviso de calidad para enviar al proveedor: datos del producto,
 * motivo, descripción, fotos y un espacio para la respuesta del proveedor.
 */
import type { AvisoCalidad, Proveedor } from './calidad';
import { nombreProveedor } from './calidad';
import { enlaceFoto } from './fotos';

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const fechaLarga = (f: string) => (f ? `${Number(f.slice(8, 10))} de ${MESES[Number(f.slice(5, 7)) - 1]} de ${f.slice(0, 4)}` : '');
const capitalizar = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();

/** Descarga una foto (enlace temporal) y la deja lista para el PDF, achicada. */
async function fotoParaPdf(ruta: string): Promise<{ data: string; w: number; h: number } | null> {
  if (ruta.toLowerCase().endsWith('.pdf')) return null;
  try {
    const url = await enlaceFoto(ruta);
    const blob = await fetch(url).then((r) => {
      if (!r.ok) throw new Error(String(r.status));
      return r.blob();
    });
    const img = await createImageBitmap(blob);
    const escala = Math.min(1, 1400 / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * escala);
    c.height = Math.round(img.height * escala);
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return { data: c.toDataURL('image/jpeg', 0.85), w: c.width, h: c.height };
  } catch {
    return null;
  }
}

/** Busca el proveedor del aviso en el listado (para poner NIT y contacto). */
export function proveedorDelAviso(aviso: AvisoCalidad, lista: Proveedor[]): Proveedor | undefined {
  const n = aviso.proveedor.trim().toUpperCase();
  if (!n) return undefined;
  return lista.find((p) => nombreProveedor(p).toUpperCase() === n) ?? lista.find((p) => p.razon_social.toUpperCase() === n || p.nombre_comercial.toUpperCase() === n);
}

export async function descargarPdfAviso(aviso: AvisoCalidad, proveedor?: Proveedor) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
  const W = pdf.internal.pageSize.getWidth();
  const H = pdf.internal.pageSize.getHeight();
  const M = 15;
  const verde: [number, number, number] = [0, 121, 107];

  // Encabezado
  pdf.setFillColor(...verde);
  pdf.rect(0, 0, W, 30, 'F');
  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(18);
  pdf.text(`AVISO DE CALIDAD N° ${aviso.id}`, M, 14);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(10);
  pdf.text(`Restaurantes Rocoto · ${aviso.sede}`, M, 22);
  pdf.text(fechaLarga(aviso.fecha), W - M, 14, { align: 'right' });
  pdf.text(aviso.estado === 'CERRADO' ? 'Estado: cerrado' : 'Estado: abierto', W - M, 22, { align: 'right' });

  // Destinatario
  let y = 40;
  pdf.setTextColor(40, 40, 40);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.text('Señores:', M, y);
  pdf.setFont('helvetica', 'normal');
  const nombreProv = proveedor ? nombreProveedor(proveedor) : aviso.proveedor || 'Proveedor';
  pdf.text(pdf.splitTextToSize(nombreProv, W - 2 * M - 20), M + 20, y);
  y += 6;
  pdf.setFontSize(9);
  pdf.setTextColor(90, 90, 90);
  if (proveedor) {
    const datos = [
      proveedor.nit && `NIT ${proveedor.nit}`,
      proveedor.asesor && `Asesor: ${proveedor.asesor}`,
      proveedor.telefono && `Tel. ${proveedor.telefono}`,
      proveedor.correo,
    ].filter(Boolean).join('  ·  ');
    if (datos) {
      pdf.text(pdf.splitTextToSize(datos, W - 2 * M - 20), M + 20, y);
      y += 6;
    }
  }
  y += 2;
  pdf.setFontSize(10);
  pdf.setTextColor(40, 40, 40);
  const intro = pdf.splitTextToSize(
    `Les informamos que el siguiente producto, recibido en nuestra sede ${aviso.sede}, presenta una novedad de calidad. ` +
      'Agradecemos su revisión y respuesta indicando la acción a tomar (reposición, cambio o nota crédito).',
    W - 2 * M
  );
  pdf.text(intro, M, y);
  y += intro.length * 5 + 3;

  // Datos del aviso
  const filas: [string, string][] = [
    ['Producto', aviso.item],
    ['Referencia', aviso.codigo || '—'],
    ['Unidad de medida', capitalizar(aviso.unidad || '—')],
    ['Lote', aviso.lote || '—'],
    ['Cantidad afectada', aviso.cantidad === null ? '—' : `${aviso.cantidad.toLocaleString('es-CO')} ${aviso.unidad.toLowerCase()}`],
    ['Fecha', fechaLarga(aviso.fecha)],
    ['Motivo', capitalizar(aviso.motivo)],
    ['Descripción', aviso.notas || '—'],
    ['Reportado por', aviso.creado_por],
  ];
  if (aviso.estado === 'CERRADO' && aviso.cierre_nota) filas.push(['Resolución', aviso.cierre_nota]);
  autoTable(pdf, {
    startY: y,
    body: filas,
    theme: 'grid',
    margin: { left: M, right: M },
    styles: { fontSize: 10, cellPadding: 2.2, textColor: [40, 40, 40], lineColor: [210, 210, 210] },
    columnStyles: { 0: { cellWidth: 45, fontStyle: 'bold', fillColor: [224, 242, 241], textColor: [0, 77, 64] } },
  });
  y = (pdf as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;

  // Fotos (dos por fila)
  const fotos = (await Promise.all(aviso.fotos.map((f) => fotoParaPdf(f.ruta)))).filter(Boolean) as { data: string; w: number; h: number }[];
  if (fotos.length) {
    const nueva = (alto: number) => {
      if (y + alto > H - 20) {
        pdf.addPage();
        y = M;
      }
    };
    nueva(12);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(11);
    pdf.setTextColor(0, 77, 64);
    pdf.text(`Registro fotográfico (${fotos.length})`, M, y);
    y += 5;
    const ancho = (W - 2 * M - 6) / 2;
    const altoMax = 85;
    for (let i = 0; i < fotos.length; i += 2) {
      const par = fotos.slice(i, i + 2);
      const dims = par.map((f) => {
        const e = Math.min(ancho / f.w, altoMax / f.h);
        return { w: f.w * e, h: f.h * e };
      });
      const alto = Math.max(...dims.map((d) => d.h));
      nueva(alto + 4);
      par.forEach((f, j) => {
        const x = M + j * (ancho + 6) + (ancho - dims[j].w) / 2;
        pdf.addImage(f.data, 'JPEG', x, y, dims[j].w, dims[j].h);
        pdf.setDrawColor(210, 210, 210);
        pdf.rect(x, y, dims[j].w, dims[j].h);
      });
      y += alto + 5;
    }
  }

  // Respuesta del proveedor
  if (y + 45 > H - 15) {
    pdf.addPage();
    y = M;
  }
  y += 3;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.setTextColor(0, 77, 64);
  pdf.text('Respuesta del proveedor', M, y);
  pdf.setDrawColor(180, 180, 180);
  if (aviso.respuesta) {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(10);
    pdf.setTextColor(40, 40, 40);
    const lineas = pdf.splitTextToSize(`${aviso.respuesta_fecha ? fechaLarga(aviso.respuesta_fecha) + ': ' : ''}${aviso.respuesta}`, W - 2 * M);
    pdf.text(lineas, M, y + 7);
    y += 7 + lineas.length * 5 + 12;
  } else {
    for (let i = 1; i <= 3; i++) pdf.line(M, y + i * 8, W - M, y + i * 8);
    y += 34;
  }
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.setTextColor(90, 90, 90);
  pdf.line(M, y, M + 70, y);
  pdf.line(W - M - 50, y, W - M, y);
  pdf.text('Nombre y firma', M, y + 4);
  pdf.text('Fecha', W - M - 50, y + 4);

  // Pie de página
  const paginas = pdf.getNumberOfPages();
  for (let i = 1; i <= paginas; i++) {
    pdf.setPage(i);
    pdf.setFontSize(8);
    pdf.setTextColor(140, 140, 140);
    pdf.text(`Aviso de calidad N° ${aviso.id} · Restaurantes Rocoto · página ${i} de ${paginas}`, W / 2, H - 8, { align: 'center' });
  }

  const archivo = `Aviso de calidad ${aviso.id} - ${(proveedor?.nombre_comercial || proveedor?.razon_social || aviso.proveedor || aviso.item).replace(/[\\/:*?"<>|]/g, '').slice(0, 50)}.pdf`;
  pdf.save(archivo);
}
