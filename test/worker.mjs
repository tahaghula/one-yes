// Runs the conversation in a process of its own. With a number, the process kills itself at that moment.
import {writeFileSync} from 'node:fs'
import {converse} from './conversation.mjs'
const [version,file,at]=process.argv.slice(2);let moment=0
const now=await converse(version,file,()=>{if(++moment===+at){writeFileSync(`${file}.killed`,at);process.kill(process.pid,'SIGKILL')}})
console.log(JSON.stringify({moments:moment,...now}))
