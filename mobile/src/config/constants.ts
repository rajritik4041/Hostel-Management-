import { Platform } from 'react-native';

// For Android emulator, 10.0.2.2 maps to host PC localhost
// For physical Android device or iOS simulator, change to your PC's LAN IP (e.g. 192.168.1.100)
const DEFAULT_HOST = Platform.OS === 'android' ? '10.0.2.2' : 'localhost';

export const config = {
  appName: 'HostelOS',
  version: '1.0.0',
  authBaseUrl: `http://${DEFAULT_HOST}:5001/auth`,
  apiBaseUrl: `http://${DEFAULT_HOST}:8000/api/v1`,
  
  // Geofence constraints
  maxGpsAccuracyMeters: 30.0,
  maxLocationAgeSeconds: 30,
  qrExpirySeconds: 45,

  // Razorpay
  razorpayKeyId: 'rzp_test_placeholder_key',

  // College host URL updater for dynamic live configuration
  updateHost(newHost: string) {
    this.authBaseUrl = `http://${newHost}:5001/auth`;
    this.apiBaseUrl = `http://${newHost}:8000/api/v1`;
  }
};
