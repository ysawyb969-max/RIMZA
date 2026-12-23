import test from 'node:test';
import assert from 'node:assert/strict';
import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';

test('npm Firebase SDK initializes Auth, Firestore and Storage with runtime config', () => {
  const app = initializeApp({
    apiKey: 'test-only-key',
    authDomain: 'example.firebaseapp.com',
    projectId: 'example-project',
    storageBucket: 'example.appspot.com',
    messagingSenderId: '123456789',
    appId: 'test-app-id'
  }, 'rimza-sdk-test');
  assert.equal(app.options.projectId, 'example-project');
  assert.equal(getAuth(app).app, app);
  assert.equal(getFirestore(app).app, app);
  assert.equal(getStorage(app).app, app);
});
