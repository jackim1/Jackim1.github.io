// 회사 경영 게임(fun&punk HTML 프로토타입) 자동 플레이 봇
// 원본 스크립트를 그대로 실행하고, 화면 버튼과 같은 클릭 처리기로만 조작한다. 화면은 그리지 않는다.
import fs from 'node:fs';
import vm from 'node:vm';
import {STYLES,decide,pickProject} from './policy.mjs';
export {STYLES};

export function seeded(seed){let a=seed>>>0;return()=>{a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}

// patch: [[바꿀 글, 새 글], …]. 원본 파일은 그대로 두고 읽어 들인 사본에서만 바꾼다.
export function load(file,patch=[]){
  let js=fs.readFileSync(file,'utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
  for(const [a,b] of patch){if(js.split(a).length!==2)throw new Error('한 곳에서만 나와야 합니다: '+a);js=js.replace(a,()=>b);}
  return new vm.Script(`render=()=>{};pop=()=>{};toast=()=>{};say=()=>{};drawScene=()=>{};`+js+`
;globalThis.G={get S(){return S},GENRES,THEMES,PLATS,COMBO,MK,BLD,ITEMS,GRADES,tick,quality,synergy,sumSkill,teamDur,qCost,seats,nextBld,due,canBuy,itemCost,crunchOK,fanNeed,yr,reset};`,{filename:file});
}

export function open(script,rand,tweak){
  const ctx2d=new Proxy({}, {get:(_,k)=>k==='createLinearGradient'?()=>({addColorStop(){}}):()=>{}});
  const el=()=>({style:{},dataset:{},ls:{},innerHTML:'',textContent:'',value:'',classList:{add(){},remove(){},toggle(){}},
    addEventListener(k,f){this.ls[k]=f;},setAttribute(){},getContext:()=>ctx2d,getBoundingClientRect:()=>({width:740,height:416,left:0,top:0}),
    querySelector:()=>null,querySelectorAll:()=>[],appendChild(){},remove(){},focus(){},select(){}});
  const els=new Map(),get=k=>{if(!els.has(k))els.set(k,el());return els.get(k);};
  const math=Object.create(Math);math.random=rand;
  const c=vm.createContext({Math:math,document:{getElementById:get,createElement:el,addEventListener(){},body:el(),activeElement:null},
    inProd:{value:'시험작'},inCo:{value:'시험 회사'},inCeo:{value:'시험 사장'},setTimeout(){},requestAnimationFrame(){},addEventListener(){},innerWidth:1280,innerHeight:720});
  script.runInContext(c);
  if(tweak)tweak(c.G);
  c.G.reset();
  const click=(a,d={})=>get('screen').ls.click({target:{closest:()=>({dataset:{a,...d},disabled:false})}});
  return{G:c.G,click};
}

export function start(G,click,style,rnd){const S=G.S;
  S.company='시험 회사';S.ceo='시험 사장';S.modal='compose';pickProject(G,style,rnd);click('startProj');}

export function play(script,style,seed,tweak){
  const {G,click}=open(script,seeded(seed),tweak),rnd=seeded(seed^0x5bd1e995);
  start(G,click,style,rnd);
  const years=[];let steps=0,lastY=0;
  while(G.S.phase==='run'){
    if(++steps>60000)return{seed,style,end:'stuck'};
    const a=decide(G,style,rnd);
    if(a){if(a[0]==='new'){click('newNP');pickProject(G,style,rnd);click('startProj');}
      else{if(a[0]==='repNext')years.push({y:G.S.report.y,grade:G.S.report.G.g,organic:G.S.val/G.S.report.v0,val:G.S.val,pre:G.S.offer?G.S.offer.G.pre*1:0});click(...a);}
      continue;}
    G.tick(1);
  }
  const S=G.S,t=S.endInfo.title,bad=[S.cash,S.val,S.equity,S.rep,S.fans].some(x=>!Number.isFinite(x));
  return{seed,style,end:t==='유니콘!'?'unicorn':t==='10년 결산'?'timeout':t==='경영권 상실'?'lost':t.startsWith('자금')?'bankrupt':'noteam',
    month:S.gm+1,val:S.val,equity:S.equity,launches:S.paperNo,hits:S.hits,rounds:S.round,loan:S.loanUsed,bad,years};
}
