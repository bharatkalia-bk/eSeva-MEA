import 'dotenv/config';
import { createApp } from './create-app.js';

async function bootstrap() {
  const app = await createApp();
  // API_PORT (not PORT) so tools that set PORT for the web dev server don't collide with it
  const port = Number(process.env.API_PORT ?? 3000);
  await app.listen(port);
  console.log(`eSeva API on http://localhost:${port}/api/v1`);
}

void bootstrap();
