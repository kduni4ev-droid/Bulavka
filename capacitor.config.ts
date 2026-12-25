import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.bulavka.sewing',
  appName: 'Булавка',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
};

export default config;
