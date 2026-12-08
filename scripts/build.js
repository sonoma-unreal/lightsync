import { readdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sourceDirs = ['src', 'public'];

async function findJavaScript(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = await Promise.all(entries.map(async (entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return findJavaScript(path);
    return entry.isFile() && entry.name.endsWith('.js') ? [path] : [];
  }));
  return files.flat();
}

const files = (await Promise.all(sourceDirs.map((dir) => findJavaScript(join(root, dir))))).flat();
for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (result.status !== 0) {
    process.stderr.write(result.stderr || result.stdout);
    process.exit(result.status ?? 1);
  }
}

await build({
  entryPoints: [join(root, 'src', 'managed-auth-client.js')],
  outfile: join(root, 'dist', 'managed-auth.js'),
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2020',
});

console.log(`Build passed: ${files.length} JavaScript files parse successfully and the Managed Auth browser client is bundled.`);
