# Architecture

Generated from the module tree by `node docs/gen-architecture.mjs`. The nodes below are the files in this repository and the arrows are the imports that exist between them; nothing here is drawn by hand. A test fails when this file and the code disagree.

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

## Modules

| File | Lines | Imports from this repository |
| --- | ---: | --- |
| `src/adapters.js` | 70 | — |
| `src/app.js` | 1297 | `src/adapters.js`<br>`src/broadcast.js`<br>`src/errors.js`<br>`src/flows.js`<br>`src/forward.js`<br>`src/hours.js`<br>`src/inspector.js`<br>`src/messages.js`<br>`src/mock-graph.js`<br>`src/rules.js`<br>`src/store.js`<br>`src/webhook.js`<br>`src/whatsapp.js` |
| `src/broadcast.js` | 132 | — |
| `src/config.js` | 172 | `src/env.js`<br>`src/whatsapp.js` |
| `src/env.js` | 35 | — |
| `src/errors.js` | 68 | — |
| `src/flows.js` | 158 | — |
| `src/forward.js` | 62 | — |
| `src/hours.js` | 135 | — |
| `src/inbox.html` | 162 | — |
| `src/index.js` | 41 | `src/adapters.js`<br>`src/app.js`<br>`src/broadcast.js`<br>`src/config.js`<br>`src/env.js`<br>`src/errors.js`<br>`src/flows.js`<br>`src/forward.js`<br>`src/hours.js`<br>`src/messages.js`<br>`src/mock-graph.js`<br>`src/rules.js`<br>`src/store.js`<br>`src/webhook.js`<br>`src/whatsapp.js` |
| `src/inspector.html` | 387 | — |
| `src/inspector.js` | 32 | — |
| `src/messages.js` | 575 | — |
| `src/mock-graph.js` | 255 | — |
| `src/rules.js` | 313 | `src/hours.js`<br>`src/messages.js` |
| `src/server.js` | 72 | `src/app.js`<br>`src/config.js`<br>`src/env.js`<br>`src/hours.js` |
| `src/store.js` | 179 | — |
| `src/webhook.js` | 195 | — |
| `src/whatsapp.js` | 332 | `src/errors.js`<br>`src/messages.js` |
| `scripts/bench.mjs` | 110 | `src/app.js`<br>`src/config.js`<br>`src/rules.js`<br>`src/webhook.js` |
| `scripts/broadcast.mjs` | 78 | `src/env.js` |
| `scripts/flow-keys.mjs` | 66 | `src/config.js`<br>`src/env.js`<br>`src/flows.js`<br>`src/mock-graph.js`<br>`src/whatsapp.js` |
| `scripts/send-template.mjs` | 60 | `src/config.js`<br>`src/env.js`<br>`src/mock-graph.js`<br>`src/whatsapp.js` |
| `scripts/send.mjs` | 56 | `src/config.js`<br>`src/env.js`<br>`src/mock-graph.js`<br>`src/whatsapp.js` |

5042 lines across 25 modules, 56 imports between them, and no dependency outside Node's standard library.
