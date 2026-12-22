# Architecture

Generated from the module tree by `node docs/gen-architecture.mjs`. The nodes below are the files in this repository and the arrows are the imports that exist between them; nothing here is drawn by hand. A test fails when this file and the code disagree.

```mermaid
flowchart TD
  subgraph src["src"]
    src_app_js["app.js"]
    src_config_js["config.js"]
    src_env_js["env.js"]
    src_flows_js["flows.js"]
    src_inspector_html["inspector.html"]
    src_inspector_js["inspector.js"]
    src_messages_js["messages.js"]
    src_mock_graph_js["mock-graph.js"]
    src_rules_js["rules.js"]
    src_server_js["server.js"]
    src_webhook_js["webhook.js"]
    src_whatsapp_js["whatsapp.js"]
  end
  subgraph scripts["scripts"]
    scripts_bench_mjs["bench.mjs"]
    scripts_flow_keys_mjs["flow-keys.mjs"]
    scripts_send_template_mjs["send-template.mjs"]
    scripts_send_mjs["send.mjs"]
  end
  src_app_js --> src_flows_js
  src_app_js --> src_inspector_js
  src_app_js --> src_messages_js
  src_app_js --> src_mock_graph_js
  src_app_js --> src_rules_js
  src_app_js --> src_webhook_js
  src_app_js --> src_whatsapp_js
  src_config_js --> src_env_js
  src_config_js --> src_whatsapp_js
  src_rules_js --> src_messages_js
  src_server_js --> src_app_js
  src_server_js --> src_config_js
  src_server_js --> src_env_js
  src_whatsapp_js --> src_messages_js
  scripts_bench_mjs --> src_app_js
  scripts_bench_mjs --> src_config_js
  scripts_bench_mjs --> src_rules_js
  scripts_bench_mjs --> src_webhook_js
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
| `src/app.js` | 667 | `src/flows.js`<br>`src/inspector.js`<br>`src/messages.js`<br>`src/mock-graph.js`<br>`src/rules.js`<br>`src/webhook.js`<br>`src/whatsapp.js` |
| `src/config.js` | 125 | `src/env.js`<br>`src/whatsapp.js` |
| `src/env.js` | 35 | — |
| `src/flows.js` | 158 | — |
| `src/inspector.html` | 314 | — |
| `src/inspector.js` | 32 | — |
| `src/messages.js` | 562 | — |
| `src/mock-graph.js` | 255 | — |
| `src/rules.js` | 273 | `src/messages.js` |
| `src/server.js` | 59 | `src/app.js`<br>`src/config.js`<br>`src/env.js` |
| `src/webhook.js` | 195 | — |
| `src/whatsapp.js` | 312 | `src/messages.js` |
| `scripts/bench.mjs` | 110 | `src/app.js`<br>`src/config.js`<br>`src/rules.js`<br>`src/webhook.js` |
| `scripts/flow-keys.mjs` | 66 | `src/config.js`<br>`src/env.js`<br>`src/flows.js`<br>`src/mock-graph.js`<br>`src/whatsapp.js` |
| `scripts/send-template.mjs` | 60 | `src/config.js`<br>`src/env.js`<br>`src/mock-graph.js`<br>`src/whatsapp.js` |
| `scripts/send.mjs` | 56 | `src/config.js`<br>`src/env.js`<br>`src/mock-graph.js`<br>`src/whatsapp.js` |

3279 lines across 16 modules, 31 imports between them, and no dependency outside Node's standard library.
