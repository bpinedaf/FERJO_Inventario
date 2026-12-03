# Edición de ventas — evidencia TEST

Fecha: 3 de diciembre de 2026. Producción sin cambios y PR #2 en borrador.

- 49 pruebas locales aprobadas, incluida regresión para filas vacías de inventario.
- Sheets API habilitada en TEST. Primer batch con producto, venta, detalle, cobro y movimiento sintéticos confirmado.
- Lectura del esquema real aprobada; usuarios sin rol rechazados.
- Preview de ampliación de Q100 a Q150 con cobro adicional de Q50 aprobado.
- Revisión 1 guardada atómicamente; historial confirmado en una ejecución posterior.
- Reenvío de la misma solicitud desde una ejecución nueva devuelve duplicate=true.
- Revisión 2: ampliación a Q200 conservando Q150 pagados y Q50 de deuda, aprobada.
- Revisión 3: devolución real de Q50; total final Q100, pagado Q100 y saldo Q0, aprobada.
- Inventario final: 20 unidades, igual a la existencia inicial; tres revisiones conservadas.
- Caja real del 3 de diciembre: cobros adicionales Q50, ajustes de edición −Q50, efectivo esperado Q0.
- PDF real generado y abierto: total Q100, dos unidades de Q50; acceso con enlace verificado en Drive.
- Propiedad FERJO_SALES_EDIT_ENABLED=true únicamente en TEST.
- Despliegue TEST existente actualizado a versión 7, misma URL y permisos, 3 de diciembre a las 11:01 (Guatemala).

Fixture de integración: VTA-SE-TEST-1796316846875. Los registros y productos con prefijos VTA-SE-TEST / SE-TEST son sintéticos; se conservan como evidencia exclusivamente en TEST.

La prueba inicial que ejecutaba varias peticiones dentro de una misma ejecución de Apps Script encontró lecturas cacheadas tras escrituras externas de Sheets API. Se validó el reintento en una ejecución nueva, como ocurre con peticiones HTTP reales. No confundir la limitación del arnés con una prueba HTTP completa: queda pendiente probar API desplegada y UI.

La vista previa https://deploy-preview-2--ferjo-system.netlify.app/ está configurada, en el navegador integrado, con la API TEST. Google rechaza el inicio de sesión con origin_mismatch: registrar ese origen exacto en el cliente OAuth 852782550488-5k5d6gj1fn7q7sbqdn7l532r7pgo5r2t.apps.googleusercontent.com. Google Cloud Console no está disponible desde la sesión integrada; no se cambió su configuración OAuth.

Los tokens de sesión se excluyen del hash de la solicitud comercial: renovar el token no impide recuperar un commit previo con el mismo request_id. El usuario autenticado sigue formando parte del hash y de la verificación de autoría.

PDF de prueba: https://drive.google.com/file/d/1-t_1STjGBuUKzzZADhlBcCSyCedu4Ud1/view?pli=1

La apertura directa del endpoint TEST en el navegador con múltiples cuentas redirigió a /macros/u/1 y mostró 404. La validación HTTP con token real, CORS, UI y sesiones concurrentes sigue pendiente; no se considera cubierta por las invocaciones del editor. No publicar producción ni fusionar PR hasta completar esas comprobaciones.

## Corrección de espera indefinida en interfaz

El usuario confirmó carga HTTP del fixture desde la vista previa tras seleccionar API TEST y actualizar sus roles en Usuarios TEST. Al pulsar Revisar cambios, el registro de ejecuciones no mostró un POST nuevo. Se corrigió una espera potencialmente indefinida en refreshIdTokenSilently_: ahora finaliza a los 10 segundos aunque Google no invoque el callback, libera el intento compartido y permite un nuevo intento. Las solicitudes de edición tienen además cancelación a los 90 segundos, conservando el request_id de guardados inciertos. Un aviso junto a los botones refleja el estado sin obligar a subir al inicio del editor.

54 pruebas locales aprobadas, incluidas ausencia de callback, excepción síncrona, prompt omitido, sesión vigente, cancelación de petición y recuperación. La prueba UI de ampliar a cinco unidades a Q50 con Q150 adicionales debe producir total Q250, pagado Q250 y saldo Q0; pendiente de repetir tras actualizar la vista previa.

## Aceptación UI del usuario

El usuario confirmó el guardado desde la interfaz de una cuarta revisión del fixture a las 12:31:35 (Guatemala): Q100 → Q250, deuda Q0, autor importadoraferjo@gmail.com, comprobante enlazado y tres versiones anteriores conservadas. Solicitó publicar en producción.
