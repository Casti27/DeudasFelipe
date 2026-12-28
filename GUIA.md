# Mis Créditos · Guía

App personal para llevar tarjetas, créditos y quincenas. Los datos se guardan en el equipo y, si lo conectas, también en **tu propio Google Sheet**. El código no tiene datos personales.

## 1. Crear tu Google Sheet (una sola vez, en el computador)

1. Abre **sheets.new** y ponle de nombre **Mis Créditos**.
2. Menú **Extensiones → Apps Script**. Borra lo que haya y pega todo el contenido de [`apps-script/Codigo.gs`](apps-script/Codigo.gs). Toca 💾 **Guardar**.
3. Arriba, en la lista de funciones, elige **configurar** y toca **Ejecutar**.
   - Google pide permisos: **Revisar permisos → tu cuenta**.
   - Si sale «Google no verificó esta app»: **Configuración avanzada → Ir a Mis Créditos (no seguro)**. Es tu propio script; solo puede tocar esta hoja.
4. **Implementar → Nueva implementación** → engranaje ⚙ → **Aplicación web**:
   - Ejecutar como: **Yo**
   - Quién tiene acceso: **Cualquier persona** (necesario para que el iPhone pueda enviar compras; sin la clave nadie puede hacer nada)
   - Toca **Implementar** y copia la **URL** que termina en `/exec`.
5. Vuelve a la hoja. En la pestaña **Conexión**, pega la URL en la celda **B4**. En **B5** aparece tu código (`MC1|…`).

## 2. Conectar la app

En cada equipo (primero el **iPhone**, luego el PC):

1. Abre Mis Créditos → **Perfil → Google Sheet y Apple Pay → Conectar mi Sheet**.
2. Pega el código de la celda **B5**.

El iPhone sube sus datos al Sheet. Cuando conectes el PC, la app te pregunta qué datos conservar: elige **Usar los del Sheet**.

Desde ahí, cada cambio se respalda solo. Si borras el ícono, lo agregas otra vez, conectas el Sheet y todo vuelve.

## 3. Atajo de Apple Pay (en el iPhone)

En la app: **Perfil → Cómo crear el atajo de Apple Pay** (tiene botones para copiar la URL y la clave).

1. **Atajos → Automatización → +** → **Transacción**.
2. Elige tus tarjetas de Wallet, marca **Ejecutar inmediatamente** → **Siguiente**.
3. **Nueva automatización en blanco → Agregar acción → Obtener contenido de URL**.
4. URL: la de `/exec`. Toca **›**: **Método POST**, **Cuerpo de la solicitud: JSON**.
5. Agrega 5 campos de **Texto**:

   | Clave     | Valor                                   |
   |-----------|-----------------------------------------|
   | accion    | `compra`                                |
   | clave     | tu clave (celda B3)                     |
   | monto     | Entrada del atajo → **Monto**           |
   | comercio  | Entrada del atajo → **Comercio**        |
   | tarjeta   | Entrada del atajo → **Tarjeta**         |

6. **OK**. Paga algo con Apple Pay y abre la app: aparece en «Compras por confirmar». Elige la cuenta y deja marcado **Recordar**.

Luego puedes activar **Sumar solas las compras de Apple Pay** (a 1 cuota). Si una compra llega en otra moneda o con una tarjeta sin asignar, queda «por confirmar».

> Solo se activa al pagar con el iPhone o el reloj. Los pagos con la tarjeta física o por internet se anotan a mano.

## Seguridad

- La clave está solo en tu Sheet, en tu app y en tu atajo. Con ella se puede enviar compras y leer el respaldo, por eso **no compartas la hoja ni la clave**.
- Si crees que alguien la vio: en Apps Script ejecuta **cambiarClave**, pega el nuevo código B5 en la app y la nueva clave en el atajo.
- El Sheet guarda hasta 90 respaldos (uno por día y por equipo), así que puedes volver a uno anterior.

## Actualizar el script

Si cambia `Codigo.gs`: pégalo de nuevo y ve a **Implementar → Administrar implementaciones → ✏️ → Versión: Nueva versión → Implementar**. Así la URL no cambia.
