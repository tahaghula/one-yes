// What the model may ask for, and what both versions of the agent do with it.
import {HumanMessage,SystemMessage,ToolMessage} from '@langchain/core/messages'

export const tools=[
  {type:'function',function:{name:'find_order',description:'Look up one order: customer, item, what was paid and what is left to refund, in cents.',
    parameters:{type:'object',properties:{order:{type:'integer'}},required:['order']}}},
  {type:'function',function:{name:'refund',description:'Pay money back for one order. A person is asked first and may say no.',
    parameters:{type:'object',properties:{order:{type:'integer'},cents:{type:'integer',description:'The amount in cents'},
      reason:{type:'string',description:'One short sentence for the person who decides'}},required:['order','cents','reason']}}}]

export const opening=text=>[new SystemMessage('You help customers of a small furniture shop. Look an order up before you refund it. Refund only what the customer asks for, and only orders they name. If a refund is refused, say so kindly and don’t ask for it again. Answer the customer in one or two short sentences.'),new HumanMessage(text)]

/** The first thing the model asked for that has no result yet. */
export function nextCall(messages){
  const done=new Set(messages.filter(m=>m.getType()==='tool').map(m=>m.tool_call_id))
  return messages.flatMap(m=>m.getType()==='ai'?m.tool_calls??[]:[]).find(c=>!done.has(c.id))
}
const result=(call,content)=>new ToolMessage({tool_call_id:call.id,name:call.name,content:typeof content==='string'?content:JSON.stringify(content)})
// The same for the same call, however often it runs. The call was saved before anybody was asked.
const paying=(run,call)=>({key:`${run}:${call.id}`,order:call.args.order,cents:call.args.cents})

/** The result of a call that needs no person: a look-up, a refund that can't be paid anyway, or a tool that doesn't exist. */
export function withoutAsking(shop,run,call){
  if(call.name==='find_order')return result(call,shop.find(call.args.order)??`There is no order ${call.args.order}.`)
  if(call.name!=='refund')return result(call,`There is no tool called ${call.name}.`)
  const no=shop.problem(paying(run,call));return no&&result(call,no)
}
/** The result of a refund after a person has answered. */
export function afterAnswer(shop,run,call,answer){
  if(!answer.yes)return result(call,`A person said no.${answer.note?` ${answer.note}`:''}`)
  try{return result(call,{refunded:shop.refund(paying(run,call))})}catch(e){return result(call,`Not paid. ${e.message}`)}
}
