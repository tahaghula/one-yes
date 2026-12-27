// Runs one whole conversation, and says yes to every question. With a number, the process kills itself at that moment:
// every write to the file and every reply of the model has a moment just before it and one just after.
import {appendFileSync} from 'node:fs'
import Database from 'better-sqlite3'
import {openShop} from '../src/shop.mjs'
import {practiceModel} from '../src/practice-model.mjs'
const [version,file,at]=process.argv.slice(2), db=new Database(file), shop=openShop(db), {open}=await import(`../src/${version}.mjs`)
let moment=0
const tick=()=>{if(++moment===+at)process.kill(process.pid,'SIGKILL')}
const model={async invoke(m){tick();const r=await practiceModel.invoke(m);tick();return r}}
const desk=open({db,shop,model}), statement=Object.getPrototypeOf(db.prepare('SELECT 1')), write=statement.run
statement.run=function(...a){tick();const r=write.apply(this,a);tick();return r}
let now=await desk.look('r')
now=now.state==='new'?await desk.start('r','Please refund order 7 and order 9'):await desk.carryOn('r')
while(now.state==='waiting'){
  appendFileSync(`${file}.asked`,`${now.refund.order} ${now.refund.cents}\n`) // what the person saw before saying yes
  shop.record(now.question,{yes:true});now=await desk.carryOn('r')
}
console.log(JSON.stringify({moments:moment,...now}));db.close()
