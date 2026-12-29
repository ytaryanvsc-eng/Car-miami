export interface CapacitorConfig {
  appId: string;
  appName: string;
  webDir: string;
  backgroundColor: string;
  android: {
    allowMixedContent: boolean;
    backgroundColor: string;
    webContentsDebuggingEnabled: boolean;
  };
  server: {
    androidScheme: string;
    cleartext: boolean;
  };
}

const config: CapacitorConfig = {
  appId: 'com.biscaynedrive.game',
  appName: 'Biscayne Drive',
  webDir: 'dist',
  backgroundColor: '#0b1220',
  android: {
    allowMixedContent: true,
    backgroundColor: '#0b1220',
    webContentsDebuggingEnabled: false,
  },
  server: {
    androidScheme: 'https',
    cleartext: false,
  },
};

export default config;
