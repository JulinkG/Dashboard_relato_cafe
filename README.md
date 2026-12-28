# Dashboard Relato café

Control del negocio de Relato café con tres pestañas: **Finanzas**, **Inventario** y **Compras**.

## Finanzas

- **Apertura del día:** fondo de caja con el que se abre.
- **Ingresos y gastos:** monto total de ventas (por método: efectivo, tarjeta, transferencia) y gastos
  con tipo: *Compra de insumos*, *Operación*, *Pago de costo fijo* u *Otro*. Se guardan en una hoja de
  Google en tu Drive (pestañas *Días*, *Movimientos* y *Costos fijos*) mediante un Apps Script.
- **Ganancia del día** = ingresos − todos los gastos.
- **Ganancia neta** = ingresos − costo de insumos − gastos de operación y otros − costos fijos del día.
  - *Costo de insumos* = ingresos × **food cost del menú**: costo de cada receta (hoja Recetas × precios de
    Insumos + merma de Parámetros) entre su precio de venta (hoja Productos), ponderado por las unidades
    vendidas. Si no hay ventas registradas usa el promedio simple; si no hay recetas, el food cost objetivo.
  - Las compras de insumos y los pagos de costos fijos no se restan otra vez (ya están en el food cost y
    en los fijos).
  - *Costos fijos* (por defecto luz $400, agua $300, reparaciones $1,000 al mes; editables en la app) se
    reparten entre los días que abre (lunes a sábado).
- **Cierre de caja:** efectivo esperado (fondo + ventas en efectivo − gastos en efectivo) contra el contado.
- **Resumen del mes:** totales por día y del mes; los fijos del mes en curso se cuentan a la fecha.

## Inventario

- **Panel:** unidades en existencia, insumos contados y en cero, lo que se está acabando (1 unidad o menos,
  con botón para pasarlo al ticket) y lo que hay de cada insumo. Solo cantidades: los costos van en Compras.
  Incluye lo capturado que falta por guardar, y lo avisa.
- **Contar:** se captura cuántas unidades hay de cada insumo (la unidad la define el
  equipo, por ejemplo bolsitas; no depende de la presentación de compra) y se guarda con
  **Guardar inventario** en la hoja de Google (pestaña *Existencias*), compartida entre dispositivos.
  Lo capturado sin guardar se conserva en el navegador y solo se borra cuando la hoja confirma el guardado.
- Cada cambio queda en la pestaña *Entradas y salidas* con fecha, hora, cambio, existencia, motivo y quién
  lo anotó. La existencia también se puede corregir a mano en la hoja.
- Requiere que el Apps Script publicado sea la versión actual de `apps-script/Codigo.gs` (paso 4).

## Compras

- **Catálogo:** se lee de la hoja **Insumos** del Excel en Google Drive (nombre, unidad, presentación,
  contenido, precio y proveedor). Para agregar o quitar insumos, o cambiar precios, se edita el Excel.
  El dashboard lo vuelve a leer al abrirse, cada 5 minutos y con "Actualizar desde Excel".
- **Comprar:** borrador del ticket, guardado en el navegador de cada dispositivo. "Ya lo compré" lo
  quita del ticket; el inventario solo cambia en Contar.
