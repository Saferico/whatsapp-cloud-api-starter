/**
 * Meta's WhatsApp error codes, in words a person can act on, in English and Arabic.
 * Titles follow Meta's "Error codes" reference; the advice is that page's, shortened.
 * `retry` says whether trying the same request again later can work.
 */

const E = (title, en, ar, retry = false) => ({ title, en, ar, retry });

export const ERROR_CODES = {
  0: E('Authentication failed', 'The access token expired, was revoked, or the app was blocked. Make a new token.', 'رمز الوصول انتهى أو اتلغى. اعمل رمز جديد.'),
  1: E('Invalid request or server error', 'Check Meta\'s status page; if there is no outage, check the request against the reference.', 'راجع صفحة حالة Meta، ولو مفيش عطل راجع شكل الطلب.'),
  2: E('Service temporarily unavailable', 'Meta is down or overloaded. Try again shortly.', 'خدمة Meta واقفة أو عليها ضغط. جرّب تاني بعد شوية.', true),
  3: E('Capability or permissions issue', 'The token is missing a permission. Check it in the access token debugger.', 'الرمز ناقصه صلاحية. راجعه في أداة فحص الرموز.'),
  4: E('App rate limit reached', 'Too many calls from this app. Slow down and try again later.', 'التطبيق وصل لحد عدد الطلبات. هدّي السرعة وجرّب بعدين.', true),
  10: E('Permission not granted', 'A permission is missing or was removed, or the number is not eligible.', 'صلاحية ناقصة أو اتشالت، أو الرقم مش مؤهل.'),
  33: E('Phone number deleted', 'The business phone number was deleted. Check WA_PHONE_NUMBER_ID.', 'رقم البيزنس اتمسح. راجع WA_PHONE_NUMBER_ID.'),
  100: E('Invalid parameter', 'A parameter is unsupported, misspelled, too long or for the wrong id. Check the request.', 'فيه parameter غلط أو مكتوب غلط أو أطول من المسموح.'),
  190: E('Access token expired', 'Make a new access token. A system user token does not expire like the temporary one.', 'رمز الوصول انتهى. اعمل رمز جديد، ورمز system user مش بيخلص زي المؤقت.'),
  200: E('No valid access token', 'The request had no usable access token.', 'الطلب من غير رمز وصول صالح.'),
  368: E('Account restricted for a policy violation', 'Meta restricted the account. Review the policy enforcement notice in WhatsApp Manager.', 'Meta قيدت الحساب بسبب مخالفة سياسة. راجع الإشعار في WhatsApp Manager.'),
  80007: E('Business account rate limit reached', 'This WhatsApp Business Account made too many calls. Try again later.', 'الحساب التجاري وصل لحد الطلبات. جرّب بعدين.', true),
  130403: E('You blocked this customer', 'This business has blocked the customer on WhatsApp. Unblock them first.', 'إنت عامل بلوك للعميل ده على واتساب. شيل البلوك الأول.'),
  130429: E('Throughput limit reached', 'Messages are going out faster than this number allows. Slow down; it is retried for you.', 'الإرسال أسرع من المسموح للرقم. هدّي السرعة، والستارتر بيعيد المحاولة.', true),
  130472: E('Held back as part of a Meta experiment', 'Meta did not send this marketing message as part of an experiment. Nothing to fix.', 'Meta ما بعتتش الرسالة دي ضمن تجربة عندها. مفيش حاجة تتصلح.'),
  130497: E('Country not allowed', 'This account cannot message users in that country for its business category.', 'الحساب مش مسموحله يبعت للدولة دي حسب نوع النشاط.'),
  131000: E('Unknown error', 'Meta could not say why. Try again; if it keeps failing, open a support ticket.', 'Meta ما قالتش السبب. جرّب تاني، ولو استمر افتح تذكرة دعم.', true),
  131005: E('Permission not granted', 'Check the token\'s permissions in the access token debugger.', 'راجع صلاحيات الرمز في أداة الفحص.'),
  131008: E('Required parameter missing', 'The request is missing a required field.', 'الطلب ناقصه حقل مطلوب.'),
  131009: E('Parameter value not valid', 'A value is not one Meta accepts (an id, a type, a length).', 'فيه قيمة Meta مش بتقبلها (id أو نوع أو طول).'),
  131016: E('Service temporarily unavailable', 'A Meta service is down. Try again shortly.', 'خدمة عند Meta واقفة. جرّب تاني بعد شوية.', true),
  131021: E('Sender and recipient are the same number', 'You cannot message your own business number.', 'مينفعش تبعت لرقم البيزنس نفسه.'),
  131026: E('Message undeliverable', 'The number is not on WhatsApp, has not accepted the terms, or runs a very old version.', 'الرقم مش على واتساب، أو ما وافقش على الشروط، أو نسخته قديمة جداً.'),
  131031: E('Account locked or data mismatch', 'The account is restricted, or data such as the two-step PIN did not match.', 'الحساب مقيد، أو بيانات زي PIN التحقق بخطوتين مش مطابقة.'),
  131037: E('Display name not approved', 'This number needs an approved display name before it can send.', 'الرقم محتاج اسم عرض متوافق عليه قبل ما يبعت.'),
  131042: E('Payment problem', 'There is a problem with the account\'s payment method. Check billing in Business Manager.', 'فيه مشكلة في وسيلة الدفع بتاعة الحساب. راجعها في Business Manager.'),
  131045: E('Number not registered', 'Register the phone number before sending from it.', 'سجّل الرقم الأول قبل ما تبعت منه.'),
  131047: E('24-hour window closed', 'More than 24 hours since the customer last wrote. Send an approved template instead.', 'عدّى أكتر من 24 ساعة على آخر رسالة من العميل. ابعت قالب متوافق عليه.'),
  131048: E('Spam rate limit', 'This number\'s quality limits how many messages it can send. Check its quality in WhatsApp Manager.', 'جودة الرقم بتحدد عدد الرسايل. راجع الجودة في WhatsApp Manager.'),
  131049: E('Held back for ecosystem health', 'Meta did not deliver this marketing template to protect engagement. Wait 24 hours before trying again.', 'Meta ما وصلتش القالب التسويقي ده عشان صحة التفاعل. استنى 24 ساعة قبل ما تعيد.'),
  131050: E('Customer stopped marketing messages', 'The customer chose not to receive marketing from you. Do not retry.', 'العميل اختار يوقف الرسايل التسويقية منك. ماتعيدش.'),
  131051: E('Unsupported message type', 'Meta does not support this message type here.', 'نوع الرسالة ده مش مدعوم هنا.'),
  131052: E('Customer\'s media could not be downloaded', 'Ask the customer to send the file again another way.', 'اطلب من العميل يبعت الملف تاني بطريقة تانية.'),
  131053: E('Media upload error', 'The media id is unknown or the file type is not supported.', 'الـ media id مش معروف أو نوع الملف مش مدعوم.'),
  131056: E('Too many messages to this customer', 'Too many messages to the same number in a short time. Wait before writing to them again.', 'رسايل كتير لنفس الرقم في وقت قصير. استنى شوية قبل ما تكلمه تاني.'),
  131057: E('Account in maintenance', 'The business account is in maintenance mode. Try again later.', 'الحساب في وضع صيانة. جرّب بعدين.', true),
  131064: E('Template category limit', 'The account hit a messaging limit for misclassified templates. Fix the template categories.', 'الحساب وصل لحد بسبب تصنيف قوالب غلط. صلّح تصنيفات القوالب.'),
  132000: E('Template parameter count mismatch', 'Send one value for every variable in the template.', 'ابعت قيمة لكل متغير في القالب.'),
  132001: E('Template not found or not approved', 'Check the template\'s name, language code and approval status.', 'راجع اسم القالب وكود اللغة وإنه متوافق عليه.'),
  132005: E('Translated text too long', 'The template\'s translation is too long. Shorten it in WhatsApp Manager.', 'ترجمة القالب أطول من المسموح. اختصرها في WhatsApp Manager.'),
  132007: E('Template breaks a policy', 'The template content violates a WhatsApp policy. Revise it.', 'محتوى القالب مخالف لسياسة واتساب. عدّله.'),
  132012: E('Template parameter format wrong', 'A variable\'s value is not in the format the template defines.', 'قيمة متغير مش بنفس الشكل المحدد في القالب.'),
  132015: E('Template paused', 'The template is paused for low quality. Improve it and wait for approval.', 'القالب متوقف لجودة ضعيفة. حسّنه واستنى الموافقة.'),
  132016: E('Template disabled', 'The template was paused too many times and is now disabled. Make a new one.', 'القالب اتوقف مرات كتير واتعطل نهائياً. اعمل قالب جديد.'),
  132068: E('Flow blocked', 'The Flow is blocked. Fix it in the Flow builder.', 'الـ Flow متعطل. صلّحه في Flow Builder.'),
  132069: E('Flow throttled', 'The Flow is throttled: 10 messages with it went out in the last hour. Fix the Flow.', 'الـ Flow متحدد: اتبعت بيه 10 رسايل في آخر ساعة. صلّحه.'),
  133010: E('Number not registered on the platform', 'Register the phone number on the WhatsApp Business Platform.', 'سجّل الرقم على WhatsApp Business Platform.'),
  134011: E('Payments terms not accepted', 'Accept the WhatsApp Payments terms using the link in the error.', 'وافق على شروط WhatsApp Payments من اللينك اللي في الخطأ.'),
  135000: E('Unknown parameter error', 'Something in the request\'s parameters is wrong. Check the syntax.', 'فيه حاجة غلط في parameters الطلب. راجع الكتابة.'),
};

/** { code, title, hint, retry } for a Meta error code, or null when the code is not in the table. */
export function explainError(code, { lang = 'en' } = {}) {
  const number = Number(code);
  let entry = ERROR_CODES[number];
  if (!entry && number >= 200 && number <= 299) entry = ERROR_CODES[200];
  if (!entry) return null;
  return { code: number, title: entry.title, hint: lang === 'ar' ? entry.ar : entry.en, retry: entry.retry };
}
