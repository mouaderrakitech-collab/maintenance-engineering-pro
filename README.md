# Maintenance Engineering PRO 6.1

Maintenance Engineering PRO is an industrial maintenance application for technicians and trainees. Version 6.1 preserves the existing maintenance calculations, registers, FMD/Pareto/AMDEC/Ishikawa/cost tools and trainee exercises while adding local document management and optional account integrations.

## Requirements

- Node.js 20 or newer
- A modern browser with IndexedDB
- Optional: Google Cloud OAuth 2.0 Web client
- Optional: OAuth credentials for a supported ChatGPT/OpenAI integration

## Installation

```bash
npm install
cp .env.example .env
npm start
```

Open `http://localhost:3000`.

The app remains usable without Google or ChatGPT configuration. Existing maintenance features and local data are not sent to any account service.

GitHub Pages serves only static files and cannot provide the server API used for Google sign-in or OpenAI analysis. On GitHub Pages, documents remain available in local IndexedDB, while account connections and analysis are clearly marked unavailable. Run the Node.js server (or deploy it to a backend host) to enable those integrations.

## Google Sign-In

1. Create an OAuth 2.0 **Web application** client in Google Cloud Console.
2. Add `http://localhost:3000` to authorized JavaScript origins.
3. Configure the browser origin and redirect behavior under the same web client.
4. Set `GOOGLE_CLIENT_ID` in `.env` to the exact client ID, not the client secret.
5. Restart the server.
6. In production, use HTTPS and add the exact HTTPS origin instead of `http://localhost:3000`.

Google ID tokens are checked by `google-auth-library` against the configured audience. The backend also verifies the Google issuer and expiration and Google’s cryptographic signature is verified by the library. Live sign-in is not working until a real Google client ID is configured and a successful browser login has been completed.

## OpenAI API connection

Official OpenAI API documentation supports bearer API keys and workload identity federation. It does **not** provide a public “sign in to my ChatGPT account for API use” flow for this application.

For that reason, version 6.1 does not implement invented OAuth endpoints or claim that a ChatGPT subscription grants API access. Users can connect their own OpenAI API key in **Documents & Scan**:

1. Create or obtain an API key in the user’s own OpenAI account/API project.
2. Enter it in the application. It is sent only to the local backend and kept in server memory for that session.
3. The backend verifies it against the official Models endpoint before marking it connected.
4. Analysis uses that user key for the official Responses API.

The key is never written to public files or logged. Restarting the server or disconnecting the account removes it.

```dotenv
OPENAI_API_URL=https://api.openai.com/v1/responses
OPENAI_MODEL=gpt-4.1-mini
```

A normal ChatGPT subscription, ChatGPT login or plan is not API entitlement. API quota, model access and project/billing authorization remain subject to the user’s OpenAI API account. The application reports invalid-key, 403 permission, quota and model errors explicitly.

## Document management

- Accepted formats: PDF, JPG, PNG, TXT, CSV and Markdown.
- Maximum size: 15 MB per file.
- Upload and camera capture only store files locally in browser IndexedDB.
- Drag-and-drop, preview, selection and deletion are available in **Documents & Scan**.
- TXT, CSV and Markdown are converted to text for analysis.
- PDF and images are sent as file/image input only when the user presses **Analyser avec ChatGPT**.
- Document contents are not transmitted during import or preview.

## Security and privacy

- Keep `.env` outside public/static directories and never commit it.
- The application uses HttpOnly session cookies, CSRF checks and session-ID rotation after authentication.
- Private document files are not written to the public project directory.
- Secrets and document contents are never logged.
- Backups remain local JSON exports.
- Browser role/profile selection is not a substitute for account authentication.

## Tests

```bash
npm install
npm test
npm run check
npm run test:browser
npx playwright install chromium
```

The test suite covers server configuration, CSRF protection, document validation and size limits, unauthenticated analysis and real Chromium document upload/PDF/image preview/reload/deletion behavior.

## Static deployment

GitHub Pages can continue to host the frontend, but Google/OpenAI verification and analysis require the Node server. Run the server for all account and AI features. The frontend URL must match `APP_ORIGIN`. A real Google client ID or user OpenAI API key is not included in the project.
