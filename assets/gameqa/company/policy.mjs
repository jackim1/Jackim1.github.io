// 회사 경영 게임 봇의 판단 규칙. 계산용 봇과 화면용 봇이 같은 파일을 쓴다.
// 다섯 가지 플레이 방식. 사람이 아니라 고정 규칙이다.
export const STYLES={
  hit:   {label:'대박 노리기 + 크런치',crunch:true, greedy:false},
  safe:  {label:'안정 수익만',        crunch:false,greedy:false},
  greedy:{label:'좌석 나는 대로 채우기',crunch:false,greedy:true},
  long:  {label:'첫 게임을 길게',      crunch:false,greedy:false},
  random:{label:'아무 조합이나',      crunch:false,greedy:false},
};

// 지금 팀으로 만들면 획기성(inno)과 필요성(need)이 얼마쯤일지 어림한다
export function guess(G,g,th,pl){const c=G.COMBO[`${g.k}|${th.k}`]||{i:0,d:0},sy=G.synergy();
  const i0=g.i+th.di+pl.di+(c.i>0?c.i*sy:c.i),d0=g.d+th.dd+pl.dd+(c.d>0?c.d*sy:c.d),dur=G.teamDur(g,pl);
  const q=G.quality({g,th,pl,bugs:dur*2,crunched:0}).q;
  const S=G.S,mk=G.MK[S.cash>8?2:S.cash>2.5?1:0].m+G.sumSkill('mkt')*.04+G.sumSkill('design')*.02+S.rep/200+G.fanNeed();
  return{inno:i0*(.35+q/100*.85),need:Math.min(12,d0*mk),dur};}

function choose(G,style,rnd){const S=G.S,all=[];
  for(const g of G.GENRES)for(const th of G.THEMES)for(const pl of G.PLATS)all.push({g,th,pl,...guess(G,g,th,pl)});
  if(style==='random')return all[Math.floor(rnd()*all.length)];
  if(style==='long'&&S.paperNo===0)return best(all,o=>o.dur);
  const can=all.filter(o=>G.qCost()*o.dur<S.cash*.9),pool=can.length?can:all.filter(o=>o.dur===Math.min(...all.map(x=>x.dur)));
  if(style==='safe'){const p=pool.filter(o=>o.inno<5.5&&o.need>=6);return best(p.length?p:pool,o=>o.need/o.dur);}
  const hit=pool.filter(o=>o.inno>=6.3&&o.need>=6.2);
  return hit.length?best(hit,o=>1/o.dur+o.inno*o.need/1000):best(pool,o=>o.need/o.dur);}
const best=(a,f)=>a.reduce((m,o)=>f(o)>f(m)?o:m);

// 창이 떠 있으면 그 창에 답하고, 아니면 한 번 조작한다. 화면용 봇도 이 함수를 쓴다.
export function decide(G,style,rnd){const S=G.S,st=STYLES[style],m=S.modal;
  if(m==='done')return['toLaunch'];
  if(m==='launch')return S.launchResult?['resume']:S.mkSel!==(S.cash>8?2:S.cash>2.5?1:0)?['mk',{i:S.cash>8?2:S.cash>2.5?1:0}]:['ship'];
  if(m==='event'){const want=S.cash>S.ev.c*3?S.staff.slice(0,Math.min(3,S.staff.length)).map(s=>s.id):[];
    if(!want.length)return['evNo'];const next=want.find(id=>!S.evSel.includes(id));return next===undefined?['evGo']:['evT',{id:next}];}
  if(m==='report')return['repNext'];
  if(m==='invest')return S.equity-S.offer.eq>=51?['invYes']:['invNo'];
  if(m==='loan')return['loanYes'];
  if(m==='compose')return['startProj'];
  if(G.due()&&S.cash>=G.nextBld().cost*1.2)return['upBld'];
  const pay=G.qCost();
  if(S.staff.length<G.seats()){const c=st.greedy?S.cands.find(c=>S.cash>=c.salary)
      :S.cands.filter(c=>c.salary<S.cash*.2&&S.cash>(pay+c.salary)*4).sort((a,b)=>b.skill/b.salary-a.skill/a.salary)[0];
    if(c)return['hire',{id:c.id}];}
  const k=Object.keys(G.ITEMS).find(k=>G.canBuy(k)&&G.itemCost(k)<S.cash*.12);if(k)return['buy',{k}];
  if(!S.project)return['new'];
  if(st.crunch&&!S.project.crunch&&G.crunchOK()&&S.staff.reduce((a,s)=>a+s.mood,0)/S.staff.length>60)return['crunch'];
  return null;}

export function pickProject(G,style,rnd){const o=choose(G,style,rnd);G.S.np={name:'시험작',g:o.g,th:o.th,pl:o.pl};return o;}
