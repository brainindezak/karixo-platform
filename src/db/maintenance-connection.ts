import type { db } from "@/db";

export type MaintenanceTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type MaintenanceConnection = typeof db | MaintenanceTransaction;
