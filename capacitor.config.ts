import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: process.env.NEX_ANDROID_APP_ID || 'com.nexai.preview',
  appName: 'NEX AI',
  webDir: 'www',
  bundledWebRuntime: false,
  android: {
    allowMixedContent: false
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1200,
      backgroundColor: '#090E1B',
      showSpinner: false
    },
    StatusBar: {
      backgroundColor: '#0B1020',
      style: 'DARK'
    }
  }
};

export default config;
