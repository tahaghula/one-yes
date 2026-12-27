// One whole conversation about two refunds: no to order 7, yes to a part of order 8. It goes on from whatever the file
// holds. tick, if given, runs just before and just after every write it makes and every reply of the model.
import {appendFileSync} from 'node:fs'
import Database from 'better-sqlite3'
import {openShop} from '../src/shop.mjs'
import {practiceModel} from '../src/practice-model.mjs'
export async function converse(version,file,tick){
  const db=new Database(file), shop=openShop(db), {open}=await import(`../src/${version}.mjs`)
  const model={async invoke(m){
    tick?.();const r=await practiceModel.invoke(m);for(const c of r.tool_calls)if(c.args.order===8&&c.name==='refund')c.args.cents=5000
    tick?.();return r
  }}
  const desk=open({db,shop,model}), statement=Object.getPrototypeOf(db.prepare('SELECT 1')), write=statement.run
  // On the prototype, so that statements made earlier and the start and end of a transaction count too.
  if(tick)statement.run=function(...a){tick();const r=write.apply(this,a);tick();return r}
  let now=await desk.look('r')
  now=now.state==='new'?await desk.start('r','Please refund order 7 and order 8'):await desk.carryOn('r')
  while(now.state==='waiting'){
    appendFileSync(`${file}.asked`,`${now.question} ${now.refund.order} ${now.refund.cents}\n`) // what the person saw before answering
    shop.record(now,now.refund.order===7?{yes:false,note:'It is not broken.'}:{yes:true});now=await desk.carryOn('r')
  }
  db.close();return now
}
