const join = (...p: string[]) => p.filter(Boolean).join('/').replace(/\/+/g, '/');
export default { join, resolve: join };
