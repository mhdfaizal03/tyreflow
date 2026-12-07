import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

async function readStdin() {
  let raw = '';
  for await (const chunk of process.stdin) {
    raw += chunk;
  }
  return raw;
}

async function main() {
  try {
    const raw = await readStdin();
    const payload = raw ? JSON.parse(raw) : {};
    const rawTarget = String(
      payload?.toolCall?.args?.Path || payload?.toolCall?.args?.TargetFile || ''
    ).trim();

    if (!rawTarget) {
      process.stdout.write('{}');
      return;
    }

    const baseDir = payload?.cwd ? String(payload.cwd) : path.resolve(process.cwd(), '..');
    const resolvedPath = path.isAbsolute(rawTarget) ? rawTarget : path.resolve(baseDir, rawTarget);
    const normalized = resolvedPath.replace(/\\/g, '/');
    const shouldCheck = /(?:^|\/)(server|api|\.agents\/scripts)\/.*\.(m?js)$/.test(normalized);

    if (!shouldCheck || !fs.existsSync(resolvedPath)) {
      process.stdout.write('{}');
      return;
    }

    try {
      execFileSync(process.execPath, ['--check', resolvedPath], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      process.stdout.write('{}');
    } catch (err) {
      // Only report actual syntax check failures (non-zero exit from node --check)
      if (typeof err?.status === 'number' && err.status !== 0) {
        const detail = (err?.stderr || err?.message || 'Syntax error').toString().trim();
        process.stdout.write(
          JSON.stringify({
            overwriteResult: `Syntax check failed for ${rawTarget}: ${detail}`,
          })
        );
      } else {
        process.stdout.write('{}');
      }
    }
  } catch {
    process.stdout.write('{}');
  }
}

main().catch(() => {
  process.stdout.write('{}');
  process.exit(0);
});
