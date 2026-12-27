// Stands in for a language model, so the demo and the tests need no key and always do the same. It is a few plain rules:
// if the customer wants a refund, look up every order they name, ask to refund each in full, then answer. Like a real
// model, it gives each of its calls a new id, so asking it twice never gives the same call back.
import {randomUUID} from 'node:crypto'
import {AIMessage} from '@langchain/core/messages'
import {money} from './shop.mjs'

const json=text=>{try{return JSON.parse(text)}catch{return null}}
export const practiceModel={async invoke(messages){
  const text=messages.find(m=>m.getType()==='human').text, results=messages.filter(m=>m.getType()==='tool')
  const orders=[...new Set([...text.matchAll(/\border\s+#?(\d+)/gi)].map(m=>+m[1]))]
  const call=(name,args)=>({name,args,id:randomUUID(),type:'tool_call'})
  if(!/\brefund\b|money back/i.test(text)||/\b(not|don.?t|never)\b/i.test(text))return new AIMessage('I can only help with refunds. A colleague will answer you.')
  if(!orders.length)return new AIMessage('Which order is it about? Please send me its number.')
  if(!results.length)return new AIMessage({content:'',tool_calls:orders.map(order=>call('find_order',{order}))})
  const found=results.filter(m=>m.name==='find_order').map(m=>json(m.content)).filter(Boolean), refunds=results.filter(m=>m.name==='refund')
  if(!refunds.length&&found.length)return new AIMessage({content:'',tool_calls:found.map(o=>call('refund',{order:o.id,cents:o.paid,reason:`${o.customer} wants the money back for the ${o.item.toLowerCase()}.`}))})
  const said=refunds.map(m=>{const r=json(m.content)?.refunded;return r?`I refunded ${money(r.cents)} for order ${r.order}.`:`One refund didn’t go through: ${m.content}`})
  return new AIMessage(said.join(' ')||'I can’t find that order.')
}}
