// 사용법: node run.mjs <게임 HTML> [방식마다 판 수] [첫 씨앗]   결과: results.json
// 원본 파일은 바꾸지 않는다. 수치 변경은 메모리에 읽어 들인 사본에만 적용한다.
import fs from 'node:fs';
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {fileURLToPath} from 'node:url';
import {load,play,STYLES} from './bot.mjs';

export const VARIANTS={
  before:{label:'지금 값',hit:1.3, pre:[2,1.5,1.2]},
  hitOnly:{label:'대박 배수만 낮춤',hit:1.05,pre:[2,1.5,1.2]},
  preOnly:{label:'투자 배수만 낮춤',hit:1.3, pre:[1.5,1.3,1.15]},
  after:{label:'둘 다 낮춤',hit:1.05,pre:[1.5,1.3,1.15]},
};
export const patchOf=v=>[['mult=1.3;S.hits++',`mult=${v.hit};S.hits++`]];
export const tweakOf=v=>G=>v.pre.forEach((x,i)=>{G.GRADES[i].pre=x;});

if(!isMainThread){const {file,v,style,from,n}=workerData,s=load(file,patchOf(VARIANTS[v])),out=[];
  for(let i=from;i<from+n;i++){const r=play(s,style,i,tweakOf(VARIANTS[v]));delete r.years;out.push(r);}
  parentPort.postMessage(out);
}else if(process.argv[1]===fileURLToPath(import.meta.url)){
  const file=process.argv[2],N=+process.argv[3]||200,first=+process.argv[4]||1001,t=Date.now(),jobs=[],all={},CH=50;
  for(const v in VARIANTS)for(const style in STYLES){if((v==='hitOnly'||v==='preOnly')&&!['hit','safe'].includes(style))continue;
    for(let k=0;k<N;k+=CH)jobs.push({file,v,style,from:first+k,n:Math.min(CH,N-k)});}
  await Promise.all(Array.from({length:6},async()=>{for(let j;j=jobs.shift();){const o=await new Promise((ok,no)=>{const w=new Worker(new URL(import.meta.url),{workerData:j});w.on('message',ok);w.on('error',no);});
    ((all[j.v]??={})[j.style]??=[]).push(...o);}}));
  const med=a=>{a=[...a].sort((x,y)=>x-y);return a.length?a[a.length>>1]:null;},yrs=m=>m===null?null:+((m-1)/12).toFixed(1),res={runsPerStyle:N,seeds:[first,first+N-1],variants:VARIANTS,rows:[]};
  for(const v in VARIANTS)for(const style in STYLES){const R=all[v]?.[style];if(!R)continue;const c={};R.forEach(r=>c[r.end]=(c[r.end]||0)+1);
    const U=R.filter(r=>r.end==='unicorn'),B=R.filter(r=>r.end==='bankrupt'),q=(a,p)=>{a=a.map(r=>r.month).sort((x,y)=>x-y);return a.length?yrs(a[Math.min(a.length-1,Math.floor(a.length*p))]):null;};
    res.rows.push({v,style,label:STYLES[style].label,runs:R.length,ends:c,unicornYear:yrs(med(U.map(r=>r.month))),unicornP10:q(U,.1),unicornP90:q(U,.9),equity:med(U.map(r=>r.equity)),bankruptYear:yrs(med(B.map(r=>r.month))),
      hitRate:+(100*R.reduce((a,r)=>a+(r.hits||0),0)/R.reduce((a,r)=>a+(r.launches||0),0)).toFixed(0),broken:R.filter(r=>r.bad||r.end==='stuck').length});}
  const s=load(file,patchOf(VARIANTS.before));res.repeatable=JSON.stringify(play(s,'hit',1))===JSON.stringify(play(s,'hit',1));
  res.totalRuns=res.rows.reduce((a,r)=>a+r.runs,0);
  fs.writeFileSync(new URL('./results.json',import.meta.url),JSON.stringify(res,null,1));
  for(const r of res.rows)console.log(JSON.stringify(r));console.log(res.totalRuns,'판',(Date.now()-t)/1000+'초','재현',res.repeatable);
}
