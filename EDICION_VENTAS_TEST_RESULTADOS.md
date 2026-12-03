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
- Pendiente finalizar conciliación y PDF en TEST; no se ha publicado nueva versión de la API TEST.

Fixture de integración: VTA-SE-TEST-1796316846875. Los registros y productos con prefijos VTA-SE-TEST / SE-TEST son sintéticos; se conservan como evidencia exclusivamente en TEST.

La prueba inicial que ejecutaba varias peticiones dentro de una misma ejecución de Apps Script encontró lecturas cacheadas tras escrituras externas de Sheets API. Se validó el reintento en una ejecución nueva, como ocurre con peticiones HTTP reales. No confundir la limitación del arnés con una prueba HTTP completa: queda pendiente probar API desplegada y UI.

La vista previa https://deploy-preview-2--ferjo-system.netlify.app/ está configurada, en el navegador integrado, con la API TEST. Google rechaza el inicio de sesión con origin_mismatch: registrar ese origen exacto en el cliente OAuth 852782550488-5k5d6gj1fn7q7sbqdn7l532r7pgo5r2t.apps.googleusercontent.com. Google Cloud Console no está disponible desde la sesión integrada; no se cambió su configuración OAuth.

Los tokens de sesión se excluyen del hash de la solicitud comercial: renovar el token no impide recuperar un commit previo con el mismo request_id. El usuario autenticado sigue formando parte del hash y de la verificación de autoría.
