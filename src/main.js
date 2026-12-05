import { MaintenanceApp } from './app.js';
import { MEP_CONFIG } from './config.js';

window.MEP_CONFIG = MEP_CONFIG;

(async () => {
  const app = new MaintenanceApp();
  window.app = app;
  
  await app.initialize();
  
  // Handle OAuth callback
  const urlParams = new URLSearchParams(window.location.search);
  const sessionToken = urlParams.get('session');
  const provider = urlParams.get('provider');
  const authError = urlParams.get('auth_error');
  
  if (authError) {
    app.showError('Erreur authentification : ' + decodeURIComponent(authError));
    window.history.replaceState({}, document.title, window.location.pathname);
  } else if (sessionToken && provider === 'chatgpt') {
    try {
      const response = await fetch('/api/auth/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: sessionToken })
      });
      
      if (response.ok) {
        const { user } = await response.json();
        app.currentUser = user;
        app.currentRole = user.role;
        app.saveUserSession();
        app.render();
        await app.loadDocuments();
        app.showSuccess('Connecté avec ChatGPT');
      }
    } catch (error) {
      console.error('Session verification failed:', error);
    }
    window.history.replaceState({}, document.title, window.location.pathname);
  }
})();