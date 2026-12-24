# WhatsApp Cloud API starter

[English](README.md) · **العربية** · [中文](README.zh-CN.md) · [Español](README.es.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Português (BR)](README.pt-BR.md)

**بوت WhatsApp Cloud API تشاهده يعمل في دقيقة: webhook، وفحص التوقيع، ودالة إرسال، وقالب واحد، وقواعد في ملف JSON.**

[![version](https://img.shields.io/badge/version-1.6.0-2ea44f)](https://github.com/Saferico/whatsapp-cloud-api-starter/releases/tag/v1.6.0)
![license](https://img.shields.io/badge/license-MIT-2ea44f)
![node](https://img.shields.io/badge/node-%E2%89%A520-339933)
![tests](https://img.shields.io/badge/tests-147%20passing-2ea44f)
![dependencies](https://img.shields.io/badge/runtime%20dependencies-0-2ea44f)
![rules](https://img.shields.io/badge/rules-17-2ea44f)

![لوحة الفحص: ثلاث رسائل مكتوبة، كل واحدة تصل كـ webhook موقّع، تطابق قاعدة، والرد يظهر كنص الطلب الذي وصل إلى Graph](docs/hero.gif)

[▶ demo.mp4](docs/demo.mp4) · 23.0 ثانية · 1280x800 · H.264 · بلا صوت
[⚖ المقارنة مع البدائل](docs/COMPARISON.md)

*مسجّل من التطبيق وهو يعمل فعلاً: `npm run mock` ثم رسائل مكتوبة في لوحة الفحص. لوحتا الطرفية في الفيديو هما المخرَج الحقيقي لـ `npm run mock` و`npm test`.*

## لماذا هذا موجود

توثيق Cloud API كامل، ومع ذلك تمضي الساعة الأولى معه بالطريقة نفسها عند معظم الناس: تحتاج رابط HTTPS عاماً قبل أن ترى مصافحة الـ webhook أصلاً، وفحص التوقيع يسهل كتابته بطريقة لا تطابق أبداً بلا أن تلاحظ، والفرق بين رسالة نصية وقالب لا يصبح حقيقياً إلا حين يرفض Meta أول إرسال لك خارج نافذة الـ 24 ساعة.

هذا المشروع يضع هذه الأمور الأربعة في عملية واحدة تستطيع قراءتها من أولها إلى آخرها: المصافحة، وفحص التوقيع على البايتات الخام، ودالة إرسال، وقالب واحد. ويعمل أيضاً بلا تطبيق Meta إطلاقاً، مقابل نسخة محلية تحاكي Graph API، حتى ترى الحلقة كاملة قبل أن تنشئ تطبيقاً أو محفظة أعمال أو رقماً.

## التركيب

```bash
git clone https://github.com/Saferico/whatsapp-cloud-api-starter.git && cd whatsapp-cloud-api-starter && npm run mock
```

افتح <http://127.0.0.1:3000> واكتب رسالة. Node 20 أو أحدث، ولا خطوة `npm install`، ولا حزمة تُنزَّل: الخادم وفحص التوقيع ومحرك القواعد والاختبارات كلها من مكتبة Node القياسية.

## كيف يبدو

| لقطة | ما تُظهره |
| --- | --- |
| <img src="docs/screenshot-inspector.png" width="460" alt="لوحة الفحص مع المحادثة وسجل الأحداث بجانبها"> | **لوحة الفحص.** `npm run mock` ثم اكتب كأنك العميل. كل رسالة تصل كـ webhook موقّع، والقاعدة التي طابقت مكتوبة على السطر، والرد الظاهر في المحادثة هو النص الذي وصل فعلاً إلى طلب Graph. السطر الأخير webhook حقيقي بلا توقيع، رفضه فحص التوقيع. |
| <img src="docs/screenshot-template.png" width="300" alt="سجل الأحداث عند إرسال القالب مع حمولته بصيغة JSON"> | **قالب من أوله إلى آخره.** "order status" يطابق قاعدة القالب، والحمولة التي أرسلها التطبيق هي `order_update` باللغة `en_US` مع معاملاتها الثلاثة مملوءة من الرسالة ومن القاعدة. |
| <img src="docs/screenshot-tests.png" width="460" alt="نهاية تشغيل الاختبارات: 147 ناجحاً"> | **الاختبارات.** `npm test`: 147 اختباراً على المصافحة، والتوقيع، والمحلّل، والقواعد، وعميل Graph، والنسخة المحلية، والمسار الكامل من الـ webhook إلى الرد. هذه نهاية تشغيل حقيقي. |
| <img src="docs/screenshot-send.png" width="420" alt="طرفية تعرض npm run send والحمولة الدقيقة لـ Graph"> | **دالة الإرسال.** `npm run send` في وضع المحاكاة يطبع الطلب الدقيق الذي سيرسله التطبيق إلى Meta، ثم المعرّف الذي أجاب به الـ API. لا شيء يُرسل إلى أي مكان. |

## ما فيه

| | ما فيه | التفصيل |
| --- | --- | --- |
| 🔌 | **شطرا الـ webhook** | `GET /webhook` يجيب مصافحة رمز التحقق بالتحدّي، و`POST /webhook` يتحقق من `X-Hub-Signature-256` كـ HMAC على الجسم الخام، بمقارنة ثابتة الزمن. |
| ✍️ | **دالة إرسال** | `POST /api/send` و`npm run send` للنص الحر، مع شرح نافذة الـ 24 ساعة حيث يلزم. |
| 📨 | **قالب واحد كمثال** | `order_update` بثلاثة معاملات: كردّ قاعدة، وعبر `POST /api/send-template`، ومن `npm run send-template`. |
| 🧠 | **قواعد في ملف JSON** | `config/rules.json`: سبع عشرة قاعدة، الأولى المطابقة تفوز، `contains_any` و`equals_any` و`starts_with` و`regex` و`always`، مفلترة بنوع الرسالة، مع متغيّرات مثل `{{first_name}}`. الملف الخاطئ يُرفض باسم القاعدة والسبب. |
| 🧪 | **نسخة محلية من Graph API** | `src/mock-graph.js` يجيب `POST /{version}/{phone-number-id}/messages` كما يفعل Meta، فيعمل مسار الإرسال كاملاً بلا تطبيق Meta ولا رمز ولا رقم هاتف. |
| 🖥️ | **لوحة فحص** | صفحة تطوير تقرأ سجل أحداث التطبيق نفسه: الـ webhook الداخل، والقاعدة المطابقة، وطلب Graph الخارج، والحمولة. |
| 🔁 | **آمن مع إعادة المحاولة** | Meta تعيد إرسال الـ webhooks؛ معرّف الرسالة يُجاب مرة واحدة ويُحفظ عشر دقائق (`WA_DEDUPE_TTL`). |
| 🖼️ | **الوسائط في الاتجاهين** | إرسال صورة أو صوت أو فيديو أو مستند أو ملصق برابط https أو بمعرّف مرفوع؛ `client.uploadMedia()` يتحقق من أنواع Meta وحدود الحجم أولاً. الوسائط الداخلة تُقرأ، و`downloadMedia()` ينزّلها ويرسل الرمز لخوادم Meta فقط، بحد للحجم، ويتحقق من sha256 الذي أعلنته Meta. |
| 🔘 | **أزرار وقوائم وروابط وموقع وتفاعلات** | حتى 3 أزرار رد، وقائمة حتى 10 صفوف، وزر رابط، ودبوس موقع، وتفاعل، ورد يقتبس رسالة العميل. كل منشئ في `src/messages.js` يطبّق حدود Meta الموثقة، فعنوان زر من 21 حرفاً يُرفض قبل الإرسال. |
| 🧩 | **كودك بجوار القواعد** | `WA_HANDLER=examples/handler.mjs`: دالة `onMessage(message, ctx)` تعمل قبل القواعد وترجع ردوداً أو لا شيء أو تترك القواعد ترد. المثال ينزّل صورة العميل ويتفاعل معها ويقتبسها. إن رمى الكود خطأً يُسجَّل وترد القواعد. |
| 🐳 | **Dockerfile بلا خطوة تثبيت** | `docker build -t wa-starter . && docker run --env-file .env -e HOST=0.0.0.0 -p 3000:3000 wa-starter`. الصورة `node:22-alpine` وهذا المستودع فقط، بمستخدم `node` وفحص صحة على `/health`. |
| 📝 | **WhatsApp Flows من الأول للآخر** | إرسال Flow (`kind: "flow"`)، واستقبال النموذج المكتمل في `message.flow.response`، والرد على نقطة البيانات المشفرة من Meta على `POST /flows`: RSA-OAEP-SHA256 وAES-128-GCM مع قلب الـ IV، والتحقق من التوقيع، و`421` و`427` و`432` حيث تتوقعها Meta، وفحوص الصحة يُرد عليها تلقائياً. `npm run flow-keys` ينشئ زوج مفاتيح 2048 بت ويرفع المفتاح العام؛ و`POST /mock/flow` يلعب دور Meta محلياً. |
| 🛍️ | **منتجات وكتالوج وطلبات** | منتج واحد، وقائمة منتجات حتى 30 صنفاً، ورسالة الكتالوج. السلة التي يرسلها العميل تصل في `message.order` بأصنافها وإجمالي لكل عملة، وقاعدة `order-received` المشحونة تؤكدها. |
| 👤 | **بطاقات جهات اتصال وقوالب أغنى** | إرسال بطاقات جهات الاتصال (مع فحص `wa_id` والبريد وتاريخ الميلاد) وقراءة ما يرسله العملاء. القوالب تأخذ ترويسة صورة أو فيديو أو PDF وقيماً لأزرار الرد السريع والرابط المتغير ونسخ الكود. |
| 🔒 | **الأسرار خارج السجلات** | كل سر مقنّع حيث يُطبع (آخر 4 أحرف على الأكثر)، ورمز الوصول لا يُخزَّن في سجل الأحداث، ووضع المحاكاة لا يلمس القيم الحقيقية في `.env`. |
| 🛡️ | **واجهة إرسال مقفولة افتراضياً** | في الوضع الحي ترفض `/api/send` و`/api/send-template` كل طلب حتى يُضبط `ADMIN_TOKEN`، ويُقارن الرمز في زمن ثابت. المدخلات الخاطئة ترجع `400` مع السبب قبل أن يصل شيء إلى Meta. |
| ⚡ | **Meta تأخذ الـ 200 أولاً** | الـ webhook يرد على Meta قبل إرسال الرد، فبطء Graph لا يسبب إعادة محاولة. الرسائل الموجهة لرقم آخر على نفس الحساب التجاري تُتجاهل. `WA_MARK_READ=true` يضيف علامتي القراءة ومؤشر الكتابة. |
| 📅 | **إصدار Graph ما زال يعمل** | `v26.0` افتراضياً. الإصدار `v21.0` الذي تستخدمه شروحات كثيرة يتوقف في 21 يناير 2027. |
| 🧾 | **أخطاء Meta مشروحة** | الإرسال الفاشل يرفع `GraphError` يحتفظ بحالة HTTP و`code` و`error_subcode` و`fbtrace_id` من Meta، ويضيف معنى الرمز وما يجب فعله: نحو 50 رمزاً بالعربية والإنجليزية (`explainError(code, { lang: 'ar' })`). الشرح نفسه يظهر في رد الـ API وفي سطر السجل لأي رسالة فشل تسليمها. |
| ✅ | **حالة التسليم لكل رسالة** | إشعارات Meta `sent` و`delivered` و`read` و`failed` تُحفظ على معرّف الرسالة ولا ترجع للخلف أبداً، و`GET /api/messages/:id` يجيب أين وصلت الرسالة. في وضع المحاكاة تصل العلامات وحدها، و`POST /mock/status` يمثّل فشلاً، وصفحة الفحص تعرض 🕓 ✓ ✓✓ و✗ مع السبب. |
| 💾 | **حالة تبقى بعد إعادة التشغيل** | `WA_STATE_FILE=data/state.json` يحفظ ذاكرة التكرار ونوافذ الـ 24 ساعة وطلبات الإيقاف والجلسات وحالة التسليم في ملف JSON واحد، يُكتب في ملف مؤقت ثم يُعاد تسميته فلا يترك الانهيار نصف ملف. ومن دونه يبقى كل شيء في الذاكرة كما كان. |
| 🙅 | **STOP وSTART مدمجان** | "stop" و"unsubscribe" و"إلغاء" وبقية `WA_OPT_OUT_KEYWORDS` تسجّل الرقم كمُلغى الاشتراك وترد مرة واحدة، قبل أن يرى كودك أو القواعد الرسالة؛ وأي قالب لذلك الرقم يُرفض بـ `409` حتى يكتب العميل "start". |
| 🗣️ | **جلسات للمحادثات متعددة الخطوات** | `ctx.session` في `onMessage` كائن لكل عميل يُحفظ بعد كل رسالة وتنتهي صلاحيته بعد `WA_SESSION_TTL` ثانية (يوم افتراضياً)؛ و`ctx.endSession()` يمسحه. |
| 🚦 | **إرسال مضبوط تحت حد Meta** | `WA_MAX_SENDS_PER_SECOND` (20 في الوضع الحي) يباعد بين الطلبات حتى لا تصطدم دفعة كبيرة بحد Meta، وإعادة المحاولة تشمل أيضاً الرمزين 2 و131016 اللذين توثقهما Meta كأخطاء مؤقتة. |
| 📦 | **مكتبة، مع الأنواع** | `npm install github:Saferico/whatsapp-cloud-api-starter` ثم `import { createApp } from 'whatsapp-cloud-api-starter'`. `app.handle` يركّب البوت داخل Express أو أي خادم `node:http`، و`createFetchHandler(app)` يجيب مسار Fetch API مثل route handler في Next.js، و`index.d.ts` فيه أنواع TypeScript مكتوبة يدوياً يترجمها الـ CI على استخدام حقيقي. الأمثلة في `examples/express.mjs` و`examples/nextjs-route.mjs`. |
| 🕘 | **مواعيد العمل داخل القواعد** | قسم `business_hours` في `config/rules.json` (المنطقة الزمنية، والساعات لكل يوم، وأيام الإجازة) و`"hours": "closed"` أو `"open"` على أي قاعدة. `{{opens_next}}` و`{{opens_next_ar}}` يملآن "today at 10:00" أو "السبت الساعة 10:00"، فقاعدة ما بعد المواعيد المشحونة تقول للعميل متى يرجع الفريق. |
| 🙋 | **تحويل المحادثة لشخص** | `"handoff": true` على قاعدة، أو `ctx.handoff()` في كودك، يسلّم المحادثة للفريق: البوت يسكت، وكل رسالة تُحفظ، و`GET /api/conversations` يعرض من ينتظر وماذا كتب. الفريق يرد بـ `POST /api/conversations/:number/reply` ويرجّع المحادثة بـ `/resume`، أو يستعيدها البوت بعد `WA_HANDOFF_TTL`. صفحة الفحص فيها الأزرار نفسها، وSTOP يعمل طول الوقت. |
| 📣 | **بث جماعي من ملف CSV** | `npm run broadcast -- --csv list.csv --template order_update --param "{{name}}"` أو `POST /api/broadcasts`: قالب متوافق عليه واحد لكل صف، بقيم ذلك الصف. الأرقام الخاطئة والمكررة ومن أرسل STOP والصفوف التي ينقصها عمود تُستبعد وتُعدّ؛ كل رسالة تُبنى قبل خروج أولها؛ الإرسال مضبوط السرعة؛ و`--dry-run` يعرض أول رسالة دون إرسال شيء. `GET /api/broadcasts/:id` يعطي المُرسل والواصل والمقروء والفاشل مع أسباب Meta. |
| 🔗 | **تمرير الأحداث لأنظمتك** | `WA_FORWARD_URL` يستقبل كل رسالة وحالة تسليم وتحويل وطلب إيقاف وبث منتهٍ بصيغة JSON، موقّعة في `X-Starter-Signature` بـ `WA_FORWARD_SECRET`، بعد الردود، بمهلة ومحاولة إعادة واحدة، فلا يؤخر نظام CRM بطيء أي عميل. |
| 📈 | **مقاييس** | `GET /metrics` بصيغة Prometheus: الرسائل الواردة، والإرسال حسب النوع، وأخطاء الإرسال حسب رمز Meta، وحالات التسليم، والتحويلات المفتوحة، وطلبات الإيقاف، ورسائل البث، ونتائج التمرير، وهل المحل مفتوح. خلف `ADMIN_TOKEN` مثل بقية الـ API. |
| 📍 | **طلب موقع العميل** | `kind: "location_request"` يعرض زر واتساب "إرسال الموقع"؛ والقاعدة المشحونة `share-location` تستخدمه لتسعير التوصيل، و`location-received` ترد على الموقع. |
| 📞 | **أكثر من رقم في تطبيق واحد** | `WA_PHONE_NUMBER_IDS` يضيف بقية أرقام حسابك التجاري. كل عميل يُرد عليه من الرقم الذي كتب إليه، ونافذة الـ 24 ساعة تُحسب لكل رقم كما تحسبها Meta، و`from` يختار الرقم لإرسال عبر الـ API أو لبث جماعي، و`"business_number"` يقصر قاعدة على خط واحد مثل المبيعات أو الدعم. |
| 🏷️ | **سجل العملاء والتصنيفات** | كل من يكتب يصبح جهة اتصال: الاسم، وأول وآخر رسالة، وأي رقم، وعدد الرسائل. `"tag": "lead"` على قاعدة أو `ctx.tag()` في الكود يصنّفه، و`GET /api/contacts?tag=lead` يعرضهم (أو `&format=csv` لجدول بيانات، مع تعطيل الخلايا التي تبدو كمعادلات)، والبث يمكن أن يذهب لجمهور مثل كل `vip` كتب خلال آخر 30 يوماً. |
| 📥 | **صندوق للفريق** | `/inbox` صفحة لمن يستلم المحادثات المحوّلة: من ينتظر وكم رسالة غير مقروءة، والمحادثة، وخانة الرد، والتصنيفات، و"رجّعها للبوت". لا تحمل الصفحة أي بيانات بنفسها؛ كل شيء يأتي من الـ API بـ `ADMIN_TOKEN`، ونص العميل يُعرض كنص فقط، أبداً كـ HTML. |
| 🔄 | **قواعد جديدة بلا إعادة تشغيل** | `POST /api/rules/reload` أو `kill -HUP` يقرأ `config/rules.json` من جديد، وفي وضع المحاكاة يكفي حفظ الملف. الملف الذي فيه خطأ يُرفض مع السبب وتستمر القواعد الحالية في الرد. |
| 🔐 | **HTTPS بأمر واحد** | `DOMAIN=bot.example.com docker compose up -d` يشغّل التطبيق خلف Caddy الذي يحصل على الشهادة التي يحتاجها webhook Meta ويجددها، مع ملف الحالة على volume. الـ CI يتحقق من ملف compose وإعدادات Caddy. |
| ⚙️ | **بلا أي حزمة** | `node:http` و`node:crypto` و`node:test`. في `package.json` قائمتا `dependencies` و`devDependencies` فارغتان. |

## أرقام مقيسة

كل رقم أدناه قيس على هذه الشجرة، على الجهاز المذكور تحت الجدول. و`npm run bench` يعيد قياس الثلاثة الأولى.

| ما | الرقم | كيف قيس |
| --- | --- | --- |
| حزمة الاختبارات | **147 اختباراً، 2.57 ثانية** | `npm test`، بتوقيت مشغّل اختبارات Node نفسه |
| من الإقلاع إلى أول `200` | **216.2 مللي ثانية** (وسيط 5 محاولات) | `node src/server.js --mock` في عملية جديدة، مع سؤال `/health` كل 2 مللي ثانية؛ المحاولات الخمس: 216.2 و192.6 و290.4 و187.0 و271.5 |
| من وصول الـ webhook إلى إرسال الرد | **2.6 مللي ثانية** (وسيط 20 محاولة) | `POST /webhook` موقّع على localhost، بتوقيت حتى عودة الاستجابة، والرد يمر عبر نسخة Graph المحلية |
| مطابقة القاعدة | **12.0 ميكروثانية لكل رسالة** | `matchRule` على القواعد السبع عشرة المشحونة، 1000 رسالة، مرور واحد |
| القواعد | **17** | معدودة من `config/rules.json` |
| اللغات | **7** ملفات README، وقواعد تطابق نصاً عربياً وإنجليزياً | الملفات في هذا المستودع |
| الكود | **4672 سطراً** في `src/` (JS وصفحة الفحص)، و2457 سطر اختبارات | `cat src/*.js src/*.html \| wc -l` و`cat test/*.js \| wc -l` |
| حزم وقت التشغيل | **0** | `package.json` بلا `dependencies` ولا `devDependencies`؛ ولا خطوة تنصيب |

الجهاز: 4 أنوية على Intel Xeon 2.30 GHz، ذاكرة 16 جيجابايت، Linux 6.18، Node 22.24.0. أرقام الزمن أرقام localhost مقابل النسخة المحلية: على الإنترنت تهيمن رحلة الذهاب والعودة إلى Meta عليها بمرتبتين أو ثلاث.

## كيف يعمل

المخطط أدناه مولَّد من شجرة الوحدات بواسطة `docs/gen-architecture.mjs`: العُقد هي الملفات في هذا المستودع والأسهم هي الاستيرادات الموجودة فعلاً بينها. واختبار يفشل إذا صار قديماً. المخطط نفسه مع عدد أسطر كل وحدة في [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

بالكلمات: Meta ترسل إلى `/webhook`، و`src/webhook.js` يفحص التوقيع على البايتات الخام ويحلّل الحمولة، و`src/app.js` يسأل `src/rules.js` عن أول قاعدة مطابقة، و`src/whatsapp.js` يرسل الرد إلى Graph API أو إلى `src/mock-graph.js` في وضع المحاكاة. و`src/inspector.html` يقرأ فقط سجل الأحداث الذي يكتبه `src/app.js`.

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

ثلاث قواعد تحمل التصميم:

1. **التوقيع يُفحص على البايتات، لا على كائن محلَّل.** `verifySignature` يعمل قبل `JSON.parse`، لأن إعادة تسلسل الجسم تغيّر الـ HMAC ولن يطابق الفحص أبداً في الإنتاج.
2. **النسخة المحلية وسيلة نقل، لا فرع في الكود.** في وضع المحاكاة يتحدث التطبيق إلى خادم HTTP محلي حقيقي يجيب كما يجيب Graph API، فيكون مسار الإرسال هو الكود نفسه في الوضعين.
3. **القواعد بيانات.** `config/rules.json` يُتحقق منه عند الإقلاع بخطأ مسمّى لكل خطأ، والقاعدة لا تجيب إلا بنص أو قالب. ولا شيء في الملف قابل للتنفيذ.

## الانتقال إلى الإنتاج

1. أنشئ تطبيق Meta مع منتج WhatsApp، وانسخ **Phone number ID** و**الرمز المؤقت** و**App secret** إلى `.env` (انظر `.env.example`) مع `WA_MODE=live`. اضبط `ADMIN_TOKEN` على نص عشوائي طويل إذا أردت استخدام واجهة الإرسال؛ بدونه يبقيها الوضع الحي مقفولة.
2. ضع الخادم خلف رابط HTTPS عام. Meta لا تنادي إلا HTTPS، وتنادي المسار الذي تكتبه بالضبط.
3. في إعدادات WhatsApp داخل التطبيق، اجعل رابط الـ callback هو `https://your-host/webhook` ورمز التحقق نفس نص `WA_VERIFY_TOKEN`. Meta تنادي `GET /webhook` فوراً، والتطبيق يجيب بالتحدّي.
4. اشترك في حقل `messages`، ثم أرسل رسالة إلى رقم الاختبار. يصل الرد عبر Graph API.

لـ WhatsApp Flows التي تتصل بخادمك، شغّل `npm run flow-keys -- --upload` مرة واحدة: يكتب زوج المفاتيح في `keys/` (يتجاهله git)، ويرفع المفتاح العام لرقمك، ويخبرك بضبط `WA_FLOW_PRIVATE_KEY`. ثم وجّه نقطة الـ Flow إلى `https://your-host/flows`.

خارج نافذة خدمة العملاء (24 ساعة) يرفض Meta النص الحر. لهذا توجد قاعدة القالب: القالب يجب أن يُعتمد في WhatsApp Manager أولاً، و`order_update` هنا مثال على الشكل، لا قالب موجود على حسابك.

## ما هذا ليس

- **ليس منصة بوتات.** عملية واحدة لأرقام حساب تجاري واحد، وملف قواعد واحد. لا توجيه متعدد المستأجرين ولا قاعدة بيانات؛ صندوق الفريق وصفحة الفحص هما الصفحتان الوحيدتان.
- **ليس مدير قوالب.** يرسل القوالب، ولا ينشئها ولا يقدّمها للاعتماد.
- **ليس مخزن وسائط.** الوسائط تُنزَّل عند الطلب وتُسلَّم لكودك؛ لا شيء يُخزَّن أو يُفرَّغ إلى نص نيابة عنك.
- **ليس قاعدة بيانات.** `WA_STATE_FILE` ملف JSON واحد لعملية واحدة، وسجل الأحداث يبقى في الذاكرة. تشغيل عدة نسخ خلف موازن أحمال يحتاج مخزناً مشتركاً تضيفه أنت.
- **ليس أداة امتثال.** سجلات الموافقة ونافذة الـ 24 ساعة وقواعد التجارة في Meta مسؤوليتك؛ التطبيق يشرح أين تنطبق ولا يمكنه فرضها عنك.
- **ليس كل Graph API.** يغطي النص، والقوالب بترويسات وسائط وقيم أزرار، والوسائط، وأزرار الرد، والقوائم، وزر الرابط، وWhatsApp Flows، ورسائل المنتجات والكتالوج، والطلبات، وبطاقات جهات الاتصال، والموقع، والتفاعلات، وإشعار القراءة ومؤشر الكتابة. المكالمات والمدفوعات والمجموعات ونقاط إدارة الحساب (إنشاء القوالب وتسجيل الأرقام) غير منفذة.

## خطة الطريق

العنصر المؤشَّر موجود في هذا الإصدار مع اختباراته؛ وغير المؤشَّر ليس منجزاً.

- [x] الوسائط: تنزيل صورة أو رسالة صوتية داخلة، ورفع وإرسال واحدة (1.2)
- [x] الردود التفاعلية: أزرار وقوائم، داخلة وخارجة (1.2)
- [x] شكل قالب ثانٍ بمعامل في الترويسة وزر رابط (1.3)
- [x] حالة تبقى بعد إعادة التشغيل: ذاكرة التكرار ونوافذ الـ 24 ساعة وطلبات الإيقاف والجلسات وحالة التسليم في ملف JSON واحد (1.4)
- [x] الاستخدام كمكتبة، مع أنواع TypeScript ومحوّلات لـ Express ومسارات Fetch API (1.4)
- [x] مواعيد العمل، وتحويل المحادثة لشخص، والبث من CSV، وتمرير الأحداث، والمقاييس (1.5)
- [ ] مخزن SQLite أو Redis لعدة نسخ من التطبيق
- [x] مسار `docker compose up` ينهي TLS أمام التطبيق (1.6)
- [x] أكثر من رقم في تطبيق واحد، وسجل العملاء والتصنيفات، وصندوق للفريق، وإعادة تحميل القواعد بلا إعادة تشغيل (1.6)
- [x] قواعد تقرأ من قائمة ردود صغيرة بدل مطابقة النص فقط (1.2)

دليل أطول، بمثال مشروح وأسئلة شائعة وحل للمشكلات، في [docs/GUIDE.md](docs/GUIDE.md).

## المساهمة

```bash
npm test          # 147 اختباراً، من ثانيتين لثلاث
npm run mock      # التطبيق ولوحة الفحص على http://127.0.0.1:3000
npm run bench     # إعادة قياس أرقام هذا الملف
```

حزمة الاختبارات هي العقد. إذا غيّرت شكل قاعدة، أضف اختبارها بجانب البقية؛ وإذا غيّرت رقماً في هذا الملف، أعد قياسه في الطلب نفسه. قواعد البيت: صفر حزم وقت تشغيل، وميزة واحدة لكل طلب، وفحص التوقيع يبقى على الجسم الخام. انظر [CONTRIBUTING.md](CONTRIBUTING.md).

## المجتمع

- **Issues** مكان الإبلاغ عن خطأ أو السؤال أو اقتراح ميزة. لا Discord ولا غرفة دردشة ولا قائمة بريدية: هذا المشروع لا يدّعي مجتمعاً لا يملكه.
- **الأمان:** إن وجدت طريقة لجعل التطبيق يفعل ما لا ينبغي، افتح issue يصف الأثر بلا استغلال جاهز، وسيُرتَّب قناة خاصة.

## الترخيص

MIT. انظر [LICENSE](LICENSE).
