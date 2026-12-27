#!/usr/bin/env node
// The desk on the command line. Everything is saved, so you can close the terminal while a question waits.
import {randomBytes} from 'node:crypto'
import {parseArgs} from 'node:util'
import Database from 'better-sqlite3'
import {openShop,money} from './shop.mjs'
import {tools} from './tools.mjs'
import {practiceModel} from './practice-model.mjs'

const {values:{'by-hand':byHand,file},positionals:[what,first,...rest]}=parseArgs({allowPositionals:true,options:{'by-hand':{type:'boolean'},file:{type:'string',default:'desk.db'}}})
const help=`node src/cli.mjs ask "My lamp came broken. Please refund order 7."
node src/cli.mjs yes <question>
node src/cli.mjs no <question> "why not"
node src/cli.mjs carry-on <conversation>      after a crash
Options: --by-hand (the version without LangGraph), --file <name> (default desk.db)
With GOOGLE_API_KEY set, Gemini answers. Without it, a small practice model does.`

async function gemini(){
  const {ChatGoogleGenerativeAI}=await import('@langchain/google-genai')
  return new ChatGoogleGenerativeAI({model:process.env.GEMINI_MODEL??'gemini-helium',temperature:0}).bindTools(tools)
}
function show(run,now){
  if(now.state==='new')return console.log(`There is no conversation ${run}.`)
  if(now.state==='done')return console.log(`To the customer: ${now.said}`)
  console.log(`May I refund ${money(now.refund.cents)} for order ${now.refund.order}?\nReason given: ${now.refund.reason}\n\n  yes: node src/cli.mjs yes ${now.question}\n  no:  node src/cli.mjs no ${now.question} "why not"`)
}
async function main(){
  if(!['ask','yes','no','carry-on'].includes(what)||!first)return console.log(help)
  const db=new Database(file), shop=openShop(db), {open}=await import(byHand?'./by-hand.mjs':'./with-langgraph.mjs')
  const desk=open({db,shop,model:process.env.GOOGLE_API_KEY?await gemini():practiceModel})
  if(what==='ask'){const run=randomBytes(3).toString('hex');return show(run,await desk.start(run,first))}
  const run=first.split('/')[0]
  if(what!=='carry-on'){
    const now=await desk.look(run)
    if(now.question!==first)throw new Error('That question isn’t waiting for an answer.')
    shop.record(first,{yes:what==='yes',note:rest.join(' '),who:process.env.USER??process.env.USERNAME})
  }
  show(run,await desk.carryOn(run))
}
main().catch(e=>{console.error(e.message);process.exitCode=1})
