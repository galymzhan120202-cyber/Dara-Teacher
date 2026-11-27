import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {setTimeout as pause} from 'node:timers/promises';
import {execute} from './daily.mjs';
import {HERE,loadSettings} from './config.mjs';
import {openStore} from './store.mjs';
import {localDate} from './schedule.mjs';
import {eligible,configIdentity,stageBlocked} from './reliability.mjs';

export function nextRetryAt(state,config,apiKey,now,deadline) {
 const identity=configIdentity(config,apiKey),today=localDate(now,config.timezone),times=[];
 for(const job of state.jobs.filter(j=>j.date===today&&!j.manualTest&&!j.superseded&&j.slot!=='sample')){
  for(const stage of ['generate','publish']){
   const retry=job.retries?.[stage];
   if(!retry||!['retry','quota','daily-limit','configuration','disk'].includes(retry.kind)||!retry.nextAt)continue;
   if(stage==='generate'&&['ready','uploaded'].includes(job.status)||stage==='publish'&&job.youtube?.videoId)continue;
   const at=new Date(Math.max(+now+1000,Date.parse(retry.nextAt)));
   if(+at<deadline&&eligible(job,stage,config,at,identity)&&!stageBlocked(state,stage,identity,at))times.push(+at);
  }
 }
 return times.length?Math.min(...times):null;
}

export async function runActionsCycle({settings,now=()=>new Date(),sleep=pause,run=execute,loadState,stopped}={}) {
 settings||=await loadSettings();
 const deadline=+now()+20*60000;
 const read=loadState||async function(){const store=await openStore(path.join(HERE,'.state'));try{return store.load();}finally{store.close();}};
 const isStopped=stopped||(()=>fs.access(path.join(HERE,'.state/STOP')).then(()=>true,()=>false));
 for(let cycle=0;cycle<4;cycle++){
  if(await isStopped())return;
  await run({command:'worker',once:true},settings);
  const at=nextRetryAt(await read(),settings.config,settings.apiKey,now(),deadline);
  if(!at||cycle===3){console.log('Cycle complete; durable pending work resumes on the next scheduled run.');return;}
  console.log('Temporary service failure; next attempt at '+new Date(at).toISOString());
  while(+now()<at){if(await isStopped())return;await sleep(Math.min(30000,at-+now()));}
 }
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url)await runActionsCycle();
