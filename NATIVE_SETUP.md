# RIMZA Native Setup — Capacitor

## الهوية المقترحة

- Android `applicationId`: `com.rimza.royalbasira`
- iOS `bundleIdentifier`: `com.rimza.royalbasira`
- اسم التطبيق: `RIMZA`

تحقق من توفر الهوية في Play Console وApp Store قبل النشر؛ لم يتم نشر أي تطبيق أو دمج أي فرع.

## البنية المضافة

يتطلب Capacitor 8 نسخة Node.js 22 أو أحدث.

- `capacitor.config.ts`
- `scripts/build.mjs`
- `public/`: نسخة الويب المستخدمة داخل Capacitor، مع الحفاظ على PWA في الجذر.
- `android/`: مشروع Android Capacitor كامل.
- `ios/`: مشروع Xcode Capacitor كامل وSwift Package Manager.
- `@capacitor-firebase/authentication` و`@capacitor-firebase/messaging` للإعداد Native.

## أوامر البناء

```bash
npm install
npm run build
npm test
npm run capacitor:sync
```

بعد أي تعديل على الويب أو Firebase، نفّذ `npm run capacitor:sync` مرة أخرى.

## Android

1. ثبّت JDK 17 أو أحدث وAndroid SDK 36 وضبط `ANDROID_HOME`.
2. نزّل `google-services.json` من Firebase Console وضعّه في `android/app/google-services.json`. الملف مستثنى من Git؛ `google-services.json.example` مجرد قالب.
3. فعّل Google Sign-In وأضف عميل OAuth أندرويد مع `com.rimza.royalbasira` وSHA-1 الخاص بمفتاح توقيعك.
4. للتوقيع Release انسخ `android/keystore.properties.example` إلى `android/keystore.properties` واملأ القيم محليًا. ملف properties وملفات Keystore مستثنى من Git.
5. من مجلد `android`:

```bash
./gradlew assembleDebug
./gradlew assembleRelease
./gradlew bundleRelease
```

## iOS

1. افتح `ios/App/App.xcodeproj` على macOS مع Xcode 16.3 أو أحدث.
2. نزّل `GoogleService-Info.plist` من Firebase Console وضعّه في `ios/App/App/GoogleService-Info.plist` وأضفه إلى هدف App في Xcode إذا لم يُضف تلقائيًا. الملف مستثنى من Git؛ النسخة `.example` قالب فقط.
3. من **Signing & Capabilities** اختر فريقك و`com.rimza.royalbasira`، وفعّل **Push Notifications**.
4. ارفع APNs Auth Key أو Certificate إلى Firebase Cloud Messaging.
5. اختر **Release** و**Apple Distribution** ثم **Archive** لإنتاج IPA. التوقيع والفريق يتمان يدويًا في Xcode.

## Firebase Web وCapacitor

- أضف `apiKey` و`messagingVapidKey` محليًا إلى `firebase-config.js` للويب؛ لا ترفعهما إلى المستودع.
- فعّل Google وEmail/Password Authentication وFirestore وStorage وCloud Messaging.
- انشر `firestore.rules` و`storage.rules` وأضف نطاق الويب إلى Authorized domains.
- داخل Capacitor يستخدم Google Sign-In المسار Native عبر `skipNativeAuth: true` ثم ينشئ credential الخاص بـ Firebase JS SDK. Firestore وStorage يستمران عبر SDK الويب داخل WebView.

## نتائج البناء والمتطلبات المتبقية

- نجح بناء الويب ومشروع Android، وأنشئ `app-debug.apk` و`app-release-unsigned.apk` و`app-release.aab` داخل `android/app/build/outputs/`.
- ملفات Release غير موقّعة حتى يُنشئ المستخدم Keystore محليًا ويعبئ `android/keystore.properties`؛ لم تُقدَّم أي كلمات مرور أو مفاتيح خاصة إلى المستودع.
- مشروع iOS مُنشأ ومزامَن، لكن إنتاج IPA يتطلب macOS وXcode وCocoaPods أو Swift Package Manager وتوقيع Apple Distribution؛ البيئة الحالية Linux ولا تحتوي Xcode.
- لم يُختبر Auth أو Firestore أو Storage أو FCM على جهاز native. يبقى المطلوب: تعبئة مفاتيح الويب محليًا، وتفعيل الخدمات ونشر القواعد، وإضافة عملاء OAuth، وملف `GoogleService-Info.plist` وإعداد APNs لـ iOS، ثم اختبار على جهازين حقيقيين.
