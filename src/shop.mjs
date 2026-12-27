// The shop: its orders, the refunds it has paid, and who said yes or no to what. One SQLite file.
const now=()=>new Date().toISOString()
export const money=cents=>`$${(cents/100).toFixed(2)}`

export function openShop(db){
  db.pragma('journal_mode = WAL');db.pragma('busy_timeout = 5000')
  db.exec(`CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY, customer TEXT NOT NULL, item TEXT NOT NULL, paid INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS refunds (key TEXT PRIMARY KEY, order_id INTEGER NOT NULL, cents INTEGER NOT NULL, at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS answers (question TEXT PRIMARY KEY, order_id INTEGER NOT NULL, cents INTEGER NOT NULL, yes INTEGER NOT NULL, note TEXT NOT NULL, who TEXT NOT NULL, at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS conversations (id TEXT PRIMARY KEY, version TEXT NOT NULL, text TEXT NOT NULL);
    INSERT OR IGNORE INTO orders VALUES (7, 'Mina', 'Desk lamp', 4500), (8, 'Mina', 'Reading chair', 18900), (9, 'Omar', 'Wall clock', 3200)`)
  const find=id=>Number.isSafeInteger(id)?db.prepare(`SELECT id, customer, item, paid, paid - (SELECT coalesce(sum(cents), 0) FROM refunds WHERE order_id = orders.id) AS "left"
    FROM orders WHERE id = ?`).get(id):undefined
  const receipt=key=>db.prepare('SELECT order_id AS "order", cents, at FROM refunds WHERE key = ?').get(key)
  /** Why this refund can't be paid, or null. One that has been paid is no problem: its receipt is there. */
  function problem({key,order,cents}){
    const done=receipt(key), o=find(order)
    if(done)return done.order===order&&done.cents===cents?null:'This step has already paid another refund.'
    return !o?'There is no such order.':!Number.isSafeInteger(cents)||cents<1?'The amount must be a whole number of cents above zero.'
      :cents>o.left?`Order ${order} has only ${money(o.left)} left to refund.`:null
  }
  /** Pays once for each key. Asking again with the same key gives the first receipt back. */
  const refund=db.transaction(r=>{
    const no=problem(r);if(no)throw new Error(no)
    db.prepare('INSERT OR IGNORE INTO refunds VALUES (?, ?, ?, ?)').run(r.key,r.order,r.cents,now());return receipt(r.key)
  }).immediate
  /** The first answer to a question counts, for the refund that was shown. A second one is refused, whoever sends it. */
  function record({question,refund:{order,cents}},{yes,note='',who='somebody'}){
    if(typeof yes!=='boolean')throw new Error('An answer is yes or no.')
    if(!db.prepare('INSERT OR IGNORE INTO answers VALUES (?, ?, ?, ?, ?, ?, ?)').run(question,order,cents,yes?1:0,note,who,now()).changes)throw new Error('That question already has an answer.')
  }
  /** Gives a conversation to one version of the agent, once. */
  function begin(run,version,text){
    if(!db.prepare('INSERT OR IGNORE INTO conversations VALUES (?, ?, ?)').run(run,version,text).changes)throw new Error(`${run} has already started.`)
  }
  const begun=(run,version)=>db.prepare('SELECT text FROM conversations WHERE id = ? AND version = ?').get(run,version)?.text
  const answer=question=>{const a=db.prepare('SELECT order_id AS "order", cents, yes, note, who FROM answers WHERE question = ?').get(question);return a&&{...a,yes:a.yes===1}}
  return {find,receipt,problem,refund,record,answer,begin,begun,refunds:()=>db.prepare('SELECT key, order_id AS "order", cents FROM refunds ORDER BY at, key').all()}
}
