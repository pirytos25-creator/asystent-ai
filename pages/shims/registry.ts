export type Handler = (req: any, res: any) => any;
export interface Route { method: string; pattern: string; handler: Handler; }
export const routes: Route[] = [];
