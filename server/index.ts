import { join } from 'node:path';
import { startServer } from './server';

const port = Number(process.env.PORT ?? 8787);
const server = startServer({
  port,
  dataFile: process.env.DATA_FILE ?? join(import.meta.dirname, 'data', 'leaderboard.json'),
  // `npm run build:web` puts the game here. When the folder is missing the server only runs matches.
  webDir: process.env.WEB_DIR ?? join(import.meta.dirname, '..', 'web-dist'),
});
server.ready.then((p) => console.log(`صراع المعرفة listening on port ${p}`));

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close();
    process.exit(0);
  });
}
