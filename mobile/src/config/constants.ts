// Production hosts (Auth Service = api.billnest.space, Main FastAPI Backend = api3.billnest.space)
export const PRODUCTION_AUTH_ORIGIN = 'https://api.billnest.space'.replace(/\/+$/, '');
export const PRODUCTION_API_ORIGIN = 'https://api3.billnest.space'.replace(/\/+$/, '');
export const PRODUCTION_AUTH_URL = `${PRODUCTION_AUTH_ORIGIN}/auth`;
export const PRODUCTION_API_URL = `${PRODUCTION_API_ORIGIN}/api/v1`;

function normalizeBase(url: string) {
  return url.trim().replace(/\/+$/, '');
}

export const config = {
  appName: 'HostelOS',
  version: '1.0.0',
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
    this.authBaseUrl = normalizeBase(authUrl);
    this.apiBaseUrl = normalizeBase(apiUrl);
  },

  updateHost(newHost: string) {
    const host = normalizeBase(newHost);
    if (host.startsWith('http://') || host.startsWith('https://')) {
      this.authBaseUrl = `${host}/auth`;
      this.apiBaseUrl = `${host}/api/v1`;
    } else {
      this.authBaseUrl = `http://${host}:5001/auth`;
      this.apiBaseUrl = `http://${host}:8000/api/v1`;
    }
  },

  resetToProduction() {
    this.authBaseUrl = PRODUCTION_AUTH_URL;
    this.apiBaseUrl = PRODUCTION_API_URL;
  }
};
