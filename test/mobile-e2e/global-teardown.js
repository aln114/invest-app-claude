module.exports = async () => {
  for (const p of globalThis.__E2E_PROCS__ ?? []) p.kill('SIGTERM');
  await new Promise((r) => setTimeout(r, 500));
};
