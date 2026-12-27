#!/usr/bin/env node
// The desk on the command line. Everything is saved, so you can close the terminal while a question waits.
import {randomBytes} from 'node:crypto'
import {parseArgs} from 'node:util'
import Database from 'better-sqlite3'
import {openShop,money} from './shop.mjs'
import {tools,plain} from './tools.mjs'
import {practiceModel} from './practice-model.mjs'

const help=`node src/cli.mjs ask "My lamp came broken. Please refund order 7."
node src/cli.mjs yes <question>
node src/cli.mjs no <question> "why not"
node src/cli.mjs carry-on <conversation>      after a crash
Options: --by-hand (the version without LangGraph), --file <name> (default desk.db)
Put quotes around a text with spaces.`
const most={ask:1,yes:1,no:2,'carry-on':1}

async function gemini(){
  const {ChatGoogleGenerativeAI}=await import('@langchain/google-genai')
  return new ChatGoogleGenerativeAI({model:process.env.GEMINI_MODEL??'gemini-helium',temperature:0,maxRetries:1}).bindTools(tools)
}
async function main(){
  const {values,positionals:[what,first,...rest]}=parseArgs({allowPositionals:true,options:{'by-hand':{type:'boolean'},file:{type:'string',default:'desk.db'}}})
  if(!what)return console.log(help)
  if(!Object.hasOwn(most,what)||!first||rest.length+1>most[what])throw new Error(help)
  if(/["'`$%!\p{C}]/u.test(values.file))throw new Error('Please choose a file name without quotes or the signs ` $ % !')
  if(what==='carry-on'&&!/^[0-9a-f]{6}$/.test(first))throw new Error(`There is no conversation ${plain(first)}.`)
  const db=new Database(values.file), shop=openShop(db), {open}=await import(values['by-hand']?'./by-hand.mjs':'./with-langgraph.mjs')
  const desk=open({db,shop,model:process.env.GOOGLE_API_KEY?await gemini():practiceModel})
  const options=(values['by-hand']?' --by-hand':'')+(values.file==='desk.db'?'':` --file "${values.file}"`), command=(...words)=>`node src/cli.mjs ${words.join(' ')}${options}`

  const run=what==='ask'?randomBytes(3).toString('hex'):first.split('/')[0]
  if(what==='yes'||what==='no'){
    const now=await desk.look(run)
    if(now.question!==first)throw new Error('That question isn’t waiting for an answer.')
    shop.record(now,{yes:what==='yes',note:rest[0],who:process.env.USER??process.env.USERNAME})
  }
  if(what==='ask')console.log(`Conversation ${run}. If something breaks off: ${command('carry-on',run)}\n`)
  const now=what==='ask'?await desk.start(run,first):await desk.carryOn(run)
  if(now.state==='new')throw new Error(`There is no conversation ${run}.`)
  if(now.state==='done')return console.log(`To the customer: ${plain(now.said)}`)
  const {order,cents,reason,customer}=now.refund, o=shop.find(order)
  console.log(`May I refund ${money(cents)} for order ${order}?

  The order:          ${o.item}, bought by ${o.customer} for ${money(o.paid)}, ${money(o.left)} left to refund
  The customer wrote: ${plain(customer)}
  The model’s reason: ${plain(reason)}

  yes: ${command('yes',now.question)}
  no:  ${command('no',now.question,'"why not"')}`)
}
main().catch(e=>{console.error(e.message);process.exitCode=1})
