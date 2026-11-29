import {defineConfig} from 'vite';
import vue from '@vitejs/plugin-vue';

const target = process.env.QUEEZO_PROXY_TARGET || 'http://localhost:8080';
// The backend only accepts its own trusted origins (default http://localhost:8080). Requests reaching it through the
// dev server carry the dev origin (localhost:5173), which it rejects with 403, including the room WebSocket. Present the
// trusted origin instead. This proxy exists only for local development.
const trustedOrigin = process.env.QUEEZO_TRUSTED_ORIGIN || 'http://localhost:8080';
const proxy = Object.fromEntries(['/api','/gwa/','/docs','/redoc','/openapi.json'].map(path => [path,{target,ws:path === '/api',headers:{origin:trustedOrigin}}]));
export default defineConfig({plugins:[vue()], server:{proxy}, preview:{proxy}});
