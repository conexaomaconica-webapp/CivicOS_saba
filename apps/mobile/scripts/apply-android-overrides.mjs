import { cp, access, readFile, writeFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const mobileRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = path.join(mobileRoot, 'android-overrides');
const destination = path.join(mobileRoot, 'android');

await access(destination, constants.W_OK);
await cp(source, destination, { recursive: true, force: true });
console.log('Overrides Android aplicados.');

try {
  const pkg = JSON.parse(await readFile(path.join(mobileRoot, 'package.json'), 'utf8'));
  const buildGradlePath = path.join(destination, 'app', 'build.gradle');
  let gradleContent = await readFile(buildGradlePath, 'utf8');
  let updated = false;

  if (Number.isInteger(pkg.androidVersionCode)) {
    gradleContent = gradleContent.replace(
      /versionCode\s+\d+/,
      `versionCode ${pkg.androidVersionCode}`,
    );
    updated = true;
  }

  if (typeof pkg.androidVersionName === 'string' && pkg.androidVersionName.trim()) {
    gradleContent = gradleContent.replace(
      /versionName\s+"[^"]+"/,
      `versionName "${pkg.androidVersionName.trim()}"`,
    );
    updated = true;
  }

  if (updated) {
    await writeFile(buildGradlePath, gradleContent, 'utf8');
    console.log(
      `Versão Android sincronizada no build.gradle: versionCode=${pkg.androidVersionCode}, versionName="${pkg.androidVersionName}".`,
    );
  }
} catch (err) {
  console.warn('Aviso ao sincronizar versão Android no build.gradle:', err.message);
}

