import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

type DrizzleSnapshot = { id: string; prevId: string };
type MigrationJournal = { entries: Array<{ idx: number; when: number; tag: string }> };

const root = process.cwd();
const metaDir = join(root, "drizzle", "meta");

test("Drizzle snapshots form a unique linear parent chain", () => {
  const files = readdirSync(metaDir)
    .filter((name) => /^\d{4}_snapshot\.json$/.test(name))
    .sort();
  assert.ok(files.length > 0, "snapshot history exists");

  const ids = new Set<string>();
  let previousId = "00000000-0000-0000-0000-000000000000";
  for (const file of files) {
    const snapshot = JSON.parse(readFileSync(join(metaDir, file), "utf8")) as DrizzleSnapshot;
    assert.match(snapshot.id, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
      `${file} has a valid snapshot id`);
    assert.equal(snapshot.prevId, previousId, `${file} points to the immediately preceding snapshot`);
    assert.ok(!ids.has(snapshot.id), `${file} has a unique snapshot id`);
    ids.add(snapshot.id);
    previousId = snapshot.id;
  }
});

test("Drizzle journal entries are complete, ordered, and have strictly increasing timestamps", () => {
  const journal = JSON.parse(readFileSync(join(metaDir, "_journal.json"), "utf8")) as MigrationJournal;
  assert.ok(journal.entries.length > 0, "migration journal is not empty");

  let previousTimestamp = 0;
  for (const [index, entry] of journal.entries.entries()) {
    assert.equal(entry.idx, index, `journal entry ${entry.tag} has the expected index`);
    assert.ok(Number.isSafeInteger(entry.when) && entry.when > previousTimestamp,
      `${entry.tag} timestamp strictly increases`);
    assert.ok(existsSync(join(root, "drizzle", `${entry.tag}.sql`)), `${entry.tag}.sql exists`);
    previousTimestamp = entry.when;
  }
});
