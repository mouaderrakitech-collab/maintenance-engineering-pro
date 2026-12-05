import { defineConfig, loadEnv } from 'vite';
import path from 'path';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  console.log('Vite config loaded, mode:', mode);
  
  const configScript = `
<script>
window.MEP_CONFIG = {
  googleClientId: ${JSON.stringify(env.GOOGLE_CLIENT_ID || '')},
  chatgptClientId: ${JSON.stringify(env.CHATGPT_CLIENT_ID || '')},
  chatgptRedirectUri: ${JSON.stringify(env.CHATGPT_REDIRECT_URI || '')}
};
</script>
`;
  
  return {
    root: '.',
    publicDir: 'public',
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      rollupOptions: {
        input: {
          main: path.resolve(__dirname, 'index.html')
        },
        external: ['pdfjs-dist', 'tesseract.js']
      }
    },
    server: {
      port: 5173,
      proxy: {
        '/api': {
          target: 'http://localhost:3000',
          changeOrigin: true
        },
        '/src': {
          target: 'http://localhost:3000',
          changeOrigin: true
        }
      }
    },
    plugins: [
      {
        name: 'html-template',
        transformIndexHtml(html) {
          console.log('transformIndexHtml called');
          // Inject config script before closing head tag
          return html
            .replace('</head>', configScript + '</head>')
            .replace('<%= GOOGLE_CLIENT_ID %>', env.GOOGLE_CLIENT_ID || '')
            .replace('<%= CHATGPT_CLIENT_ID %>', env.CHATGPT_CLIENT_ID || '')
            .replace('<%= CHATGPT_REDIRECT_URI %>', env.CHATGPT_REDIRECT_URI || '');
        }
      }
    ]
  };
});