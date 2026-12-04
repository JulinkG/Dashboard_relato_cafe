# Dashboard Relato café

Control del negocio de Relato café con dos pestañas: **Finanzas** e **Inventario**.

## Finanzas

- **Apertura del día:** fondo de caja con el que se abre.
- **Ingresos y gastos:** monto total de ventas (por método: efectivo, tarjeta, transferencia) y gastos
  con tipo: *Compra de insumos*, *Operación*, *Pago de costo fijo* u *Otro*. Se guardan en Upstash Redis.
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

- **Catálogo:** se lee de la hoja **Insumos** del Excel en Google Drive (nombre, unidad, presentación,
  contenido, precio y proveedor). Para agregar o quitar insumos, o cambiar precios, se edita el Excel.
  El dashboard lo vuelve a leer al abrirse, cada 5 minutos y con "Actualizar desde Excel".
- **En existencia y Comprar:** se capturan en el dashboard y se guardan en el navegador de cada dispositivo.
- **Ticket:** agrupa por proveedor, separa efectivo (con 10 % de colchón) de Mercado Libre y se envía por
  correo con [Resend](https://resend.com). Los precios del correo se toman del Excel al momento de enviar.
- **Login:** usuario y contraseña definidos en Vercel (`DASHBOARD_USUARIOS`). La sesión dura 30 días en
  una cookie firmada; sin sesión, el catálogo y el envío del ticket responden 401.
- Estilo del Manual de marca v1.0 (Papel, Tinta, Grana, Cacao · Fraunces, Figtree, Shantell Sans).

## Estructura

```
index.html          Página con las dos pestañas (sin build)
assets/marca.css    Paleta, tipografía y componentes de la marca
assets/imagenes.css Stickers oficiales en data URI
assets/finanzas.css Pestañas y vista de Finanzas
assets/app.js       Sesión, pestañas e Inventario
assets/finanzas.js  Finanzas: día, cierre, neta, mes y costos fijos
api/_excel.js       Descarga el Excel: Insumos, y food cost con Productos, Recetas y Parámetros
api/_redis.js       Cliente REST de Upstash Redis
api/finanzas.js     GET/POST /api/finanzas → día, mes y acciones (abrir, movimiento, cerrar…)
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
   | `KV_REST_API_URL` / `KV_REST_API_TOKEN` | Las pone Vercel al conectar Upstash Redis (paso 4) |
   | `RESEND_API_KEY` | API key de Resend                                  |
   | `TICKET_TO`      | Correo que recibe el ticket                        |
   | `RESEND_FROM`    | Opcional. Por defecto `Relato café <onboarding@resend.dev>` |

4. **Base de datos para Finanzas.** En Vercel → tu proyecto → Storage → Create Database → *Upstash for
   Redis* (plan gratis) → Connect Project. Vercel agrega solas las variables `KV_REST_API_URL` y
   `KV_REST_API_TOKEN` (también se aceptan `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`).
   Después haz Redeploy.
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
