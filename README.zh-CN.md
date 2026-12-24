# WhatsApp Cloud API starter

[English](README.md) · [العربية](README.ar.md) · **中文** · [Español](README.es.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Português (BR)](README.pt-BR.md)

**一分钟就能看到它跑起来的 WhatsApp Cloud API 机器人：webhook、签名校验、发送调用、一个模板，以及写在 JSON 文件里的规则。**

[![version](https://img.shields.io/badge/version-1.6.0-2ea44f)](https://github.com/Saferico/whatsapp-cloud-api-starter/releases/tag/v1.6.0)
![license](https://img.shields.io/badge/license-MIT-2ea44f)
![node](https://img.shields.io/badge/node-%E2%89%A520-339933)
![tests](https://img.shields.io/badge/tests-147%20passing-2ea44f)
![dependencies](https://img.shields.io/badge/runtime%20dependencies-0-2ea44f)
![rules](https://img.shields.io/badge/rules-17-2ea44f)

![检查面板：输入三条消息，每条都以签名 webhook 的形式到达、命中一条规则，回复就是 Graph 调用实际收到的请求体](docs/hero.gif)

[▶ demo.mp4](docs/demo.mp4) · 23.0 秒 · 1280x800 · H.264 · 无声音
[⚖ 与其他方案的比较](docs/COMPARISON.md)

*从真正运行的应用录制：`npm run mock`，然后在检查面板里输入消息。视频中的两块终端画面是 `npm run mock` 与 `npm test` 的真实输出。*

## 为什么有这个项目

Cloud API 的文档是完整的，但大多数人用它度过的第一个小时都差不多：你得先有一个公网 HTTPS 地址才能看到 webhook 握手；签名校验很容易写成永远对不上的样子；而"文本消息"和"模板"的区别，只有在你第一次在 24 小时窗口之外发送被 Meta 拒绝时才变得具体。

这个 starter 把这四件事放进一个可以从头读到尾的进程里：握手、对原始字节的签名校验、一次发送调用、一个模板。它还能完全不需要 Meta 应用运行——对着本地模拟的 Graph API 跑，让你在创建应用、商业账户或号码之前就看到完整回路。

## 安装

```bash
git clone https://github.com/Saferico/whatsapp-cloud-api-starter.git && cd whatsapp-cloud-api-starter && npm run mock
```

打开 <http://127.0.0.1:3000> 并输入一条消息。需要 Node 20 或更新版本，没有 `npm install` 步骤，也没有依赖要下载：服务器、签名校验、规则引擎和测试都只用 Node 标准库。

## 它看起来是什么样

| 截图 | 展示了什么 |
| --- | --- |
| <img src="docs/screenshot-inspector.png" width="460" alt="检查面板，左侧会话、右侧事件日志"> | **检查面板。** 运行 `npm run mock`，然后以客户身份输入。每条消息都以签名 webhook 到达，命中的规则写在那一行上，聊天里显示的回复就是 Graph 调用实际收到的请求体。最后一行是一个真实的未签名 webhook，被签名校验拒绝。 |
| <img src="docs/screenshot-template.png" width="300" alt="模板发送时的事件日志与 JSON 请求体"> | **一个模板，从头到尾。** "order status" 命中模板规则，应用发出的请求体是 `order_update`、语言 `en_US`，三个正文参数由消息和规则填入。 |
| <img src="docs/screenshot-tests.png" width="460" alt="测试运行结尾：147 个通过"> | **测试。** `npm test`：147 个测试，覆盖握手、签名、解析器、规则、Graph 客户端、本地模拟，以及从 webhook 到回复的完整路径。这是真实运行的结尾。 |
| <img src="docs/screenshot-send.png" width="420" alt="终端里 npm run send 与精确的 Graph 请求体"> | **发送调用。** 模拟模式下 `npm run send` 打印应用将要发给 Meta 的精确请求，然后打印 API 返回的 id。没有发往任何地方。 |

## 里面有什么

| | 内容 | 细节 |
| --- | --- | --- |
| 🔌 | **webhook 的两半** | `GET /webhook` 用 challenge 回应 Meta 的 verify-token 握手；`POST /webhook` 以原始请求体的 HMAC 校验 `X-Hub-Signature-256`，常量时间比较。 |
| ✍️ | **一次发送调用** | `POST /api/send` 与 `npm run send` 发送自由文本，并在相关处说明 24 小时窗口。 |
| 📨 | **一个模板示例** | `order_update` 带三个正文参数：作为规则回复、通过 `POST /api/send-template`、以及 `npm run send-template`。 |
| 🧠 | **JSON 文件里的规则** | `config/rules.json`：17 条规则，先匹配者胜，支持 `contains_any`、`equals_any`、`starts_with`、`regex`、`always`，按消息类型过滤，支持 `{{first_name}}` 这类占位符。写错的文件会被拒绝，并给出规则名与原因。 |
| 🧪 | **本地模拟的 Graph API** | `src/mock-graph.js` 像 Meta 一样回应 `POST /{version}/{phone-number-id}/messages`，所以整条发送路径不需要 Meta 应用、令牌或电话号码。 |
| 🖥️ | **检查面板** | 一个开发页面，读取应用自己的事件日志：进来的 webhook、命中的规则、发出的 Graph 调用，以及请求体。 |
| 🔁 | **对重试安全** | Meta 会重发 webhook；同一个消息 id 只回答一次，并记住十分钟（`WA_DEDUPE_TTL`）。 |
| 🖼️ | **双向媒体** | 通过 https 链接或上传后的 id 发送图片、音频、视频、文档或贴纸；`client.uploadMedia()` 先检查 Meta 的类型和大小限制。收到的媒体会被解析，`downloadMedia()` 下载时只把令牌发给 Meta 自己的主机，限制大小，并核对 Meta 报告的 sha256。 |
| 🔘 | **按钮、列表、链接、位置、表情回应** | 最多 3 个回复按钮、最多 10 行的列表、URL 按钮、位置、表情回应，以及引用客户消息的回复。`src/messages.js` 里的每个构建函数都执行 Meta 文档中的限制，所以 21 个字符的按钮标题在发送前就会失败。 |
| 🧩 | **规则旁边的你自己的代码** | `WA_HANDLER=examples/handler.mjs`：一个在规则之前运行的 `onMessage(message, ctx)`，返回回复、什么都不发，或交给规则回答。示例会下载客户的照片、回应并引用它。代码抛错时会记录下来，并由规则回答。 |
| 🐳 | **无需安装步骤的 Dockerfile** | `docker build -t wa-starter . && docker run --env-file .env -e HOST=0.0.0.0 -p 3000:3000 wa-starter`。镜像只有 `node:22-alpine` 和本仓库，以 `node` 用户运行，并在 `/health` 上做健康检查。 |
| 📝 | **完整的 WhatsApp Flows** | 发送 Flow（`kind: "flow"`），在 `message.flow.response` 收到填好的表单，并在 `POST /flows` 回应 Meta 加密的数据端点：RSA-OAEP-SHA256 与 AES-128-GCM（IV 取反），校验签名，在 Meta 期望处返回 `421` / `427` / `432`，健康检查自动回应。`npm run flow-keys` 生成 2048 位密钥对并上传公钥；`POST /mock/flow` 在本地扮演 Meta。 |
| 🛍️ | **商品、目录与订单** | 单个商品、最多 30 件的商品列表，以及目录消息。客户发来的购物车以 `message.order` 到达，带商品和按币种的合计，内置的 `order-received` 规则会确认它。 |
| 👤 | **联系人卡片与更丰富的模板** | 发送联系人卡片（校验 `wa_id`、邮箱和生日），并读取客户发来的卡片。模板支持图片、视频或 PDF header，以及快速回复、动态 URL 和复制代码按钮的参数。 |
| 🔒 | **密钥不进日志** | 访问令牌在每一处打印时都被掩码，不写入事件日志；设置 `ADMIN_TOKEN` 后两个发送端点需要令牌。 |
| 🧾 | **Meta 报错，附带解释** | 发送失败抛出 `GraphError`，保留 HTTP 状态、Meta 的 `code`、`error_subcode` 与 `fbtrace_id`，并加上该代码的含义和处理办法：约 50 个代码，英文与阿拉伯文（`explainError(code, { lang: 'ar' })`）。同样的解释也出现在 API 的回答和投递失败的日志行里。 |
| ✅ | **每条消息的投递状态** | Meta 的 `sent`、`delivered`、`read` 与 `failed` webhook 按消息 id 保存，状态只进不退，`GET /api/messages/:id` 回答消息走到了哪一步。模拟模式下勾号自动到达，`POST /mock/status` 可模拟失败，检查页显示 🕓 ✓ ✓✓ 与 ✗ 及原因。 |
| 💾 | **重启后仍在的状态** | `WA_STATE_FILE=data/state.json` 把去重记忆、24 小时窗口、退订、会话与投递状态存进一个 JSON 文件，先写临时文件再改名，崩溃不会留下半个文件。不设置时一切照旧留在内存。 |
| 🙅 | **内置 STOP 与 START** | "stop"、"unsubscribe"、"إلغاء" 以及 `WA_OPT_OUT_KEYWORDS` 里的其他词会把号码标为退订并回复一次，发生在你的代码和规则看到消息之前；向该号码发模板会以 `409` 拒绝，直到客户写 "start"。 |
| 🗣️ | **多步对话的会话** | `onMessage` 里的 `ctx.session` 是每个客户一个的对象，每条消息后保存，`WA_SESSION_TTL` 秒后过期（默认一天）；`ctx.endSession()` 清除它。 |
| 🚦 | **按 Meta 限额控制发送节奏** | `WA_MAX_SENDS_PER_SECOND`（真实模式下为 20）拉开调用间隔，避免一阵突发撞上 Meta 的吞吐上限；重试也覆盖 Meta 文档里标为临时的代码 2 与 131016。 |
| 📦 | **可作为库使用，带类型** | `npm install github:Saferico/whatsapp-cloud-api-starter`，然后 `import { createApp } from 'whatsapp-cloud-api-starter'`。`app.handle` 把机器人挂进 Express 或任何 `node:http` 服务器，`createFetchHandler(app)` 回答 Fetch API 路由（例如 Next.js 的 route handler），`index.d.ts` 是手写的 TypeScript 类型，CI 会针对真实用法编译它。示例见 `examples/express.mjs` 与 `examples/nextjs-route.mjs`。 |
| 🕘 | **规则里的营业时间** | 在 `config/rules.json` 里写一个 `business_hours`（时区、每天的时段、休息日），任何规则都可加 `"hours": "closed"` 或 `"open"`。`{{opens_next}}` 与 `{{opens_next_ar}}` 会填入 "today at 10:00" 或 "السبت الساعة 10:00"，自带的非营业时间规则会告诉客户团队何时回来。 |
| 🙋 | **把对话交给真人** | 规则上写 `"handoff": true`，或在代码里调用 `ctx.handoff()`，就把对话交给团队：机器人不再回复，每条消息都保留，`GET /api/conversations` 列出谁在等以及写了什么。团队用 `POST /api/conversations/:number/reply` 回复，用 `/resume` 交还，或在 `WA_HANDOFF_TTL` 之后由机器人收回。检查页有同样的按钮，STOP 始终有效。 |
| 📣 | **从 CSV 群发** | `npm run broadcast -- --csv list.csv --template order_update --param "{{name}}"`，或 `POST /api/broadcasts`：每行一条已批准的模板，带该行的值。无效号码、重复、发过 STOP 的人和有空列的行会被排除并计数；第一条发出前每条都先构建；发送有节奏；`--dry-run` 只显示第一条、不发送。`GET /api/broadcasts/:id` 给出已发、已送达、已读和失败数，附 Meta 的原因。 |
| 🔗 | **把事件转发给你的系统** | `WA_FORWARD_URL` 以 JSON 接收每条消息、投递状态、转人工、退订和完成的群发，用 `WA_FORWARD_SECRET` 签名在 `X-Starter-Signature` 里，排在回复之后，带超时和一次重试，慢的 CRM 不会耽误客户。 |
| 📈 | **指标** | `GET /metrics`，Prometheus 格式：收到的消息、按类型的发送、按 Meta 代码的发送错误、投递状态、进行中的转人工、退订、群发数量、转发结果以及店铺是否营业。与其他 API 一样在 `ADMIN_TOKEN` 之后。 |
| 📍 | **请求客户位置** | `kind: "location_request"` 显示 WhatsApp 自带的“发送位置”按钮；自带的 `share-location` 规则用它报运费，`location-received` 回复收到的位置。 |
| 📞 | **一个应用，多个号码** | `WA_PHONE_NUMBER_IDS` 加上你商业账户里的其他号码。客户写给哪个号码，就由哪个号码回复；24 小时窗口按号码计算，和 Meta 一致；`from` 为 API 发送或群发选择号码；`"business_number"` 把一条规则限定在一条线上，比如销售或客服。 |
| 🏷️ | **联系人与标签** | 每个来信的人都成为联系人：名字、第一条和最后一条消息、哪个号码、消息数。规则上的 `"tag": "lead"` 或代码里的 `ctx.tag()` 给他打标签，`GET /api/contacts?tag=lead` 列出他们（或 `&format=csv` 导出表格，像公式的单元格会被转成文本），群发可以发给一个受众，比如最近 30 天来过信的所有 `vip`。 |
| 📥 | **团队收件箱** | `/inbox` 是给接手转人工对话的人用的页面：谁在等、几条未读、对话内容、回复框、标签和“交还给机器人”。页面本身不含数据，一切都通过带 `ADMIN_TOKEN` 的 API 获取，客户的文字只作为文本显示，绝不作为 HTML。 |
| 🔄 | **不重启就换规则** | `POST /api/rules/reload` 或 `kill -HUP` 会重新读取 `config/rules.json`，模拟模式下保存文件就够了。有错误的文件会被拒绝并给出原因，正在用的规则继续回复。 |
| 🔐 | **一条命令上 HTTPS** | `DOMAIN=bot.example.com docker compose up -d` 让应用跑在 Caddy 后面，Caddy 自动申请并续期 Meta webhook 需要的证书，状态文件放在 volume 上。CI 会校验 compose 文件和 Caddy 配置。 |
| ⚙️ | **零依赖** | `node:http`、`node:crypto`、`node:test`。`package.json` 的 `dependencies` 与 `devDependencies` 都是空的。 |

## 实测数字

下面每个数字都在本仓库代码上、表格下方注明的机器上测得。`npm run bench` 会重新测前三个。

| 项目 | 数字 | 测量方法 |
| --- | --- | --- |
| 测试套件 | **147 个测试，2.57 秒** | `npm test`，Node 测试运行器自己的计时 |
| 冷启动到第一个 `200` | **216.2 毫秒**（5 次中位数） | 新进程中运行 `node src/server.js --mock`，每 2 毫秒请求 `/health`；五次为 216.2、192.6、290.4、187.0、271.5 |
| 从收到 webhook 到发出回复 | **2.6 毫秒**（20 次中位数） | 在 localhost 上发一个签名的 `POST /webhook`，计时到响应返回，回复经本地模拟 Graph 发出 |
| 规则匹配 | **每条约 12.0 微秒** | 对 17 条规则运行 `matchRule`，1000 条消息，一遍 |
| 规则数 | **17** | 由 `config/rules.json` 数出 |
| 语言 | **7 份 README**，规则可匹配阿拉伯文与英文文本 | 本仓库中的文件 |
| 代码量 | **4672 行** `src/`（JS 与检查页面），2457 行测试 | `cat src/*.js src/*.html \| wc -l` 与 `cat test/*.js \| wc -l` |
| 运行时依赖 | **0** | `package.json` 无 `dependencies` 也无 `devDependencies`；没有安装步骤 |

机器：4 核 Intel Xeon 2.30 GHz，16 GB 内存，Linux 6.18，Node 22.24.0。延迟是对本地模拟测的 localhost 数字：走公网时，到 Meta 的往返会把它压过两三个数量级。

## 它怎么工作

下图由 `docs/gen-architecture.mjs` 从模块树生成：节点是本仓库中的文件，箭头是它们之间真实存在的 import。文件过期时测试会失败。同一张图连同每个模块的行数在 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。

用文字说：Meta 把消息 POST 到 `/webhook`，`src/webhook.js` 在原始字节上校验签名并解析请求体，`src/app.js` 向 `src/rules.js` 询问第一条匹配的规则，`src/whatsapp.js` 把回复发到 Graph API；模拟模式下则发到 `src/mock-graph.js`。`src/inspector.html` 只读取 `src/app.js` 写出的事件日志。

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

三条规则支撑整个设计：

1. **签名校验针对字节，而不是解析后的对象。** `verifySignature` 在 `JSON.parse` 之前运行，因为重新序列化请求体会改变 HMAC，在生产环境里将永远对不上。
2. **本地模拟是一种传输，不是代码里的分支。** 模拟模式下应用对一个真实的本地 HTTP 服务器发请求，它像 Graph API 一样回应，所以两种模式下的发送路径是同一份代码。
3. **规则是数据。** `config/rules.json` 在启动时校验，每个错误都有具名提示；一条规则只能用文本或模板回复。文件里没有任何可执行的东西。

## 上线

1. 创建一个带 WhatsApp 产品的 Meta 应用，把 **Phone number ID**、**临时访问令牌** 与 **App secret** 填进 `.env`（见 `.env.example`），并设 `WA_MODE=live`。
2. 把服务器放在公网 HTTPS 地址后面。Meta 只调用 HTTPS，并且调用你写的确切路径。
3. 在应用的 WhatsApp 配置里，回调地址填 `https://your-host/webhook`，verify token 与 `WA_VERIFY_TOKEN` 完全一致。Meta 会立即调用 `GET /webhook`，应用用 challenge 回应。
4. 订阅 `messages` 字段，然后给测试号码发一条消息。回复会通过 Graph API 回来。

在 24 小时客服窗口之外，Meta 会拒绝自由文本。模板规则就是为此存在：模板必须先 WhatsApp Manager 里审核通过，这里的 `order_update` 只是形状示例，不是你账户上存在的模板。

## 这个项目不是什么

- **不是机器人平台。** 一个进程服务一个商业账户的号码，一个规则文件。没有多租户路由，没有数据库；团队收件箱和检查页是仅有的页面。
- **不是模板管理器。** 它发送模板，不创建也不提交审核。
- **不是媒体存储。** 媒体按需下载并交给你的代码；不会替你保存或转写任何内容。
- **不是数据库。** `WA_STATE_FILE` 是一个进程用的一个 JSON 文件，事件日志仍在内存里。负载均衡后面的多个实例需要你自己加一个共享存储。
- **不是合规工具。** 用户同意记录、24 小时窗口与 Meta 的商业规则是你的责任；应用会说明它们在哪里适用，但无法替你执行。
- **不是完整的 Graph API。** 覆盖文本、带媒体 header 和按钮参数的模板、媒体、回复按钮、列表、URL 按钮、WhatsApp Flows、商品与目录消息、订单、联系人卡片、位置、表情回应、已读回执和输入中提示。通话、支付、群组以及账号管理接口（创建模板、注册号码）尚未实现。

## 路线图

打勾的条目已在本版本中，并有测试；未打勾的不算完成。

- [x] 媒体：下载收到的图片或语音，并上传回发一条 (1.2)
- [x] 交互回复：按钮与列表，收与发 (1.2)
- [x] 第二种模板形状：带 header 参数与 URL 按钮 (1.3)
- [x] 重启后仍在的状态：去重、24 小时窗口、退订、会话与投递状态存在一个 JSON 文件里（1.4）
- [x] 作为库使用，带 TypeScript 类型以及 Express 与 Fetch API 路由的适配器（1.4）
- [x] 营业时间、转人工、CSV 群发、事件转发与指标（1.5）
- [ ] 供多个实例使用的 SQLite 或 Redis 存储
- [x] 一条 `docker compose up` 路径，在应用前面终止 TLS（1.6）
- [x] 一个应用多个号码、联系人与标签、团队收件箱、不重启重新加载规则（1.6）
- [x] 规则可以从一个小回复菜单读取，而不只是匹配文本 (1.2)

更长的指南——快速上手、完整示例、常见问题与排错——在 [docs/GUIDE.md](docs/GUIDE.md)。

## 参与

```bash
npm test          # 147 个测试，两到三秒
npm run mock      # 应用与检查面板在 http://127.0.0.1:3000
npm run bench     # 重新测本文件里的数字
```

测试套件就是约定。改规则形状就在旁边加测试；改本文件里的数字就在同一个 PR 里重测。项目规则：运行时零依赖、一个 PR 一个特性、签名校验必须针对原始请求体。见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 社区

- **Issues** 是报告问题、提问和提需求的地方。没有 Discord、没有聊天室、没有邮件列表：这个项目不声称拥有它没有的社区。
- **安全：** 如果你找到让应用做不该做的事的方法，请开一个 issue 描述影响但不要附可用漏洞，我们会安排私下渠道。

## 许可证

MIT。见 [LICENSE](LICENSE)。
