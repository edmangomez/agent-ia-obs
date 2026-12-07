import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  buildOpenCodeRunArgs,
  formatOpenCodeVersion,
  parseOpenCodeMajorVersion,
  resolveOpenCodeBinary,
  runCommand,
} from '../src/providers/opencode.js';

test('parseOpenCodeMajorVersion y formatOpenCodeVersion manejan v1 y v2', () => {
  assert.equal(parseOpenCodeMajorVersion('opencode v2.4.5\n'), 2);
  assert.equal(formatOpenCodeVersion('opencode v2.4.5\n'), 'v2.4.5');
  assert.equal(parseOpenCodeMajorVersion('1.18.29'), 1);
  assert.equal(formatOpenCodeVersion('1.18.29'), '1.18.29');
  assert.equal(parseOpenCodeMajorVersion('unknown'), null);
});

test('resolveOpenCodeBinary selecciona la version semver mas reciente en cli/<ver>/opencode-cli.exe', async () => {
  const root = await mkdtemp(join(tmpdir(), 'oc-resolve-cli-'));
  try {
    const appData = join(root, 'AppData');
    const localAppData = join(root, 'LocalAppData');

    const v1 = join(appData, 'ai.opencode.desktop', 'cli', '1.9.0-x64');
    const v245 = join(appData, 'ai.opencode.desktop', 'cli', '2.4.5-x64');
    const v210 = join(appData, 'ai.opencode.desktop', 'cli', '2.10.0-x64');
    await mkdir(v1, { recursive: true });
    await mkdir(v245, { recursive: true });
    await mkdir(v210, { recursive: true });

    await writeFile(join(v1, 'opencode-cli.exe'), 'v1');
    await writeFile(join(v245, 'opencode-cli.exe'), 'v245');
    await writeFile(join(v210, 'opencode-cli.exe'), 'v210');

    // Incluso si 2.4.5 tiene mtime mas reciente, 2.10.0 debe ganar por semver
    const newer = new Date(Date.now() + 60_000);
    await utimes(join(v245, 'opencode-cli.exe'), newer, newer);

    const res = await resolveOpenCodeBinary('', {
      platform: 'win32',
      pathEnv: '',
      appData,
      localAppData,
    });

    assert.equal(res.found, true);
    if (res.found) {
      assert.equal(res.source, 'opencode-desktop-cli');
      assert.equal(res.label, 'OpenCode Desktop');
      assert.equal(res.path, join(v210, 'opencode-cli.exe'));
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('resolveOpenCodeBinary desempata versiones iguales por fecha de modificacion', async () => {
  const root = await mkdtemp(join(tmpdir(), 'oc-resolve-mtime-'));
  try {
    const appData = join(root, 'AppData');
    const dirA = join(appData, 'ai.opencode.desktop', 'cli', '2.4.5-arm64');
    const dirB = join(appData, 'ai.opencode.desktop', 'cli', '2.4.5-x64');
    await mkdir(dirA, { recursive: true });
    await mkdir(dirB, { recursive: true });

    const fileA = join(dirA, 'opencode-cli.exe');
    const fileB = join(dirB, 'opencode-cli.exe');
    await writeFile(fileA, 'a');
    await writeFile(fileB, 'b');

    const older = new Date(1_700_000_000_000);
    const newer = new Date(1_800_000_000_000);
    await utimes(fileA, newer, newer);
    await utimes(fileB, older, older);

    const res = await resolveOpenCodeBinary('opencode', {
      platform: 'win32',
      pathEnv: '',
      appData,
      localAppData: join(root, 'LocalAppData'),
    });

    assert.equal(res.found, true);
    if (res.found) {
      assert.equal(res.path, fileA);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('resolveOpenCodeBinary cae a resources/opencode-cli.exe (actual y legacy)', async () => {
  const root = await mkdtemp(join(tmpdir(), 'oc-resolve-res-'));
  try {
    const appData = join(root, 'AppData');
    const localAppData = join(root, 'LocalAppData');

    const legacyExe = join(localAppData, 'Programs', '@opencode-aidesktop', 'resources', 'opencode-cli.exe');
    await mkdir(join(localAppData, 'Programs', '@opencode-aidesktop', 'resources'), { recursive: true });
    await writeFile(legacyExe, 'legacy');

    const legacyRes = await resolveOpenCodeBinary('', {
      platform: 'win32',
      pathEnv: '',
      appData,
      localAppData,
    });
    assert.equal(legacyRes.found, true);
    if (legacyRes.found) {
      assert.equal(legacyRes.source, 'opencode-desktop-resources');
      assert.equal(legacyRes.path, legacyExe);
    }

    const modernExe = join(localAppData, 'Programs', 'ai.opencode.desktop', 'resources', 'opencode-cli.exe');
    await mkdir(join(localAppData, 'Programs', 'ai.opencode.desktop', 'resources'), { recursive: true });
    await writeFile(modernExe, 'modern');

    const modernRes = await resolveOpenCodeBinary('', {
      platform: 'win32',
      pathEnv: '',
      appData,
      localAppData,
    });
    assert.equal(modernRes.found, true);
    if (modernRes.found) {
      assert.equal(modernRes.source, 'opencode-desktop-resources');
      assert.equal(modernRes.path, modernExe);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('resolveOpenCodeBinary prioriza PATH sobre Desktop y respeta ruta explicita', async () => {
  const root = await mkdtemp(join(tmpdir(), 'oc-resolve-path-'));
  try {
    const binDir = join(root, 'bin');
    const appData = join(root, 'AppData');
    await mkdir(binDir, { recursive: true });
    await mkdir(join(appData, 'ai.opencode.desktop', 'cli', '2.4.5-x64'), { recursive: true });

    const pathCmd = join(binDir, 'opencode.cmd');
    const customExe = join(root, 'custom-opencode.exe');
    await writeFile(pathCmd, '@echo off\r\n');
    await writeFile(customExe, 'custom');
    await writeFile(join(appData, 'ai.opencode.desktop', 'cli', '2.4.5-x64', 'opencode-cli.exe'), 'desktop');

    const fromPath = await resolveOpenCodeBinary('', {
      platform: 'win32',
      pathEnv: binDir,
      appData,
      localAppData: join(root, 'LocalAppData'),
    });
    assert.equal(fromPath.found, true);
    if (fromPath.found) {
      assert.equal(fromPath.source, 'path');
      assert.equal(fromPath.path, pathCmd);
    }

    const fromCustom = await resolveOpenCodeBinary(customExe, {
      platform: 'win32',
      pathEnv: binDir,
      appData,
      localAppData: join(root, 'LocalAppData'),
    });
    assert.equal(fromCustom.found, true);
    if (fromCustom.found) {
      assert.equal(fromCustom.source, 'configured');
      assert.equal(fromCustom.path, customExe);
    }

    const missing = await resolveOpenCodeBinary(join(root, 'no-existe.exe'), {
      platform: 'win32',
      pathEnv: '',
    });
    assert.equal(missing.found, false);
    assert.ok(missing.checkedPaths.some((p) => p.includes('no-existe.exe')));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('buildOpenCodeRunArgs usa --attach en v1 y omite --attach / usa --server en v2', () => {
  const v1WithUrl = buildOpenCodeRunArgs({
    majorVersion: 1,
    attachUrl: 'http://127.0.0.1:4096',
    model: 'openai/gpt-5',
    sessionId: 'ses_123',
    screenshotPath: 'C:\\tmp\\shot.png',
    prompt: 'Crea una escena',
  });
  assert.deepEqual(v1WithUrl.args, [
    'run',
    '--format',
    'json',
    '--attach',
    'http://127.0.0.1:4096',
    '--model',
    'openai/gpt-5',
    '--session',
    'ses_123',
    '-f',
    'C:\\tmp\\shot.png',
    'Crea una escena',
  ]);
  assert.equal(v1WithUrl.stdinText, undefined);

  const v2Auto = buildOpenCodeRunArgs({
    majorVersion: 2,
    attachUrl: '',
    prompt: 'Lista las escenas',
  });
  assert.deepEqual(v2Auto.args, ['run', '--format', 'json', 'Lista las escenas']);
  assert.equal(v2Auto.args.includes('--attach'), false);
  assert.equal(v2Auto.args.includes('--server'), false);

  const v2Server = buildOpenCodeRunArgs({
    majorVersion: 2,
    attachUrl: 'http://127.0.0.1:5000',
    prompt: 'Hola',
    passPromptViaStdin: true,
  });
  assert.deepEqual(v2Server.args, ['run', '--format', 'json', '--server', 'http://127.0.0.1:5000']);
  assert.equal(v2Server.args.includes('--attach'), false);
  assert.equal(v2Server.stdinText, 'Hola');
});

test('runCommand ejecuta un shim .cmd en Windows preservando argumentos y stdin multilinea', { skip: process.platform !== 'win32' }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'oc-cmd-shim-'));
  try {
    const cmdPath = join(root, 'echo-args.cmd');
    const jsPath = join(root, 'echo-args.mjs');
    await writeFile(
      jsPath,
      [
        "import { readFileSync } from 'node:fs';",
        'const stdin = readFileSync(0, "utf8");',
        'console.log(JSON.stringify({ args: process.argv.slice(2), stdin }));',
      ].join('\n'),
    );
    await writeFile(cmdPath, `@echo off\r\n"${process.execPath}" "${jsPath}" %*\r\n`);

    const multilinePrompt = 'Linea 1 con "comillas"\n{ "message": "ok", "actions": [] }';
    const res = await runCommand(cmdPath, ['run', '--format', 'json'], 10000, multilinePrompt);
    assert.equal(res.code, 0);
    const parsed = JSON.parse(res.stdout.trim()) as { args: string[]; stdin: string };
    assert.deepEqual(parsed.args, ['run', '--format', 'json']);
    assert.equal(parsed.stdin, multilinePrompt);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
