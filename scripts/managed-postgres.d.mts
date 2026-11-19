import type { ClientConfig } from "pg";
export function managedPgConfig(databaseUrl: string): ClientConfig & { host: string; database: string; user: string; port: number };
export function safePgCode(error: unknown): string;
export function localPgConfig(databaseUrl: string): ClientConfig & { host: string; database: string; user: string; port: number };
