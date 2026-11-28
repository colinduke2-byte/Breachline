/**
 * Child-process entry for the balance runner: one MatchSpec in, one MatchResult out, over the
 * fork IPC channel. Processes, not worker threads: with threads, glibc's per-thread malloc arenas
 * kept the sim's freed typed arrays and the shared process grew past 4 GB on long Hard runs.
 */
import { runMatch } from './match';
import type { MatchSpec } from './types';

process.on('message', (spec: MatchSpec) => {
  process.send!(runMatch(spec));
});
