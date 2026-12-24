# WhatsApp Cloud API starter

[English](README.md) · [العربية](README.ar.md) · [中文](README.zh-CN.md) · [Español](README.es.md) · **日本語** · [한국어](README.ko.md) · [Português (BR)](README.pt-BR.md)

**1分で動くところが見られる WhatsApp Cloud API ボット。webhook、署名検証、送信呼び出し、テンプレート1つ、そして JSON ファイルに書いたルール。**

[![version](https://img.shields.io/badge/version-1.6.0-2ea44f)](https://github.com/Saferico/whatsapp-cloud-api-starter/releases/tag/v1.6.0)
![license](https://img.shields.io/badge/license-MIT-2ea44f)
![node](https://img.shields.io/badge/node-%E2%89%A520-339933)
![tests](https://img.shields.io/badge/tests-147%20passing-2ea44f)
![dependencies](https://img.shields.io/badge/runtime%20dependencies-0-2ea44f)
![rules](https://img.shields.io/badge/rules-17-2ea44f)

![インスペクター：3つのメッセージを入力すると、それぞれが署名付き webhook として届き、ルールに一致し、返信が Graph 呼び出しが実際に受け取った本文として表示される](docs/hero.gif)

[▶ demo.mp4](docs/demo.mp4) · 23.0 秒 · 1280x800 · H.264 · 音声なし
[⚖ 他の選択肢との比較](docs/COMPARISON.md)

*実際に動いているアプリから録画：`npm run mock`、そしてインスペクターでメッセージを入力。動画中の2つのターミナル画面は `npm run mock` と `npm test` の実際の出力です。*

## なぜこれがあるのか

Cloud API のドキュメントは完全です。それでも最初の1時間はほとんどの人にとって同じ道筋になります。webhook のハンドシェイクを見る前に公開 HTTPS URL が必要で、署名検証は「絶対に一致しない書き方」で書いてしまいがちで、それに気づきません。テキストメッセージとテンプレートの違いは、24時間の窓の外で最初の送信を Meta に断られたときに初めて現実になります。

このスターターは、その4つを最初から最後まで読める1つのプロセスに入れています。ハンドシェイク、生のバイト列に対する署名検証、送信呼び出し、テンプレート1つ。さらに Meta アプリがまったく無くても動きます。Graph API のローカル模擬に対して動くので、アプリもビジネスポートフォリオも電話番号も作る前に、全体の流れを見られます。

## インストール

```bash
git clone https://github.com/Saferico/whatsapp-cloud-api-starter.git && cd whatsapp-cloud-api-starter && npm run mock
```

<http://127.0.0.1:3000> を開いてメッセージを入力します。Node 20 以上、`npm install` の手順はなく、ダウンロードする依存もありません。サーバー、署名検証、ルールエンジン、テストはすべて Node の標準ライブラリだけで動きます。

## 見た目

| スクリーンショット | 何を示しているか |
| --- | --- |
| <img src="docs/screenshot-inspector.png" width="460" alt="会話とイベントログが並ぶインスペクター"> | **インスペクター。** `npm run mock` を実行し、顧客として入力します。各メッセージは署名付き webhook として届き、一致したルールがその行に表示され、チャットに表示される返信は Graph 呼び出しが実際に受け取った本文です。最後の行は署名のない本物の webhook で、署名検証に拒否されています。 |
| <img src="docs/screenshot-template.png" width="300" alt="テンプレート送信時点のイベントログと JSON ペイロード"> | **テンプレートを最初から最後まで。** 「order status」がテンプレートのルールに一致し、アプリが送ったペイロードは `en_US` の `order_update` で、3つの本文パラメータがメッセージとルールから埋められています。 |
| <img src="docs/screenshot-tests.png" width="460" alt="テスト実行の最後：147件成功"> | **テスト。** `npm test`：ハンドシェイク、署名、パーサー、ルール、Graph クライアント、模擬、そして webhook から返信までの全体経路をカバーする147件。これは実際の実行の最後です。 |
| <img src="docs/screenshot-send.png" width="420" alt="npm run send と正確な Graph ペイロードを示すターミナル"> | **送信呼び出し。** 模擬モードの `npm run send` は、アプリが Meta に送る正確なリクエストと、API が返した id を表示します。どこにも送信されません。 |

## 中身

| | 内容 | 詳細 |
| --- | --- | --- |
| 🔌 | **webhook の両側** | `GET /webhook` は Meta の verify-token ハンドシェイクに challenge で応答します。`POST /webhook` は生の本文の HMAC として `X-Hub-Signature-256` を検証し、定数時間で比較します。 |
| ✍️ | **送信呼び出し** | 自由文のための `POST /api/send` と `npm run send`。24時間の窓は必要な箇所で説明しています。 |
| 📨 | **テンプレートの例を1つ** | 3つの本文パラメータを持つ `order_update`：ルールの返信として、`POST /api/send-template` から、そして `npm run send-template` から。 |
| 🧠 | **JSON ファイルのルール** | `config/rules.json`：17のルール、最初に一致したものが勝ち、`contains_any`・`equals_any`・`starts_with`・`regex`・`always`、メッセージ種別で絞り込み、`{{first_name}}` 形式のプレースホルダー。壊れたファイルはルール名と理由を付けて拒否されます。 |
| 🧪 | **Graph API のローカル模擬** | `src/mock-graph.js` は `POST /{version}/{phone-number-id}/messages` に Meta と同じ形で応答するので、送信経路全体が Meta アプリもトークンも電話番号もなしで動きます。 |
| 🖥️ | **インスペクター** | アプリ自身のイベントログを読む開発用ページ：受信 webhook、一致したルール、送信した Graph 呼び出しとそのペイロード。 |
| 🔁 | **再試行に安全** | Meta は webhook を再送します。メッセージ id への返信は1回だけで、10分間記憶します（`WA_DEDUPE_TTL`）。 |
| 🖼️ | **双方向のメディア** | 画像・音声・動画・ドキュメント・ステッカーを https のリンクかアップロード済み id で送信。`client.uploadMedia()` は先に Meta の形式とサイズ上限を確認します。受信メディアは解析され、`downloadMedia()` はトークンを Meta のホストにだけ送り、サイズ上限を設け、Meta が報告した sha256 と照合します。 |
| 🔘 | **ボタン、リスト、リンク、位置、リアクション** | 最大3つの返信ボタン、最大10行のリスト、URL ボタン、位置情報、リアクション、顧客のメッセージを引用する返信。`src/messages.js` の各ビルダーが Meta の文書化された上限を守るので、21文字のボタン名は送信前に失敗します。 |
| 🧩 | **ルールの横にあなたのコード** | `WA_HANDLER=examples/handler.mjs`：ルールの前に動く `onMessage(message, ctx)` が、返信を返すか、何も送らないか、ルールに任せます。例では顧客の写真をダウンロードし、リアクションして引用します。コードが例外を投げると記録され、ルールが返信します。 |
| 🐳 | **インストール不要の Dockerfile** | `docker build -t wa-starter . && docker run --env-file .env -e HOST=0.0.0.0 -p 3000:3000 wa-starter`。イメージは `node:22-alpine` とこのリポジトリだけで、`node` ユーザーで動き、`/health` でヘルスチェックします。 |
| 📝 | **WhatsApp Flows を最初から最後まで** | Flow を送り（`kind: "flow"`）、記入済みフォームを `message.flow.response` で受け取り、Meta の暗号化データエンドポイントに `POST /flows` で応答します。RSA-OAEP-SHA256 と AES-128-GCM（IV 反転）、署名確認、Meta が期待する `421` / `427` / `432`、ヘルスチェックの自動応答。`npm run flow-keys` が 2048 ビットの鍵ペアを作り公開鍵をアップロード、`POST /mock/flow` がローカルで Meta の役をします。 |
| 🛍️ | **商品、カタログ、注文** | 単一商品、最大30点の商品リスト、カタログメッセージ。顧客が送るカートは商品と通貨ごとの合計付きで `message.order` に届き、同梱の `order-received` ルールが確認します。 |
| 👤 | **連絡先カードと高機能なテンプレート** | 連絡先カードを送り（`wa_id`・メール・誕生日を確認）、顧客が送るカードを読みます。テンプレートは画像・動画・PDF のヘッダーと、クイック返信・動的 URL・コードコピーのボタン値を受け付けます。 |
| 🔒 | **秘密情報をログに出さない** | アクセストークンは表示されるすべての場所でマスクされ、イベントログにも保存されません。`ADMIN_TOKEN` を設定すると2つの送信エンドポイントにトークンが必要になります。 |
| 🧾 | **Meta のエラーを説明付きで** | 送信失敗は `GraphError` を投げ、HTTP ステータス、Meta の `code`、`error_subcode`、`fbtrace_id` を保持したうえで、そのコードの意味と対処を添えます。約50コード、英語とアラビア語（`explainError(code, { lang: 'ar' })`）。同じ説明が API の応答と、配信に失敗したメッセージのログ行にも出ます。 |
| ✅ | **メッセージごとの配信状況** | Meta の `sent`、`delivered`、`read`、`failed` の webhook をメッセージ id ごとに保存し、状態は後戻りしません。`GET /api/messages/:id` でどこまで届いたかがわかります。モックモードではチェックマークが自動で届き、`POST /mock/status` で失敗を再現でき、インスペクターは 🕓 ✓ ✓✓ と ✗ を理由付きで表示します。 |
| 💾 | **再起動しても残る状態** | `WA_STATE_FILE=data/state.json` で、重複排除の記憶、24時間ウィンドウ、配信停止、セッション、配信状況を1つの JSON ファイルに保存します。一時ファイルに書いてから名前を変えるので、クラッシュしても半端なファイルは残りません。設定しなければ従来どおりすべてメモリ上です。 |
| 🙅 | **STOP と START を内蔵** | "stop"、"unsubscribe"、"إلغاء" など `WA_OPT_OUT_KEYWORDS` の語は、あなたのコードやルールより先に番号を配信停止にして一度だけ返信します。その番号へのテンプレートは、顧客が "start" と書くまで `409` で拒否されます。 |
| 🗣️ | **段階のある会話のためのセッション** | `onMessage` の `ctx.session` は顧客ごとのオブジェクトで、メッセージごとに保存され、`WA_SESSION_TTL` 秒（既定は1日）で期限切れになります。`ctx.endSession()` で消せます。 |
| 🚦 | **Meta の上限に合わせた送信ペース** | `WA_MAX_SENDS_PER_SECOND`（本番モードで20）が呼び出しの間隔を空け、まとめて送っても Meta のスループット上限に当たりません。再試行は Meta が一時的と記すコード2と131016も対象にします。 |
| 📦 | **型付きのライブラリとして** | `npm install github:Saferico/whatsapp-cloud-api-starter` のあと `import { createApp } from 'whatsapp-cloud-api-starter'`。`app.handle` で Express や任意の `node:http` サーバーに組み込み、`createFetchHandler(app)` で Next.js の route handler のような Fetch API のルートに応答できます。`index.d.ts` は手書きの TypeScript 型で、CI が実際の使い方に対してコンパイルします。例は `examples/express.mjs` と `examples/nextjs-route.mjs`。 |
| 🕘 | **ルールに営業時間** | `config/rules.json` の `business_hours`（タイムゾーン、曜日ごとの時間、休業日）と、どのルールにも付けられる `"hours": "closed"` / `"open"`。`{{opens_next}}` と `{{opens_next_ar}}` に "today at 10:00" や "السبت الساعة 10:00" が入るので、同梱の時間外ルールがチームの戻る時刻を顧客に伝えます。 |
| 🙋 | **会話を人に引き継ぐ** | ルールに `"handoff": true`、またはコードで `ctx.handoff()` を呼ぶと会話がチームに渡ります。ボットは黙り、メッセージはすべて残り、`GET /api/conversations` で誰が待っていて何を書いたかがわかります。チームは `POST /api/conversations/:number/reply` で返信し、`/resume` で戻すか、`WA_HANDOFF_TTL` 後にボットが引き取ります。インスペクターにも同じボタンがあり、STOP はずっと有効です。 |
| 📣 | **CSV から一斉送信** | `npm run broadcast -- --csv list.csv --template order_update --param "{{name}}"`、または `POST /api/broadcasts`：承認済みテンプレートを1行に1通、その行の値で送ります。不正な番号、重複、STOP を送った人、空の列がある行は除外して数えます。最初の1通の前に全メッセージを組み立て、送信は間隔を空け、`--dry-run` は最初の1通を表示するだけで送りません。`GET /api/broadcasts/:id` で送信・配信・既読・失敗の数と Meta の理由がわかります。 |
| 🔗 | **イベントを自分のシステムへ転送** | `WA_FORWARD_URL` に、すべてのメッセージ、配信状況、引き継ぎ、配信停止、完了した一斉送信が JSON で届きます。`WA_FORWARD_SECRET` で `X-Starter-Signature` に署名し、返信の後に、タイムアウトと1回の再試行付きで送るので、遅い CRM が顧客を待たせません。 |
| 📈 | **メトリクス** | Prometheus 形式の `GET /metrics`：受信数、種類別の送信、Meta コード別の送信エラー、配信状況、進行中の引き継ぎ、配信停止、一斉送信数、転送結果、営業中かどうか。ほかの API と同じく `ADMIN_TOKEN` の後ろにあります。 |
| 📍 | **位置情報を尋ねる** | `kind: "location_request"` で WhatsApp 純正の「位置情報を送信」ボタンを出せます。同梱の `share-location` ルールが配送見積もりに使い、`location-received` が届いた位置に答えます。 |
| 📞 | **1つのアプリで複数の番号** | `WA_PHONE_NUMBER_IDS` でビジネスアカウントのほかの番号を追加します。顧客には、その人が書いた番号から返信し、24時間ウィンドウは Meta と同じく番号ごとに数えます。`from` で API 送信や一斉送信の番号を選び、`"business_number"` でルールを営業やサポートなど1つの回線に限れます。 |
| 🏷️ | **連絡先とタグ** | 書いてきた人はすべて連絡先になります：名前、最初と最後のメッセージ、どの番号か、メッセージ数。ルールの `"tag": "lead"` やコードの `ctx.tag()` でタグを付け、`GET /api/contacts?tag=lead` で一覧（`&format=csv` で表計算用に。数式に見えるセルは無害化）、一斉送信は「過去30日に書いてきた `vip` 全員」のような対象にも送れます。 |
| 📥 | **チームの受信箱** | `/inbox` は引き継がれた会話を担当する人のページです：誰が待っていて未読がいくつか、会話、返信欄、タグ、「ボットに戻す」。ページ自体はデータを持たず、すべて `ADMIN_TOKEN` 付きの API から取得し、顧客の文字はテキストとしてだけ表示し、HTML としては扱いません。 |
| 🔄 | **再起動なしで新しいルール** | `POST /api/rules/reload` か `kill -HUP` で `config/rules.json` を読み直し、モックモードではファイルを保存するだけで反映されます。誤りのあるファイルは理由付きで拒否され、使用中のルールが答え続けます。 |
| 🔐 | **コマンド1つで HTTPS** | `DOMAIN=bot.example.com docker compose up -d` でアプリを Caddy の後ろで動かし、Meta の webhook に必要な証明書を Caddy が取得・更新します。状態ファイルは volume に置きます。CI が compose ファイルと Caddy の設定を検証します。 |
| ⚙️ | **依存ゼロ** | `node:http`、`node:crypto`、`node:test`。`package.json` の `dependencies` と `devDependencies` は空です。 |

## 実測値

以下の数値はすべてこのツリー上で、表の下に書いたマシンで測りました。`npm run bench` で最初の3つを測り直せます。

| 項目 | 数値 | 測り方 |
| --- | --- | --- |
| テストスイート | **147件、2.57秒** | `npm test`、Node テストランナー自身の計測 |
| コールドスタートから最初の `200` まで | **216.2 ms**（5回の中央値） | 新しいプロセスで `node src/server.js --mock` を起動し、`/health` を2 msごとに問い合わせ。5回は 216.2、192.6、290.4、187.0、271.5 ms |
| webhook 受信から返信送信まで | **2.6 ms**（20回の中央値） | localhost 上の署名付き `POST /webhook` を、応答が返るまで計測。返信は模擬 Graph を通ります |
| ルール照合 | **1メッセージあたり 12.0 µs** | 同梱の17ルールに対して `matchRule` を1000メッセージで1回実行 |
| ルール数 | **17** | `config/rules.json` から数えた値 |
| 言語 | **README 7本**、ルールはアラビア語と英語のテキストに一致 | このリポジトリ内のファイル |
| コード量 | `src/` が **4672行**（JS とインスペクターページ）、テストが2457行 | `cat src/*.js src/*.html \| wc -l` と `cat test/*.js \| wc -l` |
| 実行時依存 | **0** | `package.json` に `dependencies` も `devDependencies` もなく、インストール手順もない |

マシン：Intel Xeon 2.30 GHz の4 vCPU、16 GB RAM、Linux 6.18、Node 22.24.0。レイテンシは模擬に対する localhost の数字です。インターネット越しでは Meta までの往復が2〜3桁上回ります。

## 仕組み

下の図は `docs/gen-architecture.mjs` がモジュールツリーから生成します。ノードはこのリポジトリのファイル、矢印は実際に存在する import です。古くなるとテストが失敗します。同じグラフとモジュールごとの行数は [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) にあります。

言葉で言うと：Meta が `/webhook` に POST し、`src/webhook.js` が生のバイト列で署名を検証してペイロードを解析し、`src/app.js` が `src/rules.js` に最初に一致するルールを尋ね、`src/whatsapp.js` が返信を Graph API へ、模擬モードでは `src/mock-graph.js` へ送ります。`src/inspector.html` は `src/app.js` が書くイベントログを読むだけです。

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

設計を支える3つの決まり：

1. **署名は解析後のオブジェクトではなくバイト列で検証する。** `verifySignature` は `JSON.parse` の前に走ります。本文を再シリアライズすると HMAC が変わり、本番では絶対に一致しないからです。
2. **模擬は分岐ではなくトランスポート。** 模擬モードでは Graph API と同じ形で応答する本物のローカル HTTP サーバーと通信するので、送信経路はどちらのモードでも同じコードです。
3. **ルールはデータ。** `config/rules.json` は起動時に検証され、誤りごとに名前の付いたエラーが出ます。ルールはテキストかテンプレートでしか返信できません。ファイル内で実行されるものはありません。

## 本番へ

1. WhatsApp 製品を追加した Meta アプリを作り、**Phone number ID**、**一時アクセストークン**、**App secret** を `.env` に入れます（`.env.example` 参照）。`WA_MODE=live` にします。
2. サーバーを公開 HTTPS URL の後ろに置きます。Meta は HTTPS しか呼ばず、入力したパスをそのまま呼びます。
3. アプリの WhatsApp 設定で、コールバック URL を `https://your-host/webhook`、verify token を `WA_VERIFY_TOKEN` と同じ文字列にします。Meta はすぐに `GET /webhook` を呼び、アプリは challenge を返します。
4. `messages` フィールドを購読し、テスト番号にメッセージを送ります。返信は Graph API 経由で届きます。

24時間のカスタマーサービス窓の外では、Meta は自由文を拒否します。テンプレートのルールはそのためです。テンプレートは先に WhatsApp Manager で承認される必要があり、ここでの `order_update` は形の例であって、あなたのアカウントに存在するテンプレートではありません。

## これは何ではないか

- **ボット基盤ではない。** 1つのビジネスアカウントの番号を1プロセスで、ルールファイルは1つ。マルチテナントの振り分けもデータベースもなく、ページはチームの受信箱とインスペクターだけです。
- **テンプレート管理ではない。** テンプレートを送りますが、作成も承認申請もしません。
- **メディアの保存場所ではありません。** メディアは求めたときにダウンロードしてあなたのコードに渡します。保存や文字起こしは代わりに行いません。
- **データベースではない。** `WA_STATE_FILE` は1プロセス用の JSON ファイル1つで、イベントログはメモリ上のままです。ロードバランサーの後ろで複数インスタンスを動かすには、共有ストアを自分で用意する必要があります。
- **コンプライアンスの道具ではない。** オプトインの記録、24時間の窓、Meta の商業ルールはあなたの責任です。アプリはどこで適用されるかを説明しますが、代わりに強制はできません。
- **Graph API のすべてではありません。** テキスト、メディアヘッダーとボタン値付きのテンプレート、メディア、返信ボタン、リスト、URL ボタン、WhatsApp Flows、商品とカタログのメッセージ、注文、連絡先カード、位置情報、リアクション、既読と入力中表示に対応します。通話、決済、グループ、管理用エンドポイント（テンプレート作成、番号登録）は未実装です。

## ロードマップ

チェックの付いた項目はこのリリースにテスト付きで入っています。付いていない項目は完了とは言いません。

- [x] メディア：受信した画像や音声をダウンロードし、アップロードして送り返す (1.2)
- [x] インタラクティブな返信：ボタンとリスト、受信と送信 (1.2)
- [x] ヘッダーパラメータと URL ボタンを持つ2つ目のテンプレート形状 (1.3)
- [x] 再起動しても残る状態：重複排除、24時間ウィンドウ、配信停止、セッション、配信状況を1つの JSON ファイルに（1.4）
- [x] ライブラリとしての利用、TypeScript の型と Express・Fetch API ルート用のアダプター（1.4）
- [x] 営業時間、人への引き継ぎ、CSV 一斉送信、イベント転送、メトリクス（1.5）
- [ ] 複数インスタンス向けの SQLite または Redis ストア
- [x] アプリの前で TLS を終端する `docker compose up` の経路（1.6）
- [x] 1つのアプリで複数の番号、連絡先とタグ、チームの受信箱、再起動なしのルール再読み込み（1.6）
- [x] テキスト照合だけでなく小さな返信メニューから読むルール (1.2)

より詳しいガイド（クイックスタート、実例、FAQ、トラブルシューティング）は [docs/GUIDE.md](docs/GUIDE.md) にあります。

## コントリビュート

```bash
npm test          # 147件、2〜3秒
npm run mock      # アプリとインスペクターが http://127.0.0.1:3000
npm run bench     # この README の数値を測り直す
```

テストスイートが契約です。ルールの形を変えたら隣にテストを足し、この README の数値を変えたら同じプルリクエストで測り直してください。ハウスルール：実行時依存ゼロ、1プルリクエストに1機能、署名検証は生の本文のまま。詳しくは [CONTRIBUTING.md](CONTRIBUTING.md)。

## コミュニティ

- **Issues** がバグ報告、質問、提案の場所です。Discord もチャットルームもメーリングリストもありません。このプロジェクトは持っていないコミュニティを主張しません。
- **セキュリティ：** アプリにすべきでないことをさせる方法を見つけたら、動くエクスプロイトを付けずに影響を書いた issue を開いてください。非公開の窓口を用意します。

## ライセンス

MIT。[LICENSE](LICENSE) を参照。
