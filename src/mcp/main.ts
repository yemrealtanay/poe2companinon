import { main } from './server';

main().catch((err: unknown) => {
  console.error('[poe2-companion]', err);
  process.exit(1);
});
