export class GoogleAuth {
  constructor() {
    this.clientId = null;
    this.isInitialized = false;
    this.buttonContainerId = null;
    this.credentialHandler = null;
  }

  async initialize(clientId) {
    this.clientId = clientId;
    
    return new Promise((resolve, reject) => {
      if (typeof window !== 'undefined' && window.google && window.google.accounts) {
        this.initGIS();
        resolve();
      } else if (typeof window !== 'undefined') {
        const script = document.createElement('script');
        script.src = 'https://accounts.google.com/gsi/client';
        script.async = true;
        script.defer = true;
        script.onload = () => {
          this.initGIS();
          resolve();
        };
        script.onerror = () => reject(new Error('Failed to load Google Identity Services'));
        document.head.appendChild(script);
      } else {
        // Running in Node.js (tests) - skip GIS initialization
        this.isInitialized = true;
        resolve();
      }
    });
  }

  initGIS() {
    if (typeof window !== 'undefined' && window.google && window.google.accounts) {
      window.google.accounts.id.initialize({
        client_id: this.clientId,
        callback: this.handleCredentialResponse.bind(this),
        auto_select: false,
        cancel_on_tap_outside: true
      });
    }
    this.isInitialized = true;
  }

  handleCredentialResponse(response) {
    if (response?.credential) {
      this.onCredentialResponse(response.credential);
    }
  }

  handleCredential(credential) {
    this.onCredentialResponse(credential);
  }

  onCredentialResponse(credential) {
    if (this.credentialHandler) {
      this.credentialHandler(credential);
    }
  }

  setCredentialHandler(handler) {
    this.credentialHandler = handler;
  }

  renderButton(elementId, options = {}) {
    if (!this.isInitialized) {
      throw new Error('GoogleAuth not initialized');
    }
    
    this.buttonContainerId = elementId;
    
    if (typeof window !== 'undefined' && window.google && window.google.accounts) {
      window.google.accounts.id.renderButton(
        document.getElementById(elementId),
        {
          theme: 'outline',
          size: 'large',
          type: 'standard',
          text: 'signin_with',
          shape: 'rectangular',
          logo_alignment: 'left',
          width: '100%',
          ...options
        }
      );
    }
  }

  signOut() {
    if (typeof window !== 'undefined' && window.google && window.google.accounts) {
      window.google.accounts.id.disableAutoSelect();
    }
  }

  reset() {
    this.clientId = null;
    this.isInitialized = false;
    this.buttonContainerId = null;
    this.credentialHandler = null;
  }
}

export const googleAuth = new GoogleAuth();