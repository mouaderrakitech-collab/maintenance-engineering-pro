import express from 'express';
import pkg from 'google-auth-library';
import { Issuer, generators } from 'openid-client';
import { v4 as uuidv4 } from 'uuid';
import jwt from 'jsonwebtoken';
import cors from 'cors';

const { google } = pkg;

const app = express();

// CORS configuration
const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:5173';
app.use(cors({
  origin: FRONTEND_URL,
  credentials: true
}));

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET;
const GOOGLE_REDIRECT_URI = process.env.GOOGLE_REDIRECT_URI;
const CHATGPT_CLIENT_ID = process.env.CHATGPT_CLIENT_ID;
const CHATGPT_CLIENT_SECRET = process.env.CHATGPT_CLIENT_SECRET;
const CHATGPT_REDIRECT_URI = process.env.CHATGPT_REDIRECT_URI;
const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-in-production';

let googleClient = null;
if (GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET) {
  googleClient = new google.auth.OAuth2Client(GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET);
}

let chatGPTClient = null;
async function initChatGPTClient() {
  if (chatGPTClient) return chatGPTClient;
  
  if (!CHATGPT_CLIENT_ID || !CHATGPT_CLIENT_SECRET || !CHATGPT_REDIRECT_URI) {
    throw new Error('ChatGPT credentials not configured');
  }
  
  const issuer = await Issuer.discover('https://chat.openai.com');
  chatGPTClient = new issuer.Client({
    client_id: CHATGPT_CLIENT_ID,
    client_secret: CHATGPT_CLIENT_SECRET,
    redirect_uris: [CHATGPT_REDIRECT_URI],
    response_types: ['code'],
    token_endpoint_auth_method: 'client_secret_post'
  });
  return chatGPTClient;
}

function createSessionToken(user) {
  return jwt.sign(
    { userId: user.id, email: user.email, role: user.role, provider: user.provider },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

function verifySessionToken(token) {
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch {
    return null;
  }
}

app.post('/api/auth/google', async (req, res) => {
  try {
    const { credential } = req.body;
    
    if (!credential) {
      return res.status(400).json({ error: 'Credential requis' });
    }
    
    if (!googleClient) {
      return res.status(503).json({ error: 'Google authentication not configured' });
    }
    
    const ticket = await googleClient.verifyIdToken({
      idToken: credential,
      audience: GOOGLE_CLIENT_ID
    });
    
    const payload = ticket.getPayload();
    if (!payload) {
      return res.status(401).json({ error: 'Token invalide' });
    }
    
    const user = {
      id: `google-${payload.sub}`,
      email: payload.email,
      name: payload.name,
      picture: payload.picture,
      role: 'technicien',
      provider: 'google'
    };
    
    const token = createSessionToken(user);
    
    res.json({ user, token });
  } catch (error) {
    console.error('Google auth error:', error);
    res.status(401).json({ error: 'Échec authentification Google' });
  }
});

app.get('/api/auth/chatgpt/callback', async (req, res) => {
  try {
    const { code, state, error: authError } = req.query;
    
    if (authError) {
      return res.redirect(`/?auth_error=${encodeURIComponent(authError)}`);
    }
    
    if (!code || !state) {
      return res.redirect('/?auth_error=missing_params');
    }
    
    const client = await initChatGPTClient();
    const params = client.callbackParams(req);
    const tokenSet = await client.callback(CHATGPT_REDIRECT_URI, params, { state });
    
    const userinfo = await client.userinfo(tokenSet.access_token);
    
    const user = {
      id: `chatgpt-${userinfo.sub}`,
      email: userinfo.email,
      name: userinfo.name,
      picture: userinfo.picture,
      role: 'technicien',
      provider: 'chatgpt'
    };
    
    const sessionToken = createSessionToken(user);
    
    res.redirect(`/?session=${sessionToken}&provider=chatgpt`);
  } catch (error) {
    console.error('ChatGPT callback error:', error);
    res.redirect('/?auth_error=callback_failed');
  }
});

app.post('/api/auth/chatgpt', async (req, res) => {
  try {
    const { tokens, userInfo } = req.body;
    
    if (!tokens?.access_token || !userInfo) {
      return res.status(400).json({ error: 'Données manquantes' });
    }
    
    const user = {
      id: `chatgpt-${userInfo.sub}`,
      email: userInfo.email,
      name: userInfo.name,
      picture: userInfo.picture,
      role: 'technicien',
      provider: 'chatgpt'
    };
    
    const sessionToken = createSessionToken(user);
    
    res.json({ user, token: sessionToken, tokens });
  } catch (error) {
    console.error('ChatGPT token exchange error:', error);
    res.status(401).json({ error: 'Échec échange tokens' });
  }
});

app.post('/api/auth/verify', async (req, res) => {
  try {
    const { token } = req.body;
    
    if (!token) {
      return res.status(400).json({ error: 'Token requis' });
    }
    
    const decoded = verifySessionToken(token);
    if (!decoded) {
      return res.status(401).json({ error: 'Token invalide ou expiré' });
    }
    
    const user = {
      id: decoded.userId,
      email: decoded.email,
      name: decoded.name || decoded.email.split('@')[0],
      role: decoded.role,
      provider: decoded.provider
    };
    
    res.json({ user });
  } catch (error) {
    console.error('Token verification error:', error);
    res.status(401).json({ error: 'Échec vérification token' });
  }
});

app.post('/api/analyze', async (req, res) => {
  try {
    const { text, fileName, userId, accessToken } = req.body;
    
    if (!text || !accessToken) {
      return res.status(400).json({ error: 'Paramètres manquants' });
    }
    
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: 'gpt-4o',
        messages: [
          {
            role: 'system',
            content: 'Vous êtes un expert en maintenance industrielle. Analysez le document fourni et donnez des recommandations précises, structurées et actionnables pour la maintenance. Répondez en français.'
          },
          {
            role: 'user',
            content: `Fichier : ${fileName}\n\nContenu :\n${text}`
          }
        ],
        temperature: 0.3,
        max_tokens: 2000
      })
    });
    
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      if (response.status === 401) {
        return res.status(401).json({ error: 'Token ChatGPT expiré' });
      }
      if (response.status === 403) {
        return res.status(403).json({ error: 'Accès API ChatGPT refusé - vérifiez votre abonnement' });
      }
      if (response.status === 429) {
        return res.status(429).json({ error: 'Limite de taux atteinte' });
      }
      return res.status(502).json({ error: `Erreur API : ${error.error?.message || 'Inconnue'}` });
    }
    
    const data = await response.json();
    const analysis = data.choices[0]?.message?.content || 'Aucune analyse générée';
    
    res.json({ analysis });
  } catch (error) {
    console.error('Analysis error:', error);
    res.status(500).json({ error: 'Erreur interne lors de l\'analyse' });
  }
});

// Serve src folder for ES modules in development
app.use('/src', express.static('src'));

app.use(express.static('public'));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});

export default app;