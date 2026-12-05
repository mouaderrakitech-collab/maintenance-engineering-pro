export class ChatGPTAuth {
  constructor() {
    this.clientId = null;
    this.redirectUri = null;
    this.authUrl = 'https://chat.openai.com/api/auth/authorize';
    this.tokenUrl = 'https://chat.openai.com/api/auth/token';
    this.codeVerifier = null;
    this.state = null;
    this.nonce = null;
  }

  configure(config) {
    this.clientId = config.clientId;
    this.redirectUri = config.redirectUri || `${window.location.origin}/auth/callback`;
  }

  generatePKCE() {
    const array = new Uint8Array(32);
    crypto.getRandomValues(array);
    this.codeVerifier = btoa(String.fromCharCode(...array))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=/g, '');
    
    this.state = this.generateRandomString(32);
    this.nonce = this.generateRandomString(32);
  }

  generateRandomString(length) {
    const array = new Uint8Array(length);
    crypto.getRandomValues(array);
    return btoa(String.fromCharCode(...array))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=/g, '')
      .substring(0, length);
  }

  async generateCodeChallenge() {
    const encoder = new TextEncoder();
    const data = encoder.encode(this.codeVerifier);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return btoa(String.fromCharCode(...new Uint8Array(digest)))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=/g, '');
  }

  async getAuthUrl() {
    if (!this.clientId) {
      throw new Error('ChatGPTAuth not configured with clientId');
    }
    
    this.generatePKCE();
    const codeChallenge = await this.generateCodeChallenge();
    
    const params = new URLSearchParams({
      client_id: this.clientId,
      redirect_uri: this.redirectUri,
      response_type: 'code',
      scope: 'openid profile email',
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
      state: this.state,
      nonce: this.nonce
    });
    
    return `${this.authUrl}?${params.toString()}`;
  }

  async exchangeCodeForTokens(code, receivedState) {
    if (receivedState !== this.state) {
      throw new Error('Invalid state parameter - possible CSRF attack');
    }
    
    const params = new URLSearchParams({
      grant_type: 'authorization_code',
      code: code,
      redirect_uri: this.redirectUri,
      client_id: this.clientId,
      code_verifier: this.codeVerifier
    });
    
    const response = await fetch(this.tokenUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: params.toString()
    });
    
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(`Token exchange failed: ${error.error_description || response.statusText}`);
    }
    
    const tokens = await response.json();
    return tokens;
  }

  async refreshAccessToken(refreshToken) {
    const params = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: this.clientId
    });
    
    const response = await fetch(this.tokenUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: params.toString()
    });
    
    if (!response.ok) {
      throw new Error('Token refresh failed');
    }
    
    return response.json();
  }

  validateNonce(idToken) {
    const payload = this.parseJWT(idToken);
    return payload.nonce === this.nonce;
  }

  parseJWT(token) {
    if (!token || typeof token !== 'string') {
      throw new Error('Invalid JWT');
    }
    
    const parts = token.split('.');
    if (parts.length !== 3) {
      throw new Error('Invalid JWT');
    }
    
    const base64Url = parts[1];
    if (!base64Url) {
      throw new Error('Invalid JWT');
    }
    
    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
    const jsonPayload = decodeURIComponent(
      atob(base64)
        .split('')
        .map(c => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join('')
    );
    return JSON.parse(jsonPayload);
  }

  clearPKCE() {
    this.codeVerifier = null;
    this.state = null;
    this.nonce = null;
  }

  reset() {
    this.clientId = null;
    this.redirectUri = null;
    this.clearPKCE();
  }
}

export const chatGPTAuth = new ChatGPTAuth();