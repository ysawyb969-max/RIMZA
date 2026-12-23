import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');

test('Android application identity matches the Firebase package', () => {
  const gradle = read('../android/app/build.gradle');
  assert.match(gradle, /namespace = "com\.rimza\.royalbasira"/);
  assert.match(gradle, /applicationId "com\.rimza\.royalbasira"/);
});

test('Android manifest declares permissions before the application and supports RTL', () => {
  const manifest = read('../android/app/src/main/AndroidManifest.xml');
  const application = manifest.indexOf('<application');
  assert.ok(application > 0);
  assert.ok(manifest.indexOf('android.permission.INTERNET') < application);
  assert.ok(manifest.indexOf('android.permission.POST_NOTIFICATIONS') < application);
  assert.match(manifest, /android:supportsRtl="true"/);
});

test('Android and local Firebase secrets are excluded from Git', () => {
  const androidIgnore = read('../android/.gitignore');
  for (const pattern of ['google-services.json', 'local.properties', 'keystore.properties', '*.jks', '*.keystore']) {
    assert.ok(androidIgnore.includes(pattern), pattern);
  }
  const rootIgnore = read('../.gitignore');
  assert.ok(rootIgnore.includes('firebase-config.local.js'));
});

test('Firebase web config does not commit API or VAPID values', () => {
  const config = read('../firebase-config.js');
  assert.match(config, /apiKey:\s*''/);
  assert.match(config, /messagingVapidKey:\s*''/);
});
