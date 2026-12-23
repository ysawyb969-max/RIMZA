# RIMZA — الباصرة الملكية

تطبيق ويب متجاوب وقابل للتثبيت (PWA) لحساب الباصرة الملكية بواجهة عربية كاملة واتجاه RTL.

## الميزات

- واجهة ملكية فاخرة متجاوبة مع iOS وAndroid وأجهزة الكمبيوتر، مع دعم `100dvh` ومناطق `safe-area-inset`.
- لعب أوفلاين ضد بوتات ذكية بلاعبين أو أربعة لاعبين وفريقين.
- قوانين الباصرة: 54 ورقة، القانونان A/B، الباصرة، نقاط الدورة 36، والفوز عند 110 مع الجولة الفاصلة.
- تثبيت التطبيق على الشاشة الرئيسية والعمل دون إنترنت عبر `manifest.json` وService Worker.
- خطوط Amiri وCairo محلية، وأربعة ثيمات للطاولة، وثلاثة أوجه وأربعة ظهور للأوراق.
- مؤثرات صوتية مولّدة عبر Web Audio API مع زر كتم ومستوى صوت ودعم أول لمسة في Safari.
- حفظ الاسم والصورة الرمزية والمظهر والصوت والإحصاءات محليًا في `localStorage`.
- Firebase Auth عبر Google وبالبريد وكلمة المرور، مع حفظ ملفات المستخدمين في Firestore.
- غرف لعب خاصة وعامة ومطابقة سريعة وإحصاءات عبر Cloud Firestore.
- مجلس RIMZA: منشورات وتعليقات وإعجابات ورفع صور وفيديوهات عبر Firebase Storage.
- Firebase Cloud Messaging للإشعارات مع Service Worker خاص ومفاتيح VAPID اختيارية.
- الأوراق في حالة اللعب الأونلاين معرّفات مثل `7_hearts` و`joker_color` فقط، منفصلة عن التصميم.

## التثبيت والبناء عبر npm

```bash
npm install
npm run build
npm test
```

`npm run build` يستخدم esbuild لتجميع Firebase SDK والتطبيق في `dist/app.js`. ملف الحزمة الناتج مُضمّن لأن الاستضافة static ولا تحتاج خطوة build عند النشر.

للتشغيل محليًا بعد البناء:

```bash
python3 -m http.server 8080
```

ثم افتح `http://localhost:8080`.

## إعداد Firebase

1. فعّل providers Google وEmail/Password من Authentication.
2. أنشئ Cloud Firestore وFirebase Storage وCloud Messaging.
3. أضف نطاق موقعك إلى Authorized domains.
4. أضف `apiKey` و`messagingVapidKey` محليًا عند الحاجة. لبناء Capacitor انسخ الملف إلى `firebase-config.local.js` وعبئه هناك؛ الملف مستثنى من Git. **لا تcommit أي مفاتيح API أو VAPID إلى المستودع العام.**
5. بعد مراجعة قواعد الأمان والموافقة عليها، انشرها:

```bash
firebase deploy --only firestore:rules
firebase deploy --only storage
```

أو الصق محتوى `firestore.rules` و`storage.rules` في Console Firebase مباشرة.

الربط الفعلي والاختبار على مشروعك يحتاج `apiKey` صالحًا وخدمات مفعّلة وقواعد منسوخة. اختبارات `npm test` تشمل تهيئة SDK بنماذج تجريبية ولا تتصل بمشروع حقيقي.

اللعب الأوفلاين لا يحتاج Firebase ويعمل دون إنترنت بعد أول تحميل.

## Capacitor للأندرويد وiOS

المشروعان `android/` و`ios/` مُجهزان عبر Capacitor 8 مع Firebase Authentication وMessaging. الهوية المقترحة `com.rimza.royalbasira`. بعد تعديل الويب نفّذ `npm run capacitor:sync`، وتفاصيل Firebase والتوقيع وAPK/AAB/IPA في `NATIVE_SETUP.md`.

## التثبيت

على iPhone/iPad استخدم Safari ← مشاركة ← إضافة إلى الشاشة الرئيسية. على Android استخدم قائمة المتصفح ← تثبيت التطبيق. يتطلب التثبيت خدمة HTTPS أو `localhost`.
