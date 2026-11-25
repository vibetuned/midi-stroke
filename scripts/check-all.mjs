/**
 * Every check:* script of package.json, one after the other — what CI runs
 * (.github/workflows/ci.yml), and what to run before a release:
 *
 *   npm run check                  all of them
 *   npm run check -- judge tempo   only those named
 *
 * Each check's own output is shown only when it fails; a line per check says
 * how it went and how long it took. Exits 1 when any failed.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const scripts = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).scripts;
const only = process.argv.slice(2);
const names = Object.keys(scripts)
    .filter(name => name.startsWith('check:'))
    .filter(name => only.length === 0 || only.includes(name.slice('check:'.length)));
const unknown = only.filter(o => !(`check:${o}` in scripts));
if (unknown.length) {
    console.error(`No such check: ${unknown.join(', ')}`);
    process.exit(1);
}

const failed = [];
const started = Date.now();
for (const name of names) {
    // Only plain `node scripts/….mjs` checks are run directly, with this Node: no shell, on any system.
    const m = /^node (scripts\/[\w.-]+\.mjs)((?: [\w=-]+)*)$/.exec(scripts[name]);
    if (!m) {
        console.error(`✗ ${name}: "${scripts[name]}" is not "node scripts/<file>.mjs"`);
        failed.push(name);
        continue;
    }
    const t0 = Date.now();
    const run = spawnSync(process.execPath, [join(ROOT, m[1]), ...m[2].trim().split(' ').filter(Boolean)], { cwd: ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
    const seconds = ((Date.now() - t0) / 1000).toFixed(1);
    if (run.status === 0) {
        console.log(`✓ ${name} (${seconds} s)`);
    } else {
        failed.push(name);
        console.log(`✗ ${name} (${seconds} s)`);
        // Verovio's warnings about the scores it reads are not what failed.
        const output = `${run.stdout ?? ''}${run.stderr ?? ''}`.split('\n').filter(line => line.trim() && !line.startsWith('[Warning]'));
        console.log(output.map(line => `    ${line}`).join('\n'));
        if (run.error) console.log(`    ${run.error.message}`);
    }
}

const total = ((Date.now() - started) / 1000).toFixed(0);
if (failed.length) {
    console.error(`\n✗ ${failed.length} of ${names.length} checks failed (${total} s): ${failed.join(', ')}`);
    process.exit(1);
}
console.log(`\n✓ ${names.length} checks passed (${total} s)`);
