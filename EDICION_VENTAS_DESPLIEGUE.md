# Edición de ventas — integración pendiente en TEST

Estado: implementación preparada; 46 pruebas automatizadas locales aprobadas. No se ha validado aún contra Google Apps Script, Sheets API ni Drive reales. No publicar en producción hasta completar las pruebas integrales.

## Comportamiento

Vendedores y administradores pueden corregir artículos, cantidades, precios y descuento global con motivo obligatorio. Cada revisión conserva el estado anterior, pagos y enlaces a comprobantes anteriores. Se revierten las salidas originales y se aplican las nuevas bajo el mismo identificador de venta. Los pagos adicionales y devoluciones reales se declaran expresamente; las correcciones de digitación de pagos quedan como ajustes separados. Se actualiza la deuda pendiente, nunca el límite de crédito del cliente.

Las escrituras comerciales se envían en una única operación atómica de Sheets API. Un request_id persistido evita duplicaciones incluso cuando se pierde la respuesta. La generación del PDF ocurre después del guardado; puede reintentarse sin repetir los movimientos.

## Preparación en TEST

1. Respaldar el Code.gs ACTUAL del proyecto TEST y sus propiedades. No sustituirlo por respaldos anteriores al módulo Cotizaciones.
2. Ejecutar `python3 tools/integrate-sales-edits.py Code.actual.gs Code.integrado.gs` y revisar el diff. El integrador conserva la configuración y rutas existentes y se detiene ante contratos de caja incompatibles.
3. Incorporar Code.integrado.gs y apps-script/EdicionVentas.gs en TEST. Verificar disponibilidad de Google Sheets API en el proyecto Cloud y los permisos OAuth para hojas y solicitudes externas. No existe alternativa de escrituras parciales.
4. Comprobar encabezados reales de ventas, ventas_detalle, cobros, inventario y movimientos contra seLoad_. Las incompatibilidades bloquean el guardado antes de escribir. Las hojas ventas_revisiones y ventas_revision_movimientos se crean atómicamente en la primera revisión válida.
5. Establecer la propiedad FERJO_SALES_EDIT_ENABLED=true únicamente en TEST. Publicar una nueva versión del despliegue TEST existente. Configurar el frontend de prueba con esa API, sin apuntarlo a producción.

## Validación obligatoria antes de producción

- Probar con usuario ventas y admin; comprobar rechazo de usuarios sin esos roles.
- Venta contado: corregir código/cantidad, agregar artículos con cobro adicional y sin cobro; comprobar existencias, cobros, saldo y cierre de caja.
- Venta crédito con abonos: reducir y aumentar importe; conservar abonos, ajustar deuda y no alterar límite de crédito.
- Devolución parcial y total: exigir confirmación, importe y forma; comprobar salida de caja solo cuando es efectivo.
- Corregir pago mal digitado; verificar pago original intacto y ajuste identificado.
- Editar venta de un día anterior y hacer dos revisiones: conciliar caja histórica y actual con movimientos reales.
- Dos sesiones concurrentes y reintento tras desconexión: rechazar versión obsoleta y no duplicar revisión.
- Descargar nuevo comprobante PDF, consultar historial y abrir comprobante original. Simular fallo de PDF y reintentar solo su generación.
- Revisar resumen, reporte de ventas, cuentas por cobrar, inventario, cierre y Cotizaciones; no deben duplicar ventas ni fallar funciones existentes.

## Pruebas locales

Requiere Node.js y Python 3. Ejecutar `node --test tests/sales-edits.test.cjs`. Los contratos usan datos sintéticos, un modelo de escritura atómica y la fórmula heredada de caja. No sustituyen validación de permisos, despliegue, UI, PDF y API reales.

## Publicación posterior

Respaldar código y propiedades productivos actuales; repetir la integración sobre ese código actual, conservando Cotizaciones. Incorporar módulo, habilitar la propiedad, publicar nueva versión del despliegue existente y publicar frontend compatible solo después de validar TEST. No cambiar identidad del despliegue ni permisos de carpetas. Deshabilitar la propiedad detiene nuevas ediciones; conservar siempre las funciones y el registro de ajustes de caja de revisiones existentes, incluso si se retira la interfaz.

## Avance de integración — 3 de diciembre de 2026

Acceso recuperado con bpinedaf.apps@gmail.com sin cerrar la cuenta de CSConnexions. Incorporados EdicionVentas.gs, integración de Code.gs y diagnóstico en el proyecto TEST; todavía sin habilitar propiedad ni publicar nueva versión. Cotizaciones conservado. El diagnóstico real confirmó los encabezados y tamaños de tablas; Sheets API rechazó el batch vacío con 403 porque no está habilitada en el proyecto Cloud TEST. Pendiente autorización para añadir el servicio, cuyo diálogo incluye aceptación de términos de Google. No se han realizado revisiones de ventas reales ni modificado producción.

El integrador ahora acepta routers con rutas previas de Cotizaciones y el guard de TEST, conservándolos. Sus rutas nuevas aplican autenticación y rol dentro de cada endpoint. El archivo TestEdicionVentas.gs solo se instala en TEST.

Actualización: Sheets API habilitada, pruebas comerciales sintéticas y PDF aprobados; API TEST versión 7 publicada. Evidencia y pendientes actuales en EDICION_VENTAS_TEST_RESULTADOS.md. El arnés de prueba se ejecuta por fases separadas; SE_TEST_PHASE=3 indica finalización. No reiniciar la fase sobre el mismo fixture ya revisado.
