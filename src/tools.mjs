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

/** Asks the model, and checks its reply once, here, before anybody saves it. */
export async function ask(model,messages){
  const before=callsIn(messages);if(of(messages,'ai').length>=MOST_REPLIES)return closing(messages)
  const reply=await model.invoke(messages), asked=reply.tool_calls??[]
  if(before.length+asked.length>MOST_CALLS||!asked.length&&!reply.text.trim())return closing(messages)
  // A yes and a payment belong to one call by its id, so each id is plain text and used once in a conversation.
  const used=new Set(before.map(c=>c.id)), own=id=>{const ok=typeof id==='string'&&/^[\w-]{1,100}$/.test(id)&&!used.has(id)?id:randomUUID();used.add(ok);return ok}
  const object=args=>args&&typeof args==='object'&&!Array.isArray(args)?args:{}
  return new AIMessage({content:reply.content,additional_kwargs:reply.additional_kwargs,response_metadata:reply.response_metadata,
    tool_calls:asked.map(c=>({type:'tool_call',id:own(c.id),name:String(c.name),args:object(c.args)}))})
}
/** The last answer when the model has none: what was really paid, and that somebody will look. */
function closing(messages){
  const paid=of(messages,'tool').map(m=>m.artifact).filter(Boolean).map(r=>`${money(r.cents)} for order ${r.order}`)
  return new AIMessage(`${paid.length?`I refunded ${paid.join(' and ')}. `:''}A colleague will look at the rest and write to you.`)
}

/** The first thing the model asked for that has no result yet. */
export function nextCall(messages){
  const done=new Set(of(messages,'tool').map(m=>m.tool_call_id))
  return callsIn(messages).find(c=>!done.has(c.id))
}
const result=(call,content,artifact)=>new ToolMessage({tool_call_id:call.id,name:call.name,artifact,content:typeof content==='string'?content:JSON.stringify(content)})
const paying=(run,call)=>({key:`${run}:${call.id}`,order:call.args.order,cents:call.args.cents})
/** What the person is shown before they decide. */
export const request=(messages,{args})=>({order:args.order,cents:args.cents,reason:String(args.reason??''),customer:of(messages,'human').at(-1).text})

/** The result of a call that needs no person: a look-up, a refund that can't be paid anyway, or a tool that doesn't exist. */
export function withoutAsking(shop,run,call){
  if(call.name==='find_order')return result(call,shop.find(call.args.order)??'There is no such order.')
  if(call.name!=='refund')return result(call,'There is no such tool.')
  const no=shop.problem(paying(run,call));return no&&result(call,no)
}
/** The result of a refund after a person has answered. */
export function afterAnswer(shop,run,call,answer){
  const {key,order,cents}=paying(run,call)
  if(!answer.yes)return result(call,`A person said no.${answer.note?` ${answer.note}`:''}`)
  if(answer.order!==order||answer.cents!==cents)return result(call,'Not paid. The yes was for another refund.')
  try{const r=shop.refund({key,order,cents});return result(call,{refunded:r},r)}catch(e){return result(call,`Not paid. ${e.message}`)}
}
