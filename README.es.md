# WhatsApp Cloud API starter

[English](README.md) · [العربية](README.ar.md) · [中文](README.zh-CN.md) · **Español** · [日本語](README.ja.md) · [한국어](README.ko.md) · [Português (BR)](README.pt-BR.md)

**Un bot de WhatsApp Cloud API que ves funcionando en un minuto: webhook, comprobación de firma, llamada de envío, una plantilla y reglas en un archivo JSON.**

[![version](https://img.shields.io/badge/version-1.6.0-2ea44f)](https://github.com/Saferico/whatsapp-cloud-api-starter/releases/tag/v1.6.0)
![license](https://img.shields.io/badge/license-MIT-2ea44f)
![node](https://img.shields.io/badge/node-%E2%89%A520-339933)
![tests](https://img.shields.io/badge/tests-147%20passing-2ea44f)
![dependencies](https://img.shields.io/badge/runtime%20dependencies-0-2ea44f)
![rules](https://img.shields.io/badge/rules-17-2ea44f)

![El inspector: tres mensajes escritos, cada uno llegando como webhook firmado, coincidiendo con una regla, y la respuesta apareciendo como el cuerpo que recibió la llamada a Graph](docs/hero.gif)

[▶ demo.mp4](docs/demo.mp4) · 23,0 s · 1280x800 · H.264 · sin audio
[⚖ Comparación con las alternativas](docs/COMPARISON.md)

*Grabado con la aplicación realmente en marcha: `npm run mock`, y después mensajes escritos en el inspector. Los dos paneles de terminal del vídeo son la salida real de `npm run mock` y `npm test`.*

## Por qué existe esto

La documentación de Cloud API está completa, y aun así la primera hora con ella suele ir igual para casi todo el mundo: necesitas una URL HTTPS pública antes de ver siquiera el handshake del webhook, la comprobación de firma es fácil de escribir de una forma que nunca coincide y nadie lo nota, y la diferencia entre un mensaje de texto y una plantilla solo se vuelve real cuando Meta rechaza tu primer envío fuera de la ventana de 24 horas.

Este starter pone esas cuatro cosas en un proceso que puedes leer de principio a fin: el handshake, la comprobación de firma sobre los bytes en bruto, una llamada de envío y una plantilla. Además funciona sin ninguna app de Meta, contra un simulador local de la Graph API, para que veas todo el ciclo antes de crear una app, una cartera de empresa o un número.

## Instalación

```bash
git clone https://github.com/Saferico/whatsapp-cloud-api-starter.git && cd whatsapp-cloud-api-starter && npm run mock
```

Abre <http://127.0.0.1:3000> y escribe un mensaje. Node 20 o superior, sin paso de `npm install` y sin dependencias que descargar: el servidor, la comprobación de firma, el motor de reglas y las pruebas usan solo la biblioteca estándar de Node.

## Cómo se ve

| Captura | Qué muestra |
| --- | --- |
| <img src="docs/screenshot-inspector.png" width="460" alt="El inspector con la conversación y el registro de eventos al lado"> | **El inspector.** `npm run mock` y escribe como el cliente. Cada mensaje llega como webhook firmado, la regla que coincidió aparece nombrada en la línea, y la respuesta del chat es el cuerpo que recibió realmente la llamada a Graph. La última línea es un webhook real sin firma, rechazado por la comprobación. |
| <img src="docs/screenshot-template.png" width="300" alt="El registro en el envío de la plantilla, con su carga JSON"> | **Una plantilla, de principio a fin.** «order status» coincide con la regla de plantilla, y la carga que envió la aplicación es `order_update` en `en_US` con sus tres parámetros de cuerpo rellenados desde el mensaje y la regla. |
| <img src="docs/screenshot-tests.png" width="460" alt="El final de la ejecución de pruebas: 147 correctas"> | **Las pruebas.** `npm test`: 147 pruebas sobre el handshake, la firma, el analizador, las reglas, el cliente de Graph, el simulador y el camino completo del webhook a la respuesta. Esto es el final de una ejecución real. |
| <img src="docs/screenshot-send.png" width="420" alt="Una terminal con npm run send y la carga exacta de Graph"> | **La llamada de envío.** `npm run send` en modo simulado imprime la petición exacta que la aplicación enviaría a Meta y después el id con el que respondió la API. No se envía nada a ningún sitio. |

## Qué incluye

| | Qué | Detalle |
| --- | --- | --- |
| 🔌 | **Las dos mitades del webhook** | `GET /webhook` responde al handshake de verify-token con el challenge; `POST /webhook` verifica `X-Hub-Signature-256` como HMAC del cuerpo en bruto, comparado en tiempo constante. |
| ✍️ | **Una llamada de envío** | `POST /api/send` y `npm run send` para texto libre, con la ventana de 24 horas explicada donde importa. |
| 📨 | **Un ejemplo de plantilla** | `order_update` con tres parámetros de cuerpo: como respuesta de una regla, por `POST /api/send-template` y desde `npm run send-template`. |
| 🧠 | **Reglas en un archivo JSON** | `config/rules.json`: 17 reglas, gana la primera coincidencia, `contains_any`, `equals_any`, `starts_with`, `regex` y `always`, filtradas por tipo de mensaje, con marcadores tipo `{{first_name}}`. Un archivo roto se rechaza con el nombre de la regla y el motivo. |
| 🧪 | **Un simulador local de la Graph API** | `src/mock-graph.js` responde a `POST /{version}/{phone-number-id}/messages` como lo hace Meta, así que todo el camino de envío funciona sin app de Meta, sin token y sin número de teléfono. |
| 🖥️ | **Un inspector** | Una página de desarrollo que lee el registro de eventos de la propia aplicación: webhook entrante, regla que coincidió, llamada saliente a Graph y su carga. |
| 🔁 | **Seguro ante reintentos** | Meta reintenta los webhooks; un id de mensaje se responde una vez y se recuerda diez minutos (`WA_DEDUPE_TTL`). |
| 🖼️ | **Medios en los dos sentidos** | Envía imagen, audio, vídeo, documento o sticker por enlace https o por id subido; `client.uploadMedia()` comprueba antes los tipos y tamaños de Meta. Los medios entrantes se leen, y `downloadMedia()` los descarga enviando el token solo a los hosts de Meta, con límite de tamaño y comprobando el sha256 que Meta informó. |
| 🔘 | **Botones, listas, enlaces, ubicaciones, reacciones** | Hasta 3 botones de respuesta, una lista de hasta 10 filas, un botón de URL, una ubicación, una reacción y una respuesta que cita el mensaje del cliente. Cada constructor de `src/messages.js` aplica los límites documentados de Meta, así que un título de botón de 21 caracteres falla antes de enviarse. |
| 🧩 | **Tu código junto a las reglas** | `WA_HANDLER=examples/handler.mjs`: un `onMessage(message, ctx)` que corre antes de las reglas y devuelve respuestas, nada, o deja responder a las reglas. El ejemplo descarga la foto del cliente, reacciona y la cita. Si tu código lanza un error, se registra y responden las reglas. |
| 🐳 | **Un Dockerfile sin paso de instalación** | `docker build -t wa-starter . && docker run --env-file .env -e HOST=0.0.0.0 -p 3000:3000 wa-starter`. La imagen es `node:22-alpine` y este repositorio, con el usuario `node` y un health check en `/health`. |
| 📝 | **WhatsApp Flows, de punta a punta** | Envía un Flow (`kind: "flow"`), recibe el formulario terminado en `message.flow.response` y responde al endpoint de datos cifrado de Meta en `POST /flows`: RSA-OAEP-SHA256 y AES-128-GCM con el IV invertido, firma comprobada, `421` / `427` / `432` donde Meta los espera y health checks respondidos por ti. `npm run flow-keys` crea el par de claves de 2048 bits y sube la pública; `POST /mock/flow` hace de Meta en local. |
| 🛍️ | **Productos, catálogos y pedidos** | Un producto, una lista de hasta 30 productos y el mensaje de catálogo. El carrito que envía el cliente llega como `message.order` con sus artículos y un total por moneda, y la regla `order-received` incluida lo confirma. |
| 👤 | **Tarjetas de contacto y plantillas más ricas** | Envía tarjetas de contacto (con `wa_id`, email y cumpleaños comprobados) y lee las que mandan los clientes. Las plantillas aceptan cabecera de imagen, vídeo o PDF y valores para botones de respuesta rápida, URL dinámica y copiar código. |
| 🔒 | **Los secretos no van a los registros** | El token de acceso se enmascara en cada lugar donde se imprime, nunca se guarda en el registro de eventos, y `ADMIN_TOKEN` puede cerrar los dos endpoints de envío. |
| 🧾 | **Los errores de Meta, explicados** | Un envío fallido lanza un `GraphError` que conserva el estado HTTP, el `code`, el `error_subcode` y el `fbtrace_id` de Meta, y añade qué significa el código y qué hacer: unos 50 códigos, en inglés y árabe (`explainError(code, { lang: 'ar' })`). La misma explicación aparece en la respuesta de la API y en el registro de una entrega fallida. |
| ✅ | **Estado de entrega de cada mensaje** | Los webhooks `sent`, `delivered`, `read` y `failed` de Meta se guardan por id de mensaje, sin retroceder nunca, y `GET /api/messages/:id` responde dónde está un mensaje. En modo simulado las marcas llegan solas, `POST /mock/status` simula un fallo y el inspector muestra 🕓 ✓ ✓✓ y ✗ con el motivo. |
| 💾 | **Estado que sobrevive a un reinicio** | `WA_STATE_FILE=data/state.json` guarda la memoria de duplicados, las ventanas de 24 horas, las bajas, las sesiones y el estado de entrega en un archivo JSON, escrito en un archivo temporal y renombrado para que un fallo nunca deje medio archivo. Sin él todo sigue en memoria, como antes. |
| 🙅 | **STOP y START incluidos** | "stop", "unsubscribe", "إلغاء" y el resto de `WA_OPT_OUT_KEYWORDS` dan de baja el número y responden una vez, antes de que tu código o las reglas vean el mensaje; una plantilla a ese número se rechaza con `409` hasta que el cliente escriba "start". |
| 🗣️ | **Sesiones para conversaciones por pasos** | `ctx.session` en `onMessage` es un objeto por cliente que se guarda tras cada mensaje y caduca tras `WA_SESSION_TTL` segundos (un día por defecto); `ctx.endSession()` lo borra. |
| 🚦 | **Envíos espaciados bajo el límite de Meta** | `WA_MAX_SENDS_PER_SECOND` (20 en modo real) espacia las llamadas para que una ráfaga no choque con el límite de Meta, y el reintento cubre también los códigos 2 y 131016, que Meta documenta como temporales. |
| 📦 | **Una biblioteca, con tipos** | `npm install github:Saferico/whatsapp-cloud-api-starter` y luego `import { createApp } from 'whatsapp-cloud-api-starter'`. `app.handle` monta el bot en Express o cualquier servidor `node:http`, `createFetchHandler(app)` responde una ruta Fetch API como un route handler de Next.js, e `index.d.ts` trae tipos TypeScript escritos a mano que la CI compila contra uso real. Ejemplos en `examples/express.mjs` y `examples/nextjs-route.mjs`. |
| 🕘 | **Horario comercial en las reglas** | Un bloque `business_hours` en `config/rules.json` (zona horaria, horas por día, días cerrados) y `"hours": "closed"` u `"open"` en cualquier regla. `{{opens_next}}` y `{{opens_next_ar}}` rellenan "today at 10:00" o "السبت الساعة 10:00", así la regla incluida para fuera de horario le dice al cliente cuándo vuelve el equipo. |
| 🙋 | **Pasar la conversación a una persona** | `"handoff": true` en una regla, o `ctx.handoff()` en tu código, pasa la conversación al equipo: el bot se calla, cada mensaje se guarda y `GET /api/conversations` lista quién espera y qué escribió. El equipo responde con `POST /api/conversations/:number/reply` y la devuelve con `/resume`, o el bot la recupera tras `WA_HANDOFF_TTL`. El inspector tiene los mismos botones y STOP sigue funcionando. |
| 📣 | **Difusiones desde un CSV** | `npm run broadcast -- --csv list.csv --template order_update --param "{{name}}"`, o `POST /api/broadcasts`: una plantilla aprobada por fila, con los valores de esa fila. Números malos, repetidos, quien envió STOP y filas con una columna vacía quedan fuera y se cuentan; cada mensaje se construye antes de enviar el primero; los envíos se espacian; `--dry-run` muestra el primer mensaje sin enviar nada. `GET /api/broadcasts/:id` da enviados, entregados, leídos y fallidos con los motivos de Meta. |
| 🔗 | **Eventos reenviados a tus sistemas** | `WA_FORWARD_URL` recibe cada mensaje, estado de entrega, traspaso, baja y difusión terminada en JSON, firmado en `X-Starter-Signature` con `WA_FORWARD_SECRET`, después de las respuestas, con tiempo límite y un reintento, para que un CRM lento nunca retrase a un cliente. |
| 📈 | **Métricas** | `GET /metrics` en formato Prometheus: mensajes recibidos, envíos por tipo, errores por código de Meta, estados de entrega, traspasos abiertos, bajas, envíos de difusión, resultados del reenvío y si la tienda está abierta. Detrás de `ADMIN_TOKEN`, como el resto de la API. |
| 📍 | **Pedir la ubicación** | `kind: "location_request"` muestra el botón "Enviar ubicación" de WhatsApp; la regla incluida `share-location` lo usa para cotizar el envío y `location-received` responde al pin. |
| 📞 | **Varios números, una app** | `WA_PHONE_NUMBER_IDS` añade los otros números de tu cuenta comercial. Cada cliente recibe respuesta desde el número al que escribió, la ventana de 24 horas se lleva por número como la cuenta Meta, `from` elige el número de un envío por la API o de una difusión, y `"business_number"` limita una regla a una línea, como ventas o soporte. |
| 🏷️ | **Contactos y etiquetas** | Quien escribe se vuelve un contacto: nombre, primer y último mensaje, qué número, cuántos mensajes. `"tag": "lead"` en una regla o `ctx.tag()` en el código lo etiqueta, `GET /api/contacts?tag=lead` los lista (o `&format=csv` para una hoja de cálculo, con las celdas que parecen fórmulas neutralizadas), y una difusión puede ir a una audiencia como cada `vip` que escribió en los últimos 30 días. |
| 📥 | **Una bandeja para el equipo** | `/inbox` es una página para quien atiende las conversaciones traspasadas: quién espera y cuántos mensajes sin leer, la conversación, un cuadro de respuesta, etiquetas y "devolver al bot". No guarda datos; todo viene de la API con `ADMIN_TOKEN`, y el texto del cliente se muestra solo como texto, nunca como HTML. |
| 🔄 | **Reglas nuevas sin reiniciar** | `POST /api/rules/reload` o `kill -HUP` vuelve a leer `config/rules.json`, y en modo simulado basta con guardar el archivo. Un archivo con un error se rechaza con el motivo y las reglas en uso siguen respondiendo. |
| 🔐 | **HTTPS con un comando** | `DOMAIN=bot.example.com docker compose up -d` ejecuta la app detrás de Caddy, que obtiene y renueva el certificado que necesita el webhook de Meta, con el archivo de estado en un volumen. La CI valida el archivo compose y la configuración de Caddy. |
| ⚙️ | **Sin dependencias** | `node:http`, `node:crypto`, `node:test`. `package.json` tiene `dependencies` y `devDependencies` vacías. |

## Números medidos

Cada número de abajo se midió sobre este árbol, en la máquina indicada bajo la tabla. `npm run bench` vuelve a medir los tres primeros.

| Qué | Número | Cómo se midió |
| --- | --- | --- |
| Suite de pruebas | **147 pruebas, 2,57 s** | `npm test`, el tiempo del propio ejecutor de pruebas de Node |
| Arranque en frío hasta el primer `200` | **216,2 ms** (mediana de 5) | `node src/server.js --mock` en un proceso nuevo, consultando `/health` cada 2 ms; las cinco ejecuciones fueron 216,2, 192,6, 290,4, 187,0 y 271,5 ms |
| Del webhook a la respuesta enviada | **2,6 ms** (mediana de 20) | un `POST /webhook` firmado sobre localhost, medido hasta que vuelve la respuesta, con la respuesta pasando por el simulador de Graph |
| Coincidencia de reglas | **12,0 µs por mensaje** | `matchRule` sobre las 17 reglas incluidas, 1.000 mensajes, una pasada |
| Reglas | **17** | contadas en `config/rules.json` |
| Idiomas | **7** archivos README, y reglas que coinciden con texto árabe e inglés | los archivos de este repositorio |
| Código | **4.672 líneas** en `src/` (JS y la página del inspector), 2.457 de pruebas | `cat src/*.js src/*.html \| wc -l` y `cat test/*.js \| wc -l` |
| Dependencias en ejecución | **0** | `package.json` no tiene `dependencies` ni `devDependencies`; no hay paso de instalación |

Máquina: 4 vCPU Intel Xeon 2.30 GHz, 16 GB de RAM, Linux 6.18, Node 22.24.0. Las cifras de latencia son de localhost contra el simulador: por internet, el viaje de ida y vuelta hasta Meta las supera en dos o tres órdenes de magnitud.

## Cómo funciona

El diagrama se genera desde el árbol de módulos con `docs/gen-architecture.mjs`: los nodos son los archivos de este repositorio y las flechas son los imports que existen de verdad entre ellos. Una prueba falla si se queda desactualizado. El mismo grafo, con el número de líneas por módulo, está en [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

En palabras: Meta hace POST a `/webhook`, `src/webhook.js` comprueba la firma sobre los bytes en bruto y analiza la carga, `src/app.js` pregunta a `src/rules.js` por la primera regla que coincide, y `src/whatsapp.js` envía la respuesta a la Graph API, o a `src/mock-graph.js` en modo simulado. `src/inspector.html` solo lee el registro de eventos que escribe `src/app.js`.

<!-- architecture:start -->
```mermaid
flowchart TD
  subgraph src["src"]
    src_adapters_js["adapters.js"]
    src_app_js["app.js"]
    src_broadcast_js["broadcast.js"]
    src_config_js["config.js"]
    src_env_js["env.js"]
    src_errors_js["errors.js"]
    src_flows_js["flows.js"]
    src_forward_js["forward.js"]
    src_hours_js["hours.js"]
    src_inbox_html["inbox.html"]
    src_index_js["index.js"]
    src_inspector_html["inspector.html"]
    src_inspector_js["inspector.js"]
    src_messages_js["messages.js"]
    src_mock_graph_js["mock-graph.js"]
    src_rules_js["rules.js"]
    src_server_js["server.js"]
    src_store_js["store.js"]
    src_webhook_js["webhook.js"]
    src_whatsapp_js["whatsapp.js"]
  end
  subgraph scripts["scripts"]
    scripts_bench_mjs["bench.mjs"]
    scripts_broadcast_mjs["broadcast.mjs"]
    scripts_flow_keys_mjs["flow-keys.mjs"]
    scripts_send_template_mjs["send-template.mjs"]
    scripts_send_mjs["send.mjs"]
  end
  src_app_js --> src_adapters_js
  src_app_js --> src_broadcast_js
  src_app_js --> src_errors_js
  src_app_js --> src_flows_js
  src_app_js --> src_forward_js
  src_app_js --> src_hours_js
  src_app_js --> src_inspector_js
  src_app_js --> src_messages_js
  src_app_js --> src_mock_graph_js
  src_app_js --> src_rules_js
  src_app_js --> src_store_js
  src_app_js --> src_webhook_js
  src_app_js --> src_whatsapp_js
  src_config_js --> src_env_js
  src_config_js --> src_whatsapp_js
  src_index_js --> src_adapters_js
  src_index_js --> src_app_js
  src_index_js --> src_broadcast_js
  src_index_js --> src_config_js
  src_index_js --> src_env_js
  src_index_js --> src_errors_js
  src_index_js --> src_flows_js
  src_index_js --> src_forward_js
  src_index_js --> src_hours_js
  src_index_js --> src_messages_js
  src_index_js --> src_mock_graph_js
  src_index_js --> src_rules_js
  src_index_js --> src_store_js
  src_index_js --> src_webhook_js
  src_index_js --> src_whatsapp_js
  src_rules_js --> src_hours_js
  src_rules_js --> src_messages_js
  src_server_js --> src_app_js
  src_server_js --> src_config_js
  src_server_js --> src_env_js
  src_server_js --> src_hours_js
  src_whatsapp_js --> src_errors_js
  src_whatsapp_js --> src_messages_js
  scripts_bench_mjs --> src_app_js
  scripts_bench_mjs --> src_config_js
  scripts_bench_mjs --> src_rules_js
  scripts_bench_mjs --> src_webhook_js
  scripts_broadcast_mjs --> src_env_js
  scripts_flow_keys_mjs --> src_config_js
  scripts_flow_keys_mjs --> src_env_js
  scripts_flow_keys_mjs --> src_flows_js
  scripts_flow_keys_mjs --> src_mock_graph_js
  scripts_flow_keys_mjs --> src_whatsapp_js
  scripts_send_template_mjs --> src_config_js
  scripts_send_template_mjs --> src_env_js
  scripts_send_template_mjs --> src_mock_graph_js
  scripts_send_template_mjs --> src_whatsapp_js
  scripts_send_mjs --> src_config_js
  scripts_send_mjs --> src_env_js
  scripts_send_mjs --> src_mock_graph_js
  scripts_send_mjs --> src_whatsapp_js
```
<!-- architecture:end -->

Tres reglas sostienen el diseño:

1. **La firma se comprueba sobre bytes, no sobre un objeto ya analizado.** `verifySignature` se ejecuta antes de `JSON.parse`, porque volver a serializar el cuerpo cambia el HMAC y en producción la comprobación no coincidiría nunca.
2. **El simulador es un transporte, no una bifurcación.** En modo simulado la aplicación habla con un servidor HTTP local real que responde como la Graph API, así que el camino de envío es el mismo código en ambos modos.
3. **Las reglas son datos.** `config/rules.json` se valida al arrancar con un error con nombre para cada fallo, y una regla solo puede responder con texto o con una plantilla. Nada del archivo se ejecuta.

## Pasar a producción

1. Crea una app de Meta con el producto WhatsApp y copia el **Phone number ID**, el **token temporal** y el **App secret** a `.env` (mira `.env.example`), con `WA_MODE=live`.
2. Pon el servidor detrás de una URL HTTPS pública. Meta solo llama por HTTPS, y llama a la ruta exacta que escribas.
3. En la configuración de WhatsApp de la app, pon la URL de callback en `https://tu-host/webhook` y el verify token igual a `WA_VERIFY_TOKEN`. Meta llama a `GET /webhook` de inmediato y la aplicación responde con el challenge.
4. Suscríbete al campo `messages` y envía un mensaje a tu número de prueba. La respuesta vuelve por la Graph API.

Fuera de la ventana de atención al cliente de 24 horas, Meta rechaza el texto libre. Para eso está la regla de plantilla: una plantilla tiene que estar aprobada en WhatsApp Manager primero, y `order_update` aquí es un ejemplo de la forma, no una plantilla que exista en tu cuenta.

## Lo que esto no es

- **No es una plataforma de bots.** Un proceso para los números de una cuenta comercial, un archivo de reglas. Sin enrutado multiinquilino y sin base de datos; la bandeja del equipo y el inspector son las únicas páginas.
- **No es un gestor de plantillas.** Envía plantillas; no las crea ni las somete a aprobación.
- **No es un almacén de medios.** Los medios se descargan cuando los pides y se entregan a tu código; no se guarda ni se transcribe nada por ti.
- **No es una base de datos.** `WA_STATE_FILE` es un archivo JSON para un proceso, y el registro de eventos sigue en memoria. Varias instancias tras un balanceador necesitan un almacén compartido que añadas tú.
- **No es una herramienta de cumplimiento.** Los registros de opt-in, la ventana de 24 horas y las reglas comerciales de Meta son tu responsabilidad; la aplicación explica dónde aplican pero no puede imponerlas por ti.
- **No es toda la Graph API.** Cubre texto, plantillas con cabecera multimedia y valores de botones, medios, botones de respuesta, listas, botones de URL, WhatsApp Flows, mensajes de producto y de catálogo, pedidos, tarjetas de contacto, ubicaciones, reacciones, acuses de lectura y el indicador de escritura. Llamadas, pagos, grupos y los endpoints de gestión (crear plantillas, registrar números) no están implementados.

## Hoja de ruta

Un elemento marcado está en esta versión, con sus pruebas; uno sin marcar no se da por hecho.

- [x] Medios: descargar una imagen o una nota de voz entrante, y subir y enviar una (1.2)
- [x] Respuestas interactivas: botones y listas, entrantes y salientes (1.2)
- [x] Una segunda forma de plantilla con parámetro de cabecera y botón de URL (1.3)
- [x] Estado que sobrevive a un reinicio: duplicados, ventanas de 24 horas, bajas, sesiones y estado de entrega en un archivo JSON (1.4)
- [x] Uso como biblioteca, con tipos TypeScript y adaptadores para Express y rutas Fetch API (1.4)
- [x] Horario comercial, pasar la conversación a una persona, difusiones desde CSV, reenvío de eventos y métricas (1.5)
- [ ] Un almacén SQLite o Redis para varias instancias de la app
- [x] Un camino `docker compose up` que termine TLS delante de la aplicación (1.6)
- [x] Varios números en una app, contactos y etiquetas, una bandeja para el equipo y recargar reglas sin reiniciar (1.6)
- [x] Reglas que lean de un pequeño menú de respuestas y no solo coincidan texto (1.2)

Una guía más larga, con un ejemplo trabajado, preguntas frecuentes y resolución de problemas, está en [docs/GUIDE.md](docs/GUIDE.md).

## Contribuir

```bash
npm test          # 147 pruebas, dos o tres segundos
npm run mock      # la aplicación y el inspector en http://127.0.0.1:3000
npm run bench     # volver a medir los números de este archivo
```

La suite es el contrato. Si cambias la forma de una regla, añade su prueba junto a las demás; si cambias un número de este archivo, vuelve a medirlo en el mismo pull request. Reglas de la casa: cero dependencias en ejecución, una función por pull request, y la comprobación de firma se queda sobre el cuerpo en bruto. Mira [CONTRIBUTING.md](CONTRIBUTING.md).

## Comunidad

- **Issues** es el sitio para reportar un fallo, preguntar o proponer una función. No hay Discord, ni sala de chat, ni lista de correo: este proyecto no reclama una comunidad que no tiene.
- **Seguridad:** si encuentras una forma de que la aplicación haga algo que no debería, abre un issue que describa el impacto sin un exploit funcional, y se acordará un canal privado.

## Licencia

MIT. Ver [LICENSE](LICENSE).
