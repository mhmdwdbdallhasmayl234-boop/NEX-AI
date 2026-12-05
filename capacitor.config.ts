import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: process.env.NEX_ANDROID_APP_ID || 'dev.workers.mhmdwdbdallhasmayl234.nex_robin_2026.twa',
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
