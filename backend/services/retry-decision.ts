/** Run from the configured Tracker environment. See docs/sharepoint-schema.md §6c. */
import { sharePoint } from '../config';
import { findSharePointIds } from './sharepoint-ids';
import { checkDecisionsList, retryDecision } from './repositories/decisions-repository';

async function main() {
  const input = process.argv[2];
  if (!input || process.argv.length !== 3) throw new Error('Supply --check or the single JSON object from [Decisions] Retry.');
  await findSharePointIds();
  if (input === '--check') {
    await checkDecisionsList(true);
    console.log('Decisions columns verified on', sharePoint.siteUrl);
    return;
  }
  const id = await retryDecision(input);
  console.log('Appended Decision', id, 'on', sharePoint.siteUrl);
}

main().catch(error => {
  console.error('Decision check or retry failed:', error.message);
  process.exitCode = 1;
});
