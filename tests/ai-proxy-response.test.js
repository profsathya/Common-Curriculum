const {test}=require('node:test');
const assert=require('node:assert/strict');
const {handler}=require('../netlify/functions/ai-proxy');
const event={httpMethod:'POST',headers:{origin:'https://profsathya.github.io'},body:JSON.stringify({messages:[{role:'user',content:'QA fictional example'}]})};
test('proxy collects text blocks and preserves response interface',async()=>{
 const old=global.fetch,key=process.env.ANTHROPIC_API_KEY;process.env.ANTHROPIC_API_KEY='test-only';
 try {global.fetch=async()=>({ok:true,json:async()=>({content:[{type:'thinking',thinking:'private'},{type:'text',text:'first'},{type:'text',text:'second'}],usage:{output_tokens:2}})});
 const r=await handler(event);assert.equal(r.statusCode,200);assert.deepEqual(JSON.parse(r.body),{content:'first\nsecond',usage:{output_tokens:2}});
 global.fetch=async()=>({ok:true,json:async()=>({content:[]})});assert.equal((await handler(event)).statusCode,502);
 global.fetch=async()=>{const e=new Error('timeout');e.name='TimeoutError';throw e;};assert.equal((await handler(event)).statusCode,504);
 }finally{global.fetch=old;if(key===undefined)delete process.env.ANTHROPIC_API_KEY;else process.env.ANTHROPIC_API_KEY=key;}
});
test('only a page that names Sonnet 5.6 gets it, with low effort; other names are unchanged',async()=>{
 const old=global.fetch,key=process.env.ANTHROPIC_API_KEY;process.env.ANTHROPIC_API_KEY='test-only';
 try {let sent;global.fetch=async(u,o)=>{sent=JSON.parse(o.body);return {ok:true,json:async()=>({model:sent.model,content:[{type:'text',text:'ok'}]})};};
 const ask=async model=>{const r=await handler({...event,body:JSON.stringify({model,max_tokens:2000,messages:[{role:'user',content:'QA'}]})});return JSON.parse(r.body);};
 assert.equal((await ask('claude-sonnet-5-6')).model,'claude-sonnet-5-6');assert.deepEqual(sent.output_config,{effort:'low'});assert.equal(sent.thinking,undefined);
 for(const [name,want] of [['claude-sonnet-5','claude-sonnet-5'],['claude-sonnet-4-6','claude-sonnet-5'],['claude-haiku-4-5-20251001','claude-haiku-4-5-20251001'],['claude-opus-5-6','claude-sonnet-5'],[undefined,'claude-sonnet-5']]){
  assert.equal((await ask(name)).model,want);assert.equal('output_config' in sent,false);}
 }finally{global.fetch=old;if(key===undefined)delete process.env.ANTHROPIC_API_KEY;else process.env.ANTHROPIC_API_KEY=key;}
});
test('discussion parser rejects malformed output instead of inventing questions',()=>{
 const fs=require('node:fs'),vm=require('node:vm');
 const source=fs.readFileSync(require.resolve('../js/activity-components.js'),'utf8');
 const start=source.indexOf('  function parseDiscussionQuestions('),end=source.indexOf('  async function handleAiGenerate(',start);
 const ctx={};vm.runInNewContext(source.slice(start,end)+';this.parse=parseDiscussionQuestions;',ctx);
 assert.throws(()=>ctx.parse('plain prose'),/unreadable/);
 assert.throws(()=>ctx.parse('{"questions":[]}'),/unreadable/);
 assert.throws(()=>ctx.parse(''),/no text/);
 assert.equal(ctx.parse('```json\n{"questions":["Which evidence?"]}\n```').questions[0],'Which evidence?');
});
test('saved AI drafts and failed generations do not unlock export',()=>{
 const fs=require('node:fs'),vm=require('node:vm');
 const source=fs.readFileSync(require.resolve('../js/activity-engine.js'),'utf8');
 const start=source.indexOf('  function isQuestionSubstantiallyAnswered('),end=source.indexOf('\n  /**',start);
 const ctx={};vm.runInNewContext(source.slice(start,end)+';this.ready=isQuestionSubstantiallyAnswered;',ctx);
 const q={type:'ai-discussion'};
 assert.equal(ctx.ready(q,{answer:{phase:'enter',enteredResponse:'Draft'}}),false);
 assert.equal(ctx.ready(q,{answer:{phase:'discuss',aiQuestions:['Why?']}}),false);
 assert.equal(ctx.ready(q,{answer:{phase:'summarize',aiQuestions:['Why?'],discussionSummary:'My revision.'}}),true);
});
