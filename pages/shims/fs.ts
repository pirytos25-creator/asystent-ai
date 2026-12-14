// "System plików" w localStorage: dane (brain-store.json) zostają w przeglądarce użytkownika.
const P = 'splot-fs:';
const dirs = new Set<string>();
const get = (k: string) => { try { return localStorage.getItem(P + k); } catch { return null; } };
export default {
  existsSync: (p: string) => dirs.has(p) || get(p) !== null,
  mkdirSync: (p: string) => { dirs.add(p); },
  readFileSync: (p: string) => { const v = get(p); if (v === null) throw new Error('ENOENT: ' + p); return v; },
  writeFileSync: (p: string, data: string) => { try { localStorage.setItem(P + p, String(data)); } catch (e) { console.error('Nie udało się zapisać danych w przeglądarce:', e); throw e; } },
};
