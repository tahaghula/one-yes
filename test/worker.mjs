// Runs one whole conversation about two refunds: no to order 7, yes to a part of order 8. With a number, the process kills
// itself at that moment. There is one moment just before and one just after every write it makes and every reply of the model.
import {appendFileSync,writeFileSync} from 'node:fs'
import Database from 'better-sqlite3'
import {openShop} from '../src/shop.mjs'
import {practiceModel} from '../src/practice-model.mjs'
const [version,file,at]=process.argv.slice(2), db=new Database(file), shop=openShop(db), {open}=await import(`../src/${version}.mjs`)
let moment=0
const tick=()=>{if(++moment===+at){writeFileSync(`${file}.killed`,at);process.kill(process.pid,'SIGKILL')}}
const model={async invoke(m){
  tick();const r=await practiceModel.invoke(m);for(const c of r.tool_calls)if(c.args.order===8&&c.name==='refund')c.args.cents=5000
  tick();return r
}}
const desk=open({db,shop,model}), statement=Object.getPrototypeOf(db.prepare('SELECT 1')), write=statement.run
statement.run=function(...a){tick();const r=write.apply(this,a);tick();return r}
let now=await desk.look('r')
now=now.state==='new'?await desk.start('r','Please refund order 7 and order 8'):await desk.carryOn('r')
while(now.state==='waiting'){
  appendFileSync(`${file}.asked`,`${now.question} ${now.refund.order} ${now.refund.cents}\n`) // what the person saw before answering
  shop.record(now,now.refund.order===7?{yes:false,note:'It is not broken.'}:{yes:true});now=await desk.carryOn('r')
}
console.log(JSON.stringify({moments:moment,...now}));db.close()
