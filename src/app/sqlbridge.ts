import { normalizeWorld, validSaveSequence, type PersistedAppState } from "../core/persistence.js";
import type { PetRecord, WorldObject } from "../core/types.js";

type Invoke = <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;

function getInvoke(): Invoke | null {
  const tauri = (window as unknown as { __TAURI__?: { core?: { invoke: Invoke } } }).__TAURI__;
  return tauri?.core?.invoke ?? null;
}

export interface SqlDatabase {
  select<T = Record<string, unknown>>(sql: string, values?: unknown[]): Promise<T[]>;
  execute(sql: string, values?: unknown[]): Promise<unknown>;
}

const DB_LABEL = "sqlite:petos.db";

/**
 * Opens the PetOS SQLite database through the Tauri SQL plugin's raw invoke surface.
 * The plugin expects the command arguments db, query and values. Returns null in the browser
 * habitat or whenever the plugin is unavailable — callers must fall back gracefully.
 */
export async function openPetosDb(): Promise<SqlDatabase | null> {
  const invoke = getInvoke();
  if (!invoke) return null;
  try {
    await invoke("plugin:sql|load", { db: DB_LABEL });
    const db: SqlDatabase = {
      async select<T>(sql: string, values: unknown[] = []): Promise<T[]> {
        return invoke<T[]>("plugin:sql|select", { db: DB_LABEL, query: sql, values });
      },
      async execute(sql: string, values: unknown[] = []): Promise<unknown> {
        return invoke("plugin:sql|execute", { db: DB_LABEL, query: sql, values });
      }
    };
    await ensureSchema(db);
    return db;
  } catch (err) {
    console.warn("PetOS SQLite unavailable — staying on the JSON store", err);
    return null;
  }
}

export const SCHEMA_DDL: string[] = [
  `CREATE TABLE IF NOT EXISTS world_snapshot (
    singleton INTEGER PRIMARY KEY CHECK(singleton=1),
    save_sequence INTEGER NOT NULL,
    world_json TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS pets (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    species TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    state_json TEXT NOT NULL,
    appearance_json TEXT NOT NULL,
    memory_json TEXT NOT NULL,
    diary_json TEXT,
    routines_json TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS objects (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    x REAL NOT NULL,
    y REAL NOT NULL,
    radius REAL NOT NULL,
    comfort REAL,
    contents TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    pet_id TEXT NOT NULL,
    at_ms INTEGER NOT NULL,
    kind TEXT NOT NULL,
    valence REAL,
    salience REAL,
    note TEXT,
    subject_id TEXT,
    surface_id TEXT,
    app TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_events_pet_time ON events(pet_id, at_ms)`,
  `CREATE INDEX IF NOT EXISTS idx_events_kind_time ON events(kind, at_ms)`
];

async function ensureSchema(db: SqlDatabase): Promise<void> {
  for (const ddl of SCHEMA_DDL) await db.execute(ddl);
}

/* ---------- state load/save ---------- */

