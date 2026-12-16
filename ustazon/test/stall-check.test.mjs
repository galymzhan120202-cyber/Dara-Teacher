import test from 'node:test';
import assert from 'node:assert/strict';
import {stallReport} from '../stall-check.mjs';

test('publishing is reported stalled only when no upload is recent',()=>{
  const now=new Date('2026-12-16T12:00:00Z');
  const jobs=[{publishAt:'2026-12-05T13:00:00Z',status:'ready'},{publishAt:'2026-12-15T16:00:00Z',videoId:'abcdefghijk'}];
  assert.equal(stallReport({jobs},now).stalled,false);
  assert.equal(stallReport({jobs},new Date('2026-12-17T05:00:00Z')).stalled,true);
  assert.equal(stallReport({jobs:[{...jobs[1],publishAt:'2026-12-16T16:00:00Z'}]},now).stalled,false);
  assert.equal(stallReport({jobs:[]},now).stalled,true);
});
