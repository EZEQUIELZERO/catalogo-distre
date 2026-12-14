# Conectar el Catálogo Distre con Google Sheets (`CATALOGO-DISTRE-BASE`)

Seguí estos pasos una sola vez para habilitar **Clientes, Cuentas Corrientes, Ventas y Movimientos de Stock** desde el modo Administrador de la web:

## 1. Pegar el script en la planilla
1. Abrí tu planilla **CATALOGO-DISTRE-BASE** en Google Sheets.
2. En el menú superior entrá a **Extensiones → Apps Script**.
3. Borrá el contenido que viene por defecto en `Código.gs` y pegá todo el contenido del archivo [`Code.gs`](./Code.gs).
4. En la línea 12 de `Code.gs`, cambiá `'CAMBIAR_POR_TU_CLAVE_SECRETA'` por una clave propia (por ejemplo `'Distre2026Clave'`). Recordala porque la vas a pegar en el panel Admin.
5. Guardá con **Ctrl + S**.

## 2. Preparar las hojas y columnas de Cuenta Corriente
1. En el editor de Apps Script, arriba donde dice la función a ejecutar, elegí **`setupSheets`** y tocá **Ejecutar**.
   *(También lo podés ejecutar luego desde la planilla en el nuevo menú **⚙️ Distre → Preparar hojas y cuentas corrientes**, o desde el botón **Preparar hojas** del panel Admin.)*
2. Google te va a pedir autorizar permisos la primera vez:
   - Tocá **Revisar permisos** → elegí tu cuenta de Google → **Configuración avanzada** → **Ir a ... (no seguro)** → **Permitir**.
3. Al finalizar, vas a ver creadas automáticamente las hojas:
   - **`CLIENTES`**: mantiene tus columnas `A..Q` intactas y agrega en `R..U` las columnas automáticas **`TOTAL VENTAS`**, **`TOTAL COBROS`**, **`DEUDA / SALDO`** y **`ESTADO`**.
   - **`VENTAS`**: encabezado de cada venta (`ID_VENTA`, fecha, catálogo, cliente, total, pagado, saldo, condición, medio de pago, estado —incluyendo `CANCELADO` y `PRE-VENTA`—, más seguimiento de **Depósito**: `ESTADO_DEPOSITO`, fecha de armado, fecha de entrega, fecha de cobro acordada, devoluciones y asignación a **Rutas**: `EN_RUTA`, `RUTA_NOMBRE`, `REPARTIDOR`, `RUTA_ORDEN`). Las ventas en estado `PREVENTA` quedan en la solapa **📌 Pre-venta** sin sumar deuda ni descontar stock hasta pasarlas a **Para armar**.
   - **`VENTAS_DETALLE`**: detalle por producto con cantidades pedidas, armadas y descontadas de stock.
   - **`COBROS`**: pagos totales, parciales y cobranzas de cuenta corriente.
   - **`MOVIMIENTOS_STOCK`**: historial automático de bajas, devoluciones y ajustes de stock por ventas, armado en Depósito, cancelaciones (`CANCELACION_PEDIDO`) y eliminaciones definitivas (`ELIMINACION_PEDIDO`).
   - **`STOCK_ACTUAL`**: stock vinculado desde el catálogo **EN STOCK**.
   - **`FALTANTES`**: registro de productos que quedaron incompletos al finalizar un pedido en **Depósito** (`ID_FALTANTE`, pedido origen, cliente, EAN, código, producto, cantidades pedida/armada/faltante, estado `PENDIENTE`/`EN_PEDIDO`/`RESUELTO` y pedido destino), **sin descontar stock ni cobrarle al cliente**.
   - **`DEVOLUCIONES`**: registro de rechazos de productos del remito al entregar (`RECHAZO_ENTREGA`) y devoluciones adicionales del cliente (`DEVOLUCION_CLIENTE`) descontadas en ruta/entrega, pendientes de confirmación de reingreso al stock en **Depósito** (`PENDIENTE_DEPOSITO` → `REINGRESADO` / `DESCARTADO`).
   - Archivo separado en Google Drive **`CATALOGO-DISTRE-PEDIDOS-CLIENTES.json`**: bandeja intermedia donde llegan los pedidos enviados por usuarios con rol **Cliente** antes de ser confirmados.

