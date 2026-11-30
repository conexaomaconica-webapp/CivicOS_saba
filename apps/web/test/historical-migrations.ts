import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';

const archivedRollbacks: Readonly<Record<string, string>> = {
  'supabase/migrations/217_analytics_event_source_taxonomies_rollback.sql':
    'supabase/rollbacks/analytics/historical/217_analytics_event_source_taxonomies_rollback.sql',
  'supabase/migrations/257_commercial_campaigns_pedra_closure.rollback.sql':
    'supabase/rollbacks/commercial/historical/257_commercial_campaigns_pedra_closure.rollback.sql',
};

export function unexpectedHistoricalMigrationChanges(root: string): string[] {
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const discoveredRollbacks = readdirSync(path.join(root, 'supabase/migrations'))
    .filter((file) => /^\d+_.*rollback.*\.sql$/i.test(file));
  let diff: string;
  try {
    diff = git('diff', '--no-renames', '--name-status', 'main', '--', 'supabase/migrations');
  } catch {
    return discoveredRollbacks;
  }

  const unexpectedChanges = diff.trimEnd().split(/\r?\n/).filter(Boolean).filter((line) => {
    const [status, original] = line.split('\t');
    if (status === 'A') return false;
    const archived = original && archivedRollbacks[original];
    if (status !== 'D' || !archived || !existsSync(path.join(root, archived))) return true;
    return git('hash-object', '--path=' + original, archived).trim()
      !== git('rev-parse', 'main:' + original).trim();
  });
  return [...discoveredRollbacks, ...unexpectedChanges];
}