export async function loadStateFromDb(db: SqlDatabase): Promise<PersistedAppState | null> {
  {
    const canonical=await db.select<{save_sequence:number;world_json:string}>(`SELECT save_sequence,world_json FROM world_snapshot WHERE singleton=1`);
    if(canonical.length){
      const row=canonical[0]!,state=normalizeWorld(JSON.parse(row.world_json));
      if(canonical.length!==1||!state||!validSaveSequence(row.save_sequence)||state.saveSequence!==row.save_sequence)
        throw Error("Invalid native world snapshot");
      return state;
    }
    const petRows = await db.select<Record<string, unknown>>(`SELECT * FROM pets`);
    const objectRows = await db.select<Record<string, unknown>>(`SELECT * FROM objects`);
    const settingRows = await db.select<{ key: string; value_json: string }>(`SELECT key, value_json FROM settings`);
    if (!petRows.length && !settingRows.length && !objectRows.length) return null;

    const pets: PetRecord[] = petRows.map(r => ({
      save: JSON.parse(String(r.state_json)),
      appearance: JSON.parse(String(r.appearance_json)),
      ...(r.diary_json ? { diary: JSON.parse(String(r.diary_json)) } : {}),
      ...(r.routines_json ? { routines: JSON.parse(String(r.routines_json)) } : {})
    }));
    const objects: WorldObject[] = objectRows.map(r => ({
      id: String(r.id),
      kind: r.kind as WorldObject["kind"],
      position: { x: Number(r.x), y: Number(r.y) },
      radius: Number(r.radius),
      ...(r.comfort === null || r.comfort === undefined ? {} : { comfort: Number(r.comfort) }),
      ...(r.contents ? { contents: r.contents as "food" | "water" } : {})
    }));
    const areasJson=settingRows.find(s=>s.key==="areas")?.value_json;
    const roomAreasJson=settingRows.find(s=>s.key==="roomAreas")?.value_json;
    const settingsJson = settingRows.find(s => s.key === "app")?.value_json;
    const state=normalizeWorld({
      version: 1,
      ...(areasJson?{areas:JSON.parse(areasJson)}:{}),
      ...(roomAreasJson?{roomAreas:JSON.parse(roomAreasJson)}:{}),
      pets,
      objects,
      settings: settingsJson ? JSON.parse(settingsJson) : {}
    });
    if(!state)throw Error("Invalid legacy native world");
    return state;
  }
}

export const WRITE_NATIVE_WORLD=`INSERT INTO world_snapshot(singleton,save_sequence,world_json) VALUES(1,?,?)
  ON CONFLICT(singleton) DO UPDATE SET save_sequence=excluded.save_sequence,world_json=excluded.world_json
  WHERE excluded.save_sequence>world_snapshot.save_sequence`;
export async function saveStateToDb(db:SqlDatabase,state:PersistedAppState):Promise<void>{
  const validated=normalizeWorld(state),sequence=validated?.saveSequence;
  if(!validated||!validSaveSequence(sequence))throw Error("Invalid native save revision");
  const write=await db.execute(WRITE_NATIVE_WORLD,[sequence,JSON.stringify(validated)]);
  if(!Array.isArray(write)||write[0]!==1)throw Error("Native snapshot not confirmed");
}

/* ---------- normalized episodic history ---------- */

export interface EventRow {
  pet_id: string;
  at_ms: number;
  kind: string;
  valence: number | null;
  salience: number | null;
  note: string | null;
  subject_id: string | null;
  surface_id: string | null;
  app: string | null;
}

/** Maps an episodic memory onto the normalized event row shape. Pure and unit-tested. */
export function toEventRow(petId: string, memory: {
  atMs: number; kind: string; valence?: number; salience?: number; note?: string;
  subjectId?: string; surfaceId?: string; app?: string;
}): EventRow {
  return {
    pet_id: petId,
    at_ms: Math.round(memory.atMs),
    kind: memory.kind,
    valence: typeof memory.valence === "number" ? memory.valence : null,
    salience: typeof memory.salience === "number" ? memory.salience : null,
    note: memory.note ?? null,
    subject_id: memory.subjectId ?? null,
    surface_id: memory.surfaceId ?? null,
    app: memory.app ?? null
  };
}

/**
 * Appends each pet's memories newer than the caller-tracked watermark.
 * Returns the advanced watermarks so the next flush stays incremental.
 */
export async function appendNewEvents(db: SqlDatabase, pets: PetRecord[], watermarks: Record<string, number>): Promise<Record<string, number>> {
  const next = { ...watermarks };
  for (const rec of pets) {
    const id = rec.save.state.id;
    const since = watermarks[id] ?? 0;
    const fresh = rec.save.memories.filter(m => m.atMs > since);
    if (!fresh.length) continue;
    for (const m of fresh) {
      const row = toEventRow(id, m);
      await db.execute(
        `INSERT INTO events (pet_id,at_ms,kind,valence,salience,note,subject_id,surface_id,app) VALUES (?,?,?,?,?,?,?,?,?)`,
        [row.pet_id, row.at_ms, row.kind, row.valence, row.salience, row.note, row.subject_id, row.surface_id, row.app]
      );
    }
    next[id] = Math.max(since, ...fresh.map(m => m.atMs));
  }
  return next;
}
