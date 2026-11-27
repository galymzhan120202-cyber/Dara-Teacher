// A manually dispatched, non-publishing check using the shared durable quota ledger.
import fs from 'node:fs/promises';
import path from 'node:path';
import {HERE,loadSettings} from './config.mjs';
import {GitHubState} from './remote-state.mjs';
import {openStore} from './store.mjs';
import {localDate} from './schedule.mjs';
import {createRequestGuard} from './budget.mjs';
import {GeminiClient,redact} from './gemini.mjs';
import {generateSourceTopic,SOURCE_REVISION} from './source-content.mjs';
import {loadProject,createTimeline} from './model.mjs';
import {makeRenderer} from './draw.mjs';
import {localizedTheme} from './localize.mjs';
import {renderVideo} from './encode.mjs';
if(process.env.GITHUB_EVENT_NAME!=='workflow_dispatch'||process.env.GITHUB_WORKFLOW!=='DaraUstaz source generation check')throw Error('Use the dedicated non-publishing workflow');
const {config,apiKey}=await loadSettings();
if(config.youtube.enabled||config.buffer.enabled)throw Error('Source checks must not enable publishing');
const store=await openStore(path.join(HERE,'.state')),remote=new GitHubState(),out=path.join(HERE,'source-review');
await fs.mkdir(out,{recursive:true});
try{
 store.acquire();const state=store.load(),id='source-check-'+process.env.GITHUB_RUN_ID;
 let job=state.jobs.find(j=>j.id===id);
 if(!job){job={id,date:localDate(new Date(),config.timezone),slot:'sample',language:'kk',format:'quiz',status:'sample',sourceWork:{sourceId:'math-cf2ef6bbfb6e',sourceIndex:0,revision:SOURCE_REVISION,attempts:0}};state.jobs.push(job);}
 const save=async()=>{store.save(state);await remote.checkpoint(store,state,HERE);};
 const client=new GeminiClient({apiKey,retries:0,beforeRequest:createRequestGuard({state,config,save,assertOwner:()=>store.assertOwner()})});
 const project=await loadProject(path.join(HERE,'catalog.json'),path.join(HERE,'theme.json'));project.theme=localizedTheme(project.theme,job.language);
 let report;
 try{
  const result=await generateSourceTopic({client,config,job,save,validateLayout:topic=>makeRenderer(project.theme,createTimeline(topic),{width:540,height:960,fontPath:project.fontPath,assets:project.visualAssets,captions:true})});
  await fs.writeFile(path.join(out,'topic.json'),JSON.stringify(result.topic,null,2));
  await renderVideo(project,result.topic,{outputDir:path.join(out,'preview'),previewOnly:true,width:540,fps:30,captions:true});
  report={status:'passed',sourceId:result.topic.sourceId,draftHash:result.topic.sourceReview.draftHash,review:result.topic.sourceReview,published:false,ttsRequests:0};
 }catch(error){report={status:'needs-retry',code:error.code||null,httpStatus:error.status||null,message:redact(error.message,[apiKey]),published:false,ttsRequests:0};}
 job.sourceCheck=report;await save();await fs.writeFile(path.join(out,'result.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}finally{store.release();store.close();}
