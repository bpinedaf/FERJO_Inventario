# Edición de ventas — publicación del 3 de diciembre de 2026

## Validación previa

54 pruebas locales aprobadas (`node --test tests/*.test.cjs`). El usuario confirmó en la vista previa una cuarta revisión del fixture: total Q100 → Q250, deuda Q0, autor importadoraferjo@gmail.com y enlace a comprobante. Se conservan las tres revisiones anteriores.

## Preparación productiva

- Versión anterior del despliegue: 106. Conservar como referencia de reversión previa al uso de revisiones.
- Respaldados en Drive privado los seis archivos productivos actuales y las propiedades del proyecto antes de integrar.
- EdicionVentas.gs incorporado y Code.gs integrado sobre el código productivo ACTUAL, conservando CFG y Cotizaciones. No se copió la configuración ni los registros sintéticos de TEST.
- Diagnóstico de esquema aprobado: 1612 filas de ventas, 12522 de detalle y 5403 de inventario. La consulta fue de lectura; no se editaron ventas ni se generaron cobros de prueba en producción.
- Sheets API pendiente de habilitación en el proyecto Cloud productivo. Servicio seleccionado para aceptación de términos por el usuario. No habilitar la edición ni actualizar el despliegue hasta validar ese acceso.
- API publicada todavía en versión 106; fusión y despliegue frontend pendientes.

## Habilitación

Añadir Sheets API, ejecutar `validarEdicionProduccion` y después `habilitarEdicionProduccion` desde el editor productivo. Los auxiliares verifican el proyecto y la hoja configurada. Actualizar el despliegue existente a una nueva versión conservando su URL, identidad de ejecución y acceso actual. Fusionar PR #2 y verificar despliegue Netlify productivo.

## Verificación y recuperación

Verificar que el frontend productivo cargue el editor y use la API productiva, con lectura de una venta existente sin guardarla como prueba. Mantener Cotizaciones y caja. Para detener nuevas ediciones, poner FERJO_SALES_EDIT_ENABLED=false; preservar siempre el cálculo de ajustes de caja y las hojas de revisiones una vez que haya operaciones reales. No regresar a una versión que omita esos ajustes tras editar ventas reales.