- **Ticket:** agrupa por proveedor, separa efectivo (con 10 % de colchón) de Mercado Libre y se envía por
  correo con [Resend](https://resend.com). Los precios del correo se toman del Excel al momento de enviar.
- **Login:** usuario y contraseña definidos en Vercel (`DASHBOARD_USUARIOS`). La sesión dura 30 días en
  una cookie firmada; sin sesión, el catálogo y el envío del ticket responden 401.
- Estilo del Manual de marca v1.0 (Papel, Tinta, Grana, Cacao · Fraunces, Figtree, Shantell Sans).

## Estructura

```
index.html          Página con las tres pestañas (sin build)
assets/marca.css    Paleta, tipografía y componentes de la marca
assets/imagenes.css Stickers oficiales en data URI
assets/finanzas.css Pestañas, Finanzas e Inventario
assets/app.js       Sesión, pestañas, existencias y Compras
assets/inventario.js Inventario: conteo y guardado
assets/finanzas.js  Finanzas: día, cierre, neta, mes y costos fijos
api/_excel.js       Descarga el Excel: Insumos, y food cost con Productos, Recetas y Parámetros
api/_hoja.js        Llama al Apps Script de la hoja de Finanzas
api/finanzas.js     GET/POST /api/finanzas → día, mes y acciones (abrir, movimiento, cerrar…)
api/existencias.js  GET/POST /api/existencias → existencias y movimientos de inventario
apps-script/Codigo.gs  Se pega en la hoja de Google: guarda y lee finanzas y existencias
api/_sesion.js      Usuarios, cookie firmada y verificación de sesión
api/sesion.js       GET/POST/DELETE /api/sesion → ver, entrar y salir
api/insumos.js      GET  /api/insumos → catálogo en JSON
api/ticket.js       POST /api/ticket  → arma el ticket y lo manda por Resend
scripts/probar-excel.js  Prueba local de la lectura del Excel
```

## Configuración

1. **Excel público de solo lectura.** En Drive, abre `Relato_Cafe_Costeo_Recetas.xlsx` → Compartir →
   Acceso general: *Cualquier persona con el enlace* · *Lector*. Copia el ID del enlace
   (lo que va entre `/d/` y `/edit`).
2. **Resend.** Crea una cuenta en resend.com con el correo donde quieres recibir los tickets y genera una
   API key. Sin dominio verificado, Resend solo envía al correo de tu cuenta.
3. **Variables de entorno en Vercel** (Project → Settings → Environment Variables), ver `.env.example`:

   | Variable         | Valor                                              |
   |------------------|----------------------------------------------------|
   | `DASHBOARD_USUARIOS` | `usuario:contraseña` separados por coma (tú y tu socia) |
   | `SESSION_SECRET` | Texto aleatorio de 32+ caracteres (ver `.env.example`) |
   | `EXCEL_FILE_ID`  | ID del Excel en Drive                              |
   | `FINANZAS_URL`   | URL `/exec` del Apps Script de la hoja de Finanzas (paso 4) |
   | `FINANZAS_TOKEN` | La misma clave que `TOKEN` en el Apps Script (paso 4) |
   | `RESEND_API_KEY` | API key de Resend                                  |
   | `TICKET_TO`      | Correo que recibe el ticket                        |
   | `RESEND_FROM`    | Opcional. Por defecto `Relato café <onboarding@resend.dev>` |

4. **Hoja de Finanzas en Drive.**
   1. Crea una hoja de cálculo de Google nueva (sheets.new), por ejemplo `Relato_Finanzas`.
      No hace falta compartirla con nadie.
   2. Extensiones → Apps Script. Borra el código y pega completo `apps-script/Codigo.gs`. Guarda.
   3. Genera una clave: `node -e "console.log(require('crypto').randomBytes(24).toString('base64url'))"`.
      En Apps Script → Configuración del proyecto (engrane) → Propiedades de la secuencia de comandos →
      Agregar propiedad: `TOKEN` = esa clave.
   4. Implementar → Nueva implementación → Tipo: *Aplicación web* · Ejecutar como: *Yo* ·
      Quién tiene acceso: *Cualquier persona* → Implementar → Autoriza con tu cuenta de Google.
   5. Copia la URL que termina en `/exec`. En Vercel: `FINANZAS_URL` = esa URL y
      `FINANZAS_TOKEN` = la misma clave. Haz Redeploy.

   La URL sola no da acceso: sin la clave el Apps Script no lee ni escribe nada. Las pestañas *Días*,
   *Movimientos* y *Costos fijos* se crean solas con el primer uso. Si cambias el código del Apps Script,
   usa Implementar → Administrar implementaciones → editar → *Nueva versión* para conservar la misma URL.
5. **Desplegar.** En vercel.com → Add New → Project → importa `JulinkG/Dashboard_relato_cafe`.
   Framework: *Other*, sin comando de build. Vercel detecta `index.html` y la carpeta `api/`.

## Probar en tu computadora

```bash
npm install
cp .env.example .env.local   # y llena los valores
node --env-file=.env.local scripts/probar-excel.js
npx vercel dev               # http://localhost:3000
```

## La hoja Insumos

El lector busca la fila cuyo primer encabezado es **Insumo** y toma las columnas por nombre:
*Unidad base*, *Presentación de compra*, *Cantidad por presentación*, *Precio de compra* y *Proveedor*.
Puedes agregar filas o columnas nuevas sin romperlo, siempre que esos encabezados sigan existiendo.
Un proveedor vacío o `N/A` aparece como "Local / sin proveedor"; `MERCADOLIBRE` va en la sección de
pago en línea.
