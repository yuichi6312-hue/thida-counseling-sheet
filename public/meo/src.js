{
/* ---------- 基本ユーティリティ ---------- */
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const p2=n=>String(n).padStart(2,'0');
const ymd=d=>d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate());
const today=()=>ymd(new Date());
const pd=s=>{const[y,m,d]=String(s).slice(0,10).split('-').map(Number);return new Date(y,(m||1)-1,d||1)};
const addD=(s,n)=>{const d=pd(s);d.setDate(d.getDate()+n);return ymd(d)};
const addM=(m,n)=>{const d=pd(m+'-01');d.setMonth(d.getMonth()+n);return ymd(d).slice(0,7)};
const ymOf=s=>String(s||'').slice(0,7);
const nowLocal=()=>{const d=new Date();return ymd(d)+'T'+p2(d.getHours())+':'+p2(d.getMinutes())};
const daysBetween=(a,b)=>Math.round((pd(b)-pd(a))/864e5);
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const fmtM=m=>{const[y,mm]=m.split('-');return y+'年'+Number(mm)+'月'};
const fmtD=s=>{if(!s)return'';const d=pd(s);return (d.getMonth()+1)+'/'+d.getDate()};
const num=v=>{const n=Number(String(v??'').replace(/[,，\s]/g,''));return isFinite(n)&&String(v??'').trim()!==''?n:null};
const stars=r=>'★'.repeat(Math.round(r))+'☆'.repeat(5-Math.round(r));
const pct=(a,b)=>b?Math.round(a/b*1000)/10:null;
const COLORS=['#1240e0','#d42a1f','#0b8a6a','#b86e00','#7a3fd1','#0a7fa8','#5b6b7f','#c2185b'];

const COLS=['stores','keywords','posts','reviews','competitors','insights','settings'];
const S={};COLS.forEach(c=>S[c]=[]);
const VIEWS=['dashboard','ranking','posts','reviews','getreviews','competitors','report','stores'];
const ui={view:'dashboard',cur:null,range:30,hidden:{},calKw:null,calM:ymOf(today()),postM:ymOf(today()),revFilter:'all',repMonth:ymOf(today()),editPost:null,gen:null};
let mode='loading',db=null,sample=null,dl=null,stopBulk=false,qrLibOk=()=>typeof qrcode==='function';
const LS='meo-tool-v1',LSUI='meo-tool-ui';

const DEF_TPL=[
 {name:'高評価へのお礼',body:'{お名前}様\nこのたびはご来店いただき、また心のこもったクチコミをありがとうございます。お褒めの言葉をいただき、スタッフ一同大変励みになっております。またのお越しを心よりお待ちしております。'},
 {name:'低評価へのお詫び',body:'{お名前}様\nこのたびはご期待に沿えず、誠に申し訳ございませんでした。いただいたご意見はスタッフ全員で共有し、改善に努めてまいります。よろしければ改めてお話を伺えますと幸いです。'},
 {name:'星のみの評価へのお礼',body:'{お名前}様\n評価をいただきありがとうございます。またのご来店をスタッフ一同お待ちしております。'}
];
const DEF_HINTS=['スタッフの対応','施術・サービスの内容','お店の雰囲気・清潔さ','通いやすさ・アクセス'];

/* ---------- 保存（Claude上ではクラウド、それ以外はこの端末） ---------- */
const clean=o=>JSON.parse(JSON.stringify(o));
function lsSave(){try{localStorage.setItem(LS,JSON.stringify(S))}catch(e){}}
function lsLoad(){try{const o=JSON.parse(localStorage.getItem(LS)||'null');if(o)COLS.forEach(c=>S[c]=Array.isArray(o[c])?o[c]:[])}catch(e){}}
async function put(col,o){o=clean(o);const a=S[col],i=a.findIndex(x=>x.id===o.id);if(i<0)a.push(o);else a[i]=o;
  if(mode==='db'){try{await db.doc(col+'/'+o.id).set(o)}catch(e){toast('保存に失敗しました：'+(e?.message||e),1)}}else lsSave();return o}
async function del(col,id){S[col]=S[col].filter(x=>x.id!==id);
  if(mode==='db'){try{await db.doc(col+'/'+id).delete()}catch(e){toast('削除に失敗しました',1)}}else lsSave()}
const mine=c=>S[c].filter(x=>x.storeId===ui.cur);
const store=()=>S.stores.find(x=>x.id===ui.cur);
const sett=()=>({id:ui.cur,storeId:ui.cur,templates:DEF_TPL,hints:DEF_HINTS,sign:'',reports:{},...(S.settings.find(x=>x.id===ui.cur)||{})});
const saveSett=patch=>put('settings',{...sett(),...patch});

/* ---------- 小さな部品 ---------- */
let tt;function toast(m,err){const t=$('toast');t.textContent=m;t.className=err?'err':'';t.hidden=false;clearTimeout(tt);tt=setTimeout(()=>t.hidden=true,err?6000:3200)}
function ask(msg,ok='OK'){return new Promise(r=>{$('modal-msg').textContent=msg;$('modal-ok').textContent=ok;$('modal').hidden=false;$('modal-ok').focus();
  const done=v=>{$('modal').hidden=true;$('modal-ok').onclick=$('modal-no').onclick=null;r(v)};$('modal-ok').onclick=()=>done(true);$('modal-no').onclick=()=>done(false)})}
async function copy(text){try{await navigator.clipboard.writeText(text);toast('コピーしました')}catch(e){toast('コピーできませんでした。文章を長押しして選択してください',1)}}
async function saveFile(name,data){
  if(dl){try{await dl.save({filename:name,data});toast('保存しました')}catch(e){if(e?.code!=='declined')toast('保存できませんでした（'+(e?.code||e)+'）',1)}return}
  if(!window.claude){const u=URL.createObjectURL(data instanceof Blob?data:new Blob([data]));const a=document.createElement('a');a.href=u;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),4000);return}
  toast('この画面ではファイル保存が使えません',1)}
const csv=rows=>'\ufeff'+rows.map(r=>r.map(v=>{v=String(v??'');return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v}).join(',')).join('\r\n');
function busy(btn,on,label){if(!btn)return;if(on){btn.dataset.l=btn.innerHTML;btn.disabled=true;btn.innerHTML='<span class=spin></span>'+(label||'作成中…')}else{btn.disabled=false;if(btn.dataset.l)btn.innerHTML=btn.dataset.l}}

/* ---------- AI（Claude） ---------- */
async function ai(prompt,json){
  if(!sample)throw{code:'none',message:'AI機能はClaude上でこのツールを開いたときに使えます'};
  return json?await sample.json(prompt,{modelTier:'default'}):(await sample(prompt,{modelTier:'default'})).text}
function aiErr(e){const c=e?.code;toast(c==='none'?e.message:c==='not_granted'?'AIの利用が許可されていません':c==='rate_limited'?'AIが混み合っています。少し待ってからお試しください':'AIでの作成に失敗しました：'+(e?.message||e),1)}
const ctx=()=>{const s=store()||{};return `店舗名：${s.name||''}\n業種：${s.category||''}\nエリア：${s.area||''}`};

/* ---------- 順位の計算 ---------- */
const hist=k=>(k.history||[]).slice().sort((a,b)=>a.d<b.d?-1:1);
const lastE=k=>{const h=hist(k);return h[h.length-1]};
const rAt=(k,d)=>{let r;for(const h of hist(k)){if(h.d<=d)r=h;else break}return r};
const fmtR=e=>!e?'—':e.r==null?'圏外':e.r+'位';
function rankCls(r){return r==null?'r4':r<=3?'r1':r<=10?'r2':r<=20?'r3':'r4'}

/* ---------- 画面の骨組み ---------- */
function header(){
  const sel=$('store-sel');sel.hidden=S.stores.length<1;
  sel.innerHTML=S.stores.map(s=>`<option value="${esc(s.id)}"${s.id===ui.cur?' selected':''}>${esc(s.name)}</option>`).join('')+'<option value="__new">＋ 店舗を追加</option>';
  $('mode').textContent=mode==='db'?'クラウドに自動保存':mode==='local'?'この端末に保存':'読み込み中';
  document.querySelectorAll('#nav a').forEach(a=>{if(a.getAttribute('href')==='#'+ui.view)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});
}
function render(){
  header();
  const app=$('app');
  if(mode==='loading'){app.innerHTML='<p class=loading>データを読み込み中…</p>';return}
  if(!S.stores.length||!store()){app.innerHTML=vWelcome();return}
  app.innerHTML=V[ui.view]();
  after();
  try{localStorage.setItem(LSUI,JSON.stringify({cur:ui.cur}))}catch(e){}
}
function route(){const v=location.hash.slice(1);ui.view=VIEWS.includes(v)?v:'dashboard';render();window.scrollTo(0,0)}
const noAI=()=>sample?'':'<p class=note>※ AIボタンはClaude上でこのツールを開いたときに使えます。</p>';

/* ---------- はじめに ---------- */
function vWelcome(){return `
<section class=hero>
  <div>
    <h2>Googleマップからの集客を、毎日の数分で回す</h2>
    <p class=lead>順位の記録、投稿、クチコミ返信、クチコミ集め、競合比較、月次レポートまで。まずはお店を登録してください。</p>
    <form data-form=addstore class="panel stack-f">
      <label>店舗名<input name=name required placeholder="例：THIDA 渋谷店"></label>
      <div class=f2>
        <label>業種<input name=category placeholder="例：整体・パーソナルジム"></label>
        <label>エリア<input name=area placeholder="例：渋谷区"></label>
      </div>
      <label>Googleのクチコミ投稿URL（あとで設定できます）<input name=reviewUrl type=url placeholder="https://g.page/r/..."></label>
      <div class=row><button>店舗を登録して始める</button><button type=button class=sub data-act=demo>デモデータで試す</button></div>
      <p class=note>デモデータは「デモ店舗」として入り、店舗・設定からまとめて削除できます。</p>
    </form>
  </div>
  <ul class=feat>
    <li><b>順位計測</b>キーワードごとの順位をグラフとカレンダーで確認</li>
    <li><b>投稿（AI文章作成・予約）</b>Google／Instagram／LINE向けの文章を一度に作成</li>
    <li><b>クチコミ管理（AI返信・感情分析）</b>貼り付けるだけで取り込み、返信案を一括作成</li>
    <li><b>クチコミ獲得</b>QRコードと店頭POPを作成。Googleの規約に沿った依頼文つき</li>
    <li><b>競合分析・月次レポート</b>近隣店との差と、月ごとの成果をまとめて出力</li>
  </ul>
</section>`}

