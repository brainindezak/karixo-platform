export function parseManagedTargetId(value: unknown): string | null;
export function matchesManagedEndpoint(config: { host: string; port: number }, expectedEndpoint: unknown): boolean;
export function managedTargetQuery(id: string, database: string, role: string): { text: string; values: string[] };
