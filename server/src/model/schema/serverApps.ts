import type { Database } from '../database.js'

export async function installServerAppSchema(db: Database) {
  await db.exec(`CREATE TABLE IF NOT EXISTS server_apps (
    id VARCHAR(64) PRIMARY KEY,
    org_id VARCHAR(128) NOT NULL,
    product VARCHAR(100) NOT NULL,
    release_json TEXT NOT NULL,
    state VARCHAR(16) NOT NULL,
    secret_ref VARCHAR(64),
    UNIQUE(org_id, product)
  )`)
  const index = 'server_app_audit_org_time'
  const columns = `id VARCHAR(64) PRIMARY KEY,
    org_id VARCHAR(128) NOT NULL,
    user_id VARCHAR(128) NOT NULL,
    instance_id VARCHAR(64) NOT NULL,
    session_ref VARCHAR(128) NOT NULL,
    operation VARCHAR(128) NOT NULL,
    outcome VARCHAR(32) NOT NULL,
    created_at BIGINT NOT NULL`
  await db.exec(
    db.sql(
      `CREATE TABLE IF NOT EXISTS server_app_audit (${columns})`,
      `CREATE TABLE IF NOT EXISTS server_app_audit (${columns}, INDEX ${index} (org_id, created_at))`,
    ),
  )
  if (db.dialect === 'sqlite') {
    await db.exec(`CREATE INDEX IF NOT EXISTS ${index} ON server_app_audit(org_id, created_at)`)
  }
}

export async function installServerAppRevisions(db: Database) {
  const columns = await db
    .prepare(
      db.sql(
        'PRAGMA table_info(server_apps)',
        "SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='server_apps'",
      ),
    )
    .all()
  for (const [name, type] of [
    ['revision', 'INTEGER NOT NULL DEFAULT 1'],
    ['generation', 'INTEGER NOT NULL DEFAULT 1'],
    ['pending_json', 'TEXT'],
    ['previous_json', 'TEXT'],
  ]) {
    if (!columns.some((c) => c.name === name)) await db.exec(`ALTER TABLE server_apps ADD COLUMN ${name} ${type}`)
  }
  await db.exec(`CREATE TABLE IF NOT EXISTS server_app_market (
    source VARCHAR(64) PRIMARY KEY, catalog MEDIUMTEXT NOT NULL,
    signature VARCHAR(128) NOT NULL, verified_at BIGINT NOT NULL
  )`)
}

export async function installServerAppBindings(db: Database) {
  const fields = `token_hash VARCHAR(64) PRIMARY KEY, org_id VARCHAR(128) NOT NULL,
    user_id VARCHAR(128) NOT NULL, instance_id VARCHAR(64) NOT NULL, session_ref VARCHAR(128) NOT NULL,
    generation INTEGER NOT NULL, expires_at BIGINT NOT NULL, revoked INTEGER NOT NULL DEFAULT 0`
  await db.exec(
    db.sql(
      `CREATE TABLE IF NOT EXISTS server_app_bindings (${fields})`,
      `CREATE TABLE IF NOT EXISTS server_app_bindings (${fields}, INDEX app_binding_expiry(expires_at), INDEX app_binding_instance(instance_id))`,
    ),
  )
  if (db.dialect === 'sqlite') {
    await db.exec('CREATE INDEX IF NOT EXISTS app_binding_expiry ON server_app_bindings(expires_at)')
    await db.exec('CREATE INDEX IF NOT EXISTS app_binding_instance ON server_app_bindings(instance_id)')
  }
  await db.exec(`CREATE TABLE IF NOT EXISTS server_app_audiences (
    instance_id VARCHAR(64) PRIMARY KEY, policy TEXT NOT NULL
  )`)
}

export async function installNamedServerApps(db: Database) {
  const columns = await db
    .prepare(
      db.sql(
        'PRAGMA table_info(server_apps)',
        "SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='server_apps'",
      ),
    )
    .all()
  if (!columns.some((c) => c.name === 'instance_name')) {
    if (db.dialect === 'sqlite') {
      await db.exec(`CREATE TABLE server_apps_named (
        id VARCHAR(64) PRIMARY KEY, org_id VARCHAR(128) NOT NULL, product VARCHAR(100) NOT NULL,
        release_json TEXT NOT NULL, state VARCHAR(16) NOT NULL, secret_ref VARCHAR(64),
        revision INTEGER NOT NULL DEFAULT 1, generation INTEGER NOT NULL DEFAULT 1,
        pending_json TEXT, previous_json TEXT, instance_name VARCHAR(64) NOT NULL DEFAULT '',
        UNIQUE(org_id, product, instance_name))`)
      const fields =
        'id,org_id,product,release_json,state,secret_ref,revision,generation,pending_json,previous_json'
      await db.exec(`INSERT INTO server_apps_named (${fields}) SELECT ${fields} FROM server_apps`)
      await db.exec('DROP TABLE server_apps')
      await db.exec('ALTER TABLE server_apps_named RENAME TO server_apps')
    } else {
      await db.exec(
        "ALTER TABLE server_apps DROP INDEX org_id, ADD COLUMN instance_name VARCHAR(64) NOT NULL DEFAULT '', ADD UNIQUE KEY server_app_instance_name(org_id,product,instance_name)",
      )
    }
  }
  await db.exec(`CREATE TABLE IF NOT EXISTS server_app_release_hashes (
    source VARCHAR(64) NOT NULL, product VARCHAR(100) NOT NULL, version VARCHAR(32) NOT NULL,
    digest VARCHAR(64) NOT NULL, PRIMARY KEY(source, product, version))`)
}

export async function installServerAppToolAudiences(db: Database) {
  const toolName = db.sql('TEXT', 'VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin')
  await db.exec(`CREATE TABLE IF NOT EXISTS server_app_tool_audiences (
    instance_id VARCHAR(64) NOT NULL, tool_name ${toolName} NOT NULL, policy TEXT NOT NULL,
    PRIMARY KEY(instance_id,tool_name))`)
}