/* ---------- ダッシュボード ---------- */
function stats(){
  const kws=mine('keywords'),revs=mine('reviews'),posts=mine('posts'),t=today(),w=addD(t,-7);
  const lat=kws.map(k=>lastE(k)?.r).filter(r=>r!=null),pre=kws.map(k=>rAt(k,w)?.r).filter(r=>r!=null);
  const avg=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null;
  const rated=revs.filter(r=>r.rating);
  return {kws,revs,posts,avgRank:avg(lat),avgRankPrev:avg(pre),top3:lat.filter(r=>r<=3).length,
    rating:avg(rated.map(r=>+r.rating)),revCount:revs.length,replied:revs.filter(r=>r.replied).length,
    unreplied:revs.filter(r=>!r.replied),monthRevs:revs.filter(r=>ymOf(r.date)===ymOf(t)).length,
    monthPosts:posts.filter(p=>p.status==='done'&&ymOf(p.at)===ymOf(t)).length,
    lastPost:posts.filter(p=>p.status==='done').map(p=>p.at).sort().pop(),
    due:posts.filter(p=>p.status==='scheduled'&&p.at<=nowLocal())}
}
function todos(s){
  const t=today(),L=[],st=store(),ins=mine('insights');
  s.unreplied.filter(r=>r.rating&&r.rating<=3).forEach(r=>L.push(['ng','至急',`★${r.rating}のクチコミに未返信です（${r.author||'匿名'}さん・${fmtD(r.date)}）`,'reviews']));
  const hi=s.unreplied.filter(r=>!(r.rating&&r.rating<=3)).length;
  if(hi)L.push(['wn','返信',`未返信のクチコミが${hi}件あります。AIで返信案をまとめて作れます`,'reviews']);
  if(s.due.length)L.push(['wn','投稿',`予約時刻を過ぎた投稿が${s.due.length}件あります。コピーしてGoogleに投稿しましょう`,'posts']);
  const gap=s.lastPost?daysBetween(s.lastPost,t):null;
  if(gap==null)L.push(['c','投稿','まだ投稿の記録がありません。週1回以上の投稿がおすすめです','posts']);
  else if(gap>=7)L.push(['wn','投稿',`最後の投稿から${gap}日経っています`,'posts']);
  s.kws.forEach(k=>{const n=rAt(k,t),p=rAt(k,addD(t,-7));if(n?.r!=null&&p?.r!=null&&n.r-p.r>=3)L.push(['ng','順位',`「${k.word}」が1週間で${p.r}位→${n.r}位に下がっています`,'ranking'])});
  const stale=s.kws.filter(k=>!lastE(k)||daysBetween(lastE(k).d,t)>=7);
  if(stale.length)L.push(['c','計測',`${stale.length}個のキーワードが1週間以上計測されていません`,'ranking']);
  if(!s.kws.length)L.push(['c','計測','順位を追うキーワードを登録しましょう（例：「地域名＋業種」）','ranking']);
  if(!st.reviewUrl)L.push(['c','獲得','クチコミ投稿URLを設定すると、QRコードとPOPが作れます','getreviews']);
  if(!ins.find(i=>i.ym===addM(ymOf(t),-1)))L.push(['c','分析',`${fmtM(addM(ymOf(t),-1))}のインサイト（表示回数・電話など）を入力しましょう`,'dashboard']);
  return L}
function delta(now,prev,lowerBetter,unit=''){
  if(now==null||prev==null)return'<div class="d mut">—</div>';
  const d=Math.round((now-prev)*10)/10;if(!d)return'<div class="d mut">変化なし</div>';
  const good=lowerBetter?d<0:d>0;return`<div class="d ${good?'up':'down'}">${good?'▲':'▼'} ${Math.abs(d)}${unit}${lowerBetter?(good?'改善':'悪化'):''}<span class=mut> 前週比</span></div>`}
function vDashboard(){
  const s=stats(),st=sett(),L=todos(s);
  const ins=mine('insights').sort((a,b)=>a.ym<b.ym?-1:1),li=ins[ins.length-1],pi=li&&ins.find(i=>i.ym===addM(li.ym,-1));
  const mx=Math.max(1,...ins.slice(-6).map(i=>(+i.views||0)));
  const ch=(k,lbl)=>{const a=+li?.[k]||0,b=+pi?.[k]||0;const d=pi&&b?Math.round((a-b)/b*100):null;return`<div class=kpi><div class=l>${lbl}</div><div class=v>${li?a.toLocaleString():'—'}</div>${d==null?'<div class="d mut">—</div>':`<div class="d ${d>=0?'up':'down'}">${d>=0?'▲':'▼'} ${Math.abs(d)}%<span class=mut> 前月比</span></div>`}</div>`};
  return `
<h2>${esc(store().name)}の今日の状況</h2>
<p class=lead>${L.length?`やることが${L.length}件あります。上から順に片付けましょう。`:'今日のやることはすべて完了しています。'}</p>
<div class=kpis>
  <div class=kpi><div class=l>平均順位（${s.kws.length}キーワード）</div><div class=v>${s.avgRank==null?'—':s.avgRank.toFixed(1)}<small>位</small></div>${delta(s.avgRank,s.avgRankPrev,1,'位')}</div>
  <div class=kpi><div class=l>3位以内のキーワード</div><div class=v>${s.top3}<small>/ ${s.kws.length}</small></div><div class="d mut">マップの上位3枠</div></div>
  <div class=kpi><div class=l>クチコミ評価</div><div class=v>${s.rating==null?'—':s.rating.toFixed(2)}</div><div class="d mut">${s.revCount}件・今月${s.monthRevs}件</div></div>
  <div class=kpi><div class=l>返信率</div><div class=v>${s.revCount?pct(s.replied,s.revCount):'—'}<small>%</small></div><div class="d ${s.unreplied.length?'down':'up'}">未返信 ${s.unreplied.length}件</div></div>
  <div class=kpi><div class=l>今月の投稿</div><div class=v>${s.monthPosts}<small>件</small></div><div class="d mut">${s.lastPost?'最終 '+fmtD(s.lastPost):'まだありません'}</div></div>
</div>
<div class="grid g2">
  <section class=panel>
    <h3>今日のやること</h3>
    ${L.length?`<ul class=todo>${L.map(([c,t,m,v])=>`<li><span class="tag ${c}">${t}</span><span>${esc(m)}</span><a href="#${v}">開く →</a></li>`).join('')}</ul>`:'<p class=mut>すべて完了しています。</p>'}
  </section>
  <section class=panel>
    <h3>AI改善アドバイス</h3>
    <p class="small mut" style="margin:0 0 10px">順位・クチコミ・投稿・インサイトのデータを読み、今週やるべきことを提案します。</p>
    <button data-act=advice>今週のアドバイスを作成</button>${noAI()}
    ${st.advice?`<p class="note">前回の作成：${esc(st.adviceAt||'')}</p>`:''}
    <div class=ai-out id=advice-out>${esc(st.advice||'')}</div>
  </section>
</div>
<section class=panel style="margin-top:16px">
  <h3>インサイト（Googleビジネスプロフィールの実績）</h3>
  <div class=kpis style="margin-bottom:14px">${ch('views','表示回数（検索＋マップ）')}${ch('calls','電話')}${ch('routes','ルート検索')}${ch('web','ウェブサイトのクリック')}</div>
  ${ins.length?`<div class=bars>${ins.slice(-6).map(i=>`<div class=bar><span>${fmtM(i.ym)}</span><span class=t><i style="width:${(+i.views||0)/mx*100}%"></i></span><span>${(+i.views||0).toLocaleString()}</span></div>`).join('')}</div><p class=note>棒は月ごとの表示回数</p>`:''}
  <form data-form=insight class=stack-f style="margin-top:14px">
    <div class=f2>
      <label>月<input type=month name=ym value="${addM(ymOf(today()),-1)}" required></label>
      <label>表示回数<input name=views inputmode=numeric placeholder="例：3200"></label>
      <label>電話<input name=calls inputmode=numeric placeholder="例：25"></label>
      <label>ルート検索<input name=routes inputmode=numeric placeholder="例：60"></label>
      <label>ウェブサイト<input name=web inputmode=numeric placeholder="例：40"></label>
    </div>
    <div class=row><button>この月の数値を保存</button><a href="https://business.google.com/" target=_blank rel=noopener>Googleビジネスプロフィールを開く</a></div>
    <p class=note>Googleビジネスプロフィールの「パフォーマンス」に出ている数値を入力します。同じ月を保存し直すと上書きされます。</p>
  </form>
</section>`}

/* ---------- 順位計測 ---------- */
function vRanking(){
  const kws=mine('keywords');if(!ui.calKw||!kws.find(k=>k.id===ui.calKw))ui.calKw=kws[0]?.id||null;
  const ck=kws.find(k=>k.id===ui.calKw);
  return `
<h2>順位計測</h2>
<p class=lead>Googleマップで「キーワード」を検索したときに、お店が何番目に出るかを記録します。毎日（少なくとも週1回）同じ場所で確認すると、施策の効果が見えます。</p>
<div class="grid g2">
<section class=panel>
  <h3>順位を記録</h3>
  ${kws.length?`<form data-form=ranks class=stack-f>
    <label style="max-width:220px">計測日<input type=date name=date value="${today()}" max="${today()}" required></label>
    <table class=stack><thead><tr><th>キーワード</th><th>前回</th><th>今回の順位</th></tr></thead><tbody>
    ${kws.map(k=>{const e=lastE(k);return`<tr><td><b>${esc(k.word)}</b><br><a class=small href="https://www.google.com/maps/search/${encodeURIComponent(k.word)}" target=_blank rel=noopener>マップで確認 ↗</a></td><td>${fmtR(e)}<div class="small mut">${e?fmtD(e.d):''}</div></td><td><div class=row style="flex-wrap:nowrap"><input name="r_${esc(k.id)}" inputmode=numeric placeholder="1〜100" aria-label="${esc(k.word)}の順位" style="width:96px;flex:none"><label class=chk><input type=checkbox name="o_${esc(k.id)}">圏外</label></div></td></tr>`}).join('')}
    </tbody></table>
    <div class=row><button>記録する</button><span class="small mut">空欄のキーワードは記録しません</span></div>
  </form>`:'<p class=mut>まだキーワードがありません。下から追加してください。</p>'}
  <form data-form=addkw class=row style="margin-top:16px"><input name=word required placeholder="例：渋谷 整体" aria-label="追加するキーワード"><button class=sub>キーワードを追加</button></form>
  <p class=note>正確に測るコツ：シークレットウィンドウで、お店の近くからGoogleマップを開いて検索します。100位以内に出ない場合は「圏外」にチェック。</p>
</section>
<section class=panel>
  <div class=row style="justify-content:space-between;margin-bottom:8px"><h3 style="margin:0">順位の推移</h3>
  <div class=seg>${[[30,'30日'],[90,'90日'],[365,'1年']].map(([d,l])=>`<button data-act=range data-v=${d} class="${ui.range==d?'on':''}">${l}</button>`).join('')}</div></div>
  <div class=legend>${kws.map((k,i)=>`<button data-act=togglekw data-id="${esc(k.id)}" class="${ui.hidden[k.id]?'off':''}"><i style="background:${COLORS[i%COLORS.length]}"></i>${esc(k.word)}</button>`).join('')}</div>
  <svg id=rank-chart class=chart role=img aria-label="キーワード別の順位推移。上に行くほど上位"></svg>
  <p class=note>上に行くほど上位です。点にカーソルを合わせると日付と順位が出ます。</p>
</section>
</div>
${kws.length?`<section class=panel style="margin-top:16px">
  <div class=row style="justify-content:space-between;margin-bottom:10px">
    <h3 style="margin:0">順位カレンダー</h3>
    <div class=row><select data-chg=calkw aria-label="キーワード" style="width:auto">${kws.map(k=>`<option value="${esc(k.id)}"${k.id===ui.calKw?' selected':''}>${esc(k.word)}</option>`).join('')}</select>
    <span class=row style="flex-wrap:nowrap"><button class="ghost sm" data-act=calm data-v=-1 aria-label="前の月">←</button><b>${fmtM(ui.calM)}</b><button class="ghost sm" data-act=calm data-v=1 aria-label="次の月">→</button></span></div>
  </div>
  ${calGrid(ui.calM,d=>{const h=(ck?.history||[]).find(x=>x.d===d);return h?{cls:rankCls(h.r),html:`<b>${h.r==null?'圏外':h.r}</b>`}:null})}
  <div class="row small mut" style="margin-top:10px;gap:14px"><span><span class="tag ok">1〜3位</span></span><span class="tag c">4〜10位</span><span class="tag wn">11〜20位</span><span class="tag ng">21位〜・圏外</span></div>
</section>
<section class=panel style="margin-top:16px">
  <div class=row style="justify-content:space-between"><h3 style="margin:0">キーワード一覧</h3><button class="sub sm" data-act=rankcsv>CSVで保存</button></div>
  <div class=scroll><table><thead><tr><th>キーワード</th><th class=n>最新</th><th class=n>7日前</th><th class=n>30日前</th><th class=n>最高</th><th class=n>記録数</th><th></th></tr></thead><tbody>
  ${kws.map(k=>{const t=today(),h=hist(k),best=h.filter(x=>x.r!=null).reduce((m,x)=>Math.min(m,x.r),999);return`<tr><td>${esc(k.word)}</td><td class=n>${fmtR(lastE(k))}</td><td class=n>${fmtR(rAt(k,addD(t,-7)))}</td><td class=n>${fmtR(rAt(k,addD(t,-30)))}</td><td class=n>${best<999?best+'位':'—'}</td><td class=n>${h.length}</td><td><button class="ghost sm" data-act=delkw data-id="${esc(k.id)}">削除</button></td></tr>`}).join('')}
  </tbody></table></div>
</section>`:''}`}
function calGrid(m,cell){
  const f=pd(m+'-01'),start=f.getDay(),n=new Date(f.getFullYear(),f.getMonth()+1,0).getDate(),t=today();
  let h=['日','月','火','水','木','金','土'].map(d=>`<div class=h>${d}</div>`).join('');
  for(let i=0;i<start;i++)h+='<div class=x></div>';
  for(let d=1;d<=n;d++){const ds=m+'-'+p2(d),c=cell(ds);h+=`<div class="${c?.cls||''}${ds===t?' td':''}">${d}${c?.html||''}</div>`}
  return`<div class=cal>${h}</div>`}
