// Local browser preview of the game (no Reddit, no Devvit): `npm run local`,
// then open http://127.0.0.1:5173/game.html. Outside Reddit the client keeps
// progress on this device (see src/client/net.ts).
import { defineConfig } from 'vite';

export default defineConfig({
  root: 'src/client',
  server: { port: 5173, strictPort: false, host: '127.0.0.1' },
});
