import path from 'node:path';
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: 'smart-import-imp9.spec.ts',
  use: {
    baseURL: 'http://127.0.0.1:3109',
    channel: 'chrome',
  },
  webServer: {
    command: 'pnpm exec next dev -H 127.0.0.1 -p 3109',
    cwd: path.resolve(__dirname, '..'),
    url: 'http://127.0.0.1:3109/visual-lab/smart-import',
    timeout: 120_000,
    reuseExistingServer: false,
    env: {
      NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321',
      NEXT_PUBLIC_SUPABASE_ANON_KEY:
        'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24ifQ.dummy',
      ADVERTISER_SMART_IMPORT_ENABLED: 'true',
      ADVERTISER_SMART_IMPORT_EXCEL_ENABLED: 'true',
    },
  },
});