function drawRank(){
  const svg=$('rank-chart');if(!svg)return;
  const W=svg.clientWidth||600,H=300,P={l:40,r:14,t:12,b:28};
  const t=today(),from=addD(t,-ui.range+1),kws=mine('keywords');
  const ser=kws.map((k,i)=>({k,c:COLORS[i%COLORS.length],pts:hist(k).filter(h=>h.d>=from)})).filter(s=>!ui.hidden[s.k.id]);
  const all=ser.flatMap(s=>s.pts).filter(p=>p.r!=null).map(p=>p.r);
  if(!ser.some(s=>s.pts.length)){svg.innerHTML=`<text x="${W/2}" y="${H/2}" text-anchor=middle>この期間の記録はまだありません</text>`;return}
  const ymax=Math.max(10,Math.ceil(Math.max(...all,1)/5)*5),out=ymax+3;
  const X=d=>P.l+(W-P.l-P.r)*daysBetween(from,d)/Math.max(1,ui.range-1);
  const Y=r=>P.t+(H-P.t-P.b)*((r==null?out:r)-1)/(out-1);
  let g='';
  const ticks=[1,...[5,10,20,30,50,75,100].filter(v=>v<=ymax)].filter((v,i,a)=>a.length<7||v!==5);
  ticks.forEach(v=>g+=`<line x1=${P.l} x2=${W-P.r} y1=${Y(v)} y2=${Y(v)} stroke="currentColor" opacity=.12 /><text x=${P.l-6} y=${Y(v)+4} text-anchor=end>${v}位</text>`);
  g+=`<text x=${P.l-6} y=${Y(null)+4} text-anchor=end>圏外</text>`;
  const nl=Math.min(5,Math.max(2,Math.floor(W/120)));
  for(let i=0;i<nl;i++){const d=addD(from,Math.round((ui.range-1)*i/(nl-1)));g+=`<text x=${X(d)} y=${H-8} text-anchor=${i===0?'start':i===nl-1?'end':'middle'}>${fmtD(d)}</text>`}
  ser.forEach(s=>{let d='';s.pts.forEach((p,i)=>{d+=(i?'L':'M')+X(p.d).toFixed(1)+' '+Y(p.r).toFixed(1)});
    g+=`<path d="${d}" fill=none stroke="${s.c}" stroke-width=2.2 stroke-linejoin=round />`;
    s.pts.forEach(p=>g+=`<circle cx=${X(p.d).toFixed(1)} cy=${Y(p.r).toFixed(1)} r=${s.pts.length>60?2:3.2} fill="${s.c}"><title>${esc(s.k.word)} ${fmtD(p.d)}：${p.r==null?'圏外':p.r+'位'}</title></circle>`)});
  svg.setAttribute('viewBox',`0 0 ${W} ${H}`);svg.innerHTML=g}
const ro=new ResizeObserver(()=>drawRank());

/* ---------- 投稿 ---------- */
const KINDS=['最新情報','キャンペーン・特典','イベント・予約枠のお知らせ','メニュー・サービス紹介','季節のお知らせ','お客様の声の紹介'];
const CH={google:'Google',instagram:'Instagram',line:'LINE'};
function vPosts(){
  const e=ui.editPost?S.posts.find(p=>p.id===ui.editPost):null,g=ui.gen||{};
  const ps=mine('posts').sort((a,b)=>(b.at||'')<(a.at||'')?-1:1),chs=e?.channels||g.channels||['google'];
  const due=ps.filter(p=>p.status==='scheduled'&&p.at<=nowLocal());
  return `
<h2>投稿</h2>
<p class=lead>Googleマップの「最新情報」に載せる文章をAIで作り、予定を管理します。同じ内容のInstagram用・LINE用の文章も一度に作れます。</p>
${due.length?`<div class=panel style="margin-bottom:16px;background:var(--wnbg)"><b>予約時刻を過ぎた投稿が${due.length}件あります。</b> 下の一覧で「コピー」して各サービスに貼り付け、「投稿済みにする」を押してください。</div>`:''}
<div class="grid g2">
<section class=panel>
  <h3>${e?'投稿を編集':'AIで文章を作成'}</h3>
  <form data-form=gen class=stack-f>
    <div class=f2>
      <label>投稿の種類<select name=kind id=pg-kind>${KINDS.map(k=>`<option${(e?.kind||g.kind)===k?' selected':''}>${k}</option>`).join('')}</select></label>
      <label>文字数の目安<select name=len id=pg-len>${['150','300','500'].map(v=>`<option value=${v}${(g.len||'300')===v?' selected':''}>${v}字前後</option>`).join('')}</select></label>
      <label>トーン<select name=tone id=pg-tone>${['丁寧','明るい','専門的','カジュアル'].map(v=>`<option${(g.tone||'丁寧')===v?' selected':''}>${v}</option>`).join('')}</select></label>
    </div>
    <label>伝えたいこと<textarea name=topic id=pg-topic rows=3 placeholder="例：12月は肩こり集中ケアコースを初回20%オフ。年末の予約は残りわずか。">${esc(g.topic||'')}</textarea></label>
    <label>自然に入れたいキーワード（任意）<input name=kw id=pg-kw value="${esc(g.kw||'')}" placeholder="例：渋谷 整体, 肩こり"></label>
    <div class=row>${Object.entries(CH).map(([k,v])=>`<label class=chk><input type=checkbox name=ch value=${k}${chs.includes(k)?' checked':''}>${v}</label>`).join('')}</div>
    <div class=row><button type=submit>AIで文章を作成</button></div>${noAI()}
  </form>
  <form data-form=savepost class=stack-f style="margin-top:16px">
    <label>Google用の文章（1500字まで）<textarea name=body id=pg-body rows=7 maxlength=1500 placeholder="AIで作成するか、直接入力してください">${esc(e?.body||g.google||'')}</textarea></label>
    <label>Instagram用の文章<textarea name=ig id=pg-ig rows=5 placeholder="Instagramにも出すときに使います">${esc(e?.ig||g.instagram||'')}</textarea></label>
    <label>LINE用の文章<textarea name=line id=pg-line rows=4 placeholder="LINE公式アカウントで配信するときに使います">${esc(e?.line||g.line||'')}</textarea></label>
    <div class=f2>
      <label>状態<select name=status id=pg-status>${[['draft','下書き'],['scheduled','予約'],['done','投稿済み']].map(([v,l])=>`<option value=${v}${(e?.status||'scheduled')===v?' selected':''}>${l}</option>`).join('')}</select></label>
      <label>日時<input type=datetime-local name=at id=pg-at value="${esc(e?.at||nowLocal())}"></label>
    </div>
    <div class=row><button>${e?'変更を保存':'保存する'}</button>${e?'<button type=button class=ghost data-act=canceledit>編集をやめる</button>':'<button type=button class=ghost data-act=cleargen>入力をクリア</button>'}</div>
    <p class=note>「予約」にすると、時刻になったときにダッシュボードでお知らせします。Googleへの自動投稿は、Googleビジネスプロフィール API の利用申請が通った後に追加できます。</p>
  </form>
</section>
<section class=panel>
  <div class=row style="justify-content:space-between;margin-bottom:10px"><h3 style="margin:0">投稿カレンダー</h3>
  <div class=row><button class="ghost sm" data-act=postm data-v=-1 aria-label="前の月">←</button><b>${fmtM(ui.postM)}</b><button class="ghost sm" data-act=postm data-v=1 aria-label="次の月">→</button></div></div>
  ${calGrid(ui.postM,d=>{const n=ps.filter(p=>(p.at||'').slice(0,10)===d);return n.length?{html:n.map(p=>`<span class="dot${p.status!=='done'?' s':''}" title="${esc(p.kind||'')}"></span>`).join('')}:null})}
  <p class=note><span class="tag c">●</span> 投稿済み　<span class="tag wn">●</span> 予約・下書き</p>
  <h3 style="margin-top:18px">投稿一覧</h3>
  <div class=revs>${ps.length?ps.map(p=>`<article class=post>
    <div class=row><span class="tag ${p.status==='done'?'ok':p.status==='scheduled'?(p.at<=nowLocal()?'ng':'wn'):''}">${p.status==='done'?'投稿済み':p.status==='scheduled'?'予約':'下書き'}</span><b>${esc((p.at||'').replace('T',' '))}</b><span class="small mut">${esc(p.kind||'')}・${(p.channels||[]).map(c=>CH[c]).join('／')}</span></div>
    <p>${esc((p.body||'').slice(0,90))}${(p.body||'').length>90?'…':''}</p>
    ${(p.body||'').length>90?`<details><summary>全文を見る</summary><p>${esc(p.body)}</p></details>`:''}
    <div class=row>
      <button class="sub sm" data-act=copypost data-id="${esc(p.id)}" data-f=body>Google用をコピー</button>
      ${p.ig?`<button class="sub sm" data-act=copypost data-id="${esc(p.id)}" data-f=ig>Instagram用</button>`:''}
      ${p.line?`<button class="sub sm" data-act=copypost data-id="${esc(p.id)}" data-f=line>LINE用</button>`:''}
      ${p.status!=='done'?`<button class=sm data-act=donepost data-id="${esc(p.id)}">投稿済みにする</button>`:''}
      <button class="ghost sm" data-act=editpost data-id="${esc(p.id)}">編集</button>
      <button class="ghost sm" data-act=delpost data-id="${esc(p.id)}">削除</button>
    </div></article>`).join(''):'<p class=mut>まだ投稿はありません。</p>'}</div>
</section>
</div>`}

