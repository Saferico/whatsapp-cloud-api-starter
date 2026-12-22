# WhatsApp Cloud API starter

[English](README.md) · [العربية](README.ar.md) · [中文](README.zh-CN.md) · **Español** · [日本語](README.ja.md) · [한국어](README.ko.md) · [Português (BR)](README.pt-BR.md)

**Un bot de WhatsApp Cloud API que ves funcionando en un minuto: webhook, comprobación de firma, llamada de envío, una plantilla y reglas en un archivo JSON.**

[![version](https://img.shields.io/badge/version-1.1.0-2ea44f)](https://github.com/Saferico/whatsapp-cloud-api-starter/releases/tag/v1.1.0)
![license](https://img.shields.io/badge/license-MIT-2ea44f)
![node](https://img.shields.io/badge/node-%E2%89%A520-339933)
![tests](https://img.shields.io/badge/tests-66%20passing-2ea44f)
![dependencies](https://img.shields.io/badge/runtime%20dependencies-0-2ea44f)
![rules](https://img.shields.io/badge/rules-7-2ea44f)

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
| <img src="docs/screenshot-tests.png" width="460" alt="El final de la ejecución de pruebas: 66 correctas"> | **Las pruebas.** `npm test`: 66 pruebas sobre el handshake, la firma, el analizador, las reglas, el cliente de Graph, el simulador y el camino completo del webhook a la respuesta. Esto es el final de una ejecución real. |
| <img src="docs/screenshot-send.png" width="420" alt="Una terminal con npm run send y la carga exacta de Graph"> | **La llamada de envío.** `npm run send` en modo simulado imprime la petición exacta que la aplicación enviaría a Meta y después el id con el que respondió la API. No se envía nada a ningún sitio. |

## Qué incluye

| | Qué | Detalle |
| --- | --- | --- |
| 🔌 | **Las dos mitades del webhook** | `GET /webhook` responde al handshake de verify-token con el challenge; `POST /webhook` verifica `X-Hub-Signature-256` como HMAC del cuerpo en bruto, comparado en tiempo constante. |
| ✍️ | **Una llamada de envío** | `POST /api/send` y `npm run send` para texto libre, con la ventana de 24 horas explicada donde importa. |
| 📨 | **Un ejemplo de plantilla** | `order_update` con tres parámetros de cuerpo: como respuesta de una regla, por `POST /api/send-template` y desde `npm run send-template`. |
| 🧠 | **Reglas en un archivo JSON** | `config/rules.json`: 7 reglas, gana la primera coincidencia, `contains_any`, `equals_any`, `starts_with`, `regex` y `always`, filtradas por tipo de mensaje, con marcadores tipo `{{first_name}}`. Un archivo roto se rechaza con el nombre de la regla y el motivo. |
| 🧪 | **Un simulador local de la Graph API** | `src/mock-graph.js` responde a `POST /{version}/{phone-number-id}/messages` como lo hace Meta, así que todo el camino de envío funciona sin app de Meta, sin token y sin número de teléfono. |
| 🖥️ | **Un inspector** | Una página de desarrollo que lee el registro de eventos de la propia aplicación: webhook entrante, regla que coincidió, llamada saliente a Graph y su carga. |
| 🔁 | **Seguro ante reintentos** | Meta reintenta los webhooks; un id de mensaje se responde una vez y se recuerda diez minutos (`WA_DEDUPE_TTL`). |
| 🔒 | **Los secretos no van a los registros** | El token de acceso se enmascara en cada lugar donde se imprime, nunca se guarda en el registro de eventos, y `ADMIN_TOKEN` puede cerrar los dos endpoints de envío. |
| 🧾 | **Errores sobre los que actuar** | Un envío fallido lanza un `GraphError` que conserva el estado HTTP, el `code`, el `error_subcode` y el `fbtrace_id` de Meta. |
| ⚙️ | **Sin dependencias** | `node:http`, `node:crypto`, `node:test`. `package.json` tiene `dependencies` y `devDependencies` vacías. |

## Números medidos

Cada número de abajo se midió sobre este árbol, en la máquina indicada bajo la tabla. `npm run bench` vuelve a medir los tres primeros.

| Qué | Número | Cómo se midió |
| --- | --- | --- |
| Suite de pruebas | **66 pruebas, 0,68 s** | `npm test`, el tiempo del propio ejecutor de pruebas de Node |
| Arranque en frío hasta el primer `200` | **94,9 ms** (mediana de 5) | `node src/server.js --mock` en un proceso nuevo, consultando `/health` cada 2 ms; las cinco ejecuciones fueron 103,2, 90,4, 90,7, 99,1 y 94,9 ms |
| Del webhook a la respuesta enviada | **2,7 ms** (mediana de 20) | un `POST /webhook` firmado sobre localhost, medido hasta que vuelve la respuesta, con la respuesta pasando por el simulador de Graph |
| Coincidencia de reglas | **3,8 µs por mensaje** | `matchRule` sobre las 7 reglas incluidas, 1.000 mensajes, una pasada |
| Reglas | **7** | contadas en `config/rules.json` |
| Idiomas | **7** archivos README, y reglas que coinciden con texto árabe e inglés | los archivos de este repositorio |
| Código | **1.530 líneas** en `src/` (JS y la página del inspector), 919 de pruebas | `cat src/*.js src/*.html \| wc -l` y `cat test/*.js \| wc -l` |
| Dependencias en ejecución | **0** | `package.json` no tiene `dependencies` ni `devDependencies`; no hay paso de instalación |

Máquina: 4 vCPU Intel Xeon 2.30 GHz, 16 GB de RAM, Linux 6.18, Node 22.24.0. Las cifras de latencia son de localhost contra el simulador: por internet, el viaje de ida y vuelta hasta Meta las supera en dos o tres órdenes de magnitud.

## Cómo funciona

El diagrama se genera desde el árbol de módulos con `docs/gen-architecture.mjs`: los nodos son los archivos de este repositorio y las flechas son los imports que existen de verdad entre ellos. Una prueba falla si se queda desactualizado. El mismo grafo, con el número de líneas por módulo, está en [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

En palabras: Meta hace POST a `/webhook`, `src/webhook.js` comprueba la firma sobre los bytes en bruto y analiza la carga, `src/app.js` pregunta a `src/rules.js` por la primera regla que coincide, y `src/whatsapp.js` envía la respuesta a la Graph API, o a `src/mock-graph.js` en modo simulado. `src/inspector.html` solo lee el registro de eventos que escribe `src/app.js`.

<!-- architecture:start -->
```mermaid
flowchart TD
  subgraph src["src"]
    src_app_js["app.js"]
    src_config_js["config.js"]
    src_env_js["env.js"]
    src_inspector_html["inspector.html"]
    src_inspector_js["inspector.js"]
    src_mock_graph_js["mock-graph.js"]
    src_rules_js["rules.js"]
    src_server_js["server.js"]
    src_webhook_js["webhook.js"]
    src_whatsapp_js["whatsapp.js"]
  end
  subgraph scripts["scripts"]
    scripts_bench_mjs["bench.mjs"]
    scripts_send_template_mjs["send-template.mjs"]
    scripts_send_mjs["send.mjs"]
  end
  src_app_js --> src_inspector_js
  src_app_js --> src_mock_graph_js
  src_app_js --> src_rules_js
  src_app_js --> src_webhook_js
  src_app_js --> src_whatsapp_js
  src_config_js --> src_env_js
  src_config_js --> src_whatsapp_js
  src_server_js --> src_app_js
  src_server_js --> src_config_js
  src_server_js --> src_env_js
  scripts_bench_mjs --> src_app_js
  scripts_bench_mjs --> src_config_js
  scripts_bench_mjs --> src_rules_js
  scripts_bench_mjs --> src_webhook_js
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

- **No es una plataforma de bots.** Un proceso, un número, un archivo de reglas. Sin enrutado multiinquilino, sin base de datos, sin interfaz de administración más allá del inspector de desarrollo.
- **No es un gestor de plantillas.** Envía plantillas; no las crea ni las somete a aprobación.
- **No es una tubería de medios.** Las fotos y las notas de voz se acusan con una regla; no se descargan, ni se guardan, ni se transcriben.
- **No es persistente.** El registro de eventos y la memoria de duplicados viven en RAM y desaparecen al reiniciar.
- **No es una herramienta de cumplimiento.** Los registros de opt-in, la ventana de 24 horas y las reglas comerciales de Meta son tu responsabilidad; la aplicación explica dónde aplican pero no puede imponerlas por ti.
- **No es la Graph API.** Cubre texto, una forma de plantilla y acuses de lectura. Listas interactivas, botones, flows, catálogos y subida de medios no están implementados.

## Hoja de ruta

Nada de lo siguiente se da por hecho.

- [ ] Medios: descargar una imagen o una nota de voz entrante, y subir y enviar una
- [ ] Respuestas interactivas: botones y listas, entrantes y salientes
- [ ] Una segunda forma de plantilla con parámetro de cabecera y botón de URL
- [ ] Almacén SQLite opcional para el registro de eventos y la memoria de duplicados
- [ ] Un camino `docker compose up` que termine TLS delante de la aplicación
- [ ] Reglas que lean de un pequeño menú de respuestas y no solo coincidan texto

Una guía más larga, con un ejemplo trabajado, preguntas frecuentes y resolución de problemas, está en [docs/GUIDE.md](docs/GUIDE.md).

## Contribuir

```bash
npm test          # 66 pruebas, medio segundo
npm run mock      # la aplicación y el inspector en http://127.0.0.1:3000
npm run bench     # volver a medir los números de este archivo
```

La suite es el contrato. Si cambias la forma de una regla, añade su prueba junto a las demás; si cambias un número de este archivo, vuelve a medirlo en el mismo pull request. Reglas de la casa: cero dependencias en ejecución, una función por pull request, y la comprobación de firma se queda sobre el cuerpo en bruto. Mira [CONTRIBUTING.md](CONTRIBUTING.md).

## Comunidad

- **Issues** es el sitio para reportar un fallo, preguntar o proponer una función. No hay Discord, ni sala de chat, ni lista de correo: este proyecto no reclama una comunidad que no tiene.
- **Seguridad:** si encuentras una forma de que la aplicación haga algo que no debería, abre un issue que describa el impacto sin un exploit funcional, y se acordará un canal privado.

## Licencia

MIT. Ver [LICENSE](LICENSE).
