// Reads `daily.mjs status` JSON from stdin and exits 1 when no video has been
// uploaded to YouTube for too long, so GitHub marks the run failed and emails
// the owner instead of reporting success while nothing is published.
import {fileURLToPath} from 'node:url';
import path from 'node:path';

export function stallReport(status,now=new Date(),maxHours=36) {
  const uploaded=(status.jobs||[]).filter(job=>job.videoId&&job.publishAt).map(job=>Date.parse(job.publishAt)).filter(Number.isFinite);
  const last=uploaded.length?Math.max(...uploaded):null;
  const hours=last===null?Infinity:(now.getTime()-last)/3600000;
  return {stalled:hours>maxHours,lastPublishAt:last===null?null:new Date(last).toISOString(),hours:Number.isFinite(hours)?Math.round(hours):null,maxHours};
}
async function main() {
  let input='';for await(const chunk of process.stdin)input+=chunk;
  const start=input.indexOf('{');if(start<0)throw new Error('status output has no JSON');
  const report=stallReport(JSON.parse(input.slice(start)),new Date(),Number(process.env.USTAZON_STALL_HOURS)||36);
  console.log(JSON.stringify(report));
  if(report.stalled){console.error('::error::No YouTube video uploaded for '+(report.hours??'unknown')+' hours. Check the queue errors above.');process.exitCode=1;}
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(error=>{console.error('Ustazon stall check: '+error.message);process.exitCode=1;});