/* ---------- クチコミ管理 ---------- */
function vReviews(){
  const st=sett(),revs=mine('reviews').sort((a,b)=>(b.date||'')<(a.date||'')?-1:1);
  const f=ui.revFilter,list=revs.filter(r=>f==='un'?!r.replied:f==='low'?r.rating&&r.rating<=3:true);
  const rated=revs.filter(r=>r.rating),avg=rated.length?rated.reduce((a,r)=>a+ +r.rating,0)/rated.length:null;
  const dist=[5,4,3,2,1].map(n=>[n,revs.filter(r=>+r.rating===n).length]),mx=Math.max(1,...dist.map(d=>d[1]));
  const an=st.analysis;
  return `
<h2>クチコミ管理</h2>
<p class=lead>Googleのクチコミを取り込み、AIで返信案を作ります。返信文はコピーしてGoogleビジネスプロフィールに貼り付け、「返信済みにする」を押してください。</p>
<div class=kpis>
  <div class=kpi><div class=l>平均評価</div><div class=v>${avg==null?'—':avg.toFixed(2)}</div><div class="d stars">${avg==null?'':stars(avg)}</div></div>
  <div class=kpi><div class=l>クチコミ数</div><div class=v>${revs.length}<small>件</small></div><div class="d mut">今月 ${revs.filter(r=>ymOf(r.date)===ymOf(today())).length}件</div></div>
  <div class=kpi><div class=l>返信率</div><div class=v>${revs.length?pct(revs.filter(r=>r.replied).length,revs.length):'—'}<small>%</small></div><div class="d mut">未返信 ${revs.filter(r=>!r.replied).length}件</div></div>
  <div class=kpi><div class=l>低評価（★3以下）</div><div class=v>${revs.filter(r=>r.rating&&r.rating<=3).length}<small>件</small></div><div class="d mut">早めの返信が大切です</div></div>
</div>
<div class="grid g2">
<section class=panel>
  <h3>評価の分布</h3>
  <div class=bars>${dist.map(([n,c])=>`<div class=bar><span>★${n}</span><span class=t><i style="width:${c/mx*100}%"></i></span><span>${c}件</span></div>`).join('')}</div>
  <h3 style="margin-top:18px">AIクチコミ分析</h3>
  <p class="small mut" style="margin:0 0 10px">よく褒められている点・不満の点を言葉ごとに数え、改善のヒントを出します。</p>
  <button data-act=analyze>クチコミを分析する</button>${noAI()}
  ${an?`<div style="margin-top:12px"><p class=small style="margin:0 0 6px"><b>よく褒められている点</b></p><div class=chips>${(an.positives||[]).map(x=>`<span>${esc(x.word)}<b>${esc(x.count)}</b></span>`).join('')}</div>
  <p class=small style="margin:12px 0 6px"><b>不満・改善点</b></p><div class=chips>${(an.negatives||[]).map(x=>`<span style="color:var(--acc)">${esc(x.word)}<b>${esc(x.count)}</b></span>`).join('')||'<span>目立った不満はありません</span>'}</div>
  <div class=ai-out>${esc(an.summary||'')}${an.suggestions?.length?'\n\n改善のヒント\n'+an.suggestions.map(s=>'・'+esc(s)).join('\n'):''}</div><p class=note>分析日：${esc(an.at||'')}</p></div>`:''}
</section>
<section class=panel>
  <h3>クチコミを取り込む</h3>
  <form data-form=importrev class=stack-f>
    <label>Googleマップのクチコミ欄をまとめてコピーして貼り付け<textarea name=raw id=rv-raw rows=6 placeholder="例：&#10;山田花子&#10;★★★★★ 2週間前&#10;肩こりがすっかり楽になりました。スタッフさんも丁寧で…"></textarea></label>
    <div class=row><button>AIで読み取って取り込む</button></div>${noAI()}
  </form>
  <details style="margin-top:14px"><summary style="cursor:pointer;color:var(--c)">1件ずつ手で追加する</summary>
  <form data-form=addrev class=stack-f style="margin-top:10px">
    <div class=f2><label>お名前<input name=author placeholder="例：山田花子"></label>
    <label>評価<select name=rating>${[5,4,3,2,1].map(n=>`<option value=${n}>★${n}</option>`).join('')}</select></label>
    <label>投稿日<input type=date name=date value="${today()}"></label></div>
    <label>本文<textarea name=text rows=3></textarea></label>
    <label class=chk><input type=checkbox name=replied>すでに返信済み</label>
    <button class=sub>追加する</button>
  </form></details>
</section>
</div>
<section style="margin-top:22px">
  <div class=row style="justify-content:space-between;margin-bottom:12px">
    <div class=seg>${[['all','すべて'],['un','未返信'],['low','★3以下']].map(([v,l])=>`<button data-act=revf data-v=${v} class="${f===v?'on':''}">${l}</button>`).join('')}</div>
    <div class=row><button data-act=bulkreply id=bulk-btn>未返信すべてにAI返信案</button><button class=ghost data-act=stopbulk id=stop-btn hidden>止める</button><button class="sub sm" data-act=revcsv>CSVで保存</button></div>
  </div>
  <p class="small mut" id=bulk-st></p>
  <div class=revs>${list.length?list.map(r=>revCard(r,st)).join(''):'<p class=mut>該当するクチコミはありません。</p>'}</div>
</section>`}
function revCard(r,st){return `<article class=rev id="rev-${esc(r.id)}">
  <div class=row><span class=stars>${r.rating?stars(r.rating):''}</span><b>${esc(r.author||'匿名')}</b><span class="small mut">${esc(r.date||'')}</span>${r.replied?'<span class="tag ok">返信済み</span>':'<span class="tag ng">未返信</span>'}</div>
  ${r.text?`<p>${esc(r.text)}</p>`:'<p class=mut>（本文なし・評価のみ）</p>'}
  <label>返信文<textarea rows=4 id="rp-${esc(r.id)}" data-draft="${esc(r.id)}">${esc(r.reply||'')}</textarea></label>
  <div class=row>
    <button class=sm data-act=aireply data-id="${esc(r.id)}">AIで返信案</button>
    <select data-chg=tpl data-id="${esc(r.id)}" aria-label="テンプレートを入れる" style="width:auto;min-height:36px;padding:4px 8px;font-size:14px"><option value="">テンプレートを入れる</option>${(st.templates||[]).map((t,i)=>`<option value=${i}>${esc(t.name)}</option>`).join('')}</select>
    <button class="sub sm" data-act=copyreply data-id="${esc(r.id)}">コピー</button>
    ${r.replied?`<button class="ghost sm" data-act=unreply data-id="${esc(r.id)}">未返信に戻す</button>`:`<button class="sm" data-act=savereply data-id="${esc(r.id)}">返信済みにする</button>`}
    <button class="ghost sm" data-act=delrev data-id="${esc(r.id)}">削除</button>
  </div></article>`}
async function genReply(r){
  const st=sett();
  const t=await ai(`あなたは店舗のオーナーとして、Googleマップのクチコミへの返信文を書きます。
${ctx()}
署名：${st.sign||'（なし）'}

クチコミ
投稿者：${r.author||'匿名'}
評価：★${r.rating||'不明'}
本文：${r.text||'（本文なし。評価のみ）'}

条件
- 200字以内の日本語。冒頭に「${r.author||'お客'}様」と呼びかける。
- 本文で触れられた具体的な点に一言触れ、感謝を伝える。
- ★3以下や不満がある場合は、言い訳せず謝罪し、改善の姿勢と、可能なら直接ご連絡いただく案内を入れる。
- 誇張・効果の断定（「必ず治る」など）・個人情報・他のお客様への言及はしない。
- 検索キーワードを不自然に詰め込まない。
- 署名があれば最後に入れる。
- 返信文だけを出力する（前置きや説明は不要）。`);
  return t.trim()}

/* ---------- クチコミ獲得 ---------- */
function reqMsgs(url,name){return[
 ['LINE・メッセージ用',`本日はご来店ありがとうございました！\nもしよろしければ、${name}の感想をGoogleマップに書いていただけると、とても励みになります。\n▼こちらから1分ほどで投稿できます\n${url}\n率直なご意見をお待ちしております。`],
 ['メール用',`${name}をご利用いただき、誠にありがとうございました。\n今後のサービス向上のため、Googleマップにてご感想をお聞かせいただけませんでしょうか。良かった点も、改善してほしい点も、率直にお書きいただけますと幸いです。\n${url}\n今後ともよろしくお願いいたします。`],
 ['店頭での声かけ',`「もしよろしければ、今日のご感想をGoogleマップに書いていただけると嬉しいです。こちらのQRコードから1分ほどで書けます。良かった点も気になった点も、正直に書いていただけたら参考になります。」`]]}
function vGetReviews(){
  const s=store(),st=sett(),url=s.reviewUrl||'';
  return `
<h2>クチコミ獲得</h2>
<p class=lead>お客様がGoogleのクチコミ投稿画面へ迷わずたどり着けるよう、QRコード・店頭POP・依頼メッセージを用意します。</p>
<div class="grid g2">
<section class=panel>
  <h3>クチコミ投稿URL</h3>
  <form data-form=reviewurl class=row><input type=url name=url value="${esc(url)}" placeholder="https://g.page/r/..." aria-label="クチコミ投稿URL" required><button>保存</button></form>
  <details style="margin-top:10px"><summary style="cursor:pointer;color:var(--c)">URLの調べ方</summary>
  <ol class=small style="margin:8px 0 0;padding-left:1.3em"><li>Googleで自分のお店の名前を検索し、ビジネスプロフィールの管理画面を出します（ログインが必要です）。</li><li>「クチコミを増やす」または「クチコミを依頼」を押します。</li><li>表示されたリンク（https://g.page/r/… など）をコピーして、上に貼り付けます。</li></ol>
  <p class=note>または プレイスID を使った https://search.google.com/local/writereview?placeid=プレイスID の形式も使えます。</p></details>
  ${url?`<div class=qrbox style="margin-top:16px"><div id=qr-holder></div><div class=stack-f style="flex:1 1 200px">
    <button data-act=qrpng>QRコードを画像で保存</button>
    <button class=sub data-act=poppng>店頭POPを画像で保存</button>
    <button class=ghost data-act=copyurl>URLをコピー</button>
    <a href="${esc(url.startsWith('https://')?url:'#')}" target=_blank rel=noopener class=small>投稿画面を開いて確認 ↗</a></div></div>`:'<p class=note>URLを保存すると、ここにQRコードが出ます。</p>'}
</section>
<section class=panel>
  <h3>店頭POP</h3>
  <form data-form=hints class=stack-f>
    <label>「たとえばこんな点を」に載せる項目（1行に1つ・最大5つ）<textarea name=hints rows=4>${esc((st.hints||DEF_HINTS).join('\n'))}</textarea></label>
    <div class=row><button class=sub>項目を保存してPOPを更新</button></div>
  </form>
  <canvas id=pop class=pop width=1080 height=1528 style="margin-top:14px" aria-label="店頭POPのプレビュー"></canvas>
  <p class=note>A6〜はがきサイズで印刷して、レジ横やベッド横に置けます。</p>
</section>
</div>
<section class=panel style="margin-top:16px">
  <h3>依頼メッセージ</h3>
  <div class="grid g3">${reqMsgs(url||'（クチコミ投稿URL）',s.name).map(([t,m],i)=>`<div class="panel w"><b>${t}</b><p style="white-space:pre-wrap;font-size:15px">${esc(m)}</p><button class="sub sm" data-act=copymsg data-i=${i}>コピー</button></div>`).join('')}</div>
</section>
<section class=panel style="margin-top:16px">
  <h3>Googleのルールに沿ったクチコミの集め方</h3>
  <div class="grid g2">
    <div><b>してよいこと</b><ul class=do><li>すべてのお客様に同じように依頼する</li><li>「良い点も気になった点も」と率直な感想をお願いする</li><li>何について書けばよいか、話題の例を示す</li><li>すべてのクチコミに丁寧に返信する</li></ul></div>
    <div><b>してはいけないこと</b><ul class=dont><li>満足したお客様だけを選んで依頼する（レビューゲーティング）</li><li>割引・プレゼントと引き換えにクチコミを書いてもらう</li><li>お店側が文章を書いて投稿してもらう、AIで本文を作って渡す</li><li>スタッフや知人に投稿してもらう</li></ul></div>
  </div>
  <p class=note>違反するとクチコミの削除や、プロフィールに警告が表示されることがあります。このツールは本文をお客様ご自身に書いていただく形に限っています。</p>
</section>`}
function makeQR(text,size){
  if(!qrLibOk())return null;
  let href=text;try{href=new URL(text).href}catch(e){}
  const q=qrcode(0,'M');q.addData(href);q.make();
  const n=q.getModuleCount(),m=4,cell=Math.max(1,Math.floor(size/(n+m*2))),s=cell*(n+m*2);
  const c=document.createElement('canvas');c.width=c.height=s;const x=c.getContext('2d');
  x.fillStyle='#fff';x.fillRect(0,0,s,s);x.fillStyle='#000';
  for(let r=0;r<n;r++)for(let k=0;k<n;k++)if(q.isDark(r,k))x.fillRect((k+m)*cell,(r+m)*cell,cell,cell);
  return c}
