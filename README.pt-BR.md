# WhatsApp Cloud API starter

[English](README.md) · [العربية](README.ar.md) · [中文](README.zh-CN.md) · [Español](README.es.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · **Português (BR)**

**Um bot de WhatsApp Cloud API que você vê funcionando em um minuto: webhook, verificação de assinatura, chamada de envio, um template e regras em um arquivo JSON.**

[![version](https://img.shields.io/badge/version-1.6.0-2ea44f)](https://github.com/Saferico/whatsapp-cloud-api-starter/releases/tag/v1.6.0)
![license](https://img.shields.io/badge/license-MIT-2ea44f)
![node](https://img.shields.io/badge/node-%E2%89%A520-339933)
![tests](https://img.shields.io/badge/tests-147%20passing-2ea44f)
![dependencies](https://img.shields.io/badge/runtime%20dependencies-0-2ea44f)
![rules](https://img.shields.io/badge/rules-17-2ea44f)

![O inspetor: três mensagens digitadas, cada uma chegando como webhook assinado, casando com uma regra, e a resposta aparecendo como o corpo que a chamada ao Graph recebeu](docs/hero.gif)

[▶ demo.mp4](docs/demo.mp4) · 23,0 s · 1280x800 · H.264 · sem áudio
[⚖ Comparação com as alternativas](docs/COMPARISON.md)

*Gravado com o app realmente rodando: `npm run mock` e mensagens digitadas no inspetor. Os dois painéis de terminal do vídeo são a saída real de `npm run mock` e `npm test`.*

## Por que isto existe

A documentação da Cloud API é completa, e ainda assim a primeira hora com ela costuma seguir o mesmo caminho: você precisa de uma URL HTTPS pública antes mesmo de ver o handshake do webhook, a verificação de assinatura é fácil de escrever de um jeito que nunca confere e ninguém percebe, e a diferença entre mensagem de texto e template só fica real quando a Meta recusa seu primeiro envio fora da janela de 24 horas.

Este starter coloca essas quatro coisas em um processo que você lê de ponta a ponta: o handshake, a verificação de assinatura sobre os bytes crus, uma chamada de envio e um template. Ele também roda sem nenhum app da Meta, contra um simulador local da Graph API, para você ver o ciclo inteiro antes de criar um app, um portfólio empresarial ou um número.

## Instalação

```bash
git clone https://github.com/Saferico/whatsapp-cloud-api-starter.git && cd whatsapp-cloud-api-starter && npm run mock
```

Abra <http://127.0.0.1:3000> e digite uma mensagem. Node 20 ou mais novo, sem passo de `npm install`, sem dependência para baixar: o servidor, a verificação de assinatura, o motor de regras e os testes usam só a biblioteca padrão do Node.

## Como é

| Captura | O que mostra |
| --- | --- |
| <img src="docs/screenshot-inspector.png" width="460" alt="O inspetor com a conversa e o registro de eventos ao lado"> | **O inspetor.** `npm run mock` e digite como o cliente. Cada mensagem chega como webhook assinado, a regra que casou aparece nomeada na linha, e a resposta no chat é o corpo que a chamada ao Graph recebeu de fato. A última linha é um webhook real sem assinatura, recusado pela verificação. |
| <img src="docs/screenshot-template.png" width="300" alt="O registro no envio do template, com seu payload JSON"> | **Um template, de ponta a ponta.** "order status" casa com a regra de template, e o payload que o app enviou é `order_update` em `en_US` com seus três parâmetros de corpo preenchidos pela mensagem e pela regra. |
| <img src="docs/screenshot-tests.png" width="460" alt="O fim da execução dos testes: 147 passando"> | **Os testes.** `npm test`: 147 testes sobre o handshake, a assinatura, o analisador, as regras, o cliente do Graph, o simulador e o caminho completo do webhook à resposta. Este é o fim de uma execução real. |
| <img src="docs/screenshot-send.png" width="420" alt="Um terminal com npm run send e o payload exato do Graph"> | **A chamada de envio.** `npm run send` no modo simulado imprime a requisição exata que o app enviaria à Meta e depois o id que a API respondeu. Nada é enviado a lugar nenhum. |

## O que tem dentro

| | O que | Detalhe |
| --- | --- | --- |
| 🔌 | **As duas metades do webhook** | `GET /webhook` responde ao handshake de verify-token com o challenge; `POST /webhook` verifica `X-Hub-Signature-256` como HMAC do corpo cru, comparado em tempo constante. |
| ✍️ | **Uma chamada de envio** | `POST /api/send` e `npm run send` para texto livre, com a janela de 24 horas explicada onde importa. |
| 📨 | **Um exemplo de template** | `order_update` com três parâmetros de corpo: como resposta de regra, por `POST /api/send-template` e por `npm run send-template`. |
| 🧠 | **Regras em um arquivo JSON** | `config/rules.json`: 17 regras, a primeira que casa vence, `contains_any`, `equals_any`, `starts_with`, `regex` e `always`, filtradas por tipo de mensagem, com marcadores como `{{first_name}}`. Um arquivo quebrado é recusado com o nome da regra e o motivo. |
| 🧪 | **Um simulador local da Graph API** | `src/mock-graph.js` responde a `POST /{version}/{phone-number-id}/messages` como a Meta, então todo o caminho de envio roda sem app da Meta, sem token e sem número de telefone. |
| 🖥️ | **Um inspetor** | Uma página de desenvolvimento que lê o registro de eventos do próprio app: webhook recebido, regra que casou, chamada ao Graph e seu payload. |
| 🔁 | **Seguro contra reenvio** | A Meta reenvia webhooks; um id de mensagem é respondido uma vez e lembrado por dez minutos (`WA_DEDUPE_TTL`). |
| 🖼️ | **Mídia nos dois sentidos** | Envie imagem, áudio, vídeo, documento ou figurinha por link https ou id enviado; `client.uploadMedia()` confere antes os tipos e tamanhos da Meta. A mídia recebida é lida, e `downloadMedia()` a baixa mandando o token só para os hosts da Meta, com limite de tamanho e conferindo o sha256 informado pela Meta. |
| 🔘 | **Botões, listas, links, localizações, reações** | Até 3 botões de resposta, uma lista de até 10 linhas, um botão de URL, uma localização, uma reação e uma resposta que cita a mensagem do cliente. Cada construtor em `src/messages.js` aplica os limites documentados da Meta, então um título de botão com 21 caracteres falha antes do envio. |
| 🧩 | **Seu código ao lado das regras** | `WA_HANDLER=examples/handler.mjs`: um `onMessage(message, ctx)` que roda antes das regras e devolve respostas, nada, ou deixa as regras responderem. O exemplo baixa a foto do cliente, reage e a cita. Se o seu código lançar um erro, ele é registrado e as regras respondem. |
| 🐳 | **Um Dockerfile sem passo de instalação** | `docker build -t wa-starter . && docker run --env-file .env -e HOST=0.0.0.0 -p 3000:3000 wa-starter`. A imagem é `node:22-alpine` e este repositório, com o usuário `node` e um health check em `/health`. |
| 📝 | **WhatsApp Flows, de ponta a ponta** | Envie um Flow (`kind: "flow"`), receba o formulário preenchido em `message.flow.response` e responda ao endpoint de dados criptografado da Meta em `POST /flows`: RSA-OAEP-SHA256 e AES-128-GCM com o IV invertido, assinatura conferida, `421` / `427` / `432` onde a Meta espera e health checks respondidos por você. `npm run flow-keys` cria o par de chaves de 2048 bits e envia a pública; `POST /mock/flow` faz o papel da Meta localmente. |
| 🛍️ | **Produtos, catálogos e pedidos** | Um produto, uma lista de até 30 produtos e a mensagem de catálogo. O carrinho que o cliente envia chega como `message.order` com os itens e um total por moeda, e a regra `order-received` incluída o confirma. |
| 👤 | **Cartões de contato e templates mais ricos** | Envie cartões de contato (com `wa_id`, email e aniversário conferidos) e leia os que os clientes enviam. Templates aceitam cabeçalho de imagem, vídeo ou PDF e valores para botões de resposta rápida, URL dinâmica e copiar código. |
| 🔒 | **Segredos fora dos logs** | O token de acesso é mascarado em todo lugar onde é impresso, nunca vai para o registro de eventos, e `ADMIN_TOKEN` pode trancar os dois endpoints de envio. |
| 🧾 | **Os erros da Meta, explicados** | Um envio que falha lança um `GraphError` que mantém o status HTTP, o `code`, o `error_subcode` e o `fbtrace_id` da Meta, e acrescenta o que o código significa e o que fazer: cerca de 50 códigos, em inglês e árabe (`explainError(code, { lang: 'ar' })`). A mesma explicação aparece na resposta da API e no registro de uma entrega que falhou. |
| ✅ | **Status de entrega de cada mensagem** | Os webhooks `sent`, `delivered`, `read` e `failed` da Meta são guardados pelo id da mensagem, sem nunca voltar atrás, e `GET /api/messages/:id` responde onde a mensagem está. No modo simulado os tiques chegam sozinhos, `POST /mock/status` simula uma falha e o inspetor mostra 🕓 ✓ ✓✓ e ✗ com o motivo. |
| 💾 | **Estado que sobrevive a um reinício** | `WA_STATE_FILE=data/state.json` guarda a memória de duplicados, as janelas de 24 horas, os descadastros, as sessões e o status de entrega em um arquivo JSON, escrito em um arquivo temporário e renomeado para que uma falha nunca deixe meio arquivo. Sem ele tudo fica em memória, como antes. |
| 🙅 | **STOP e START embutidos** | "stop", "unsubscribe", "إلغاء" e o resto de `WA_OPT_OUT_KEYWORDS` descadastram o número e respondem uma vez, antes que seu código ou as regras vejam a mensagem; um template para esse número é recusado com `409` até o cliente escrever "start". |
| 🗣️ | **Sessões para conversas em etapas** | `ctx.session` em `onMessage` é um objeto por cliente salvo após cada mensagem, que expira após `WA_SESSION_TTL` segundos (um dia por padrão); `ctx.endSession()` o apaga. |
| 🚦 | **Envios espaçados abaixo do limite da Meta** | `WA_MAX_SENDS_PER_SECOND` (20 no modo real) espaça as chamadas para que uma rajada não bata no limite da Meta, e a nova tentativa cobre também os códigos 2 e 131016, que a Meta documenta como temporários. |
| 📦 | **Uma biblioteca, com tipos** | `npm install github:Saferico/whatsapp-cloud-api-starter` e depois `import { createApp } from 'whatsapp-cloud-api-starter'`. `app.handle` monta o bot no Express ou em qualquer servidor `node:http`, `createFetchHandler(app)` responde uma rota Fetch API como um route handler do Next.js, e `index.d.ts` traz tipos TypeScript escritos à mão que a CI compila contra uso real. Exemplos em `examples/express.mjs` e `examples/nextjs-route.mjs`. |
| 🕘 | **Horário de atendimento nas regras** | Um bloco `business_hours` em `config/rules.json` (fuso horário, horas por dia, dias fechados) e `"hours": "closed"` ou `"open"` em qualquer regra. `{{opens_next}}` e `{{opens_next_ar}}` preenchem "today at 10:00" ou "السبت الساعة 10:00", então a regra incluída para fora do horário diz ao cliente quando a equipe volta. |
| 🙋 | **Passar a conversa para uma pessoa** | `"handoff": true` em uma regra, ou `ctx.handoff()` no seu código, passa a conversa para a equipe: o bot fica quieto, cada mensagem é guardada e `GET /api/conversations` lista quem está esperando e o que escreveu. A equipe responde com `POST /api/conversations/:number/reply` e devolve com `/resume`, ou o bot retoma depois de `WA_HANDOFF_TTL`. O inspetor tem os mesmos botões e o STOP continua valendo. |
| 📣 | **Disparos a partir de um CSV** | `npm run broadcast -- --csv list.csv --template order_update --param "{{name}}"`, ou `POST /api/broadcasts`: um template aprovado por linha, com os valores daquela linha. Números inválidos, repetidos, quem mandou STOP e linhas com coluna vazia ficam de fora e são contados; cada mensagem é montada antes da primeira sair; os envios são espaçados; `--dry-run` mostra a primeira mensagem sem enviar nada. `GET /api/broadcasts/:id` dá enviados, entregues, lidos e falhos com os motivos da Meta. |
| 🔗 | **Eventos encaminhados aos seus sistemas** | `WA_FORWARD_URL` recebe cada mensagem, status de entrega, repasse, descadastro e disparo concluído em JSON, assinado em `X-Starter-Signature` com `WA_FORWARD_SECRET`, depois das respostas, com tempo limite e uma nova tentativa, para que um CRM lento nunca atrase um cliente. |
| 📈 | **Métricas** | `GET /metrics` no formato Prometheus: mensagens recebidas, envios por tipo, erros por código da Meta, status de entrega, repasses abertos, descadastros, envios de disparo, resultados do encaminhamento e se a loja está aberta. Atrás do `ADMIN_TOKEN`, como o resto da API. |
| 📍 | **Pedir a localização** | `kind: "location_request"` mostra o botão "Enviar localização" do WhatsApp; a regra incluída `share-location` o usa para cotar a entrega e `location-received` responde ao pino. |
| 📞 | **Vários números, um app** | `WA_PHONE_NUMBER_IDS` adiciona os outros números da sua conta comercial. Cada cliente é respondido pelo número para o qual escreveu, a janela de 24 horas é contada por número como a Meta conta, `from` escolhe o número de um envio pela API ou de um disparo, e `"business_number"` restringe uma regra a uma linha, como vendas ou suporte. |
| 🏷️ | **Contatos e etiquetas** | Quem escreve vira um contato: nome, primeira e última mensagem, qual número, quantas mensagens. `"tag": "lead"` numa regra ou `ctx.tag()` no código o etiqueta, `GET /api/contacts?tag=lead` os lista (ou `&format=csv` para uma planilha, com células que parecem fórmulas neutralizadas), e um disparo pode ir para um público como todo `vip` que escreveu nos últimos 30 dias. |
| 📥 | **Uma caixa de entrada da equipe** | `/inbox` é uma página para quem assume as conversas repassadas: quem está esperando e quantas mensagens não lidas, a conversa, a caixa de resposta, etiquetas e "devolver ao bot". Ela não guarda dados; tudo vem da API com `ADMIN_TOKEN`, e o texto do cliente aparece só como texto, nunca como HTML. |
| 🔄 | **Regras novas sem reiniciar** | `POST /api/rules/reload` ou `kill -HUP` lê `config/rules.json` de novo, e no modo simulado basta salvar o arquivo. Um arquivo com erro é recusado com o motivo e as regras em uso continuam respondendo. |
| 🔐 | **HTTPS com um comando** | `DOMAIN=bot.example.com docker compose up -d` roda o app atrás do Caddy, que obtém e renova o certificado de que o webhook da Meta precisa, com o arquivo de estado num volume. A CI valida o arquivo compose e a configuração do Caddy. |
| ⚙️ | **Sem dependências** | `node:http`, `node:crypto`, `node:test`. O `package.json` tem `dependencies` e `devDependencies` vazios. |

## Números medidos

Cada número abaixo foi medido nesta árvore, na máquina indicada sob a tabela. `npm run bench` mede os três primeiros de novo.

| O que | Número | Como foi medido |
| --- | --- | --- |
| Suíte de testes | **147 testes, 2,57 s** | `npm test`, o tempo do próprio executor de testes do Node |
| Início a frio até o primeiro `200` | **216,2 ms** (mediana de 5) | `node src/server.js --mock` em um processo novo, consultando `/health` a cada 2 ms; as cinco execuções foram 216,2, 192,6, 290,4, 187,0 e 271,5 ms |
| Do webhook à resposta enviada | **2,6 ms** (mediana de 20) | um `POST /webhook` assinado em localhost, medido até a resposta voltar, com a resposta passando pelo simulador do Graph |
| Casamento de regras | **12,0 µs por mensagem** | `matchRule` sobre as 17 regras incluídas, 1.000 mensagens, uma passada |
| Regras | **17** | contadas em `config/rules.json` |
| Idiomas | **7** arquivos README, e regras que casam com texto em árabe e inglês | os arquivos deste repositório |
| Código | **4.672 linhas** em `src/` (JS e a página do inspetor), 2.457 de testes | `cat src/*.js src/*.html \| wc -l` e `cat test/*.js \| wc -l` |
| Dependências em execução | **0** | o `package.json` não tem `dependencies` nem `devDependencies`; não há passo de instalação |

Máquina: 4 vCPU Intel Xeon 2.30 GHz, 16 GB de RAM, Linux 6.18, Node 22.24.0. Os números de latência são de localhost contra o simulador: na internet, a ida e volta até a Meta os supera em duas ou três ordens de grandeza.

## Como funciona

O diagrama é gerado a partir da árvore de módulos por `docs/gen-architecture.mjs`: os nós são os arquivos deste repositório e as setas são os imports que existem de verdade entre eles. Um teste falha quando ele fica velho. O mesmo grafo, com o número de linhas por módulo, está em [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

Em palavras: a Meta faz POST em `/webhook`, `src/webhook.js` confere a assinatura sobre os bytes crus e analisa o payload, `src/app.js` pergunta a `src/rules.js` pela primeira regra que casa, e `src/whatsapp.js` envia a resposta para a Graph API, ou para `src/mock-graph.js` no modo simulado. `src/inspector.html` só lê o registro de eventos que `src/app.js` escreve.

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

Três regras sustentam o desenho:

1. **A assinatura é conferida nos bytes, não em um objeto já analisado.** `verifySignature` roda antes do `JSON.parse`, porque re-serializar o corpo muda o HMAC e a verificação nunca casaria em produção.
2. **O simulador é um transporte, não um desvio no código.** No modo simulado o app fala com um servidor HTTP local de verdade que responde como a Graph API, então o caminho de envio é o mesmo código nos dois modos.
3. **As regras são dados.** `config/rules.json` é validado na inicialização com um erro nomeado para cada falha, e uma regra só pode responder com texto ou template. Nada no arquivo é executado.

## Ir para produção

1. Crie um app da Meta com o produto WhatsApp e copie o **Phone number ID**, o **token temporário** e o **App secret** para o `.env` (veja `.env.example`), com `WA_MODE=live`.
2. Coloque o servidor atrás de uma URL HTTPS pública. A Meta só chama HTTPS, e chama exatamente o caminho que você digitar.
3. Na configuração de WhatsApp do app, defina a URL de callback como `https://seu-host/webhook` e o verify token igual a `WA_VERIFY_TOKEN`. A Meta chama `GET /webhook` na hora e o app responde com o challenge.
4. Assine o campo `messages` e mande uma mensagem para o número de teste. A resposta volta pela Graph API.

Fora da janela de atendimento de 24 horas a Meta recusa texto livre. É para isso que existe a regra de template: um template precisa ser aprovado no WhatsApp Manager primeiro, e o `order_update` aqui é um exemplo da forma, não um template que exista na sua conta.

## O que isto não é

- **Não é uma plataforma de bots.** Um processo para os números de uma conta comercial, um arquivo de regras. Sem roteamento multi-inquilino e sem banco de dados; a caixa da equipe e o inspetor são as únicas páginas.
- **Não é um gerenciador de templates.** Envia templates; não cria nem submete para aprovação.
- **Não é um armazenamento de mídia.** A mídia é baixada quando você pede e entregue ao seu código; nada é guardado ou transcrito por você.
- **Não é um banco de dados.** `WA_STATE_FILE` é um arquivo JSON para um processo, e o registro de eventos fica em memória. Várias instâncias atrás de um balanceador precisam de um armazenamento compartilhado que você adiciona.
- **Não é uma ferramenta de conformidade.** Registros de opt-in, a janela de 24 horas e as regras comerciais da Meta são sua responsabilidade; o app explica onde se aplicam mas não pode impô-las por você.
- **Não é toda a Graph API.** Cobre texto, templates com cabeçalho de mídia e valores de botões, mídia, botões de resposta, listas, botões de URL, WhatsApp Flows, mensagens de produto e de catálogo, pedidos, cartões de contato, localizações, reações, confirmações de leitura e o indicador de digitação. Chamadas, pagamentos, grupos e os endpoints de gestão (criar templates, registrar números) não estão implementados.

## Roteiro

Um item marcado está nesta versão, com seus testes; um sem marca não é dado como feito.

- [x] Mídia: baixar uma imagem ou mensagem de voz recebida e enviar uma de volta (1.2)
- [x] Respostas interativas: botões e listas, recebendo e enviando (1.2)
- [x] Um segundo formato de template com parâmetro de cabeçalho e botão de URL (1.3)
- [x] Estado que sobrevive a um reinício: duplicados, janelas de 24 horas, descadastros, sessões e status de entrega em um arquivo JSON (1.4)
- [x] Uso como biblioteca, com tipos TypeScript e adaptadores para Express e rotas Fetch API (1.4)
- [x] Horário de atendimento, passar a conversa para uma pessoa, disparos por CSV, encaminhamento de eventos e métricas (1.5)
- [ ] Um armazenamento SQLite ou Redis para várias instâncias do app
- [x] Um caminho `docker compose up` que termina TLS na frente do app (1.6)
- [x] Vários números num app, contatos e etiquetas, uma caixa de entrada da equipe e recarregar regras sem reiniciar (1.6)
- [x] Regras que leem de um pequeno menu de respostas em vez de só casar texto (1.2)

Um guia mais longo, com exemplo trabalhado, perguntas frequentes e solução de problemas, está em [docs/GUIDE.md](docs/GUIDE.md).

## Contribuindo

```bash
npm test          # 147 testes, dois a três segundos
npm run mock      # o app e o inspetor em http://127.0.0.1:3000
npm run bench     # medir de novo os números deste arquivo
```

A suíte é o contrato. Se mudar a forma de uma regra, adicione o teste dela ao lado dos outros; se mudar um número deste arquivo, meça de novo no mesmo pull request. Regras da casa: zero dependências em execução, uma funcionalidade por pull request, e a verificação de assinatura fica sobre o corpo cru. Veja [CONTRIBUTING.md](CONTRIBUTING.md).

## Comunidade

- **Issues** é o lugar para relatar um bug, perguntar ou propor uma funcionalidade. Não há Discord, sala de chat nem lista de e-mail: este projeto não reivindica uma comunidade que não tem.
- **Segurança:** se encontrar um jeito de fazer o app fazer o que não deveria, abra uma issue descrevendo o impacto sem um exploit funcional, e um canal privado será combinado.

## Licença

MIT. Veja [LICENSE](LICENSE).
