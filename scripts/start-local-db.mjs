import EmbeddedPostgres from "embedded-postgres";
import { existsSync, mkdirSync } from "fs";

const dataDir = "/tmp/pgtest";
if (!existsSync(dataDir)) {
  mkdirSync(dataDir, { recursive: true });
}

// Local disposable development database only (loopback). The password is
// overridable via KARIXO_LOCAL_PG_PASSWORD; the default applies solely to the
// throwaway embedded instance on this machine and must never be reused for
// any shared or hosted environment.
const pg = new EmbeddedPostgres({
  port: 5433,
  databaseDir: dataDir,
  user: "postgres",
  password: process.env.KARIXO_LOCAL_PG_PASSWORD ?? "postgres",
  initialDatabase: "postgres",
  persistent: true,
});

try {
  if (!existsSync(`${dataDir}/PG_VERSION`)) {
    await pg.initialise();
  }
  await pg.start();
  console.log("PostgreSQL server running on port 5433");
} catch (err) {
  console.log("Init or start:", err?.message || err);
}

// Keep process alive
setInterval(() => {}, 1000 * 60);
