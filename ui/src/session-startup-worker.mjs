import { DatabaseSync } from 'node:sqlite';
import { parentPort, workerData } from 'node:worker_threads';

// Read all three metadata sets from the same committed database snapshot.
const db = new DatabaseSync(workerData.file, { readOnly: true });
try {
  db.exec('PRAGMA busy_timeout=5000; BEGIN');
  const rows = db.prepare(workerData.sessions).all();
  const subAgentRows = db.prepare(workerData.subAgents).all();
  const projectionRows = db.prepare(workerData.projections).all();
  db.exec('COMMIT');
  parentPort.postMessage({ rows, subAgentRows, projectionRows });
} finally {
  db.close();
}