async function drawPop(){
  const cv=$('pop');if(!cv)return;const s=store(),st=sett(),x=cv.getContext('2d'),W=1080,H=1528;
  try{await document.fonts.load('700 40px "Noto Sans JP"')}catch(e){}
  const F=(w,px)=>`${w} ${px}px "Noto Sans JP","Hiragino Sans",sans-serif`;
  x.fillStyle='#fff';x.fillRect(0,0,W,H);x.fillStyle='#1240e0';x.fillRect(0,0,W,230);
  x.fillStyle='#fff';x.textAlign='center';x.font=F(700,30);x.fillText('ご来店ありがとうございます',W/2,78);
  let fs=60;x.font=F(700,fs);while(x.measureText(s.name).width>W-120&&fs>30){fs-=2;x.font=F(700,fs)}x.fillText(s.name,W/2,165);
  x.fillStyle='#0b0d12';x.font=F(700,62);x.fillText('ご感想をお聞かせください',W/2,345);
  x.fillStyle='#4f5768';x.font=F(500,32);x.fillText('Googleマップのクチコミ投稿ページが開きます',W/2,405);
  const q=s.reviewUrl&&makeQR(s.reviewUrl,520);
  if(q){x.imageSmoothingEnabled=false;x.drawImage(q,(W-520)/2,450,520,520)}
  else{x.strokeStyle='#d3dbf2';x.lineWidth=4;x.strokeRect((W-520)/2,450,520,520);x.fillStyle='#4f5768';x.font=F(500,30);x.fillText('クチコミ投稿URLを設定すると',W/2,700);x.fillText('ここにQRコードが入ります',W/2,745)}
  x.fillStyle='#eef2ff';x.fillRect(90,1010,W-180,370);
  x.fillStyle='#1240e0';x.font=F(700,36);x.fillText('たとえば、こんな点を教えてください',W/2,1072);
  x.fillStyle='#0b0d12';x.font=F(500,34);x.textAlign='left';
  (st.hints||DEF_HINTS).slice(0,5).forEach((h,i)=>x.fillText('・'+h,150,1135+i*54));
  x.textAlign='center';x.fillStyle='#4f5768';x.font=F(500,28);
  x.fillText('スマートフォンのカメラでQRコードを読み取ってください',W/2,1440);
  x.fillText('良かった点も、気になった点も、率直なご意見をお待ちしています',W/2,1484)}

/* ---------- 競合分析 ---------- */
function vCompetitors(){
  const st=sett(),s=stats(),me=store(),cs=mine('competitors');
  const meRow={name:me.name+'（自店）',rating:s.rating?Math.round(s.rating*100)/100:'',reviews:s.revCount,photos:me.photos||'',posts:mine('posts').filter(p=>p.status==='done'&&p.at>=addD(today(),-30)).length,me:1};
  const rows=[meRow,...cs];
  const bar=(k,lbl,f=v=>v)=>{const mx=Math.max(1,...rows.map(r=>+r[k]||0));return`<div><b class=small>${lbl}</b><div class=bars style="margin-top:6px">${rows.map(r=>`<div class=bar><span title="${esc(r.name)}">${esc(r.name)}</span><span class=t><i class="${r.me?'me':''}" style="width:${(+r[k]||0)/mx*100}%"></i></span><span>${r[k]===''||r[k]==null?'—':esc(f(r[k]))}</span></div>`).join('')}</div></div>`};
  return `
<h2>競合分析</h2>
<p class=lead>同じキーワードで上位に出る近くのお店と、評価・クチコミ数・写真・投稿頻度を比べます。差が大きい項目から手を付けるのが近道です。</p>
<section class=panel>
  <div class=scroll><table class=stack><thead><tr><th>店舗</th><th class=n>評価</th><th class=n>クチコミ数</th><th class=n>写真枚数</th><th class=n>投稿/30日</th><th>メモ</th><th></th></tr></thead><tbody>
  ${rows.map(r=>`<tr><td><b${r.me?' style="color:var(--acc)"':''}>${esc(r.name)}</b>${r.updated?`<div class="small mut">更新 ${esc(fmtD(r.updated))}</div>`:''}</td><td class=n>${esc(r.rating||'—')}</td><td class=n>${esc(r.reviews??'—')}</td><td class=n>${esc(r.photos||'—')}</td><td class=n>${esc(r.posts??'—')}</td><td>${esc(r.memo||'')}</td><td>${r.me?'<a class=small href="#stores">写真枚数を入力</a>':`<button class="ghost sm" data-act=delcomp data-id="${esc(r.id)}">削除</button>`}</td></tr>`).join('')}
  </tbody></table></div>
  <form data-form=addcomp class=stack-f style="margin-top:16px">
    <div class=f2>
      <label>店舗名<input name=name required placeholder="例：〇〇整骨院"></label>
      <label>評価<input name=rating inputmode=decimal placeholder="4.5"></label>
      <label>クチコミ数<input name=reviews inputmode=numeric placeholder="120"></label>
      <label>写真枚数<input name=photos inputmode=numeric placeholder="80"></label>
      <label>投稿/30日<input name=posts inputmode=numeric placeholder="4"></label>
    </div>
    <label>メモ（強み・メニュー・価格など）<input name=memo placeholder="例：駅前。初回3,980円。夜22時まで"></label>
    <div class=row><button class=sub>競合を追加（同じ名前なら更新）</button></div>
  </form>
</section>
${cs.length?`<section class="grid g2" style="margin-top:16px">
  <div class=panel>${bar('rating','評価')}</div><div class=panel>${bar('reviews','クチコミ数')}</div>
  <div class=panel>${bar('photos','写真枚数')}</div><div class=panel>${bar('posts','投稿数（30日）')}</div>
</section>`:''}
<section class=panel style="margin-top:16px">
  <h3>AI差分分析</h3>
  <p class="small mut" style="margin:0 0 10px">表の数値とメモから、競合に勝つための優先順位をつけた打ち手を出します。</p>
  <button data-act=gap ${cs.length?'':'disabled'}>差分を分析する</button>${cs.length?'':'<span class="small mut"> 競合を1件以上追加してください</span>'}${noAI()}
  <div class=ai-out id=gap-out>${esc(st.gap||'')}</div>
</section>`}

/* ---------- 月次レポート ---------- */
function repData(m){
  const kws=mine('keywords'),end=m===ymOf(today())?today():addD(addM(m,1)+'-01',-1),start=m+'-01';
  const kw=kws.map(k=>{const inM=hist(k).filter(h=>ymOf(h.d)===m);const a=rAt(k,addD(start,-1))||inM[0],b=inM[inM.length-1]||rAt(k,end);
    const best=inM.filter(h=>h.r!=null).reduce((x,h)=>Math.min(x,h.r),999);return{word:k.word,a,b,best:best<999?best:null,n:inM.length}});
  const revs=mine('reviews').filter(r=>ymOf(r.date)===m),rated=revs.filter(r=>r.rating);
  const all=mine('reviews').filter(r=>(r.date||'')<=end);
  const posts=mine('posts').filter(p=>p.status==='done'&&ymOf(p.at)===m);
  const ins=mine('insights').find(i=>i.ym===m),pins=mine('insights').find(i=>i.ym===addM(m,-1));
  return{m,kw,revs,avg:rated.length?rated.reduce((a,r)=>a+ +r.rating,0)/rated.length:null,
    totalAvg:all.filter(r=>r.rating).length?all.filter(r=>r.rating).reduce((a,r)=>a+ +r.rating,0)/all.filter(r=>r.rating).length:null,total:all.length,
    replyRate:revs.length?pct(revs.filter(r=>r.replied).length,revs.length):null,posts,ins,pins}}
