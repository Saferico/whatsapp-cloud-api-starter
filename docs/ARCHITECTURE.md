# Architecture

Generated from the module tree by `node docs/gen-architecture.mjs`. The nodes below are the files in this repository and the arrows are the imports that exist between them; nothing here is drawn by hand. A test fails when this file and the code disagree.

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

## Modules

| File | Lines | Imports from this repository |
| --- | ---: | --- |
| `src/app.js` | 457 | `src/inspector.js`<br>`src/mock-graph.js`<br>`src/rules.js`<br>`src/webhook.js`<br>`src/whatsapp.js` |
| `src/config.js` | 99 | `src/env.js`<br>`src/whatsapp.js` |
| `src/env.js` | 35 | — |
| `src/inspector.html` | 256 | — |
| `src/inspector.js` | 32 | — |
| `src/mock-graph.js` | 112 | — |
| `src/rules.js` | 208 | — |
| `src/server.js` | 41 | `src/app.js`<br>`src/config.js`<br>`src/env.js` |
| `src/webhook.js` | 114 | — |
| `src/whatsapp.js` | 176 | — |
| `scripts/bench.mjs` | 110 | `src/app.js`<br>`src/config.js`<br>`src/rules.js`<br>`src/webhook.js` |
| `scripts/send-template.mjs` | 60 | `src/config.js`<br>`src/env.js`<br>`src/mock-graph.js`<br>`src/whatsapp.js` |
| `scripts/send.mjs` | 56 | `src/config.js`<br>`src/env.js`<br>`src/mock-graph.js`<br>`src/whatsapp.js` |

1756 lines across 13 modules, 22 imports between them, and no dependency outside Node's standard library.
