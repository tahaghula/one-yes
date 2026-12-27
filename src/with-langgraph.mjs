// The agent as a LangGraph graph. LangGraph saves the state after every step and can stop in the middle for a person.
import {StateGraph,StateSchema,MessagesValue,START,END,Command,interrupt} from '@langchain/langgraph'
import {SqliteSaver} from '@langchain/langgraph-checkpoint-sqlite'
import {opening,ask,nextCall,request,withoutAsking,afterAnswer} from './tools.mjs'

export function open({db,shop,model}){
  db.exec('CREATE TABLE IF NOT EXISTS started (id TEXT PRIMARY KEY, text TEXT NOT NULL)')
  const route=({messages})=>nextCall(messages)?'act':messages.at(-1).getType()==='ai'?END:'think'
  const graph=new StateGraph(new StateSchema({messages:MessagesValue}))
    .addNode('think',async({messages})=>({messages:[await ask(model,messages)]}))
    .addNode('act',({messages},config)=>{
      const run=config.configurable.thread_id, call=nextCall(messages)
      // interrupt stops here. After the answer this node starts again from its first line.
      return {messages:[withoutAsking(shop,run,call)??afterAnswer(shop,run,call,interrupt(request(messages,call)))]}
    })
    .addEdge(START,'think').addConditionalEdges('think',route,['act',END]).addConditionalEdges('act',route,['act','think'])
    .compile({checkpointer:new SqliteSaver(db)})
  const at=run=>({configurable:{thread_id:run},durability:'sync',recursionLimit:60})

  // Unfinished work is in tasks, not in next: killed after a step but before its checkpoint, next is empty and tasks isn't.
  async function look(run){
    const s=await graph.getState(at(run)), asked=s.tasks.flatMap(t=>t.interrupts)[0], messages=s.values.messages??[]
    if(!messages.length){const text=db.prepare('SELECT text FROM started WHERE id = ?').get(run)?.text;return text===undefined?{state:'new'}:{state:'working',input:{messages:opening(text)}}}
    return asked?{state:'waiting',question:`${run}/${asked.id}`,refund:asked.value,id:asked.id}:s.tasks.length?{state:'working'}:{state:'done',said:messages.at(-1).text}
  }
  /** Goes on until a person is needed or the work is done. Also the way back after a crash. */
  async function carryOn(run){
    for(;;){
      const now=await look(run), answer=now.state==='waiting'&&shop.answer(now.question)
      if(now.state!=='working'&&!answer)return now
      // Resume by the question's own id. A plain resume gives the answer to whatever question is waiting by now.
      await graph.invoke(answer?new Command({resume:{[now.id]:answer}}):now.input??null,at(run))
    }
  }
  return {look,carryOn,async start(run,text){
    if(!db.prepare('INSERT OR IGNORE INTO started VALUES (?, ?)').run(run,text).changes)throw new Error(`${run} has already started.`)
    return carryOn(run)
  }}
}
