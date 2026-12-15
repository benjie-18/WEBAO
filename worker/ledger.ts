// The binding is private to this worker. Each batch executes synchronously in
// one SQLite transaction, including conditional updates and RETURNING clauses.
type Value = string | number | null;
export type Statement = [string, ...Value[]];
interface Store {
  sql: { exec(query: string, ...args: Value[]): { toArray(): unknown[] } };
  transactionSync<T>(work: () => T): T;
}
export const schema = `
CREATE TABLE IF NOT EXISTS credentials(client TEXT PRIMARY KEY, salt TEXT, digest TEXT, changed INTEGER);
CREATE TABLE IF NOT EXISTS challenges(client TEXT PRIMARY KEY, token TEXT UNIQUE, code TEXT, expires INTEGER, attempts INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, client TEXT, admin INTEGER, expires INTEGER);
CREATE TABLE IF NOT EXISTS limits(bucket TEXT PRIMARY KEY, count INTEGER, expires INTEGER);
CREATE TABLE IF NOT EXISTS customers(customer TEXT PRIMARY KEY,client TEXT);
CREATE TABLE IF NOT EXISTS identities(email TEXT PRIMARY KEY,client TEXT UNIQUE);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY,client TEXT,created INTEGER,total INTEGER,currency TEXT,lines TEXT,subscription TEXT,payment TEXT,invoice TEXT,receipt TEXT,offer TEXT,mail TEXT,attempt INTEGER DEFAULT 0, retry INTEGER DEFAULT 0);
CREATE INDEX IF NOT EXISTS by_client ON orders(client,created);
CREATE TABLE IF NOT EXISTS subscriptions(id TEXT PRIMARY KEY,status TEXT,updated INTEGER,until INTEGER,ending INTEGER,products TEXT);
CREATE TABLE IF NOT EXISTS invoices(id TEXT PRIMARY KEY,subscription TEXT,created INTEGER,total INTEGER,currency TEXT,receipt TEXT,payment TEXT);
CREATE TABLE IF NOT EXISTS receipts(payment TEXT PRIMARY KEY,link TEXT);
CREATE TABLE IF NOT EXISTS refunds(payment TEXT PRIMARY KEY,amount INTEGER);
CREATE TABLE IF NOT EXISTS entries(id TEXT PRIMARY KEY,client TEXT,kind TEXT,title TEXT,detail TEXT,product TEXT,cents INTEGER,term TEXT,expires INTEGER,state TEXT,created INTEGER,session TEXT,hold INTEGER DEFAULT 0);
CREATE INDEX IF NOT EXISTS entries_client ON entries(client);
CREATE TABLE IF NOT EXISTS activity(id INTEGER PRIMARY KEY,client TEXT,at INTEGER,action TEXT,item TEXT);
CREATE TABLE IF NOT EXISTS dismissed(client TEXT,offer TEXT,PRIMARY KEY(client,offer));
CREATE TABLE IF NOT EXISTS locks(id TEXT PRIMARY KEY,until INTEGER);
`;
export class PortalLedger {
  storage: Store;
  constructor(ctx: { storage: Store }) {
    this.storage = ctx.storage;
    for (const query of schema.split(";")) if (query.trim()) this.storage.sql.exec(query);
  }
  async fetch(request: Request) {
    const batch: Statement[] = await request.json();
    return Response.json(
      this.storage.transactionSync(() =>
        batch.map(([sql, ...values]) => this.storage.sql.exec(sql, ...values).toArray()),
      ),
    );
  }
}
export async function transact(env: Env, ...batch: Statement[]) {
  const ns = env.PORTAL_DB!;
  const res = await ns
    .get(ns.idFromName("accounts-v1"))
    .fetch("https://ledger.internal/", { method: "POST", body: JSON.stringify(batch) });
  if (!res.ok) throw Error("Account storage unavailable");
  return (await res.json()) as Record<string, any>[][];
}
export async function rows(env: Env, ...query: Statement) {
  return (await transact(env, query))[0];
}
export async function first(env: Env, ...query: Statement) {
  return (await rows(env, ...query))[0];
}
export async function limit(env: Env, key: string, max: number, seconds: number) {
  const until = Date.now() + seconds * 1000;
  const [, , result] = await transact(
    env,
    ["DELETE FROM limits WHERE expires<=?", Date.now()],
    ["INSERT INTO limits VALUES (?,1,?) ON CONFLICT(bucket) DO UPDATE SET count=count+1", key, until],
    ["SELECT count FROM limits WHERE bucket=?", key],
  );
  return result[0].count <= max;
}
