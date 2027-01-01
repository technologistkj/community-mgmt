// npm run deploy: fills in the settings, then publishes rules, indexes and pages.
import { spawnSync } from 'node:child_process'; import { configure, settings } from './configure.mjs';
const s = settings(); configure(s);
process.exit(spawnSync('npx', ['firebase', 'deploy', '--non-interactive', '--project', s.project, ...process.argv.slice(2)], { stdio: 'inherit', shell: true }).status ?? 1);