function vReport(){
  const st=sett(),m=ui.repMonth,d=repData(m),cm=st.reports?.[m]||'';
  const months=[];for(let i=0;i<12;i++)months.push(addM(ymOf(today()),-i));
  const insRow=(k,l)=>{const a=d.ins?.[k],b=d.pins?.[k];const c=a!=null&&b?Math.round((a-b)/b*100):null;return`<tr><td>${l}</td><td class=n>${a!=null?(+a).toLocaleString():'—'}</td><td class=n>${b!=null?(+b).toLocaleString():'—'}</td><td class="n ${c==null?'':c>=0?'up':'down'}">${c==null?'—':(c>=0?'+':'')+c+'%'}</td></tr>`};
  return `
<div class=row style="justify-content:space-between"><h2>月次レポート</h2>
<div class=row><select data-chg=repm aria-label="対象月" style="width:auto">${months.map(x=>`<option value=${x}${x===m?' selected':''}>${fmtM(x)}</option>`).join('')}</select>
<button data-act=rephtml>レポートを保存（HTML）</button><button class="sub" data-act=repcsv>CSV</button></div></div>
<p class=lead>${fmtM(m)}の成果です。保存したHTMLはブラウザで開いて「印刷」からPDFにできます。</p>
<div class=kpis>
  <div class=kpi><div class=l>新しいクチコミ</div><div class=v>${d.revs.length}<small>件</small></div><div class="d mut">${d.avg==null?'':'この月の平均 ★'+d.avg.toFixed(2)}</div></div>
  <div class=kpi><div class=l>累計の評価</div><div class=v>${d.totalAvg==null?'—':d.totalAvg.toFixed(2)}</div><div class="d mut">${d.total}件</div></div>
  <div class=kpi><div class=l>この月のクチコミ返信率</div><div class=v>${d.replyRate??'—'}<small>%</small></div></div>
  <div class=kpi><div class=l>投稿数</div><div class=v>${d.posts.length}<small>件</small></div></div>
</div>
<div class="grid g2">
<section class=panel><h3>キーワード順位</h3>
  ${d.kw.length?`<div class=scroll><table><thead><tr><th>キーワード</th><th class=n>月初</th><th class=n>月末</th><th class=n>最高</th><th class=n>変化</th></tr></thead><tbody>
  ${d.kw.map(k=>{const a=k.a?.r,b=k.b?.r,c=a!=null&&b!=null?a-b:null;return`<tr><td>${esc(k.word)}</td><td class=n>${fmtR(k.a)}</td><td class=n>${fmtR(k.b)}</td><td class=n>${k.best?k.best+'位':'—'}</td><td class="n ${c==null||!c?'':c>0?'up':'down'}">${c==null?'—':c>0?'▲'+c:c<0?'▼'+(-c):'±0'}</td></tr>`}).join('')}</tbody></table></div>`:'<p class=mut>キーワードがありません。</p>'}
</section>
<section class=panel><h3>インサイト</h3>
  <table><thead><tr><th>項目</th><th class=n>${fmtM(m)}</th><th class=n>前月</th><th class=n>増減</th></tr></thead><tbody>
  ${insRow('views','表示回数')}${insRow('calls','電話')}${insRow('routes','ルート検索')}${insRow('web','ウェブサイト')}</tbody></table>
  ${d.ins?'':'<p class=note>この月のインサイトはダッシュボードで入力できます。</p>'}
</section>
</div>
<section class=panel style="margin-top:16px"><h3>総評とお知らせ</h3>
  <textarea id=rep-comment rows=7 data-rep="${m}" placeholder="AIで作成するか、直接書いてください">${esc(cm)}</textarea>
  <div class=row style="margin-top:10px"><button data-act=repai>AIで総評を作成</button><button class=sub data-act=repsave>総評を保存</button></div>${noAI()}
</section>`}
function repHTML(m){
  const d=repData(m),s=store(),cm=sett().reports?.[m]||'';
  const tr=(a)=>'<tr>'+a.map((v,i)=>`<td${i?' style="text-align:right"':''}>${esc(v)}</td>`).join('')+'</tr>';
  return `<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8"><title>${esc(s.name)} ${fmtM(m)} MEOレポート</title>
<style>body{font-family:"Noto Sans JP","Hiragino Sans","Yu Gothic",sans-serif;color:#0b0d12;max-width:820px;margin:0 auto;padding:32px}h1{background:#1240e0;color:#fff;padding:22px 26px;margin:0 0 24px;font-size:26px}h1 small{display:block;font-size:14px;font-weight:400;opacity:.85}h2{font-size:18px;border-bottom:2px solid #1240e0;padding-bottom:4px;margin-top:28px}table{border-collapse:collapse;width:100%;font-size:14px}td,th{border-bottom:1px solid #d3dbf2;padding:7px 8px;text-align:left}.k{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}.k div{background:#eef2ff;padding:12px}.k b{display:block;font-size:26px}p.c{white-space:pre-wrap;background:#f7f9ff;padding:14px;line-height:1.8}@media print{body{padding:0}}</style></head><body>
<h1>${esc(s.name)} MEO月次レポート<small>${fmtM(m)}　作成日 ${today()}</small></h1>
<div class=k><div>新しいクチコミ<b>${d.revs.length}件</b></div><div>累計の評価<b>${d.totalAvg==null?'—':d.totalAvg.toFixed(2)}</b></div><div>返信率<b>${d.replyRate??'—'}%</b></div><div>投稿数<b>${d.posts.length}件</b></div></div>
<h2>キーワード順位</h2><table><tr><th>キーワード</th><th style="text-align:right">月初</th><th style="text-align:right">月末</th><th style="text-align:right">最高</th></tr>${d.kw.map(k=>tr([k.word,fmtR(k.a),fmtR(k.b),k.best?k.best+'位':'—'])).join('')}</table>
<h2>インサイト</h2><table><tr><th>項目</th><th style="text-align:right">当月</th><th style="text-align:right">前月</th></tr>${[['views','表示回数'],['calls','電話'],['routes','ルート検索'],['web','ウェブサイト']].map(([k,l])=>tr([l,d.ins?.[k]??'—',d.pins?.[k]??'—'])).join('')}</table>
<h2>この月のクチコミ</h2><table><tr><th>日付</th><th>評価</th><th>内容</th></tr>${d.revs.map(r=>`<tr><td>${esc(r.date)}</td><td>${r.rating?'★'+esc(r.rating):''}</td><td>${esc((r.text||'').slice(0,120))}</td></tr>`).join('')||'<tr><td colspan=3>なし</td></tr>'}</table>
<h2>この月の投稿</h2><table><tr><th>日時</th><th>内容</th></tr>${d.posts.map(p=>`<tr><td>${esc((p.at||'').replace('T',' '))}</td><td>${esc((p.body||'').slice(0,100))}</td></tr>`).join('')||'<tr><td colspan=2>なし</td></tr>'}</table>
${cm?`<h2>総評</h2><p class=c>${esc(cm)}</p>`:''}
</body></html>`}

/* ---------- 店舗・設定 ---------- */
function vStores(){
  const s=store(),st=sett();
  return `
<h2>店舗・設定</h2>
<div class="grid g2">
<section class=panel><h3>店舗情報</h3>
  <form data-form=editstore class=stack-f>
    <label>店舗名<input name=name required value="${esc(s.name)}"></label>
    <div class=f2><label>業種<input name=category value="${esc(s.category||'')}"></label><label>エリア<input name=area value="${esc(s.area||'')}"></label></div>
    <div class=f2><label>Googleに載っている写真の枚数<input name=photos inputmode=numeric value="${esc(s.photos||'')}"></label><label>クチコミ投稿URL<input name=reviewUrl type=url value="${esc(s.reviewUrl||'')}"></label></div>
    <label>クチコミ返信の署名<input name=sign value="${esc(st.sign||'')}" placeholder="例：THIDA 渋谷店 スタッフ一同"></label>
    <div class=row><button>保存</button><button type=button class=danger data-act=delstore>この店舗を削除</button></div>
  </form>
  <h3 style="margin-top:22px">店舗を追加</h3>
  <form data-form=addstore class=row><input name=name required placeholder="新しい店舗名" aria-label="新しい店舗名"><button class=sub>追加</button></form>
</section>
<section class=panel><h3>返信テンプレート</h3>
  <p class="small mut" style="margin:0 0 10px">{お名前} はクチコミ投稿者の名前に置き換わります。</p>
  <div class=stack-f>${(st.templates||[]).map((t,i)=>`<form data-form=tpl data-i=${i} class="panel w stack-f"><label>名前<input name=name value="${esc(t.name)}" required></label><label>本文<textarea name=body rows=4>${esc(t.body)}</textarea></label><div class=row><button class="sub sm">保存</button><button type=button class="ghost sm" data-act=deltpl data-i=${i}>削除</button></div></form>`).join('')}
  <button class="ghost" data-act=addtpl>テンプレートを追加</button></div>
</section>
</div>
<section class=panel style="margin-top:16px"><h3>データのバックアップ</h3>
  <p class="small mut" style="margin:0 0 10px">${mode==='db'?'データはクラウドに自動保存されています。':'データはこのブラウザに保存されています。ブラウザのデータを消すと失われるため、定期的にバックアップしてください。'}</p>
  <div class=row><button class=sub data-act=backup>すべてのデータを保存（JSON）</button>
  <label class="chk" style="border:1.5px solid var(--line);border-radius:8px;padding:0 14px">バックアップから復元<input type=file accept=".json,application/json" data-chg=restore style="width:auto;border:0;min-height:0"></label>
  ${S.stores.some(x=>x.demo)?'<button class=danger data-act=deldemo>デモデータをすべて削除</button>':''}</div>
</section>`}

const V={dashboard:vDashboard,ranking:vRanking,posts:vPosts,reviews:vReviews,getreviews:vGetReviews,competitors:vCompetitors,report:vReport,stores:vStores};
function after(){
  const svg=$('rank-chart');if(svg){ro.disconnect();ro.observe(svg);drawRank()}
  const h=$('qr-holder');if(h){const c=makeQR(store().reviewUrl,440);h.replaceChildren(c||Object.assign(document.createElement('p'),{textContent:'QRコードの部品を読み込めませんでした。通信環境を確認してください。',className:'small mut'}))}
  if($('pop'))drawPop();
}

/* ---------- 店舗の削除・デモ ---------- */
async function wipeStore(id){for(const c of COLS)for(const x of S[c].filter(x=>c==='stores'?x.id===id:c==='settings'?x.id===id:x.storeId===id))await del(c,x.id)}
async function seedDemo(){
  const id=uid(),t=today();await put('stores',{id,name:'デモ整体院 渋谷店',category:'整体・骨盤矯正',area:'東京都渋谷区',reviewUrl:'https://g.page/r/demo-review-link',photos:46,demo:true});
  ui.cur=id;let seed=7;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
  const kw=[['渋谷 整体',9,4],['渋谷 骨盤矯正',15,6],['渋谷駅 肩こり',22,11]];
  for(const[w,a,b]of kw){const h=[];for(let i=89;i>=0;i--){if(rnd()<.12)continue;const base=a+(b-a)*(89-i)/89;h.push({d:addD(t,-i),r:Math.max(1,Math.round(base+(rnd()-.5)*4))})}await put('keywords',{id:uid(),storeId:id,word:w,history:h})}
  const R=[['佐藤 美咲',5,'長年の肩こりで通い始めました。毎回体の状態を丁寧に説明してくれるので安心です。',1],['T.K',5,'駅から近くて仕事帰りに寄れるのが助かります。施術後は首が軽くなりました。',1],['高橋',4,'技術は確かです。予約が取りにくい日があるのが少し残念。',0],['M.Y',2,'受付で待たされました。説明ももう少し欲しかったです。',0],['田中 健',5,'骨盤矯正をお願いしました。姿勢のクセまで教えてもらえて参考になりました。',0],['Haruka',5,'',0],['中村',3,'効果はあったけれど、料金が少し高めに感じました。',0],['鈴木 一郎',5,'清潔で落ち着いた雰囲気。スタッフさんの対応も気持ちよかったです。',1]];
  for(let i=0;i<R.length;i++){const[a,r,x,rep]=R[i];await put('reviews',{id:uid(),storeId:id,author:a,rating:r,text:x,date:addD(t,-i*6-1),replied:!!rep,reply:rep?a+'様\nご来店とクチコミをありがとうございます。またのお越しをお待ちしております。':''})}
  const P=[['キャンペーン・特典','【12月限定】肩こり集中ケアコースを初回20%オフでご案内しています。デスクワークで固まった首・肩をじっくりほぐします。年末は予約が埋まりやすいため、お早めにどうぞ。','done',-12],['メニュー・サービス紹介','骨盤矯正のご紹介。立ち方や座り方のクセから骨盤のゆがみを確認し、お一人おひとりに合わせて施術します。','done',-5],['季節のお知らせ','年末年始の営業日のお知らせです。12/30〜1/3はお休みをいただきます。','scheduled',3]];
  for(const[k,b,s,o]of P)await put('posts',{id:uid(),storeId:id,kind:k,body:b,ig:'',line:'',channels:['google'],status:s,at:addD(t,o)+'T10:00',createdAt:Date.now()});
  for(const[n,r,c,p,po,m]of[['渋谷駅前整骨院',4.3,212,130,6,'駅徒歩1分。保険施術あり'],['からだリセット渋谷',4.7,98,60,2,'女性専用。初回3,980円'],['骨盤ラボ 渋谷',4.1,64,25,0,'夜22時まで営業']])await put('competitors',{id:uid(),storeId:id,name:n,rating:r,reviews:c,photos:p,posts:po,memo:m,updated:t});
  for(let i=4;i>=1;i--){const m=addM(ymOf(t),-i);await put('insights',{id:id+'_'+m,storeId:id,ym:m,views:2400+(4-i)*260+Math.round(rnd()*200),calls:18+(4-i)*3,routes:40+(4-i)*6,web:28+(4-i)*4})}
}