## 3. Acciones de mantenimiento y unificación en `doPost`
Además del flujo estándar de ventas, cobranzas y depósito, `Code.gs` expone los siguientes endpoints bajo `LockService`:
- **`mergeOrders`** *(Administrador y Depósito)*: unifica pedidos existentes (`absorbSaleIds`), pedidos pendientes del portal (`portalOrderIds`) y/o faltantes (`missingIds`) en un pedido destino (`targetSaleId` existente o nuevo `V-...`). Reemplaza las filas en `VENTAS` y `VENTAS_DETALLE`, suma los pagos (`PAGADO`), re-apunta `COBROS`, `FALTANTES` y `DEVOLUCIONES` al pedido destino y marca los pedidos del portal como `CONFIRMADO`. No permite unificar deudas manuales (`D-*`) ni pedidos `CANCELADO`.
- **`deleteOrders`** *(exclusivo Administrador, `actorRole: 'admin'`)*: elimina definitivamente los pedidos indicados de `VENTAS` y `VENTAS_DETALLE`, opcionalmente sus `COBROS` (`deleteLinkedCobros`, por defecto `true`) y registros vinculados en `FALTANTES` / `DEVOLUCIONES` (`deleteLinkedRecords`, por defecto `true`), registra movimientos `ELIMINACION_PEDIDO` si recibe `stockAdjustments` y devuelve los saldos actualizados de clientes.
- **`purgeDepositoHistory`** *(exclusivo Administrador, `actorRole: 'admin'`)*: purga por lotes registros históricos de `VENTAS` / `VENTAS_DETALLE` (y sus `COBROS` vinculados si `deleteLinkedCobros !== false`), pedidos del portal en `CATALOGO-DISTRE-PEDIDOS-CLIENTES.json` (`portalOrderIds`), registros de `FALTANTES` (`missingIds`) y de `DEVOLUCIONES` (`returnIds`), devolviendo los conteos eliminados y saldos actualizados.

## 4. Publicar como Aplicación Web
1. Arriba a la derecha del editor de Apps Script tocá **Implementar → Nueva implementación**.
2. En el ícono de engranaje (**Seleccionar tipo**), elegí **Aplicación web**.
3. Configurá:
   - **Ejecutar como**: **Yo** (tu usuario).
   - **Quién tiene acceso**: **Cualquier persona** *(los datos administrativos quedan protegidos por tu clave secreta `API_KEY`; los usuarios de rol Cliente consultan solo su cuenta y envían pedidos pendientes validando su propio usuario y clave de `data/users.json`)*.
4. Tocá **Implementar** y copiá la **URL de la aplicación web** (termina en `/exec`).

## 5. Conectar en la web del Catálogo
1. Entrá a tu catálogo web, abrí el icono ⚙️ e iniciá sesión como **Admin**.
2. En **General → Conexión con Google Sheets (Clientes y Ventas)**:
   - Pegá la **URL del Web App (`.../exec`)**.
   - Pegá tu **Clave secreta** (`API_KEY`).
   - Tocá **Guardar conexión**, luego **Probar conexión** y **🛠 Preparar hojas y Cta. Cte.** (para crear/autorizar también el archivo `CATALOGO-DISTRE-PEDIDOS-CLIENTES.json` en Drive).
   - Tocá **🌐 Publicar URL para portal clientes** para guardar **solo la URL pública** (nunca la clave secreta) en `data/site-config.json` y habilitar a tus clientes desde cualquier dispositivo.
3. Opcional: tocá **Sincronizar stock EN STOCK → Sheets** cuando quieras subir una foto completa de tu hoja `STOCK_ACTUAL`.

---

> **Importante al actualizar `Code.gs`:** cada vez que reemplaces o edites el código en Apps Script (por ejemplo al incorporar `mergeOrders`, `deleteOrders` o `purgeDepositoHistory`), tenés que ir a **Implementar → Administrar implementaciones → Editar (lápiz) → Nueva versión → Implementar** para publicar una nueva versión del Web App y que la URL `/exec` tome los cambios.
