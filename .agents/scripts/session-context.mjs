async function readStdin() {
  let raw = '';
  for await (const chunk of process.stdin) {
    raw += chunk;
  }
  return raw;
}

async function main() {
  try {
    await readStdin();
  } catch {
    // Fail open on malformed stdin
  }

  process.stdout.write(
    JSON.stringify({
      injectSteps: [
        {
          systemMessage: {
            systemMessage:
              'TyreFlow SDLC active: enforce req.companyId tenant scoping, Vercel serverless compatibility (no local disk persistence), and run `npm run check` + `npm run build` before completion.',
          },
        },
      ],
    })
  );
}

main().catch(() => {
  process.stdout.write(JSON.stringify({}));
  process.exit(0);
});