/* ---------- クリック操作 ---------- */
const A={
 demo:async b=>{busy(b,1,'準備中…');await seedDemo();busy(b,0);location.hash='#dashboard';render();toast('デモデータを入れました')},
 range:b=>{ui.range=+b.dataset.v;render()},
 togglekw:b=>{ui.hidden[b.dataset.id]=!ui.hidden[b.dataset.id];b.classList.toggle('off');drawRank()},
 calm:b=>{ui.calM=addM(ui.calM,+b.dataset.v);render()},
 postm:b=>{ui.postM=addM(ui.postM,+b.dataset.v);render()},
 delkw:async b=>{const k=S.keywords.find(x=>x.id===b.dataset.id);if(k&&await ask(`「${k.word}」と順位の記録を削除しますか？`,'削除')){await del('keywords',k.id);render()}},
 rankcsv:()=>{const kws=mine('keywords'),ds=[...new Set(kws.flatMap(k=>(k.history||[]).map(h=>h.d)))].sort();
   saveFile(`順位_${store().name}_${today()}.csv`,csv([['日付',...kws.map(k=>k.word)],...ds.map(d=>[d,...kws.map(k=>{const h=(k.history||[]).find(x=>x.d===d);return h?(h.r==null?'圏外':h.r):''})])]))},
 advice:async b=>{busy(b,1,'分析中…');try{const s=stats(),ins=mine('insights').sort((a,b)=>a.ym<b.ym?-1:1).slice(-3);
   const data={キーワード:s.kws.map(k=>({語:k.word,最新:lastE(k)?.r??'圏外',七日前:rAt(k,addD(today(),-7))?.r??null,三十日前:rAt(k,addD(today(),-30))?.r??null})),
     クチコミ:{件数:s.revCount,平均:s.rating?.toFixed(2),未返信:s.unreplied.length,最近の低評価:s.revs.filter(r=>r.rating<=3).slice(-3).map(r=>r.text)},
     投稿:{今月:s.monthPosts,最終投稿:s.lastPost||'なし'},インサイト:ins.map(i=>({月:i.ym,表示:i.views,電話:i.calls,ルート:i.routes,web:i.web})),写真枚数:store().photos||'不明'};
   const t=await ai(`あなたはGoogleマップ集客（MEO）に詳しいコンサルタントです。次の店舗データを読み、今週やるべきことを提案してください。
${ctx()}
データ（JSON）：${JSON.stringify(data)}

出力の形式（見出しは【】、箇条書きは「・」、Markdown記号は使わない）
【いまの状況】2〜3行で要約（数値を引用）
【今週やること】優先度の高い順に3〜5個。それぞれ「何を・なぜ・どのくらい」を1〜2行で
【来月までの目標】数値目標を1〜2個
Googleのガイドラインに反する方法（クチコミの対価・自作自演・キーワードの詰め込みなど）は提案しない。`);
   await saveSett({advice:t.trim(),adviceAt:today()});$('advice-out').textContent=t.trim()}catch(e){aiErr(e)}busy(b,0)},
 cleargen:()=>{ui.gen=null;render()},
 canceledit:()=>{ui.editPost=null;render()},
 editpost:b=>{ui.editPost=b.dataset.id;ui.gen=null;render();$('pg-body')?.scrollIntoView({block:'center'})},
 donepost:async b=>{const p=S.posts.find(x=>x.id===b.dataset.id);if(p){await put('posts',{...p,status:'done',at:p.at>nowLocal()?nowLocal():p.at});render();toast('投稿済みにしました')}},
 delpost:async b=>{if(await ask('この投稿を削除しますか？','削除')){await del('posts',b.dataset.id);if(ui.editPost===b.dataset.id)ui.editPost=null;render()}},
 copypost:b=>{const p=S.posts.find(x=>x.id===b.dataset.id);if(p)copy(p[b.dataset.f]||'')},
 revf:b=>{ui.revFilter=b.dataset.v;render()},
 aireply:async b=>{const r=S.reviews.find(x=>x.id===b.dataset.id);if(!r)return;busy(b,1);try{const t=await genReply(r);const ta=$('rp-'+r.id);if(ta)ta.value=t;await put('reviews',{...r,reply:t})}catch(e){aiErr(e)}busy(b,0)},
 copyreply:b=>{const ta=$('rp-'+b.dataset.id);if(ta)copy(ta.value)},
 savereply:async b=>{const r=S.reviews.find(x=>x.id===b.dataset.id),ta=$('rp-'+b.dataset.id);if(!r)return;await put('reviews',{...r,reply:ta?.value||'',replied:true});render();toast('返信済みにしました')},
 unreply:async b=>{const r=S.reviews.find(x=>x.id===b.dataset.id);if(r){await put('reviews',{...r,replied:false});render()}},
 delrev:async b=>{if(await ask('このクチコミを一覧から削除しますか？（Google上のクチコミは消えません）','削除')){await del('reviews',b.dataset.id);render()}},
 bulkreply:async b=>{const list=mine('reviews').filter(r=>!r.replied&&!(r.reply||'').trim());if(!list.length){toast('返信案が必要な未返信クチコミはありません');return}
   if(!sample){aiErr({code:'none',message:'AI機能はClaude上でこのツールを開いたときに使えます'});return}
   stopBulk=false;busy(b,1,'作成中…');$('stop-btn').hidden=false;let n=0;
   for(const r of list){if(stopBulk)break;$('bulk-st').textContent=`${n+1} / ${list.length} 件目を作成中…`;
     try{const t=await genReply(r);await put('reviews',{...S.reviews.find(x=>x.id===r.id),reply:t});const ta=$('rp-'+r.id);if(ta)ta.value=t;n++}catch(e){aiErr(e);break}}
   $('bulk-st').textContent=`${n}件の返信案を作成しました。内容を確認してからGoogleに貼り付けてください。`;$('stop-btn').hidden=true;busy(b,0)},
 stopbulk:()=>{stopBulk=true},
 analyze:async b=>{const revs=mine('reviews').filter(r=>r.text).slice(-80);if(revs.length<2){toast('本文のあるクチコミが2件以上必要です');return}busy(b,1,'分析中…');
   try{const j=await ai(`次は店舗のGoogleクチコミです。内容を分析してください。
${ctx()}
クチコミ（JSON）：${JSON.stringify(revs.map(r=>({評価:r.rating,本文:r.text})))}
次のJSONだけを返してください：
{"positives":[{"word":"短い名詞句","count":言及数}],"negatives":[{"word":"短い名詞句","count":言及数}],"summary":"全体の傾向を3行以内で","suggestions":["改善の具体策",...3つまで]}
positivesとnegativesはそれぞれ多い順に最大8個。言及がなければ空配列。`,1);
   await saveSett({analysis:{positives:(j.positives||[]).slice(0,8),negatives:(j.negatives||[]).slice(0,8),summary:String(j.summary||''),suggestions:(j.suggestions||[]).slice(0,3).map(String),at:today()}});render()}catch(e){aiErr(e);busy(b,0)}},
 revcsv:()=>saveFile(`クチコミ_${store().name}_${today()}.csv`,csv([['投稿日','お名前','評価','本文','返信','返信状況'],...mine('reviews').map(r=>[r.date,r.author,r.rating,r.text,r.reply,r.replied?'返信済み':'未返信'])])),
 copyurl:()=>copy(store().reviewUrl),
 copymsg:b=>copy(reqMsgs(store().reviewUrl||'',store().name)[+b.dataset.i][1]),
 qrpng:()=>{const c=makeQR(store().reviewUrl,1000);if(!c){toast('QRコードを作れませんでした',1);return}c.toBlob(bl=>saveFile(`クチコミQR_${store().name}.png`,bl))},
 poppng:()=>{const c=$('pop');c?.toBlob(bl=>saveFile(`クチコミPOP_${store().name}.png`,bl))},
 delcomp:async b=>{if(await ask('この競合を削除しますか？','削除')){await del('competitors',b.dataset.id);render()}},
 gap:async b=>{busy(b,1,'分析中…');try{const s=stats(),me=store();
   const t=await ai(`あなたはMEO（Googleマップ集客）のコンサルタントです。自店と競合の比較から、自店が上位表示と来店を増やすための打ち手を提案してください。
${ctx()}
自店：評価${s.rating?.toFixed(2)??'不明'}／クチコミ${s.revCount}件／写真${me.photos||'不明'}枚／直近30日の投稿${mine('posts').filter(p=>p.status==='done'&&p.at>=addD(today(),-30)).length}件
キーワード順位：${mine('keywords').map(k=>k.word+' '+fmtR(lastE(k))).join('、')||'なし'}
競合（JSON）：${JSON.stringify(mine('competitors').map(c=>({名前:c.name,評価:c.rating,クチコミ:c.reviews,写真:c.photos,投稿30日:c.posts,メモ:c.memo})))}

出力（見出しは【】、箇条書きは「・」、Markdown記号は使わない）
【差が大きい項目】数値を引用して2〜4個
【優先して取り組むこと】優先度順に3〜5個。具体的な行動と目安の数値
【自店が打ち出せる強み】競合のメモと比べて1〜3個
Googleのガイドラインに反する方法は提案しない。`);
   await saveSett({gap:t.trim()});$('gap-out').textContent=t.trim()}catch(e){aiErr(e)}busy(b,0)},
 repai:async b=>{busy(b,1);try{const d=repData(ui.repMonth);
   const t=await ai(`MEO（Googleマップ集客）の月次レポートの「総評」を書いてください。店舗オーナー向けに、やさしい言葉で300〜400字。
${ctx()}
対象月：${fmtM(d.m)}
キーワード順位（月初→月末）：${d.kw.map(k=>`${k.word} ${fmtR(k.a)}→${fmtR(k.b)}`).join('、')||'なし'}
新しいクチコミ：${d.revs.length}件（この月の平均 ${d.avg?.toFixed(2)??'—'}）、累計評価 ${d.totalAvg?.toFixed(2)??'—'}（${d.total}件）、返信率 ${d.replyRate??'—'}%
投稿：${d.posts.length}件
インサイト 当月：${JSON.stringify(d.ins||{})} 前月：${JSON.stringify(d.pins||{})}
構成：良かった点 → 課題 → 来月の重点施策（3つ、箇条書き「・」）。Markdown記号は使わない。データにない数値は書かない。`);
   const ta=$('rep-comment');if(ta)ta.value=t.trim();const st=sett();await saveSett({reports:{...(st.reports||{}),[ui.repMonth]:t.trim()}})}catch(e){aiErr(e)}busy(b,0)},
 repsave:async()=>{const st=sett(),v=$('rep-comment')?.value||'';await saveSett({reports:{...(st.reports||{}),[ui.repMonth]:v}});toast('総評を保存しました')},
 rephtml:()=>saveFile(`MEOレポート_${store().name}_${ui.repMonth}.html`,repHTML(ui.repMonth)),
 repcsv:()=>{const d=repData(ui.repMonth);saveFile(`MEOレポート_${store().name}_${ui.repMonth}.csv`,csv([['区分','項目','値1','値2'],
   ...d.kw.map(k=>['順位',k.word,fmtR(k.a),fmtR(k.b)]),['クチコミ','新規件数',d.revs.length,''],['クチコミ','累計評価',d.totalAvg?.toFixed(2)??'',d.total],['クチコミ','返信率(%)',d.replyRate??'',''],['投稿','件数',d.posts.length,''],
   ...[['views','表示回数'],['calls','電話'],['routes','ルート検索'],['web','ウェブサイト']].map(([k,l])=>['インサイト',l,d.ins?.[k]??'',d.pins?.[k]??''])]))},
 delstore:async()=>{const s=store();if(await ask(`「${s.name}」と、この店舗のすべてのデータを削除しますか？元に戻せません。`,'削除する')){await wipeStore(s.id);ui.cur=S.stores[0]?.id||null;render()}},
 deldemo:async()=>{if(await ask('デモ店舗とそのデータをすべて削除しますか？','削除する')){for(const s of S.stores.filter(x=>x.demo))await wipeStore(s.id);ui.cur=S.stores[0]?.id||null;render();toast('デモデータを削除しました')}},
 addtpl:async()=>{const st=sett();await saveSett({templates:[...(st.templates||[]),{name:'新しいテンプレート',body:'{お名前}様\n'}]});render()},
 deltpl:async b=>{const st=sett(),t=[...(st.templates||[])];t.splice(+b.dataset.i,1);await saveSett({templates:t});render()},
 backup:()=>saveFile(`MEO運用ツール_バックアップ_${today()}.json`,JSON.stringify({app:'meo-tool',v:1,at:new Date().toISOString(),data:S},null,1)),
};
document.addEventListener('click',e=>{const b=e.target.closest('[data-act]');if(!b||b.disabled)return;e.preventDefault();A[b.dataset.act]?.(b,e)});

