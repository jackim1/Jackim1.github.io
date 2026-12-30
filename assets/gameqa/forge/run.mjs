// 사용법: node run.mjs <규칙파일 core.js> [빌드마다 판 수]   결과: results.json
// core.js 는 게임 HTML 에서 화면 코드를 뺀 규칙 부분이다. 게임 원본은 여기에 올리지 않는다.
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {seeded,playRun} from './bot.mjs';
const make=createRequire(import.meta.url)(process.argv[2]),N=+process.argv[3]||10000;

// 1. 설명 글과 실제 값 비교. 기대값은 게임 안의 설명 글에서 숫자를 읽어 온다
function textChecks(tweak){
  const g=make(seeded(1),tweak),out=[],num=(t,re)=>+t.match(re)[1],state=(o)=>{const s=g.createState();g.chooseWeapon(s,'k5');return Object.assign(s,{cracks:10},o);};
  const add=(name,where,text,expected,actual,unit)=>out.push({name,where,text,expected,actual,unit,ok:expected===actual});
  const off=g.playerAtk(state({})),ham=g.relicDef('crackHammer');
  add(ham.name,'유물 설명',ham.text,num(ham.text,/공격 \+(\d+)/)*10,g.playerAtk(state({relics:['crackHammer']}))-off,'균열 10개일 때 공격');
  const fz=g.EVOS.find(e=>e.id==='frenzy');
  add(fz.name,'진화 설명',fz.text,num(fz.text,/공격 \+(\d+)/)*10,g.playerAtk(state({tier:1,evos:['frenzy']}))-g.playerAtk({...state({tier:1,evos:['frenzy']}),cracks:0}),'균열 10개일 때 공격');
  const core=g.relicDef('core');
  add(core.name,'유물 설명',core.text,num(core.text,/× (\d+)/)*10,g.TUNE.coreDmg*10,'균열 10개일 때 압력');
  const gl=g.GLOSSARY.find(x=>x[0]==='주력 빌드')[1];
  add('균열 폭발','용어 설명','폭발마다 내 체력 -3',num(gl,/폭발마다 내 체력 -(\d+)/),blastCost(tweak),'한 번 터뜨릴 때 잃는 체력');
  return out;
}
// 균열 빌드로 진행하다가 첫 폭발 직전과 직후의 체력을 잰다
function blastCost(tweak){
  for(let seed=1;seed<200;seed++){const g=make(seeded(seed),tweak);let cost=null;
    const auto=g.autoUse;g.autoUse=(s,b)=>{if(cost===null&&g.mainBuild(s)==='crack'&&s.pressure>0&&g.blastValue(s)>=1&&s.hp>20){const h=s.hp;g.detonate(s,b);cost=h-s.hp;}else auto(s,b);};
    playRun(g,'crack');if(cost!==null)return cost;}
  return null;
}
// 2. 많은 판을 돌려 세는 값
function measure(build,tweak,from=1){
  const R=[];for(let i=from;i<from+N;i++)R.push(playRun(make(seeded(i),tweak),build));
  const pct=f=>+(100*R.filter(f).length/N).toFixed(1),sum=k=>R.reduce((a,r)=>a+r[k],0);
  return{build,runs:N,stuck:R.filter(r=>r.stuck).length,win:pct(r=>r.won),boss:[1,2,3,4,5].map(k=>pct(r=>r.bosses>=k)),
    bestHit:Math.round(sum('bestHit')/N),turns:+(sum('turns')/sum('battles')).toFixed(2),idle:+(100*sum('idleVisits')/sum('forgeVisits')).toFixed(1),fail5:pct(r=>r.maxFails>=5)};
}
const t=Date.now(),valueFix=g=>{g.TUNE.hammerAtk=1;g.TUNE.frenzyPer=1;};
const res={checks:textChecks(),base:['success','crack','any'].map(b=>measure(b)),
  valueFix:{note:'설명 글에 맞춰 값을 1로 올렸을 때',checks:textChecks(valueFix),runs:[measure('success',valueFix),measure('crack',valueFix)]}};
// 같은 씨앗을 두 번 돌리면 결과가 같은지
res.repeatable=JSON.stringify([1,2,3].map(i=>playRun(make(seeded(i)),'crack')))===JSON.stringify([1,2,3].map(i=>playRun(make(seeded(i)),'crack')));
fs.writeFileSync(new URL('./results.json',import.meta.url),JSON.stringify(res,null,1));
console.log(JSON.stringify(res,null,1),(Date.now()-t)/1000+'초');
