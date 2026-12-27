// Kills the agent at every moment, opens it again from its file, and counts the money. One process for each kill.
// Name one version, with-langgraph or by-hand, to test only that.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {availableParallelism,tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import Database from 'better-sqlite3'
import {converse} from './conversation.mjs'
const folder=mkdtempSync(join(tmpdir(),'one-yes-')), worker=fileURLToPath(new URL('worker.mjs',import.meta.url))
const run=(version,file,at='')=>new Promise(done=>{
  const child=spawn(process.execPath,[worker,version,file,at],{env:{...process.env,NODE_COMPILE_CACHE:join(folder,'cache')}});let out='',err=''
  child.stdout.on('data',d=>out+=d);child.stderr.on('data',d=>err+=d);child.on('close',(code,signal)=>done({code,signal,out,err}))
})
const good='One refund didn’t go through: A person said no. It is not broken. I refunded $50.00 for order 8.', wrong=[]
async function moment(version,at){
  const file=join(folder,`${version}-${at}.db`), first=await run(version,file,at), again=await converse(version,file).catch(e=>e)
  const db=new Database(file,{readonly:true}), all=sql=>db.prepare(sql).all().map(r=>Object.values(r).join(' '))
  const refunds=all('SELECT order_id, cents FROM refunds'), yes=all('SELECT question, order_id, cents FROM answers WHERE yes = 1'), no=all('SELECT question, order_id, cents FROM answers WHERE yes = 0');db.close()
  try{
    assert.equal(readFileSync(`${file}.killed`,'utf8'),String(at),'the kill was ours');assert.notEqual(first.code,0);assert.equal(first.out,'','it was killed before the end')
    assert.equal(again.said,good,`what the customer hears (${again.message??'no error'})`)
    assert.deepEqual(refunds,['8 5000'],'the refunds')
    const seen=readFileSync(`${file}.asked`,'utf8').trim().split('\n');assert.equal(yes.length,1,'one yes');assert.match(yes[0],/ 8 5000$/);assert.equal(no.length,1,'one no');assert.match(no[0],/ 7 4500$/)
    for(const answered of [...yes,...no])assert.ok(seen.includes(answered),'answered without being shown')
  }catch(e){wrong.push(`${version}, killed at moment ${at}: ${e.message}`)}
}
try{
  for(const version of process.argv[2]?[process.argv[2]]:['with-langgraph','by-hand']){
    const whole=await run(version,join(folder,`${version}.db`));assert.equal(whole.code,0,whole.err)
    const {moments,said}=JSON.parse(whole.out);assert.equal(said,good)
    const queue=Array.from({length:moments},(_,i)=>i+1), before=wrong.length
    await Promise.all(Array.from({length:availableParallelism()},async()=>{while(queue.length)await moment(version,queue.shift())}))
    console.log(`${version}: killed at ${moments} moments, ${wrong.length-before} went wrong`)
  }
}finally{rmSync(folder,{recursive:true,force:true,maxRetries:5})}
if(wrong.length){console.log(wrong.slice(0,10).join('\n'));process.exitCode=1}
