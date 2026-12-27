// The same agent without LangGraph: one table for the state, and a loop.
import {mapChatMessagesToStoredMessages as pack,mapStoredMessagesToChatMessages as unpack} from '@langchain/core/messages'
import {opening,ask,nextCall,request,withoutAsking,afterAnswer} from './tools.mjs'

export function open({db,shop,model,patience}){
  db.exec('CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, messages TEXT NOT NULL, step INTEGER NOT NULL)')
  const read=run=>{const r=db.prepare('SELECT messages, step FROM runs WHERE id = ?').get(run);return r&&{messages:unpack(JSON.parse(r.messages)),step:r.step}}
  // Saves only if nobody else has saved since we read. If somebody has, the loop reads again and goes on from there.
  const save=(run,{messages,step},message)=>db.prepare('UPDATE runs SET messages = ?, step = step + 1 WHERE id = ? AND step = ?').run(JSON.stringify(pack([...messages,message])),run,step)

  /** Goes on until a person is needed or the work is done. Also the way back after a crash. */
  async function carryOn(run,once=false){
    for(;;){
      const saved=read(run);if(!saved)return {state:'new'}
      const {messages}=saved, call=nextCall(messages), last=messages.at(-1)
      if(!call&&last.getType()==='ai')return {state:'done',said:last.text}
      let message=call&&withoutAsking(shop,run,call)
      if(call&&!message){
        const question=`${run}/${call.place}`, answer=shop.answer(question)
        if(once||!answer)return {state:'waiting',question,refund:request(messages,call)}
        message=afterAnswer(shop,run,call,answer)
      }
      if(once)return {state:'working'}
      save(run,saved,message??await ask(model,messages,patience))
    }
  }
  const begin=db.transaction((run,text)=>{shop.begin(run,'by-hand',text);db.prepare('INSERT INTO runs VALUES (?, ?, 0)').run(run,JSON.stringify(pack(opening(text))))})
  return {carryOn,look:run=>carryOn(run,true),async start(run,text){begin(run,text);return carryOn(run)}}
}
