const fs = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');

// Electron's Node runtime otherwise treats the bundled default_app.asar as a directory.
process.noAsar = true;

const root = path.resolve(__dirname, '..');
const out = path.join(root, 'dist');

async function createIcon(output) {
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  await new Promise((resolve, reject) => {
    const child = spawn(require('electron'), [path.join(__dirname, 'create-windows-icon.cjs'), output], { env, stdio: 'inherit' });
    child.on('error', reject);
    child.on('exit', (code) => code === 0 ? resolve() : reject(new Error(`Geração de ícone falhou (código ${code}).`)));
  });
}

async function main() {
  if (process.platform !== 'win32') throw new Error('O empacotamento precisa ser executado no Windows.');
  const { packager } = await import('@electron/packager');
  await fs.mkdir(out, { recursive: true });
  const temporary = await fs.mkdtemp(path.join(out, '.domus-icon-'));
  const icon = path.join(temporary, 'domus.ico');
  try {
    await createIcon(icon);
    const targets = await packager({
      dir: root,
      out,
      name: 'Domus PDF',
      executableName: 'Domus PDF',
      platform: 'win32',
      arch: 'x64',
      icon,
      asar: false,
      prune: true,
      overwrite: false,
      win32metadata: { CompanyName: 'DOMUS', FileDescription: 'Domus PDF', ProductName: 'Domus PDF' },
      ignore: (file) => {
        const parts = file.replace(/^[\\/]+/, '').split(/[\\/]/);
        return ['dist', 'test', 'test-support', 'scripts', '.git'].includes(parts[0]) ||
          (parts[0] === 'node_modules' && ['electron', '.bin'].includes(parts[1]));
      }
    });
    console.log(`Aplicativo criado em: ${targets[0]}`);
  } finally {
    await fs.rm(icon, { force: true });
    await fs.rmdir(temporary);
  }
}

main().catch((error) => {
  console.error(`Não foi possível empacotar o aplicativo: ${error.message}`);
  process.exitCode = 1;
});
