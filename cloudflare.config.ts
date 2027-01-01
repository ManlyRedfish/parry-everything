import { bindings, defineConfig } from 'cf/config';
import * as entrypoint from './prototype/telemetry/worker.js' with { type: 'cf-worker' };

// A placeholder UUID keeps local D1 isolated. Deployment requires the real
// database UUID and production mode adds the dedicated custom domain.
const localDatabase = '00000000-0000-4000-8000-000000000001';

export default defineConfig(({ mode }) => {
  const databaseId = process.env.PARRY_STATS_DATABASE_ID;
  if (mode === 'production' && !databaseId) {
    throw new Error('Set PARRY_STATS_DATABASE_ID to the provisioned D1 database UUID.');
  }
  return {
    worker: {
      name: 'parry-prototypes',
      entrypoint,
      // Latest date supported by the pinned local Workers runtime.
      compatibilityDate: '2026-12-31',
      workersDev: false,
      previewUrls: false,
      domains: mode === 'production' ? ['parry.manlyredfish.com'] : [],
      // Let Cloudflare serve prototype assets directly while the Worker handles
      // the stats API and the separate Ubuntu origin for the Godot build.
      assets: { runWorkerFirst: ['/api/*', '/game', '/game/*'] },
      // Disable request logs and traces because they can capture client addresses.
      observability: {
        enabled: false,
        logs: { enabled: false, invocationLogs: false, persist: false },
        traces: { enabled: false, persist: false },
        issues: { enabled: false }
      },
      env: {
        STATS: bindings.d1({ id: databaseId ?? localDatabase }),
        INGEST_LIMIT: bindings.rateLimit({ namespace: '1241702181', simple: { limit: 90, period: 60 } }),
        // People send feedback a few times at most, so 20 a minute is plenty.
        FEEDBACK_LIMIT: bindings.rateLimit({ namespace: '1241702182', simple: { limit: 20, period: 60 } })
      }
    }
  };
});
