# WhatsApp Cloud API starter

[English](README.md) · [العربية](README.ar.md) · [中文](README.zh-CN.md) · [Español](README.es.md) · [日本語](README.ja.md) · **한국어** · [Português (BR)](README.pt-BR.md)

**1분 안에 동작하는 모습을 볼 수 있는 WhatsApp Cloud API 봇: webhook, 서명 검증, 전송 호출, 템플릿 하나, 그리고 JSON 파일에 적은 규칙.**

[![version](https://img.shields.io/badge/version-1.6.0-2ea44f)](https://github.com/Saferico/whatsapp-cloud-api-starter/releases/tag/v1.6.0)
![license](https://img.shields.io/badge/license-MIT-2ea44f)
![node](https://img.shields.io/badge/node-%E2%89%A520-339933)
![tests](https://img.shields.io/badge/tests-147%20passing-2ea44f)
![dependencies](https://img.shields.io/badge/runtime%20dependencies-0-2ea44f)
![rules](https://img.shields.io/badge/rules-17-2ea44f)

![인스펙터: 메시지 세 개를 입력하면 각각 서명된 webhook으로 도착하고, 규칙과 일치하며, 답장이 Graph 호출이 실제로 받은 본문으로 나타난다](docs/hero.gif)

[▶ demo.mp4](docs/demo.mp4) · 23.0초 · 1280x800 · H.264 · 무음
[⚖ 다른 선택지와 비교](docs/COMPARISON.md)

*실제로 동작하는 앱에서 녹화했습니다: `npm run mock`, 그리고 인스펙터에서 입력한 메시지. 영상 속 두 터미널 화면은 `npm run mock`과 `npm test`의 실제 출력입니다.*

## 왜 만들었나

Cloud API 문서는 완전합니다. 그런데도 대부분의 사람이 보내는 첫 한 시간은 비슷합니다. webhook 핸드셰이크를 보려면 먼저 공개 HTTPS URL이 필요하고, 서명 검증은 아무리 해도 절대 일치하지 않는 방식으로 쓰기 쉬우며 그 사실을 알아채기 어렵습니다. 텍스트 메시지와 템플릿의 차이는 24시간 창 밖에서 보낸 첫 메시지를 Meta가 거절할 때에야 현실이 됩니다.

이 스타터는 그 네 가지를 처음부터 끝까지 읽을 수 있는 하나의 프로세스에 담았습니다. 핸드셰이크, 원본 바이트에 대한 서명 검증, 전송 호출, 템플릿 하나. 또한 Meta 앱이 전혀 없어도 동작합니다. Graph API의 로컬 모형을 상대로 돌아가므로 앱도, 비즈니스 포트폴리오도, 전화번호도 만들기 전에 전체 흐름을 볼 수 있습니다.

## 설치

```bash
git clone https://github.com/Saferico/whatsapp-cloud-api-starter.git && cd whatsapp-cloud-api-starter && npm run mock
```

<http://127.0.0.1:3000>을 열고 메시지를 입력하세요. Node 20 이상, `npm install` 단계도, 내려받을 의존성도 없습니다. 서버, 서명 검증, 규칙 엔진, 테스트 모두 Node 표준 라이브러리만 씁니다.

## 어떻게 보이는가

| 스크린샷 | 보여 주는 것 |
| --- | --- |
| <img src="docs/screenshot-inspector.png" width="460" alt="대화와 이벤트 로그가 나란히 있는 인스펙터"> | **인스펙터.** `npm run mock`을 실행하고 고객처럼 입력합니다. 각 메시지는 서명된 webhook으로 도착하고, 일치한 규칙이 그 줄에 표시되며, 채팅에 보이는 답장은 Graph 호출이 실제로 받은 본문입니다. 마지막 줄은 서명이 없는 실제 webhook이고 서명 검증에서 거절된 것입니다. |
| <img src="docs/screenshot-template.png" width="300" alt="템플릿 전송 지점의 이벤트 로그와 JSON 페이로드"> | **템플릿을 처음부터 끝까지.** "order status"가 템플릿 규칙과 일치하고, 앱이 보낸 페이로드는 `en_US`의 `order_update`이며 본문 매개변수 세 개가 메시지와 규칙에서 채워집니다. |
| <img src="docs/screenshot-tests.png" width="460" alt="테스트 실행 끝: 147개 통과"> | **테스트.** `npm test`: 핸드셰이크, 서명, 파서, 규칙, Graph 클라이언트, 모형, 그리고 webhook에서 답장까지의 전체 경로를 다루는 147개. 실제 실행의 마지막 화면입니다. |
| <img src="docs/screenshot-send.png" width="420" alt="npm run send와 정확한 Graph 페이로드를 보여 주는 터미널"> | **전송 호출.** 모형 모드의 `npm run send`는 앱이 Meta로 보낼 정확한 요청과 API가 돌려준 id를 출력합니다. 어디로도 전송되지 않습니다. |

## 무엇이 들어 있나

| | 내용 | 세부 |
| --- | --- | --- |
| 🔌 | **webhook의 양쪽** | `GET /webhook`은 Meta의 verify-token 핸드셰이크에 challenge로 응답합니다. `POST /webhook`은 원본 본문의 HMAC으로 `X-Hub-Signature-256`을 검증하고 상수 시간에 비교합니다. |
| ✍️ | **전송 호출** | 자유 형식 텍스트를 위한 `POST /api/send`와 `npm run send`. 24시간 창은 필요한 곳에서 설명합니다. |
| 📨 | **템플릿 예제 하나** | 본문 매개변수 세 개를 가진 `order_update`: 규칙 답장으로, `POST /api/send-template`으로, 그리고 `npm run send-template`으로. |
| 🧠 | **JSON 파일의 규칙** | `config/rules.json`: 규칙 17개, 먼저 일치하는 것이 이김, `contains_any`·`equals_any`·`starts_with`·`regex`·`always`, 메시지 유형으로 필터, `{{first_name}}` 형식 자리표시자. 잘못된 파일은 규칙 이름과 이유를 붙여 거절됩니다. |
| 🧪 | **Graph API 로컬 모형** | `src/mock-graph.js`가 `POST /{version}/{phone-number-id}/messages`에 Meta와 같은 모양으로 응답하므로, 전송 경로 전체가 Meta 앱도 토큰도 전화번호도 없이 동작합니다. |
| 🖥️ | **인스펙터** | 앱 자체의 이벤트 로그를 읽는 개발용 페이지: 들어온 webhook, 일치한 규칙, 나간 Graph 호출과 그 페이로드. |
| 🔁 | **재시도에 안전** | Meta는 webhook을 다시 보냅니다. 메시지 id에는 한 번만 답하고 10분 동안 기억합니다(`WA_DEDUPE_TTL`). |
| 🖼️ | **양방향 미디어** | 이미지, 오디오, 동영상, 문서, 스티커를 https 링크나 업로드한 id로 보냅니다. `client.uploadMedia()`는 먼저 Meta의 형식과 크기 제한을 확인합니다. 받은 미디어는 파싱되고, `downloadMedia()`는 토큰을 Meta의 호스트에만 보내며 크기를 제한하고 Meta가 알려 준 sha256과 대조합니다. |
| 🔘 | **버튼, 목록, 링크, 위치, 반응** | 답장 버튼 최대 3개, 최대 10행의 목록, URL 버튼, 위치, 반응, 고객 메시지를 인용하는 답장. `src/messages.js`의 모든 빌더가 Meta 문서의 제한을 지키므로 21자 버튼 제목은 보내기 전에 실패합니다. |
| 🧩 | **규칙 옆의 여러분의 코드** | `WA_HANDLER=examples/handler.mjs`: 규칙보다 먼저 실행되는 `onMessage(message, ctx)`가 답장을 돌려주거나, 아무것도 보내지 않거나, 규칙에 맡깁니다. 예제는 고객의 사진을 내려받아 반응하고 인용합니다. 코드가 예외를 던지면 기록되고 규칙이 답합니다. |
| 🐳 | **설치 단계 없는 Dockerfile** | `docker build -t wa-starter . && docker run --env-file .env -e HOST=0.0.0.0 -p 3000:3000 wa-starter`. 이미지는 `node:22-alpine`과 이 저장소뿐이며 `node` 사용자로 실행되고 `/health`로 상태를 확인합니다. |
| 📝 | **WhatsApp Flows 처음부터 끝까지** | Flow를 보내고(`kind: "flow"`), 작성된 양식을 `message.flow.response`로 받고, Meta의 암호화된 데이터 엔드포인트에 `POST /flows`로 답합니다. RSA-OAEP-SHA256과 AES-128-GCM(IV 반전), 서명 확인, Meta가 기대하는 `421` / `427` / `432`, 상태 확인 자동 응답. `npm run flow-keys`가 2048비트 키 쌍을 만들고 공개 키를 올리며, `POST /mock/flow`가 로컬에서 Meta 역할을 합니다. |
| 🛍️ | **상품, 카탈로그, 주문** | 단일 상품, 최대 30개 상품 목록, 카탈로그 메시지. 고객이 보낸 장바구니는 상품과 통화별 합계와 함께 `message.order`로 도착하고, 포함된 `order-received` 규칙이 확인합니다. |
| 👤 | **연락처 카드와 더 풍부한 템플릿** | 연락처 카드를 보내고(`wa_id`, 이메일, 생일 확인) 고객이 보낸 카드를 읽습니다. 템플릿은 이미지·동영상·PDF 헤더와 빠른 답장·동적 URL·코드 복사 버튼 값을 받습니다. |
| 🔒 | **비밀은 로그에 남기지 않음** | 액세스 토큰은 출력되는 모든 곳에서 가려지고 이벤트 로그에 저장되지 않습니다. `ADMIN_TOKEN`을 설정하면 두 전송 엔드포인트에 토큰이 필요합니다. |
| 🧾 | **설명이 붙은 Meta 오류** | 전송 실패는 `GraphError`를 던지고 HTTP 상태, Meta의 `code`, `error_subcode`, `fbtrace_id`를 보존하며, 그 코드의 뜻과 해야 할 일을 덧붙입니다. 약 50개 코드, 영어와 아랍어(`explainError(code, { lang: 'ar' })`). 같은 설명이 API 응답과 전달에 실패한 메시지의 로그 줄에도 나옵니다. |
| ✅ | **메시지마다 전달 상태** | Meta의 `sent`, `delivered`, `read`, `failed` webhook을 메시지 id별로 저장하고 상태는 뒤로 가지 않습니다. `GET /api/messages/:id`로 메시지가 어디까지 갔는지 알 수 있습니다. 모의 모드에서는 체크 표시가 저절로 오고, `POST /mock/status`로 실패를 재현하며, 인스펙터는 🕓 ✓ ✓✓와 ✗를 이유와 함께 보여 줍니다. |
| 💾 | **재시작 후에도 남는 상태** | `WA_STATE_FILE=data/state.json`은 중복 기억, 24시간 창, 수신 거부, 세션, 전달 상태를 JSON 파일 하나에 저장합니다. 임시 파일에 쓴 뒤 이름을 바꾸므로 충돌이 나도 반쯤 쓴 파일이 남지 않습니다. 설정하지 않으면 전처럼 모두 메모리에 있습니다. |
| 🙅 | **STOP과 START 내장** | "stop", "unsubscribe", "إلغاء" 등 `WA_OPT_OUT_KEYWORDS`의 단어는 여러분의 코드나 규칙이 메시지를 보기 전에 번호를 수신 거부로 표시하고 한 번 답합니다. 그 번호로 가는 템플릿은 고객이 "start"를 쓸 때까지 `409`로 거부됩니다. |
| 🗣️ | **단계가 있는 대화를 위한 세션** | `onMessage`의 `ctx.session`은 고객별 객체로, 메시지마다 저장되고 `WA_SESSION_TTL`초(기본 하루) 뒤 만료됩니다. `ctx.endSession()`으로 지웁니다. |
| 🚦 | **Meta 한도에 맞춘 전송 속도** | `WA_MAX_SENDS_PER_SECOND`(실제 모드에서 20)가 호출 간격을 벌려 한꺼번에 보내도 Meta의 처리량 한도에 걸리지 않으며, 재시도는 Meta가 일시적이라고 문서화한 코드 2와 131016도 포함합니다. |
| 📦 | **타입이 있는 라이브러리** | `npm install github:Saferico/whatsapp-cloud-api-starter` 후 `import { createApp } from 'whatsapp-cloud-api-starter'`. `app.handle`로 Express나 어떤 `node:http` 서버에도 봇을 붙이고, `createFetchHandler(app)`는 Next.js route handler 같은 Fetch API 경로에 답합니다. `index.d.ts`는 손으로 쓴 TypeScript 타입이며 CI가 실제 사용 코드로 컴파일합니다. 예제는 `examples/express.mjs`와 `examples/nextjs-route.mjs`. |
| 🕘 | **규칙 안의 영업시간** | `config/rules.json`의 `business_hours`(시간대, 요일별 시간, 휴무일)와 어떤 규칙에든 붙일 수 있는 `"hours": "closed"`/`"open"`. `{{opens_next}}`와 `{{opens_next_ar}}`에 "today at 10:00"이나 "السبت الساعة 10:00"이 들어가므로, 포함된 영업시간 외 규칙이 팀이 언제 돌아오는지 고객에게 알려 줍니다. |
| 🙋 | **대화를 사람에게 넘기기** | 규칙에 `"handoff": true`, 또는 코드에서 `ctx.handoff()`로 대화를 팀에 넘깁니다. 봇은 조용해지고 메시지는 모두 남으며, `GET /api/conversations`로 누가 기다리고 무엇을 썼는지 봅니다. 팀은 `POST /api/conversations/:number/reply`로 답하고 `/resume`으로 돌려주거나, `WA_HANDOFF_TTL` 뒤에 봇이 다시 맡습니다. 인스펙터에도 같은 버튼이 있고 STOP은 계속 동작합니다. |
| 📣 | **CSV로 일괄 발송** | `npm run broadcast -- --csv list.csv --template order_update --param "{{name}}"` 또는 `POST /api/broadcasts`: 승인된 템플릿을 행마다 한 통씩, 그 행의 값으로 보냅니다. 잘못된 번호, 중복, STOP을 보낸 사람, 빈 열이 있는 행은 빼고 셉니다. 첫 통을 보내기 전에 모든 메시지를 만들어 보고, 전송 속도를 조절하며, `--dry-run`은 첫 메시지만 보여 주고 아무것도 보내지 않습니다. `GET /api/broadcasts/:id`는 전송·전달·읽음·실패 수를 Meta의 이유와 함께 줍니다. |
| 🔗 | **이벤트를 내 시스템으로 전달** | `WA_FORWARD_URL`이 모든 메시지, 전달 상태, 인계, 수신 거부, 끝난 일괄 발송을 JSON으로 받습니다. `WA_FORWARD_SECRET`으로 `X-Starter-Signature`에 서명하고, 답장 뒤에, 시간 제한과 한 번의 재시도를 두고 보내므로 느린 CRM이 고객을 기다리게 하지 않습니다. |
| 📈 | **지표** | Prometheus 형식의 `GET /metrics`: 받은 메시지, 종류별 전송, Meta 코드별 전송 오류, 전달 상태, 진행 중인 인계, 수신 거부, 일괄 발송 수, 전달 결과, 영업 중 여부. 나머지 API처럼 `ADMIN_TOKEN` 뒤에 있습니다. |
| 📍 | **위치 요청** | `kind: "location_request"`는 WhatsApp의 "위치 보내기" 버튼을 보여 줍니다. 포함된 `share-location` 규칙이 배송 견적에 쓰고 `location-received`가 받은 위치에 답합니다. |
| 📞 | **앱 하나에 여러 번호** | `WA_PHONE_NUMBER_IDS`로 비즈니스 계정의 다른 번호를 더합니다. 고객에게는 그 사람이 보낸 번호로 답하고, 24시간 창은 Meta처럼 번호마다 셉니다. `from`으로 API 전송이나 일괄 발송의 번호를 고르고, `"business_number"`로 규칙을 영업이나 지원 같은 한 회선에만 둘 수 있습니다. |
| 🏷️ | **연락처와 태그** | 메시지를 보낸 사람은 모두 연락처가 됩니다: 이름, 첫 메시지와 마지막 메시지, 어느 번호, 메시지 수. 규칙의 `"tag": "lead"`나 코드의 `ctx.tag()`로 태그를 달고, `GET /api/contacts?tag=lead`로 목록을 봅니다(`&format=csv`는 스프레드시트용이며 수식처럼 보이는 칸은 무해하게 바꿉니다). 일괄 발송은 "최근 30일에 메시지를 보낸 모든 `vip`" 같은 대상에도 보낼 수 있습니다. |
| 📥 | **팀 받은편지함** | `/inbox`는 넘겨받은 대화를 맡는 사람을 위한 페이지입니다: 누가 기다리고 안 읽은 메시지가 몇 개인지, 대화, 답장 칸, 태그, "봇에게 돌려주기". 페이지 자체에는 데이터가 없고 모두 `ADMIN_TOKEN`이 있는 API에서 가져오며, 고객의 글은 텍스트로만 보여 주고 HTML로 다루지 않습니다. |
| 🔄 | **재시작 없이 새 규칙** | `POST /api/rules/reload`나 `kill -HUP`으로 `config/rules.json`을 다시 읽고, 모의 모드에서는 파일을 저장하기만 하면 됩니다. 잘못된 파일은 이유와 함께 거부되고 쓰던 규칙이 계속 답합니다. |
| 🔐 | **명령 하나로 HTTPS** | `DOMAIN=bot.example.com docker compose up -d`는 앱을 Caddy 뒤에서 돌리고, Caddy가 Meta webhook에 필요한 인증서를 받아 갱신합니다. 상태 파일은 volume에 둡니다. CI가 compose 파일과 Caddy 설정을 검증합니다. |
| ⚙️ | **의존성 없음** | `node:http`, `node:crypto`, `node:test`. `package.json`의 `dependencies`와 `devDependencies`는 비어 있습니다. |

## 측정한 숫자

아래 숫자는 모두 이 트리에서, 표 아래에 적은 장비에서 측정했습니다. `npm run bench`로 앞의 세 가지를 다시 잽니다.

| 항목 | 숫자 | 측정 방법 |
| --- | --- | --- |
| 테스트 스위트 | **147개, 2.57초** | `npm test`, Node 테스트 러너 자체의 시간 |
| 콜드 스타트부터 첫 `200`까지 | **216.2 ms** (5회 중앙값) | 새 프로세스에서 `node src/server.js --mock`을 띄우고 `/health`를 2 ms마다 조회. 5회는 216.2, 192.6, 290.4, 187.0, 271.5 ms |
| webhook 수신부터 답장 전송까지 | **2.6 ms** (20회 중앙값) | localhost에서 서명된 `POST /webhook`을 보내고 응답이 돌아올 때까지 측정. 답장은 모형 Graph를 거칩니다 |
| 규칙 일치 | **메시지당 12.0 µs** | 포함된 규칙 17개에 `matchRule`을 1000개 메시지로 한 번 실행 |
| 규칙 수 | **17** | `config/rules.json`에서 센 값 |
| 언어 | **README 7개**, 규칙은 아랍어와 영어 텍스트에 일치 | 이 저장소의 파일 |
| 코드 | `src/` **4672줄**(JS와 인스펙터 페이지), 테스트 2457줄 | `cat src/*.js src/*.html \| wc -l`, `cat test/*.js \| wc -l` |
| 실행 시 의존성 | **0** | `package.json`에 `dependencies`도 `devDependencies`도 없고 설치 단계도 없음 |

장비: Intel Xeon 2.30 GHz 4 vCPU, 16 GB RAM, Linux 6.18, Node 22.24.0. 지연 수치는 모형을 상대로 한 localhost 수치입니다. 인터넷에서는 Meta까지의 왕복이 두세 자릿수 더 큽니다.

## 어떻게 동작하나

아래 다이어그램은 `docs/gen-architecture.mjs`가 모듈 트리에서 생성합니다. 노드는 이 저장소의 파일이고 화살표는 실제로 존재하는 import입니다. 오래되면 테스트가 실패합니다. 같은 그래프와 모듈별 줄 수는 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)에 있습니다.

말로 하면: Meta가 `/webhook`으로 POST하고, `src/webhook.js`가 원본 바이트에서 서명을 확인하고 페이로드를 해석하며, `src/app.js`가 `src/rules.js`에 처음 일치하는 규칙을 묻고, `src/whatsapp.js`가 답장을 Graph API로, 모형 모드에서는 `src/mock-graph.js`로 보냅니다. `src/inspector.html`은 `src/app.js`가 쓰는 이벤트 로그를 읽기만 합니다.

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

설계를 지탱하는 세 가지 원칙:

1. **서명은 해석된 객체가 아니라 바이트에서 확인한다.** `verifySignature`는 `JSON.parse`보다 먼저 실행됩니다. 본문을 다시 직렬화하면 HMAC이 달라져 운영 환경에서는 절대 일치하지 않기 때문입니다.
2. **모형은 분기가 아니라 전송 계층이다.** 모형 모드에서 앱은 Graph API처럼 응답하는 실제 로컬 HTTP 서버와 통신하므로, 전송 경로는 두 모드에서 같은 코드입니다.
3. **규칙은 데이터다.** `config/rules.json`은 시작할 때 검증되고 오류마다 이름이 붙은 예외가 납니다. 규칙은 텍스트나 템플릿으로만 답할 수 있습니다. 파일에서 실행되는 것은 없습니다.

## 운영으로

1. WhatsApp 제품이 있는 Meta 앱을 만들고 **Phone number ID**, **임시 액세스 토큰**, **App secret**을 `.env`에 넣습니다(`.env.example` 참고). `WA_MODE=live`로 설정합니다.
2. 서버를 공개 HTTPS URL 뒤에 둡니다. Meta는 HTTPS만 호출하고, 입력한 경로를 그대로 호출합니다.
3. 앱의 WhatsApp 설정에서 콜백 URL을 `https://your-host/webhook`으로, verify token을 `WA_VERIFY_TOKEN`과 같은 문자열로 설정합니다. Meta가 곧바로 `GET /webhook`을 호출하고 앱이 challenge로 응답합니다.
4. `messages` 필드를 구독하고 테스트 번호로 메시지를 보냅니다. 답장은 Graph API를 통해 돌아옵니다.

24시간 고객 서비스 창 밖에서는 Meta가 자유 형식 텍스트를 거절합니다. 템플릿 규칙이 그 때문입니다. 템플릿은 먼저 WhatsApp Manager에서 승인되어야 하며, 여기서의 `order_update`는 모양의 예시이고 계정에 존재하는 템플릿이 아닙니다.

## 이것이 아닌 것

- **봇 플랫폼이 아니다.** 비즈니스 계정 하나의 번호들을 프로세스 하나로, 규칙 파일 하나. 멀티테넌트 라우팅도 데이터베이스도 없고, 페이지는 팀 받은편지함과 인스펙터뿐입니다.
- **템플릿 관리자가 아니다.** 템플릿을 보내지만 만들거나 승인 요청하지 않습니다.
- **미디어 저장소가 아닙니다.** 미디어는 요청할 때 내려받아 여러분의 코드에 넘깁니다. 대신 저장하거나 받아쓰지 않습니다.
- **데이터베이스가 아니다.** `WA_STATE_FILE`은 프로세스 하나를 위한 JSON 파일 하나이고, 이벤트 로그는 메모리에 남습니다. 로드 밸런서 뒤의 여러 인스턴스에는 직접 추가하는 공유 저장소가 필요합니다.
- **컴플라이언스 도구가 아니다.** 옵트인 기록, 24시간 창, Meta의 상거래 규칙은 사용자의 책임입니다. 앱은 어디에 적용되는지 설명하지만 대신 강제할 수 없습니다.
- **Graph API 전체가 아닙니다.** 텍스트, 미디어 헤더와 버튼 값이 있는 템플릿, 미디어, 답장 버튼, 목록, URL 버튼, WhatsApp Flows, 상품과 카탈로그 메시지, 주문, 연락처 카드, 위치, 반응, 읽음 확인과 입력 중 표시를 다룹니다. 통화, 결제, 그룹, 관리용 엔드포인트(템플릿 생성, 번호 등록)는 구현되지 않았습니다.

## 로드맵

체크된 항목은 이 릴리스에 테스트와 함께 들어 있습니다. 체크되지 않은 항목은 완료로 주장하지 않습니다.

- [x] 미디어: 들어온 이미지나 음성을 내려받고, 업로드해 되돌려 보내기 (1.2)
- [x] 인터랙티브 답장: 버튼과 목록, 수신과 발신 (1.2)
- [x] 헤더 매개변수와 URL 버튼이 있는 두 번째 템플릿 형태 (1.3)
- [x] 재시작 후에도 남는 상태: 중복, 24시간 창, 수신 거부, 세션, 전달 상태를 JSON 파일 하나에 (1.4)
- [x] 라이브러리로 사용, TypeScript 타입과 Express·Fetch API 경로용 어댑터 (1.4)
- [x] 영업시간, 사람에게 인계, CSV 일괄 발송, 이벤트 전달, 지표 (1.5)
- [ ] 여러 인스턴스를 위한 SQLite 또는 Redis 저장소
- [x] 앱 앞에서 TLS를 종료하는 `docker compose up` 경로 (1.6)
- [x] 앱 하나에 여러 번호, 연락처와 태그, 팀 받은편지함, 재시작 없는 규칙 다시 읽기 (1.6)
- [x] 텍스트 일치만이 아니라 작은 답장 메뉴에서 읽는 규칙 (1.2)

더 긴 안내(빠른 시작, 실제 예제, FAQ, 문제 해결)는 [docs/GUIDE.md](docs/GUIDE.md)에 있습니다.

## 기여

```bash
npm test          # 147개, 2~3초
npm run mock      # 앱과 인스펙터가 http://127.0.0.1:3000
npm run bench     # 이 README의 숫자를 다시 측정
```

테스트 스위트가 계약입니다. 규칙 모양을 바꾸면 옆에 테스트를 추가하고, 이 README의 숫자를 바꾸면 같은 풀 리퀘스트에서 다시 측정하세요. 하우스 룰: 실행 시 의존성 0, 풀 리퀘스트당 기능 하나, 서명 검증은 원본 본문 위에서. [CONTRIBUTING.md](CONTRIBUTING.md)를 보세요.

## 커뮤니티

- **Issues**가 버그 신고, 질문, 제안의 자리입니다. Discord도, 채팅방도, 메일링 리스트도 없습니다. 이 프로젝트는 없는 커뮤니티를 주장하지 않습니다.
- **보안:** 앱이 하지 말아야 할 일을 하게 만드는 방법을 찾았다면 동작하는 익스플로잇 없이 영향을 설명하는 issue를 열어 주세요. 비공개 창구를 마련합니다.

## 라이선스

MIT. [LICENSE](LICENSE)를 보세요.
