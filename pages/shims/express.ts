import { routes } from './registry';

// Minimalny odpowiednik Expressa: tylko rejestruje trasy, żeby server.ts działał w przeglądarce.
function express() {
  const app: any = {};
  for (const method of ['get', 'post', 'put', 'delete', 'patch']) {
    app[method] = (pattern: string, handler: any) => { routes.push({ method: method.toUpperCase(), pattern, handler }); };
  }
  app.use = () => {};
  return app;
}
express.json = () => () => {};
express.static = () => () => {};
export default express;
