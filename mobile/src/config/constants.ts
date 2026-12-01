// Both APIs are on the Render service that is actually online.
// api.billnest.space has no DNS record, so login failed with "Network Error".
export const PRODUCTION_API_ORIGIN = 'https://hostel-management-ahtd.onrender.com';
export const PRODUCTION_AUTH_URL = `${PRODUCTION_API_ORIGIN}/auth`;
export const PRODUCTION_API_URL = `${PRODUCTION_API_ORIGIN}/api/v1`;

export const config = {
  appName: 'HostelOS',
  version: '1.0.0',
  // Default to deployed Render cloud backends
  authBaseUrl: PRODUCTION_AUTH_URL,
  apiBaseUrl: PRODUCTION_API_URL,
  
  // Geofence constraints
  maxGpsAccuracyMeters: 30.0,
  maxLocationAgeSeconds: 30,
  qrExpirySeconds: 45,

  // Razorpay (live/test key_id is fetched dynamically from backend /payments/create-order)
  razorpayKeyId: '',

  // Dynamic server endpoint updaters
  updateEndpoints(authUrl: string, apiUrl: string) {
    this.authBaseUrl = authUrl.trim();
    this.apiBaseUrl = apiUrl.trim();
  },

  updateHost(newHost: string) {
    if (newHost.startsWith('http://') || newHost.startsWith('https://')) {
      this.authBaseUrl = `${newHost}/auth`;
      this.apiBaseUrl = `${newHost}/api/v1`;
    } else {
      this.authBaseUrl = `http://${newHost}:5001/auth`;
      this.apiBaseUrl = `http://${newHost}:8000/api/v1`;
    }
  },

  resetToProduction() {
    this.authBaseUrl = PRODUCTION_AUTH_URL;
    this.apiBaseUrl = PRODUCTION_API_URL;
  }
};
