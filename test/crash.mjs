// Kills the agent at every moment, starts it again, and counts the money. One process for each moment.
// Name one version, with-langgraph or by-hand, to test only that.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {availableParallelism,tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import Database from 'better-sqlite3'
const folder=mkdtempSync(join(tmpdir(),'one-yes-')), worker=fileURLToPath(new URL('worker.mjs',import.meta.url))
const run=(version,file,at='')=>new Promise(done=>{
  const child=spawn(process.execPath,[worker,version,file,at],{env:{...process.env,NODE_COMPILE_CACHE:join(folder,'cache')}});let out='',err=''
  child.stdout.on('data',d=>out+=d);child.stderr.on('data',d=>err+=d);child.on('close',(code,signal)=>done({code,signal,out,err}))
})
const good='I refunded $45.00 for order 7. I refunded $32.00 for order 9.', wrong=[]
async function moment(version,at){
  const file=join(folder,`${version}-${at}.db`), first=await run(version,file,at), again=await run(version,file)
  const db=new Database(file,{readonly:true}), refunds=db.prepare('SELECT order_id AS o, cents AS c FROM refunds ORDER BY o').all();db.close()
  try{
    assert.ok(first.signal==='SIGKILL'||first.code!==0,'it was killed');assert.equal(first.out,'','it was killed before the end')
    assert.equal(again.code,0,again.err);assert.equal(JSON.parse(again.out).said,good,'what the customer hears')
    assert.deepEqual(refunds,[{o:7,c:4500},{o:9,c:3200}],'the refunds')
    const seen=readFileSync(`${file}.asked`,'utf8').trim().split('\n');for(const r of refunds)assert.ok(seen.includes(`${r.o} ${r.c}`),'paid without a question')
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
