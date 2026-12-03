#!/usr/bin/env python3
"""Integra EdicionVentas.gs en una copia ACTUAL de Code.gs; no publica nada.
Uso: python tools/integrate-sales-edits.py Code.actual.gs Code.integrado.gs
Se niega a alterar contratos de caja desconocidos. Mantiene CFG y rutas existentes.
"""
import re, sys
from pathlib import Path

def integrate(source):
    if 'FERJO_SALES_EDIT_INTEGRATION' in source:
        raise ValueError('Code.gs ya está integrado; no aplicar dos veces')
    source = 'const FERJO_SALES_EDIT_INTEGRATION = 1;\n' + source
    for method, routes in [('Get', {'sale_edit_get':'saleEditGet_', 'sale_edit_history':'saleEditHistory_'}), ('Post', {'sale_edit_preview':'saleEditPreview_', 'sale_edit_save':'saleEditSave_', 'sale_edit_receipt':'saleEditReceipt_'})]:
        start = source.index('function do'+method+'(e)')
        end = source.index('\n}', start)+2
        block = source[start:end]
        additions = ''.join("\n  if (path === '%s') return %s(e);" % pair for pair in routes.items())
        block, count = re.subn(r'(const path\s*=[^;]+;)', lambda m: m[1]+additions, block)
        if count != 1: raise ValueError('Router '+method+' incompatible')
        source = source[:start]+block+source[end:]
    # Guardar y consultar cambios bajo el mismo lock de venta/compra existentes.
    for name in ['paymentRegister_', 'saleCancel_', 'addMovement_', 'productUpsert_', 'cashCloseRegister_']:
        pattern = r'function '+name+r'\(e\)\s*\{'
        legacy = 'seLegacy'+name[0].upper()+name[1:]
        source, count = re.subn(pattern, 'function '+legacy+'(e) {', source)
        if count != 1: raise ValueError('Función '+name+' incompatible')
        guard = ''
        if name == 'saleCancel_':
            guard = "const ctx=requireAuth_(e);checkRole_(ctx,['ventas','inventario']);const b=readBody_(e).data||{};if(saleEditHasHistory_(String(b.id_venta||b.id||'').trim()))throw Error('Venta con revisiones: usa Editar venta para retirar todos los artículos y resolver sus pagos.');"
        source += '\nfunction '+name+'(e){return seResponse_(()=>seLocked_(()=>{'+guard+'return '+legacy+'(e);}));}\n'
    # Dos expresiones: reporte diario y guardado de cierre. No recalcular caja con otra regla.
    anchor = '(ventas.anuladas_hoy.reintegro_total || 0);'
    if source.count(anchor) != 2: raise ValueError('Modelo de caja cambió: revisar integración manualmente')
    source = source.replace(anchor, '(ventas.anuladas_hoy.reintegro_total || 0) + saleEditCashAdjustment_(dayStr);')
    anchor = 'reintegros_anulaciones_hoy: ventas.anuladas_hoy.reintegro_total'
    if source.count(anchor) != 1: raise ValueError('Componentes de caja incompatibles')
    source = source.replace(anchor, anchor+',\n        ajustes_edicion: saleEditCashAdjustment_(dayStr)')
    # No permitir lecturas intermedias entre tablas durante una edición.
    functions = ['dailyCashReport_','handleSalesSummary_','handleSalesReport_','cxcList_','saleFetch_','salePayments_','paymentsReport_','inventoryList_','dashboardStats_','dashboardLast7_','dashboardLastSales_']
    for method in ['Get','Post']:
        start = source.index('function do'+method+'(e)')
        end = source.index('\n}', start)+2
        block = source[start:end]
        for func in functions:
            block = block.replace('return '+func+'(e);', 'return seLocked_(()=>'+func+'(e));')
        source = source[:start]+block+source[end:]
    if 'function ferjoTestRouteGuard_' in source:
        anchor = ' if(own.includes(p))return null;'
        if source.count(anchor) != 1: raise ValueError('TEST guard incompatible')
        source = source.replace(anchor, " if(['sale_edit_get','sale_edit_history','sale_edit_preview','sale_edit_save','sale_edit_receipt'].includes(p))return null;\n"+anchor)
    return source

if __name__ == '__main__':
    if len(sys.argv)!=3: raise SystemExit(__doc__)
    Path(sys.argv[2]).write_text(integrate(Path(sys.argv[1]).read_text()),encoding='utf-8')
    print('Integración preparada; revisar diff y validar en TEST antes de publicar.')
