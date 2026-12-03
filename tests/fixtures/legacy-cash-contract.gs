/* Contrato de caja heredado recuperado del respaldo 2026-11-12.
 * Solo datos sintéticos; la prueba no usa Google, Drive ni una hoja real. */
const CFG={SHEET_ID:'TEST-IN-MEMORY',SH_PRODUCTS:'Base_Inventario',SH_MOVES:'movimientos'};
function jsonResponse(o){return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);}
function readBody_(e){return {data:JSON.parse(e.postData.contents)}}
function normId_(v){return String(v??'').trim().replace(/\s+/g,'').replace(/,/g,'').replace(/\./g,'').toUpperCase();}
function headerMap_(h){const map={};h.forEach((v,i)=>map[normId_(v)]=i);return map;}
function col_(map,...names){for(const name of names){const k=normId_(name);if(map[k]!==undefined)return map[k];}return -1;}
function checkRole_(ctx,allowed){if(!ctx.roles.includes('admin')&&!ctx.roles.some(x=>allowed.includes(x)))throw Error('Permiso denegado');}
function doGet(e){const path=e.parameter.path;
 if(path==='daily_cash_report')return dailyCashReport_(e);
 return jsonResponse({ok:false});
}
function doPost(e){const path=e.parameter.path;
 if(path==='cash_close_register')return cashCloseRegister_(e);
 return jsonResponse({ok:false});
}
function paymentRegister_(e){return jsonResponse({ok:true});}
function saleCancel_(e){return jsonResponse({ok:true});}
function addMovement_(e){return jsonResponse({ok:true});}
function productUpsert_(e){return jsonResponse({ok:true});}
function cashCloseRegister_(e){
 const dayStr=e.parameter.fecha;
 const r=JSON.parse(dailyCashReport_(e).getContent());
 const ventas={contado:{total_neto:r.componentes.ventas_contado_total},anuladas_hoy:{reintegro_total:r.componentes.reintegros_anulaciones_hoy}};
 const cobros={pag_credito_mixto:r.componentes.pagos_iniciales_credito_mixto,cob_total:r.componentes.cobros_adicionales};
 const efectivo_esperado=(ventas.contado.total_neto||0)+(cobros.pag_credito_mixto||0)+(cobros.cob_total||0)-(ventas.anuladas_hoy.reintegro_total || 0);
 return jsonResponse({ok:true,efectivo_esperado});
}
function dailyCashReport_(e) {
  try {
    const ctx = requireAuth_(e);
    checkRole_(ctx, ['admin', 'ventas', 'inventario', 'reportes']);

    const tz = Session.getScriptTimeZone() || "America/Guatemala";

    const q = (e && e.parameter) ? e.parameter : {};
    const fecha = String(q.fecha || '').trim(); // YYYY-MM-DD

    // --- Rango del día ---
    const base = fecha ? new Date(fecha + 'T00:00:00') : new Date();
    const dayStart = new Date(base.getFullYear(), base.getMonth(), base.getDate());
    const dayEnd   = new Date(base.getFullYear(), base.getMonth(), base.getDate() + 1);

    const dayStr = Utilities.formatDate(dayStart, tz, 'yyyy-MM-dd');

    // --- Helpers ---
    function parseDate_(v) {
      if (!v) return null;
      if (v instanceof Date) return v;
      const d = new Date(v);
      return isNaN(d.getTime()) ? null : d;
    }
    function inDay_(d) {
      if (!d) return false;
      return d >= dayStart && d < dayEnd;
    }
    function money_(x) { return Number(x || 0) || 0; }

    const ss = SpreadsheetApp.openById(CFG.SHEET_ID);
    const shV = ss.getSheetByName('ventas');
    const shC = ss.getSheetByName('cobros');

    // =========================
    // 1) Leer ventas + mapa id_venta -> tipo
    // =========================
    const ventasMap = {}; // idVenta -> { tipo_venta, estado, total_neto, fecha, updated_at }
    const ventas = {
      contado: { count: 0, total_neto: 0, por_forma_pago: {} },
      credito: { count: 0, total_neto: 0 },
      mixto:   { count: 0, total_neto: 0 },
      anuladas_hoy: { count: 0, reintegro_total: 0, ids: [] }
    };

    if (shV && shV.getLastRow() >= 2) {
      const vv = shV.getDataRange().getValues();
      const head = vv[0] || [];
      const H = headerMap_(head);

      const cIdV   = col_(H, 'id_venta', 'idventa');
      const cFecha = col_(H, 'fecha');
      const cTipo  = col_(H, 'tipo_venta', 'tipoventa');
      const cEstado= col_(H, 'estado');
      const cTotal = col_(H, 'total_neto', 'totalneto');
      const cForma = col_(H, 'forma_pago', 'formapago');
      const cUpd   = col_(H, 'updated_at', 'updatedat');

      for (let r = 1; r < vv.length; r++) {
        const row = vv[r];

        const idVenta = cIdV >= 0 ? String(row[cIdV] || '').trim() : '';
        if (!idVenta) continue;

        const fechaVenta = cFecha >= 0 ? parseDate_(row[cFecha]) : null;
        const updatedAt  = cUpd >= 0 ? parseDate_(row[cUpd]) : null;

        const tipo  = (cTipo >= 0 ? String(row[cTipo] || '').trim().toLowerCase() : '') || '';
        const estado= (cEstado >= 0 ? String(row[cEstado] || '').trim().toUpperCase() : '') || '';
        const total = cTotal >= 0 ? money_(row[cTotal]) : 0;
        const forma = (cForma >= 0 ? String(row[cForma] || '').trim().toLowerCase() : '') || '';

        ventasMap[idVenta] = {
          tipo_venta: tipo,
          estado,
          total_neto: total,
          fecha: fechaVenta,
          updated_at: updatedAt,
          forma_pago: forma
        };

        // Ventas del día (por fecha de venta)
        if (inDay_(fechaVenta)) {
          // Excluir anuladas de ventas del día (no deben sumar)
          if (estado !== 'ANULADA') {
            if (tipo === 'contado') {
              ventas.contado.count += 1;
              ventas.contado.total_neto += total;
              const k = forma || 'sin_forma';
              ventas.contado.por_forma_pago[k] = (ventas.contado.por_forma_pago[k] || 0) + total;
            } else if (tipo === 'credito') {
              ventas.credito.count += 1;
              ventas.credito.total_neto += total;
            } else if (tipo === 'mixto') {
              ventas.mixto.count += 1;
              ventas.mixto.total_neto += total;
            }
          }
        }

        // Anulaciones del día (por updated_at si existe, si no por fecha)
        const dCancel = updatedAt || fechaVenta;
        if (estado === 'ANULADA' && inDay_(dCancel)) {
          ventas.anuladas_hoy.count += 1;
          ventas.anuladas_hoy.reintegro_total += total;
          ventas.anuladas_hoy.ids.push(idVenta);
        }
      }
    }

    // =========================
    // 2) Leer cobros del día (PAG- y COB-)
    // =========================
    const cobros = {
      pag: {
        total: 0,
        contado: 0,
        credito_mixto: 0,
        desconocido: 0,
        por_forma_pago: {}
      },
      cob: {
        total: 0,
        por_forma_pago: {},
        count: 0
      }
    };

    if (shC && shC.getLastRow() >= 2) {
      const vv = shC.getDataRange().getValues();
      const head = vv[0] || [];
      const H = headerMap_(head);

      const cIdPago  = col_(H, 'id_pago', 'idpago');
      const cIdVenta = col_(H, 'id_venta', 'idventa');
      const cFecha   = col_(H, 'fecha');
      const cCreated = col_(H, 'created_at', 'createdat');
      const cMonto   = col_(H, 'monto');
      const cForma   = col_(H, 'forma_pago', 'formapago');

      if (cIdPago < 0 || cMonto < 0) {
        throw new Error('Hoja "cobros": faltan columnas id_pago/monto');
      }

      for (let r = 1; r < vv.length; r++) {
        const row = vv[r];

        const idPago = String(row[cIdPago] || '').trim().toUpperCase();
        if (!idPago) continue;

        const d = (cCreated >= 0 ? parseDate_(row[cCreated]) : null) || (cFecha >= 0 ? parseDate_(row[cFecha]) : null);
        if (!inDay_(d)) continue;

        const monto = money_(row[cMonto]);
        const forma = (cForma >= 0 ? String(row[cForma] || '').trim().toLowerCase() : '') || 'sin_forma';

        if (idPago.startsWith('PAG-')) {
          cobros.pag.total += monto;
          cobros.pag.por_forma_pago[forma] = (cobros.pag.por_forma_pago[forma] || 0) + monto;

          const idVenta = (cIdVenta >= 0 ? String(row[cIdVenta] || '').trim() : '');
          const v = idVenta ? ventasMap[idVenta] : null;
          const tipo = v ? String(v.tipo_venta || '').toLowerCase() : '';

          // Para NO duplicar, clasificamos PAG- según el tipo de venta
          if (tipo === 'contado') cobros.pag.contado += monto;
          else if (tipo === 'credito' || tipo === 'mixto') cobros.pag.credito_mixto += monto;
          else cobros.pag.desconocido += monto;

        } else if (idPago.startsWith('COB-')) {
          cobros.cob.total += monto;
          cobros.cob.count += 1;
          cobros.cob.por_forma_pago[forma] = (cobros.cob.por_forma_pago[forma] || 0) + monto;
        }
      }
    }

    // =========================
    // 3) Caja esperada (modelo operativo)
    // =========================
    // - Ventas contado del día (desde ventas)
    // - + PAG- solo de ventas crédito/mixto (no duplicar contado)
    // - + COB- (cobros posteriores)
    // - - reintegros por anulaciones hechas hoy
    const efectivo_esperado =
      (ventas.contado.total_neto || 0) +
      (cobros.pag.credito_mixto || 0) +
      (cobros.cob.total || 0) -
      (ventas.anuladas_hoy.reintegro_total || 0);

    audit_('daily_cash_report', ctx.email, { fecha: dayStr, efectivo_esperado }, true);

    return jsonResponse({
      ok: true,
      fecha: dayStr,
      rango: {
        desde: dayStart,
        hasta_exclusivo: dayEnd
      },
      componentes: {
        ventas_contado_total: ventas.contado.total_neto,
        pagos_iniciales_credito_mixto: cobros.pag.credito_mixto,
        cobros_adicionales: cobros.cob.total,
        reintegros_anulaciones_hoy: ventas.anuladas_hoy.reintegro_total
      },
      efectivo_esperado,
      detalle: {
        ventas,
        cobros
      }
    });

  } catch (err) {
    return jsonResponse({ ok: false, error: String(err.message || err) });
  }
}
