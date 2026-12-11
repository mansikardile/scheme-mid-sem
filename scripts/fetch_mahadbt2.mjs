import { syncAllMahadbt2Schemes } from '../server/mahadbtSync.mjs';

syncAllMahadbt2Schemes()
  .then(({ meta }) => {
    console.log('MahaDBT2 full sync complete:', JSON.stringify(meta, null, 2));
  })
  .catch(err => {
    console.error('MahaDBT2 sync failed:', err);
    process.exit(1);
  });
