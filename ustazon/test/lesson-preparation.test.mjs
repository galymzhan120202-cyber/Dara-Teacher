import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {lessonFile,prepareLesson,validateLessonDraft} from '../prepare-gemini.mjs';
import {assertVerifiedTopic,bank,makeVerifiedTopic} from '../verified-content.mjs';
const catalog=JSON.parse(await fs.readFile(lessonFile,'utf8'));
const lesson=catalog.lessons.find(x=>x.id==='math-cf2ef6bbfb6e');

test('new quarterly sources retain every source row without counting annual duplicates',()=>{
  assert.equal(catalog.lessons.length,4619);
  assert.equal(new Set(catalog.lessons.map(l=>l.id)).size,4619);
  assert.equal(catalog.lessons.reduce((n,l)=>n+l.sources.length,0),5693);
  assert.equal(new Set(catalog.lessons.map(l=>l.subject)).size,15);
  for(const item of catalog.lessons)for(const source of item.sources){
    assert(['qmj_pdf_main_part1.zip','qmj_pdf_main_part2.zip','qmj_pdf_variants.zip'].includes(source.archive));
    assert(!source.file.includes('annual'));assert(source.page>0);assert(source.objectives.trim());
  }
});

test('Gemini preparation binds one grade and objective and rejects substituted evidence',()=>{
  const packet=prepareLesson(lesson,{language:'ru',format:'quiz'});
  const scene={headline:'Какой знак подходит?',body:'Сравните два ряда кружков.',narration:'Посчитайте кружки в каждом ряду и выберите подходящий знак.',visualPlan:'Two rows of five and six counters.',authoredExample:true};
  const draft={sourceId:lesson.id,language:'ru',format:'quiz',title:'Сравниваем числа',objectiveQuote:packet.source.objectives.slice(0,40),scenes:[scene,scene,scene],reviewNotes:[]};
  const result=validateLessonDraft(draft,packet);
  assert.equal(result.publishable,false);assert.equal(result.status,'needs-review');
  assert.throws(()=>assertVerifiedTopic(result),{code:'CONTENT_REVIEW_REQUIRED'});
  for(const change of [d=>d.sourceId='different',d=>d.objectiveQuote='Evidence invented by Gemini',d=>d.scenes[0].narration='слишком кратко',d=>d.scenes[1].headline='x'.repeat(56)]){
    const changed=structuredClone(draft);change(changed);assert.throws(()=>validateLessonDraft(changed,packet));
  }
  assert.throws(()=>prepareLesson(lesson,{sourceIndex:999}),/specific source/);
});

test('new math example identifies its real source, subject and authored illustrations in both languages',()=>{
  const story=bank.stories.find(s=>s.id==='math-compare-five-six');
  for(const language of ['kk','ru']){
    const topic=makeVerifiedTopic({id:'math-review-'+language,language},story);assertVerifiedTopic(topic);
    assert(topic.tags.includes('математика'));assert(!topic.tags.includes('биология'));
    assert(topic.sourceRefs.some(s=>s.includes('math_g01_common_main_q1.pdf')));
    assert(topic.sourceRefs.some(s=>s.includes('authored examples')));
    assert.equal(topic.scenes[1].pauseSeconds,3);
    assert.equal(topic.scenes[1].assetId,'math-compare-question');
    assert.equal(topic.scenes[2].assetId,'math-compare-answer');
  }
});
