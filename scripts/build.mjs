import { build } from 'esbuild';
import { existsSync } from 'node:fs';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = {
  entryPoints: [path.join(root, 'js/app.js')],
  bundle: true,
  format: 'esm',
  minify: true
};

await build({ ...output, outfile: path.join(root, 'dist/app.js') });

const publicDir = path.join(root, 'public');
const localConfig = path.join(root, 'firebase-config.local.js');
const configSource = existsSync(localConfig) ? localConfig : path.join(root, 'firebase-config.js');
await rm(publicDir, { recursive: true, force: true });
await mkdir(publicDir, { recursive: true });
for (const entry of ['index.html', 'styles.css', 'manifest.json', 'sw.js', 'firebase-messaging-sw.js', 'assets']) {
  await cp(path.join(root, entry), path.join(publicDir, entry), { recursive: true });
}
await cp(configSource, path.join(publicDir, 'firebase-config.js'));
for (const file of ['index.html', 'sw.js']) {
  const filePath = path.join(publicDir, file);
  const content = await readFile(filePath, 'utf8');
  await writeFile(filePath, content.replaceAll('dist/app.js', 'app.js'));
}
await cp(path.join(root, 'dist/app.js'), path.join(publicDir, 'app.js'));
