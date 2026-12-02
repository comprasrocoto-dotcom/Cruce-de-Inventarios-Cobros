/*
 * Ayudante del bot de HioPOS (lo carga el bot dentro de la página de HioPOS).
 *
 *  - Toma la sesión que ya está abierta en el navegador (nunca usa ni pide la clave).
 *  - Baja el stock por almacén con la misma consulta que usa la pantalla
 *    Estadística → Stocks → Stock actual → Por artículo.
 *  - Habla con la web del Cruce (Supabase) con la llave del bot.
 *  - Arma el CSV "Codigo de barras;Contado" y lo pone en el selector de archivo
 *    del diálogo "Parsear CSV" de HioPOS (Inventarios → Importar líneas).
 *
 * Uso (desde la consola de la página de HioPOS):
 *   eval(await (await fetch('https://cruce-de-inventarios-cobros.vercel.app/bot/hiopos.js?v=' + Date.now())).text());
 *   HB.init('<llave del bot>');
 */
(function () {
  const SB = 'https://nmztzhqhnnxyychayeta.supabase.co';
  const PK = 'sb_publishable_kWd7XvTy91PsbEfkGUK6-A_eIu-52hU';
  const HB = (window.HB = window.HB || {});
  HB.version = '2026-12-01';

  // ---- Captura de la sesión y de la consulta de stock (solo en memoria de esta página) ----
  if (!window.__hbXhr) {
    window.__hbXhr = true;
    const open = XMLHttpRequest.prototype.open;
    const setH = XMLHttpRequest.prototype.setRequestHeader;
    const send = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (m, u) {
      this.__hbU = String(u);
      this.__hbH = {};
      return open.apply(this, arguments);
    };
    XMLHttpRequest.prototype.setRequestHeader = function (k, v) {
      (this.__hbH || (this.__hbH = {}))[k] = v;
      return setH.apply(this, arguments);
    };
    XMLHttpRequest.prototype.send = function (b) {
      try {
        if (/\/ErpCloud\//.test(this.__hbU) && this.__hbH && this.__hbH['x-auth-token']) {
          HB._h = { ...this.__hbH };
          if (/\/report\/query$/.test(this.__hbU) && typeof b === 'string' && b.includes('Cód. Almacén') && b.includes('Cód. Barras')) {
            const body = JSON.parse(b);
            if ((body.columns || []).some((c) => c.name === 'Stock')) HB._stock = body;
          }
        }
      } catch (e) {
        /* nada */
      }
      return send.apply(this, arguments);
    };
  }

  HB.init = (key) => {
    HB.key = key;
    return HB.estado();
  };
  HB.estado = () => ({
    sesion: !!HB._h,
    consultaStock: !!HB._stock,
    falta: !HB._h || !HB._stock ? 'Abre Estadística → Stocks, escribe cualquier código de almacén en el filtro y pulsa Aplicar.' : null,
  });

  // ---- Web del Cruce ----
  async function rpc(fn, args) {
    const r = await fetch(`${SB}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: PK, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_key: HB.key, ...args }),
    });
    const t = await r.text();
    if (!r.ok) {
      let m = t;
      try {
        m = JSON.parse(t).message || t;
      } catch (e) {
        /* nada */
      }
      throw new Error(`${fn}: ${m}`);
    }
    return t ? JSON.parse(t) : null;
  }
  HB.tareas = () => rpc('cruce_bot_tareas', {});
  HB.subido = (conteoId, ok, documento, error) =>
    rpc('cruce_bot_subido', { p_conteo: conteoId, p_ok: !!ok, p_documento: documento || null, p_error: error || null });
  HB.error = (accion, detalle) => rpc('cruce_bot_error', { p_accion: accion, p_detalle: String(detalle) });
  /** Modo revisión: dejó las líneas importadas sin finalizar para que una persona revise. */
  HB.revisar = (conteoId, detalle) => rpc('cruce_bot_revisar', { p_conteo: conteoId, p_detalle: String(detalle) });

  // ---- Stock de HioPOS ----
  const hoyBogota = () => new Date(Date.now() - 5 * 3600 * 1000).toISOString().slice(0, 10);
  function consultar(body) {
    return new Promise((ok, ko) => {
      const x = new XMLHttpRequest();
      x.open('POST', '/ErpCloud/report/query');
      for (const [k, v] of Object.entries(HB._h)) x.setRequestHeader(k, v);
      x.onload = () => (x.status === 200 ? ok(JSON.parse(x.responseText)) : ko(new Error(`HioPOS respondió ${x.status}: ${x.responseText.slice(0, 200)}`)));
      x.onerror = () => ko(new Error('Sin conexión con HioPOS'));
      x.send(JSON.stringify(body));
    });
  }

  /** Todas las filas de stock (con o sin existencias) de un almacén de HioPOS. */
  HB.bajarStock = async (codigoAlmacen) => {
    if (!HB._h || !HB._stock) throw new Error(HB.estado().falta);
    const body = JSON.parse(JSON.stringify(HB._stock));
    body.offset = 0;
    body.limit = 20000;
    body.dateReference = hoyBogota();
    let almacenPuesto = false;
    for (const f of body.filters || [])
      for (const fb of f.filterBlocks || [])
        for (const g of fb.filterGroups || []) {
          // Quita "Stock distinto de 0" para traer también los artículos en 0.
          g.filterRows = (g.filterRows || []).filter(
            (r) => !(r.filterConditions || []).some((c) => c.logicOperator === 'NOT_EQUAL' && (c.attributeId === 2627 || (c.metric && /stock/i.test(c.metric.name || '')) || (c.attribute && /^stock$/i.test(c.attribute.name || '')))),
          );
          for (const r of g.filterRows)
            for (const c of r.filterConditions || [])
              if (c.attribute && c.attribute.name === 'Cód. Almacén') {
                c.value = Number(codigoAlmacen);
                almacenPuesto = true;
              }
        }
    if (!almacenPuesto) throw new Error('La consulta de stock no tiene filtro de almacén. Vuelve a abrir Stocks y aplica el filtro de almacén.');
    const r = await consultar(body);
    const nombres = (r.headers || []).map((h) => (h ? (h.attribute && h.attribute.name) || (h.metric && h.metric.name) || h.name || '' : ''));
    const col = (n) => nombres.indexOf(n);
    const iRef = col('Referencia'), iArt = col('Artículo'), iSub = col('Subartículo'), iBar = col('Cód. Barras');
    const iFam = nombres.lastIndexOf('Familia'), iSubf = col('Subfamilia'), iStock = col('Stock'), iCoste = col('Coste'), iAlm = col('Cód. Almacén');
    if ([iRef, iArt, iStock, iAlm].some((i) => i < 0)) throw new Error('El informe de stock de HioPOS cambió de columnas: ' + nombres.join(', '));
    const filas = (r.rows || []).map((x) => ({
      codigo: x[iRef] || null,
      barras: iBar >= 0 ? x[iBar] : null,
      articulo: x[iArt],
      subarticulo: iSub >= 0 ? x[iSub] : null,
      familia: iFam >= 0 ? x[iFam] : null,
      subfamilia: iSubf >= 0 ? x[iSubf] : null,
      costo: iCoste >= 0 ? Number(x[iCoste]) || 0 : 0,
      stock: Number(x[iStock]) || 0,
      almacen: x[iAlm],
    }));
    const otros = filas.filter((f) => Number(f.almacen) !== Number(codigoAlmacen));
    if (otros.length) throw new Error(`El stock trajo ${otros.length} filas de otro almacén; no se usa.`);
    return filas;
  };

  /** Baja el stock del almacén y abre el inventario programado en la web. */
  HB.abrir = async (t) => {
    const filas = await HB.bajarStock(t.almacen_codigo);
    const id = await rpc('cruce_bot_abrir', { p_programacion: t.programacion_id, p_fecha: t.fecha, p_filas: filas });
    return { conteo: id, filasHioPOS: filas.length };
  };

  // ---- Subir el conteo a HioPOS ----
  HB.csv = async (conteoId) => {
    const lineas = await rpc('cruce_bot_lineas', { p_conteo: conteoId });
    const n = (x) => String(Math.round(Number(x) * 1000) / 1000);
    const texto = '﻿' + ['Codigo de barras;Contado', ...lineas.map((l) => `${l.codigo};${n(l.contado)}`)].join('\r\n') + '\r\n';
    return { texto, lineas: lineas.length };
  };

  /** Pone el CSV del conteo en el selector de archivo del diálogo "Parsear CSV" que está abierto. */
  HB.ponerCsv = async (conteoId) => {
    const { texto, lineas } = await HB.csv(conteoId);
    const inputs = [...document.querySelectorAll('input[type=file]')];
    const input = inputs[inputs.length - 1];
    if (!input) throw new Error('No encuentro el selector de archivo: abre "Importar líneas" primero.');
    const dt = new DataTransfer();
    dt.items.add(new File([texto], `POS inventario ${conteoId}.csv`, { type: 'text/csv' }));
    input.files = dt.files;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return { lineas, archivo: `POS inventario ${conteoId}.csv` };
  };
})();
