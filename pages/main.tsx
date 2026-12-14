import './polyfill-process';
import '../server';      // backend splot. uruchomiony w przeglądarce (shimy: express/fs/http/path/dotenv)
import './backend';      // fetch('/api/...') -> handlery z server.ts
import '../src/main';