/* ---------- フォーム送信 ---------- */
const FM={
 addstore:async f=>{const d=Object.fromEntries(new FormData(f));const id=uid();await put('stores',{id,name:d.name.trim(),category:d.category||'',area:d.area||'',reviewUrl:d.reviewUrl||'',photos:''});ui.cur=id;location.hash='#dashboard';render();toast('店舗を登録しました')},
 editstore:async f=>{const d=Object.fromEntries(new FormData(f));await put('stores',{...store(),name:d.name.trim(),category:d.category,area:d.area,photos:num(d.photos)??'',reviewUrl:d.reviewUrl});await saveSett({sign:d.sign});render();toast('保存しました')},
 insight:async f=>{const d=Object.fromEntries(new FormData(f));if(!d.ym)return;const o={id:ui.cur+'_'+d.ym,storeId:ui.cur,ym:d.ym};for(const k of['views','calls','routes','web'])o[k]=num(d[k])??0;await put('insights',o);render();toast(fmtM(d.ym)+'のインサイトを保存しました')},
 addkw:async f=>{const w=new FormData(f).get('word').trim();if(!w)return;if(mine('keywords').some(k=>k.word===w)){toast('同じキーワードがあります',1);return}await put('keywords',{id:uid(),storeId:ui.cur,word:w,history:[]});render();toast('キーワードを追加しました')},
 ranks:async f=>{const fd=new FormData(f),d=fd.get('date');let n=0,bad=0;
   for(const k of mine('keywords')){const v=String(fd.get('r_'+k.id)||'').trim(),o=fd.get('o_'+k.id);if(!v&&!o)continue;
     const r=o?null:num(v.replace(/位/,''));if(!o&&(r==null||r<1||r>100||r%1)){bad++;continue}
     const h=(k.history||[]).filter(x=>x.d!==d);h.push({d,r});h.sort((a,b)=>a.d<b.d?-1:1);await put('keywords',{...k,history:h});n++}
   if(bad)toast(`${bad}件は1〜100の整数で入力してください`,1);if(n){render();toast(`${fmtD(d)}の順位を${n}件記録しました`)}else if(!bad)toast('順位が入力されていません',1)},
 gen:async f=>{const fd=new FormData(f),g={kind:fd.get('kind'),len:fd.get('len'),tone:fd.get('tone'),topic:fd.get('topic').trim(),kw:fd.get('kw').trim(),channels:fd.getAll('ch')};
   if(!g.topic){toast('「伝えたいこと」を入力してください',1);return}if(!g.channels.length)g.channels=['google'];
   const b=f.querySelector('button[type=submit]');busy(b,1);
   try{const j=await ai(`あなたは店舗のSNS・Googleビジネスプロフィール運用の担当者です。次の内容で投稿文を作ってください。
${ctx()}
投稿の種類：${g.kind}
伝えたいこと：${g.topic}
自然に入れたいキーワード：${g.kw||'なし'}
トーン：${g.tone}
作る媒体：${g.channels.map(c=>CH[c]).join('、')}

条件
- google：${g.len}字前後。1行目で要点が伝わるように。地域名や業種を自然に含める。電話番号・URLは書かない（Googleの規約で減点されるため）。絵文字は使わない。最後に来店や予約を促す一文。
- instagram：同じ内容を親しみやすく。改行多め、絵文字は少しだけ。最後にハッシュタグを8〜12個。
- line：友だち向けの短いお知らせ。150字以内。
- 効果の断定（「必ず治る」等）や誇大表現、医療広告にあたる表現は避ける。
- 作らない媒体は空文字にする。
次のJSONだけを返してください：{"google":"...","instagram":"...","line":"..."}`,1);
     ui.gen={...g,google:String(j.google||''),instagram:g.channels.includes('instagram')?String(j.instagram||''):'',line:g.channels.includes('line')?String(j.line||''):''};ui.editPost=null;render();toast('文章を作成しました。内容を確認して保存してください')}catch(e){aiErr(e);busy(b,0)}},
 savepost:async f=>{const fd=new FormData(f),body=fd.get('body').trim();if(!body){toast('Google用の文章を入力してください',1);return}
   const gf=document.querySelector('form[data-form=gen]'),chs=gf?new FormData(gf).getAll('ch'):['google'];
   const e=ui.editPost&&S.posts.find(p=>p.id===ui.editPost);
   await put('posts',{...(e||{id:uid(),storeId:ui.cur,createdAt:Date.now()}),kind:gf?new FormData(gf).get('kind'):(e?.kind||''),channels:chs.length?chs:['google'],body,ig:fd.get('ig').trim(),line:fd.get('line').trim(),status:fd.get('status'),at:fd.get('at')||nowLocal()});
   ui.editPost=null;ui.gen=null;render();toast('投稿を保存しました')},
 importrev:async f=>{const raw=new FormData(f).get('raw').trim();if(!raw){toast('クチコミのテキストを貼り付けてください',1);return}
   const b=f.querySelector('button');busy(b,1,'読み取り中…');
   try{const j=await ai(`次はGoogleマップのクチコミ欄からコピーしたテキストです。クチコミを1件ずつ抜き出してください。
今日の日付：${today()}（「2週間前」「1か月前」などの相対表記は今日から換算してYYYY-MM-DDに）
テキスト：
"""
${raw.slice(0,30000)}
"""
次のJSONだけを返してください：{"reviews":[{"author":"投稿者名","rating":1〜5の整数,"date":"YYYY-MM-DD","text":"本文（なければ空文字）","reply":"オーナーの返信（なければ空文字）"}]}
「いいね」「共有」、ローカルガイドの表記、写真枚数などのUI文言は含めない。`,1);
     const ex=mine('reviews'),key=r=>(r.author||'')+'|'+(r.text||'').slice(0,30);const seen=new Set(ex.map(key));let n=0,dup=0;
     for(const r of(j.reviews||[])){const o={id:uid(),storeId:ui.cur,author:String(r.author||'匿名'),rating:Math.min(5,Math.max(1,Math.round(+r.rating||0)))||null,date:/^\d{4}-\d{2}-\d{2}$/.test(r.date)?r.date:today(),text:String(r.text||''),reply:String(r.reply||''),replied:!!String(r.reply||'').trim()};
       if(seen.has(key(o))){dup++;continue}seen.add(key(o));await put('reviews',o);n++}
     render();toast(`${n}件を取り込みました${dup?`（重複${dup}件は除外）`:''}`)}catch(e){aiErr(e);busy(b,0)}},
 addrev:async f=>{const d=Object.fromEntries(new FormData(f));await put('reviews',{id:uid(),storeId:ui.cur,author:d.author||'匿名',rating:+d.rating,date:d.date||today(),text:d.text||'',reply:'',replied:!!d.replied});render();toast('追加しました')},
 reviewurl:async f=>{const u=new FormData(f).get('url').trim();if(!/^https:\/\//.test(u)){toast('https:// から始まるURLを入力してください',1);return}await put('stores',{...store(),reviewUrl:u});render();toast('保存しました')},
 hints:async f=>{const h=new FormData(f).get('hints').split('\n').map(s=>s.trim()).filter(Boolean).slice(0,5);await saveSett({hints:h.length?h:DEF_HINTS});drawPop();toast('POPを更新しました')},
 addcomp:async f=>{const d=Object.fromEntries(new FormData(f)),ex=mine('competitors').find(c=>c.name===d.name.trim());
   await put('competitors',{...(ex||{id:uid(),storeId:ui.cur}),name:d.name.trim(),rating:num(d.rating)??'',reviews:num(d.reviews)??'',photos:num(d.photos)??'',posts:num(d.posts)??'',memo:d.memo||'',updated:today()});render();toast(ex?'更新しました':'追加しました')},
 tpl:async f=>{const st=sett(),t=[...(st.templates||[])],d=Object.fromEntries(new FormData(f));t[+f.dataset.i]={name:d.name,body:d.body};await saveSett({templates:t});toast('テンプレートを保存しました')},
};
document.addEventListener('submit',e=>{const f=e.target.closest('form[data-form]');if(!f)return;e.preventDefault();FM[f.dataset.form]?.(f)});

/* ---------- 値の変更 ---------- */
document.addEventListener('change',async e=>{const el=e.target;
  if(el.id==='store-sel'){if(el.value==='__new'){location.hash='#stores';ui.view='stores';el.value=ui.cur;render();setTimeout(()=>document.querySelector('form[data-form=addstore] input')?.focus(),50);return}ui.cur=el.value;ui.editPost=null;ui.gen=null;render();return}
  const c=el.dataset.chg;
  if(c==='calkw'){ui.calKw=el.value;render()}
  else if(c==='repm'){ui.repMonth=el.value;render()}
  else if(c==='tpl'&&el.value!==''){const r=S.reviews.find(x=>x.id===el.dataset.id),t=sett().templates[+el.value],ta=$('rp-'+el.dataset.id);if(r&&t&&ta){ta.value=t.body.split('{お名前}').join(r.author||'お客');await put('reviews',{...r,reply:ta.value})}el.value=''}
  else if(c==='restore'){const file=el.files?.[0];if(!file)return;try{const o=JSON.parse(await file.text());const d=o.data||o;if(!Array.isArray(d.stores))throw 0;
     if(!await ask(`バックアップ（店舗${d.stores.length}件）を読み込みます。同じデータは上書きされます。よろしいですか？`,'読み込む')){el.value='';return}
     for(const col of COLS)for(const x of(d[col]||[]))if(x&&x.id)await put(col,x);ui.cur=ui.cur||S.stores[0]?.id;render();toast('復元しました')}catch(err){toast('バックアップファイルを読み込めませんでした',1)}el.value=''}
  else if(el.dataset.draft){const r=S.reviews.find(x=>x.id===el.dataset.draft);if(r&&r.reply!==el.value)await put('reviews',{...r,reply:el.value})}
});
addEventListener('hashchange',route);

/* ---------- 起動 ---------- */
async function boot(){
  try{ui.cur=JSON.parse(localStorage.getItem(LSUI)||'{}').cur||null}catch(e){}
  if(window.claude?.use){
    claude.use('sample').then(s=>{sample=s;document.querySelectorAll('.note').forEach(n=>{if(n.textContent.startsWith('※ AIボタン'))n.remove()})},()=>{});
    claude.use('downloads').then(d=>{dl=d},()=>{});
    let t;const d=await Promise.race([claude.use('db').catch(()=>null),new Promise(r=>t=setTimeout(()=>r(null),12000))]);clearTimeout(t);
    if(d){try{for(const c of COLS){const s=await d.collection(c).get();S[c]=s.docs.map(x=>({id:x.id,...x.data()}))}db=d;mode='db'}catch(e){COLS.forEach(c=>S[c]=[])}}
  }
  if(mode!=='db'){mode='local';lsLoad()}
  if(!S.stores.find(x=>x.id===ui.cur))ui.cur=S.stores[0]?.id||null;
  route();
}
boot();
}
