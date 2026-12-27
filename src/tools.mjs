// What the model may ask for, and what both versions of the agent do with it.
import {randomUUID} from 'node:crypto'
import {AIMessage,HumanMessage,SystemMessage,ToolMessage} from '@langchain/core/messages'
import {money} from './shop.mjs'

export const tools=[
  {type:'function',function:{name:'find_order',description:'Look up one order: customer, item, what was paid and what is left to refund, in cents.',
    parameters:{type:'object',properties:{order:{type:'integer'}},required:['order']}}},
  {type:'function',function:{name:'refund',description:'Pay money back for one order. A person is asked first and may say no.',
    parameters:{type:'object',properties:{order:{type:'integer'},cents:{type:'integer',description:'The amount in cents'},
      reason:{type:'string',description:'One short sentence for the person who decides'}},required:['order','cents','reason']}}}]
const MOST_REPLIES=12, MOST_CALLS=20

export const opening=text=>[new SystemMessage('You help customers of a small furniture shop. Look an order up before you refund it. Refund only what the customer asks for, and only orders they name. If a refund is refused, say so kindly and don’t ask for it again. Answer the customer in one or two short sentences.'),new HumanMessage(text)]
const of=(messages,type)=>messages.filter(m=>m.getType()===type), callsIn=messages=>of(messages,'ai').flatMap(m=>m.tool_calls??[])
/** Text from a customer or a model, on one line, without characters that move the cursor or turn the direction round. */
export const plain=text=>text.replace(/[\p{C}\p{Z}]+/gu,' ').trim()

// A timer of our own: not every model listens to the signal.
async function inTime(model,messages,patience){
  const stop=new AbortController();let timer
  const late=new Promise((_,no)=>{timer=setTimeout(()=>{no(new Error('The model didn’t reply in time. Nothing is lost: carry on later.'));stop.abort()},patience)})
  try{return await Promise.race([model.invoke(messages,{signal:stop.signal}),late])}finally{clearTimeout(timer)}
}
/** Asks the model, and checks its reply once, here, before anybody saves it. */
export async function ask(model,messages,patience=180_000){
  const before=callsIn(messages);if(of(messages,'ai').length>=MOST_REPLIES)return closing(messages)
  const reply=await inTime(model,messages,patience), asked=(reply.tool_calls??[]).filter(c=>typeof c?.name==='string')
  if(before.length+asked.length>MOST_CALLS)return closing(messages)
  // An id only joins a call to its result, so it has to be plain text and new. Of the rest, only what we know is kept.
  const used=new Set(before.map(c=>c.id)), own=id=>{const ok=typeof id==='string'&&/^[!-~]{1,200}$/.test(id)&&!used.has(id)?id:randomUUID();used.add(ok);return ok}
  const number=x=>typeof x==='number'?x:null, known=({name,args:a})=>name==='find_order'?{order:number(a?.order)}:name==='refund'?{order:number(a?.order),cents:number(a?.cents),reason:typeof a?.reason==='string'?a.reason:''}:{}
  const checked=new AIMessage({content:reply.content,additional_kwargs:reply.additional_kwargs,response_metadata:reply.response_metadata,
    tool_calls:asked.map(c=>({type:'tool_call',id:own(c.id),name:c.name,args:known(c)}))})
  return asked.length||plain(checked.text)?checked:closing(messages)
}
/** The last answer when the model has none: what was really paid, and that somebody will look. */
function closing(messages){
  const paid=of(messages,'tool').map(m=>m.artifact).filter(Boolean).map(r=>`${money(r.cents)} for order ${r.order}`)
  return new AIMessage(`${paid.length?`I refunded ${paid.join(' and ')}. `:''}A colleague will look at the rest and write to you.`)
}

/** The first thing the model asked for that has no result yet, and its place among all calls. */
export function nextCall(messages){
  const done=new Set(of(messages,'tool').map(m=>m.tool_call_id))
  return callsIn(messages).map((c,place)=>({...c,place})).find(c=>!done.has(c.id))
}
const result=(call,content,artifact)=>new ToolMessage({tool_call_id:call.id,name:call.name,artifact,content:typeof content==='string'?content:JSON.stringify(content)})
// The key is the place of the call in the conversation, which nothing the model sends can change.
const paying=(run,call)=>({key:`${run}:${call.place}`,order:call.args.order,cents:call.args.cents})
const refunded=(call,receipt)=>result(call,{refunded:receipt},receipt)
/** What the person is shown before they decide. */
export const request=(messages,{args})=>({order:args.order,cents:args.cents,reason:args.reason,customer:of(messages,'human').at(-1).text})

/** The result of a call that needs no person: a look-up, a refund that is paid already or can't be, or a tool that doesn't exist. */
export function withoutAsking(shop,run,call){
  if(call.name==='find_order')return result(call,shop.find(call.args.order)??'There is no such order.')
  if(call.name!=='refund')return result(call,'There is no such tool.')
  const asked=paying(run,call), no=shop.problem(asked), paid=!no&&shop.receipt(asked.key)
  return no?result(call,no):paid?refunded(call,paid):null
}
/** The result of a refund after a person has answered. */
export function afterAnswer(shop,run,call,answer){
  const {key,order,cents}=paying(run,call)
  if(!answer.yes)return result(call,`A person said no.${answer.note?` ${answer.note}`:''}`)
  if(answer.order!==order||answer.cents!==cents)return result(call,'Not paid. The yes was for another refund.')
  try{return refunded(call,shop.refund({key,order,cents}))}catch(e){return result(call,`Not paid. ${e.message}`)}
}
