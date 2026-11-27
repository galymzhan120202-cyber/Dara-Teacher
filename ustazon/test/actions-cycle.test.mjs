import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {runActionsCycle} from '../actions-cycle.mjs';
import {runCycle} from '../runner.mjs';
import {budgetReport} from '../budget.mjs';
import {preparedNarrationStatus} from '../prepared-audio.mjs';
import {planDay} from '../schedule.mjs';
const config=JSON.parse(await fs.readFile(new URL('../automation.json',import.meta.url),'utf8'));

test('two daily videos need six fresh speech requests with prepared CTA',async()=>{
 const r=budgetReport(config,{},new Date('2026-11-27T11:00:00Z'),await preparedNarrationStatus(config));
 assert.equal(r.expectedRequestsWithoutRetriesOrCache.speech,6);assert.equal(r.expectedRequestsWithoutRetriesOrCache.script,0);assert.equal(r.capCoversExpectedRequests,true);
});
test('503 retries the same unfinished job, reuses its work and publishes each video once',async()=>{
 const cfg=structuredClone(config);cfg.youtube.enabled=true;const state={jobs:[]};let ms=Date.parse('2026-11-27T11:00:00Z'),attempts=0;const sent=[];
 const run=()=>runCycle({state,config:cfg,save:async()=>{},now:()=>new Date(ms),generate:async j=>{attempts++;if(attempts===1){j.audioFiles=['cached.wav'];throw Object.assign(Error('busy'),{status:503});}if(j.language==='kk')assert.deepEqual(j.audioFiles,['cached.wav']);},publish:async j=>{sent.push(j.id);j.youtube={videoId:j.id};}});
 await runActionsCycle({settings:{config:cfg,apiKey:''},now:()=>new Date(ms),sleep:async n=>{ms+=n;},run,loadState:async()=>state,stopped:async()=>false});
 assert.equal(attempts,3);assert.equal(state.jobs.length,2);assert.equal(new Set(sent).size,2);assert.equal(sent.length,2);
});
test('daily quota waits for reset and resumes the same two jobs tomorrow without a flood',async()=>{
 const cfg=structuredClone(config);cfg.youtube.enabled=true;const state={jobs:[]};let calls=0,sleeps=0;
 const now=new Date('2026-11-27T11:00:00Z');
 await runActionsCycle({settings:{config:cfg,apiKey:''},now:()=>now,sleep:async()=>sleeps++,stopped:async()=>false,loadState:async()=>state,
 run:()=>runCycle({state,config:cfg,save:async()=>{},now:()=>now,generate:async j=>{calls++;j.audioFiles=['saved.wav'];throw Object.assign(Error('daily quota'),{code:'GEMINI_DAILY_BUDGET',nextAt:'2026-11-28T08:03:00Z'});},publish:async()=>assert.fail('quota blocked')})});
 const ids=state.jobs.map(j=>j.id);assert.equal(calls,1);assert.equal(sleeps,0);
 let made=0;await runCycle({state,config:cfg,save:async()=>{},now:()=>new Date('2026-11-28T09:00:00Z'),generate:async()=>made++,publish:async j=>{j.youtube={videoId:j.id};}});
 assert.equal(made,2);assert.equal(state.jobs.length,2);assert.deepEqual(new Set(state.jobs.map(j=>j.id)),new Set(ids));
});
test('changing an already-planned day to two slots requires explicit reconciliation',()=>{
 assert.throws(()=>planDay({jobs:[{id:'old',date:'2026-11-27',slot:'daily'}]},'2026-11-27',config),/Review/);
});
