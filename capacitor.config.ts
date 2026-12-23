import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.rimza.royalbasira',
  appName: 'RIMZA',
  webDir: 'public',
  backgroundColor: '#062018',
  server: {
    androidScheme: 'https'
  },
  plugins: {
    FirebaseAuthentication: {
      authDomain: 'rimza-8574c.firebaseapp.com',
      skipNativeAuth: true,
      providers: ['google.com']
    },
    FirebaseMessaging: {
      presentationOptions: ['alert', 'badge', 'sound']
    }
  },
  experimental: {
    ios: {
      spm: {
        packageOptions: {
          '@capacitor-firebase/messaging': {
            symlink: true
          },
          '@capacitor-firebase/authentication': {
            symlink: true
          }
        }
      }
    }
  }
};

export default config;
