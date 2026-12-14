// Musi być importowany jako pierwszy: server.ts odwołuje się do process.* podczas ładowania.
(globalThis as any).process = (globalThis as any).process || {
  env: { NODE_ENV: 'production' },
  cwd: () => '/',
  exit: () => {},
};
