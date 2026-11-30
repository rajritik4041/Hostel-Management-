// Secure Token Storage Abstraction
let memoryStorage: Record<string, string> = {};

export const authStorage = {
  async setTokens(accessToken: string, refreshToken: string): Promise<void> {
    memoryStorage['access_token'] = accessToken;
    memoryStorage['refresh_token'] = refreshToken;
  },

  async getAccessToken(): Promise<string | null> {
    return memoryStorage['access_token'] || null;
  },

  async getRefreshToken(): Promise<string | null> {
    return memoryStorage['refresh_token'] || null;
  },

  async setUserData(userData: any): Promise<void> {
    memoryStorage['user_data'] = JSON.stringify(userData);
  },

  async getUserData(): Promise<any | null> {
    const raw = memoryStorage['user_data'];
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  },

  async clear(): Promise<void> {
    memoryStorage = {};
  }
};
