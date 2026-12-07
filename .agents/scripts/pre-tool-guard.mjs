async function readStdin() {
  let raw = '';
  for await (const chunk of process.stdin) {
    raw += chunk;
  }
  return raw;
}

function evaluateCommand(cmd) {
  const command = String(cmd || '').trim();
  if (!command) return { decision: 'allow' };

  // Block catastrophic root / home wipes
  if (/(^|[;&|]\s*)rm\s+-[^\n]*[rR][^\n]*f[^\n]*\s+(\/(\s|$|\*)|~(\/|\s|$))/.test(command)) {
    return {
      decision: 'deny',
      reason: 'Blocked destructive recursive delete targeting root or home directory.',
    };
  }

  // Block force-pushing directly to main or master
  if (
    /\bgit\s+push\b[^\n]*(\s--force\b|\s-f\b)[^\n]*\b(main|master)\b/i.test(command) ||
    /\bgit\s+push\b[^\n]*\b(main|master)\b[^\n]*(\s--force\b|\s-f\b)/i.test(command)
  ) {
    return {
      decision: 'deny',
      reason: 'Blocked force-push to protected main/master branch.',
    };
  }

  // Block commands that read .env secrets (allowing .env.example)
  if (
    /\b(cat|head|tail|less|more|sed|awk|grep|rg)\b[^\n]*(^|\s|\/)\.env(\.local|\.production)?(\s|$|[;&|])/i.test(
      command
    ) &&
    !/\.env\.example/.test(command)
  ) {
    return {
      decision: 'deny',
      reason: 'Blocked direct reading of .env secret files.',
    };
  }

  // Block full environment dumps
  if (/(^|[;&|]\s*)(printenv|env)\s*($|[|;>])/.test(command)) {
    return {
      decision: 'deny',
      reason: 'Blocked dumping process environment variables to protect secrets.',
    };
  }

  return { decision: 'allow' };
}

async function main() {
  try {
    const raw = await readStdin();
    const payload = raw ? JSON.parse(raw) : {};
    const cmd = payload?.toolCall?.args?.CommandLine || '';
    process.stdout.write(JSON.stringify(evaluateCommand(cmd)));
  } catch {
    process.stdout.write(JSON.stringify({ decision: 'allow' }));
  }
}

main().catch(() => {
  process.stdout.write(JSON.stringify({ decision: 'allow' }));
  process.exit(0);
});
