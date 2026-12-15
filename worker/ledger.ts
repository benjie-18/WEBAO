// D1 executes each batch atomically, including conditional writes and RETURNING clauses.
type Value = string | number | null;
export type Statement = [string, ...Value[]];
export async function transact(env: Env, ...batch: Statement[]) {
  const db = env.PORTAL_DB!;
  const results = await db.batch(batch.map(([sql, ...values]) => {
    const statement = db.prepare(sql);
    return values.length ? statement.bind(...values) : statement;
  }));
  return results.map(r => r.results);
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
