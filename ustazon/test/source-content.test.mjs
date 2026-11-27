import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {packetFor,sourceDraftHash,generateSourceTopic,makeSourceTopic,selectSource,sourceCatalog,SOURCE_REVISION} from '../source-content.mjs';
import {bank,assertVerifiedTopic} from '../verified-content.mjs';
import {generateTopic} from '../content.mjs';
import {loadProject,createTimeline} from '../model.mjs';
import {makeRenderer} from '../draw.mjs';
import {localizedTheme} from '../localize.mjs';
import {budgetReport} from '../budget.mjs';
import {preparedNarrationStatus} from '../prepared-audio.mjs';
const config=JSON.parse(await fs.readFile(new URL('../automation.json',import.meta.url),'utf8'));
export function fixture(language='kk'){
 const packet=packetFor('math-cf2ef6bbfb6e',language,'quiz');
 const texts=language==='kk'?[
 ['Мақсатқа қай әрекет сай?','Сандарды салыстыруға тапсырма таңдаңыз.','Оқу мақсаты сандарды салыстыру болса, оқушыға қандай тапсырма берген дұрыс деп ойлайсыз?',['Сандарды салыстыру','Сандарды көшіріп жазу']],
 ['Екі әрекетті салыстырыңыз','Қайсысы салыстыру дағдысын көрсетеді?','Бір оқушы сандарды салыстырады, екіншісі оларды көшіріп жазады. Қайсысының әрекеті оқу мақсатына сай?',['Бірінші: салыстыру','Екінші: көшіріп жазу']],
 ['Салыстыру мақсатына сай','Таңдауын дәлелдеп айтсын.','Бірінші әрекет оқу мақсатына сай келеді. Оқушы сандарды салыстырып, өз таңдауын дәлелдеп көрсін.',['Әрекет: сандарды салыстыру','Дәлел: мақсаттағы салыстыру дағдысы']]
 ]:[
 ['Какое действие подходит?','Выберите задание на сравнение чисел.','Если цель урока — сравнивать числа, какое действие ученика лучше соответствует этой цели?',['Сравнить два числа','Переписать два числа']],
 ['Сравните два действия','Какое показывает умение сравнивать?','Первый ученик сравнивает числа, второй переписывает их. Какое действие соответствует учебной цели?',['Первый: сравнивает','Второй: переписывает']],
 ['Сравнение соответствует цели','Попросите обосновать выбор.','Первое действие соответствует цели: ученик сравнивает числа. Попросите его объяснить свой выбор.',['Действие: сравнивать числа','Основание: умение из учебной цели']]
 ];
 const draft={sourceId:packet.sourceId,language,format:'quiz',title:language==='kk'?'Сандарды салыстыру мақсатына сай тапсырма':'Задание к цели сравнения чисел',objectiveQuote:'біртаңбалы сандарды және 10 санын оқу, жазу және салыстыру',reviewNotes:[],scenes:texts.map(([headline,body,narration,visualCards])=>({headline,body,narration,visualCards,visualPlan:'Two actions are compared to the supplied objective.',authoredExample:true}))};
 const review={sourceId:packet.sourceId,draftHash:sourceDraftHash(packet,draft),approved:true,checks:{sourceSupport:true,language:true,answerEvidence:true,visualAgreement:true,noUnsupportedClaims:true,classroomSuitability:true},reason:'Test fixture: comparison action matches the literal supplied objective.'};
 const job={id:'auto-source-'+language,date:'2026-11-28',language,format:'quiz',sourceWork:{sourceId:packet.sourceId,sourceIndex:0,revision:SOURCE_REVISION,attempts:0}};
 return {packet,draft,review,job};
}
test('approved source scripts render in both languages; changed evidence or content cannot publish',async()=>{
 const project=await loadProject(new URL('../catalog.json',import.meta.url).pathname.replace(/^\/(\w:)/,'$1'),new URL('../theme.json',import.meta.url).pathname.replace(/^\/(\w:)/,'$1'));
 for(const language of ['kk','ru']){
  const f=fixture(language),topic=makeSourceTopic(f.job,f.packet,f.draft,f.review,config.gemini.model);assertVerifiedTopic(topic);
  const renderer=makeRenderer(localizedTheme(project.theme,language),createTimeline(topic),{width:540,height:960,fontPath:project.fontPath,assets:project.visualAssets,captions:true});renderer.draw(0);renderer.draw(14*30);
  assert.equal(topic.scenes[1].pauseSeconds,3);
  for(const change of [t=>t.sourceReview.approved=false,t=>t.sourceReview.checks.answerEvidence=false,t=>t.sourceDraft.scenes[2].narration='Invented explanation',t=>t.scenes[0].lesson.cards[0]='Wrong visual',t=>t.sourceIndex=999]){const changed=structuredClone(topic);change(changed);assert.throws(()=>assertVerifiedTopic(changed),{code:'CONTENT_REVIEW_REQUIRED'});}
 }
});
test('automatic source generation takes over only after the reviewed bank is exhausted',async()=>{
 const f=fixture();delete f.job.sourceWork;let calls=0;
 const recent=[...bank.stories.map(s=>({contentKey:s.id+':kk',language:'kk'})),...sourceCatalog.lessons.filter(l=>l.id!==f.packet.sourceId).map(l=>({contentKey:'source:'+l.id+':kk'}))];
 // The same topic has quarterly variants; force the known source for the deterministic fixture.
 f.job.date='2026-09-20';
 const result=await generateTopic({config,job:f.job,recent,client:{generateJSON:async()=>({value:++calls===1?f.draft:f.review})}});
 assert.equal(result.origin,'source-reviewed');assert.equal(calls,2);assertVerifiedTopic(result.topic);
});
test('quota between draft and review resumes with the saved draft, not another paid draft request',async()=>{
 const f=fixture();let saved;const save=async()=>{saved=structuredClone(f.job);};let n=0;
 await assert.rejects(generateSourceTopic({config,job:f.job,save,client:{generateJSON:async()=>{if(++n===1)return {value:f.draft};throw Object.assign(Error('quota'),{code:'GEMINI_DAILY_BUDGET'});}}}),{code:'GEMINI_DAILY_BUDGET'});
 assert.deepEqual(saved.sourceWork.draft,f.draft);let calls=0;
 const result=await generateSourceTopic({config,job:saved,client:{generateJSON:async()=>{calls++;return {value:f.review};}}});
 assert.equal(calls,1);assertVerifiedTopic(result.topic);
});
test('a negative review records the rejection and another source is selected next time',async()=>{
 const f=fixture();f.job.sourceWork.draft=f.draft;let saves=0;
 await assert.rejects(generateSourceTopic({config,job:f.job,save:async()=>saves++,client:{generateJSON:async()=>({value:{...f.review,approved:false}})}}),{code:'SOURCE_DRAFT_REJECTED'});
 assert.equal(f.job.sourceWork,undefined);assert.equal(f.job.sourceRejected[0].sourceId,f.packet.sourceId);assert(saves>0);
 assert.notEqual(selectSource(f.job).sourceId,f.packet.sourceId);
 const packet=selectSource({...f.job,sourceRejected:[]},[{rejectedSourceId:f.packet.sourceId,language:'kk'}]);assert.notEqual(packet.sourceId,f.packet.sourceId);
});
test('source selection rotates subjects and never repeats a used topic in the same language',()=>{
 const recent=[],job={id:'rotation',date:'2026-11-28',format:'tip',language:'kk'},subjects=new Set();
 for(let i=0;i<15;i++){const p=selectSource(job,recent);assert(!recent.some(r=>r.sourceId===p.sourceId));subjects.add(p.sourceId.split('-')[0]);recent.push({sourceId:p.sourceId,language:'kk',contentKey:'source:'+p.sourceId+':kk'});}
 assert.equal(subjects.size,15);
});
test('two automatic source videos fit configured script, speech and combined daily caps',async()=>{
 const report=budgetReport(config,{},new Date(),await preparedNarrationStatus(config));
 assert.equal(report.automaticSourceGeneration.script,4);assert.equal(report.automaticSourceGeneration.speech,6);assert.equal(report.automaticSourceGeneration.total,10);assert(report.automaticSourceGeneration.capCoversExpectedRequests);
});
