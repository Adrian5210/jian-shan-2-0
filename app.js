"use strict";
const $ = (s, el=document) => el.querySelector(s);
const AI_URL = "https://jian-shan-ai.xmhhmx2024.workers.dev";
const LS = { favs:"jianshan2_favs", history:"jianshan2_history", avoided:"jianshan2_avoided", corrections:"jianshan2_corrections" };
const load = (k,d)=>{ try{ return JSON.parse(localStorage.getItem(k)) ?? d; }catch{ return d; } };
const save = (k,v)=>localStorage.setItem(k, JSON.stringify(v));
const esc = s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const POEMS = window.JIANSHAN.POEMS, SCENES = window.JIANSHAN.SCENES, PHILOSOPHY = window.JIANSHAN.PHILOSOPHY;
const TAGS = window.JIANSHAN.POEM_TAGS.filter(t=>t!=="隨手抽");
const poemId = p => p.line1 + "|" + p.author;
const bgForTag = t => window.JIANSHAN.BG[window.JIANSHAN.TAG_BG[t] || "clouds"];

function show(view){
  for(const v of ["home","result","browse","saved"]) $("#view-"+v).classList.toggle("hidden", v!==view);
  window.scrollTo({top:0});
}
$("#nav-home").onclick=()=>show("home");
$("#nav-browse").onclick=()=>{ renderBrowse(); show("browse"); };
$("#nav-saved").onclick=()=>{ renderSaved(); show("saved"); };

/* ---------- 今日見山 ---------- */
function lunarParts(d){
  try{
    const parts = new Intl.DateTimeFormat("zh-Hant-u-ca-chinese",{month:"numeric",day:"numeric"}).formatToParts(d);
    const m = +parts.find(p=>p.type==="month").value, day = +parts.find(p=>p.type==="day").value;
    const label = new Intl.DateTimeFormat("zh-Hant-u-ca-chinese",{month:"long",day:"numeric"}).format(d);
    return {m, day, label};
  }catch{ return null; }
}
function sunLongitude(date){
  const rad=Math.PI/180, n=(date.getTime()/86400000)-10957.5; // days since J2000 approx
  const L=(280.460+0.9856474*n)%360, g=((357.528+0.9856003*n)%360)*rad;
  return ((L+1.915*Math.sin(g)+0.020*Math.sin(2*g))%360+360)%360;
}
const TERMS=["春分","清明","穀雨","立夏","小滿","芒種","夏至","小暑","大暑","立秋","處暑","白露","秋分","寒露","霜降","立冬","小雪","大雪","冬至","小寒","大寒","立春","雨水","驚蟄"];
function solarTermToday(d){
  const noon=new Date(d.getFullYear(),d.getMonth(),d.getDate(),12);
  const prev=new Date(noon.getTime()-86400000);
  const a=sunLongitude(prev), b=sunLongitude(noon);
  for(let i=0;i<24;i++){
    const target=i*15;
    const crossed = a<=b ? (a<target && target<=b) : (target>a || target<=b);
    if(crossed) return TERMS[i];
  }
  return null;
}
const FESTIVALS={"1-1":["春節","春"],"1-15":["元宵","月夜"],"5-5":["端午","山水"],"7-7":["七夕","相思"],"8-15":["中秋","月夜"],"9-9":["重陽","登高"],"12-8":["臘八","雪"]};
const TERM_TAGS={"立春":"春","雨水":"雨","驚蟄":"春","春分":"春","清明":"雨","穀雨":"雨","立夏":"山水","小滿":"山水","芒種":"草原","夏至":"湖水","小暑":"湖水","大暑":"湖水","立秋":"秋","處暑":"秋","白露":"雲霧","秋分":"月夜","寒露":"秋","霜降":"秋","立冬":"雪","小雪":"雪","大雪":"雪","冬至":"雪","小寒":"雪","大寒":"雪"};
function hashStr(s){let h=2166136261;for(const c of s){h^=c.codePointAt(0);h=Math.imul(h,16777619);}return h>>>0;}
function todayPoem(){
  const now=new Date(), key=now.getFullYear()+"-"+(now.getMonth()+1)+"-"+now.getDate();
  const lunar=lunarParts(now), term=solarTermToday(now);
  const fest=lunar?FESTIVALS[lunar.m+"-"+lunar.day]:null;
  const tag=fest?fest[1]:(term?TERM_TAGS[term]:null);
  let pool=tag?POEMS.filter(p=>p.tags.includes(tag)):POEMS;
  if(!pool.length) pool=POEMS;
  // 同日穩定；避開與昨天同一作者
  let idx=hashStr(key)%pool.length;
  const y=new Date(now.getTime()-86400000), ykey=y.getFullYear()+"-"+(y.getMonth()+1)+"-"+y.getDate();
  const yAuthor=POEMS[hashStr(ykey)%POEMS.length].author;
  let guard=0;
  while(pool[idx].author===yAuthor && pool.length>1 && guard++<pool.length) idx=(idx+1)%pool.length;
  return {poem:pool[idx], lunar, term, fest:fest?fest[0]:null, dateLabel:(now.getMonth()+1)+"月"+now.getDate()+"日"};
}
function poemHTML(p, i, why){
  return `<div class="poem">
    ${i!=null?`<div class="num">${String(i+1).padStart(2,"0")}</div>`:""}
    <div class="verse">${esc(p.line1)}<br>${esc(p.line2)}</div>
    <div class="src">${esc(p.author)}〈${esc(p.title)}〉 · ${esc(p.tags.join("／"))}</div>
    ${why?`<div class="why">為什麼是這首：${esc(why)}</div>`:""}
    <div class="row">
      <button data-act="trans">簡譯</button>
      <button data-act="fav">收藏</button>
      <button data-act="copy">複製附出處</button>
      <button data-act="bad">不貼切</button>
      <button data-act="fix">出處有誤？</button>
    </div>
    <p class="note hidden" data-trans>${esc(p.translation||"這一首暫時沒有簡譯，只給原句與出處。")}</p>
  </div>`;
}
function bindPoemActions(container, poems, onBad){
  container.querySelectorAll(".poem").forEach((el,i)=>{
    const p=poems[i]; if(!p) return;
    el.querySelectorAll("button").forEach(b=>b.onclick=async()=>{
      const act=b.dataset.act;
      if(act==="trans") el.querySelector("[data-trans]").classList.toggle("hidden");
      if(act==="fav"){ addFav({kind:"poem",lines:[p.line1,p.line2],credit:p.author+"〈"+p.title+"〉"}); b.textContent="已收藏"; }
      if(act==="copy"){ await copyText(p.line1+p.line2+"\n——"+p.author+"〈"+p.title+"〉"); b.textContent="已複製"; }
      if(act==="fix"){
        const note=prompt("哪裡有誤？（回報只存在這台裝置本機，不會即時改庫）");
        if(note){ const c=load(LS.corrections,[]); c.push({poem:poemId(p),note,at:new Date().toISOString()}); save(LS.corrections,c); b.textContent="已記下"; }
      }
      if(act==="bad"){
        const av=new Set(load(LS.avoided,[])); av.add(poemId(p)); save(LS.avoided,[...av]);
        if(onBad) onBad(i,p); else b.textContent="已避開";
      }
    });
  });
}
async function copyText(t){
  try{ await navigator.clipboard.writeText(t); }
  catch{ const ta=document.createElement("textarea"); ta.value=t; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove(); }
}
function renderToday(){
  const t=todayPoem(), p=t.poem;
  $("#today-card").innerHTML=`
    <h2 style="margin-top:0">今日見山</h2>
    <p class="note">${esc(t.dateLabel)}${t.lunar?" · 農曆"+esc(t.lunar.label):""}${t.term?" · "+esc(t.term):""}${t.fest?" · "+esc(t.fest):""}</p>
    <div class="today-verse">${esc(p.line1)}<br>${esc(p.line2)}</div>
    <p class="note">${esc(p.author)}〈${esc(p.title)}〉</p>
    <div class="row"><button id="today-trans">簡譯</button><button id="today-fav">收藏</button></div>
    <p class="note hidden" id="today-trans-text">${esc(p.translation||"這一首暫時沒有簡譯。")}</p>`;
  $("#today-trans").onclick=()=>$("#today-trans-text").classList.toggle("hidden");
  $("#today-fav").onclick=e=>{ addFav({kind:"poem",lines:[p.line1,p.line2],credit:p.author+"〈"+p.title+"〉"}); e.target.textContent="已收藏"; };
}

/* ---------- 匹配 ---------- */
const KEYWORDS=[
  [["雪","冰","霜","霧凇"],"雪"],[["雲","霧","煙"],"雲霧"],[["登","頂","山脊","爬","高"],"登高"],
  [["湖","水","江","河","海"],"湖水"],[["夕陽","日落","黃昏","晚霞"],"日落"],[["竹"],"竹林"],
  [["月","夜","星"],"月夜"],[["雨"],"雨"],[["想","念","家","歸","遠"],"相思"],
  [["草原","草甸","風吹草"],"草原"],[["春","花","桃花","新綠"],"春"],[["秋","紅葉","落葉"],"秋"],
  [["瀑布","山水","溪"],"山水"],[["一個人","獨","自己走"],"獨行"],[["放下","看開","自在","曠"],"曠達"]
];
function tagsFor(text){
  const found=[];
  for(const [words,tag] of KEYWORDS) if(words.some(w=>text.includes(w)) && !found.includes(tag)) found.push(tag);
  return found.length?found:["登高","雲霧","曠達"];
}
function pickPoems(text, exclude=new Set(), count=4){
  const tags=tagsFor(text), avoided=new Set(load(LS.avoided,[]));
  const scored=POEMS.map(p=>{
    let s=0; for(const t of p.tags) if(tags.includes(t)) s+=2;
    for(const ch of text) if(ch.trim() && (p.line1+p.line2).includes(ch)) s+=0.3;
    return {p,s:s+Math.random()*0.8};
  }).filter(x=>!exclude.has(poemId(x.p)) && !avoided.has(poemId(x.p)))
    .sort((a,b)=>b.s-a.s);
  const picked=[], usedTags=new Set();
  for(const x of scored){ if(picked.length>=count) break; picked.push(x.p); x.p.tags.forEach(t=>usedTags.add(t)); }
  return {poems:picked, tags};
}
function whyFor(p, text, tags){
  const shared=p.tags.filter(t=>tags.includes(t));
  const chars=[...new Set([...text].filter(c=>c.trim() && (p.line1+p.line2).includes(c)))].slice(0,3);
  if(shared.length && chars.length) return `你說的「${chars.join("、")}」，這首寫的是${shared.join("與")}，意象對得上。`;
  if(shared.length) return `同是${shared.join("與")}的意境，情緒落在同一處。`;
  if(chars.length) return `句中有「${chars.join("、")}」，與你說的景相呼應。`;
  return "意境相近，放在這裡陪你這一句。";
}
function philosophyFor(text){
  const map=[["累","堅定"],["難","堅定"],["怕","接受"],["放不下","放下"],["變","無常"],["小","渺小"],["一個人","獨行"],["急","接受"]];
  let name="堅定"; for(const [w,n] of map) if(text.includes(w)){name=n;break;}
  const theme=PHILOSOPHY.find(x=>x.name===name)||PHILOSOPHY[0];
  return {theme:theme.name, pair:theme.pairs[Math.floor(Math.random()*theme.pairs.length)]};
}
function fallbackLines(text){
  for(const scene of SCENES){
    if(text.includes(scene.name) || scene.name.split("").some(c=>text.includes(c))){
      const pairs=scene.tones["安靜"]||Object.values(scene.tones)[0];
      const pair=pairs[Math.floor(Math.random()*pairs.length)];
      return [pair.line1,pair.line2];
    }
  }
  const phil=philosophyFor(text); return [phil.pair.line1,phil.pair.line2];
}
async function aiLines(description){
  const ctl=new AbortController(); const timer=setTimeout(()=>ctl.abort(),20000);
  try{
    const r=await fetch(AI_URL,{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({description,tone:"安靜",kind:"scenery"}),signal:ctl.signal});
    if(!r.ok) throw new Error("http "+r.status);
    const data=await r.json();
    if(!Array.isArray(data.lines)||data.lines.length<2) throw new Error("bad lines");
    return data.lines.slice(0,2);
  }finally{ clearTimeout(timer); }
}

/* ---------- 結果 ---------- */
let current=null;
async function generate(description, photoDataUrl=null){
  description=description.trim();
  if(!description) return null;
  let lines, source;
  try{ lines=await aiLines(description); source="AI 現寫"; }
  catch{ lines=fallbackLines(description); source="連不上現寫服務，這兩句是從句庫抽的，沒有假裝現寫"; }
  const {poems,tags}=pickPoems(description);
  current={description,lines,source,poems,tags,philosophy:philosophyFor(description),photo:photoDataUrl,
           bg:photoDataUrl||bgForTag(tags[0])};
  const hist=load(LS.history,[]);
  hist.unshift({description,lines,at:new Date().toISOString()});
  save(LS.history,hist.slice(0,100));
  renderResult(); show("result");
  return current;
}
function renderResult(){
  const c=current; if(!c) return;
  const imagery=[...new Set(c.poems.flatMap(p=>p.tags))].slice(0,6);
  $("#view-result").innerHTML=`
    <section class="hero"><img src="${esc(c.bg)}" alt="">
      <div class="shade"></div>
      <div class="inner">
        <div class="lines">${esc(c.lines[0])}<br>${esc(c.lines[1])}</div>
        <div class="meta">${esc(c.source)} · 你說：「${esc(c.description)}」</div>
      </div>
    </section>
    <div class="row">
      <button id="r-again">換一批古詩</button>
      <button id="r-fav">收藏這兩句</button>
      <button id="r-copy">複製兩句</button>
      <button id="r-card-front">詩笺卡正面</button>
      <button id="r-card-back">詩笺卡背面</button>
      <button id="r-home">回首頁</button>
    </div>
    <p class="note">詩笺卡會下載 PNG；手機上下載沒反應時，長按生成的圖片保存。</p>
    <section class="card"><h2 style="margin-top:0">哲理 · ${esc(c.philosophy.theme)}</h2>
      <div class="today-verse">${esc(c.philosophy.pair.line1)}<br>${esc(c.philosophy.pair.line2)}</div>
      ${c.philosophy.pair.credit?`<p class="note">${esc(c.philosophy.pair.credit)}</p>`:""}
    </section>
    <section class="card"><h2 style="margin-top:0">古詩四則</h2>
      <p class="note">來自本地精選庫 ${POEMS.length} 組，出處逐首標明。GitHub 版未直連詩泉大庫，不拿未核對的句子湊數。</p>
      <div id="r-poems">${c.poems.map((p,i)=>poemHTML(p,i,whyFor(p,c.description,c.tags))).join("")}</div>
      <h3>意象漫遊</h3>
      <div class="chips">${imagery.map(t=>`<button class="chip" data-tag="${esc(t)}">${esc(t)}</button>`).join("")}</div>
      <div id="r-imagery"></div>
    </section>`;
  const bind=()=>bindPoemActions($("#r-poems"),c.poems,(i)=>{
    const exclude=new Set(c.poems.map(poemId));
    const {poems}=pickPoems(c.description,exclude,1);
    if(poems[0]){ c.poems[i]=poems[0]; renderResult(); }
  });
  bind();
  $("#r-home").onclick=()=>show("home");
  $("#r-again").onclick=()=>{
    const exclude=new Set(c.poems.map(poemId));
    c.poems=pickPoems(c.description,exclude,4).poems; renderResult();
  };
  $("#r-fav").onclick=e=>{ addFav({kind:"lines",lines:c.lines,credit:c.description}); e.target.textContent="已收藏"; };
  $("#r-copy").onclick=async e=>{ await copyText(c.lines.join("\n")); e.target.textContent="已複製"; };
  $("#r-card-front").onclick=()=>makeCard(false);
  $("#r-card-back").onclick=()=>makeCard(true);
  $("#view-result").querySelectorAll("[data-tag]").forEach(b=>b.onclick=()=>{
    const list=POEMS.filter(p=>p.tags.includes(b.dataset.tag)).slice(0,6);
    $("#r-imagery").innerHTML=`<h3>${esc(b.dataset.tag)}</h3>`+list.map(p=>poemHTML(p)).join("");
    bindPoemActions($("#r-imagery"),list);
  });
}
function wrapText(ctx,text,x,y,maxWidth,lineHeight){
  let line="",yy=y;
  for(const ch of text){
    if(ctx.measureText(line+ch).width>maxWidth && line){ ctx.fillText(line,x,yy); line=ch; yy+=lineHeight; }
    else line+=ch;
  }
  if(line) ctx.fillText(line,x,yy);
  return yy+lineHeight;
}
async function makeCard(back){
  const c=current; if(!c) return;
  const canvas=document.createElement("canvas"); canvas.width=1080; canvas.height=1350;
  const ctx=canvas.getContext("2d");
  if(!back){
    const img=new Image();
    await new Promise((res,rej)=>{ img.onload=res; img.onerror=rej; img.src=c.bg; }).catch(()=>{});
    ctx.fillStyle="#24352e"; ctx.fillRect(0,0,1080,1350);
    if(img.width){
      const scale=Math.max(1080/img.width,1350/img.height);
      ctx.drawImage(img,(1080-img.width*scale)/2,(1350-img.height*scale)/2,img.width*scale,img.height*scale);
    }
    const grad=ctx.createLinearGradient(0,700,0,1350);
    grad.addColorStop(0,"rgba(0,0,0,0)"); grad.addColorStop(1,"rgba(0,0,0,.68)");
    ctx.fillStyle=grad; ctx.fillRect(0,0,1080,1350);
    ctx.fillStyle="#fff"; ctx.font="64px 'Songti TC','Noto Serif TC',serif";
    let y=1030; y=wrapText(ctx,c.lines[0],80,y,920,92); wrapText(ctx,c.lines[1],80,y,920,92);
  }else{
    ctx.fillStyle="#f7f3ea"; ctx.fillRect(0,0,1080,1350);
    ctx.fillStyle="#26332c"; let y=150;
    for(const p of c.poems.slice(0,2)){
      ctx.font="52px 'Songti TC','Noto Serif TC',serif";
      y=wrapText(ctx,p.line1,90,y,900,76); y=wrapText(ctx,p.line2,90,y,900,76);
      ctx.font="36px 'Songti TC','Noto Serif TC',serif"; ctx.fillStyle="#5d6f68";
      y=wrapText(ctx,p.author+"〈"+p.title+"〉",90,y+6,900,54);
      if(p.translation) y=wrapText(ctx,p.translation,90,y,900,54);
      ctx.fillStyle="#26332c"; y+=70;
    }
  }
  ctx.fillStyle="#a63a2e"; ctx.fillRect(930,1180,92,92);
  ctx.fillStyle="#fff"; ctx.font="40px 'Songti TC',serif"; ctx.textAlign="center";
  ctx.fillText("見",976,1222); ctx.fillText("山",976,1264); ctx.textAlign="left";
  const a=document.createElement("a");
  a.download=back?"jianshan-card-back.png":"jianshan-card-front.png";
  a.href=canvas.toDataURL("image/png"); a.click();
}

/* ---------- 逛逛 ---------- */
function renderBrowse(){
  $("#view-browse").innerHTML=`
    <section class="card"><h2 style="margin-top:0">場景</h2>
      <div class="grid">${SCENES.map(s=>`<button data-scene="${esc(s.name)}">${esc(s.name)}</button>`).join("")}</div>
      <div id="browse-out"></div>
    </section>
    <section class="card"><h2 style="margin-top:0">哲理主題</h2>
      <div class="chips">${PHILOSOPHY.map(p=>`<button class="chip" data-phil="${esc(p.name)}">${esc(p.name)}</button>`).join("")}</div>
    </section>
    <section class="card"><h2 style="margin-top:0">古詩分類</h2>
      <div class="chips">${TAGS.map(t=>`<button class="chip" data-ptag="${esc(t)}">${esc(t)}</button>`).join("")}</div>
    </section>
    <section class="card"><h2 style="margin-top:0">飛花令</h2>
      <p class="note">選一個字，答一句含這個字的真實古詩詞。本地精選庫查不到的，不判你錯。</p>
      <div class="chips">${["山","雲","月","風","雪","花"].map(ch=>`<button class="chip" data-fly="${ch}">${ch}</button>`).join("")}</div>
      <div id="fly-area"></div>
    </section>`;
  const out=$("#browse-out");
  $("#view-browse").querySelectorAll("[data-scene]").forEach(b=>b.onclick=()=>{
    const scene=SCENES.find(s=>s.name===b.dataset.scene);
    let tone="安靜";
    const draw=()=>{
      const pairs=scene.tones[tone], pair=pairs[Math.floor(Math.random()*pairs.length)];
      out.innerHTML=`<div class="hero" style="min-height:240px;margin-top:14px">
        <img src="${esc(window.JIANSHAN.BG[window.JIANSHAN.SCENE_BG[scene.name]||"clouds"])}" alt=""><div class="shade"></div>
        <div class="inner"><div class="lines">${esc(pair.line1)}<br>${esc(pair.line2)}</div>
        <div class="meta">${esc(scene.name)} · ${esc(tone)}${pair.credit?" · "+esc(pair.credit):""}</div></div></div>
        <div class="row">${["霸氣","安靜","哲理"].map(t=>`<button data-tone="${t}">${t}</button>`).join("")}<button id="scene-again">換一句</button></div>`;
      out.querySelectorAll("[data-tone]").forEach(x=>x.onclick=()=>{tone=x.dataset.tone;draw();});
      $("#scene-again",out).onclick=draw;
    };
    draw();
  });
  $("#view-browse").querySelectorAll("[data-phil]").forEach(b=>b.onclick=()=>{
    const theme=PHILOSOPHY.find(p=>p.name===b.dataset.phil);
    out.innerHTML=theme.pairs.map(pair=>`<div class="poem"><div class="verse">${esc(pair.line1)}<br>${esc(pair.line2)}</div>${pair.credit?`<div class="src">${esc(pair.credit)}</div>`:""}</div>`).join("");
  });
  $("#view-browse").querySelectorAll("[data-ptag]").forEach(b=>b.onclick=()=>{
    const list=POEMS.filter(p=>p.tags.includes(b.dataset.ptag));
    out.innerHTML=`<h3>${esc(b.dataset.ptag)} · ${list.length} 組</h3>`+list.map(p=>poemHTML(p)).join("");
    bindPoemActions(out,list);
  });
  $("#view-browse").querySelectorAll("[data-fly]").forEach(b=>b.onclick=()=>{
    const ch=b.dataset.fly; let streak=0;
    const area=$("#fly-area");
    const draw=msg=>{
      area.innerHTML=`<p>令字「${ch}」${streak?` · 連對 ${streak}`:""}</p>
        <input type="text" id="fly-input" placeholder="答一句含「${ch}」的古詩詞">
        <div class="row"><button class="primary" id="fly-check">判答</button><button id="fly-hint">給我一句範例</button></div>
        <p class="note" id="fly-msg">${esc(msg||"")}</p>`;
      $("#fly-check",area).onclick=()=>{
        const ans=$("#fly-input",area).value.trim().replace(/[，。！？、；：「」『』\s]/g,"");
        if(!ans.includes(ch)){ draw("這一句裡沒有令字「"+ch+"」，再想一句。"); return; }
        const hit=POEMS.find(p=>(p.line1+p.line2).replace(/[，。！？、；：「」『』\s]/g,"").includes(ans) || ans.includes((p.line1).replace(/[，。！？、；：\s]/g,"")));
        if(hit){ streak++; draw(`對。${hit.author}〈${hit.title}〉：${hit.line1}${hit.line2}`); }
        else draw("本地精選庫查不到這一句，不判你錯——可能真是好句，只是庫裡沒有。換一句或看範例。");
      };
      $("#fly-hint",area).onclick=()=>{
        const pool=POEMS.filter(p=>(p.line1+p.line2).includes(ch));
        const p=pool[Math.floor(Math.random()*pool.length)];
        draw(p?`範例：${p.line1}${p.line2}——${p.author}〈${p.title}〉`:"庫裡暫時沒有含這個字的範例。");
      };
    };
    draw();
  });
}

/* ---------- 收藏與歷史 ---------- */
function addFav(item){
  const favs=load(LS.favs,[]);
  if(!favs.some(f=>JSON.stringify(f.lines)===JSON.stringify(item.lines))){
    favs.unshift({...item,at:new Date().toISOString()}); save(LS.favs,favs);
  }
}
function renderSaved(){
  const favs=load(LS.favs,[]), hist=load(LS.history,[]), corr=load(LS.corrections,[]);
  $("#view-saved").innerHTML=`
    <section class="card"><h2 style="margin-top:0">收藏</h2>
      <p class="note">只存在這台裝置的瀏覽器本機，換裝置不會同步。</p>
      ${favs.length?favs.map((f,i)=>`<div class="poem"><div class="verse">${esc(f.lines[0])}<br>${esc(f.lines[1]||"")}</div>
        <div class="src">${esc(f.credit||"")}</div>
        <div class="row"><button data-fcopy="${i}">複製</button><button data-fdel="${i}">刪除</button></div></div>`).join(""):"<p class='note'>還沒有收藏。</p>"}
    </section>
    <section class="card"><h2 style="margin-top:0">走過的路</h2>
      <p class="note">你輸入過的感受與寫出的兩句，只存本機；照片本身不進歷史。</p>
      ${hist.length?hist.map((h,i)=>`<div class="poem"><div class="src">${esc(new Date(h.at).toLocaleString("zh-Hant"))} · 「${esc(h.description)}」</div>
        <div class="verse">${esc(h.lines[0])}<br>${esc(h.lines[1]||"")}</div>
        <div class="row"><button data-hdel="${i}">刪除</button></div></div>`).join(""):"<p class='note'>還沒有紀錄。</p>"}
      ${hist.length?'<div class="row"><button id="hist-clear">清空歷史</button></div>':""}
      ${corr.length?`<p class="note">已記下 ${corr.length} 條出處糾錯回報（存本機）。</p>`:""}
    </section>`;
  $("#view-saved").querySelectorAll("[data-fcopy]").forEach(b=>b.onclick=async()=>{const f=favs[+b.dataset.fcopy];await copyText(f.lines.join("\n")+(f.credit?"\n——"+f.credit:""));b.textContent="已複製";});
  $("#view-saved").querySelectorAll("[data-fdel]").forEach(b=>b.onclick=()=>{favs.splice(+b.dataset.fdel,1);save(LS.favs,favs);renderSaved();});
  $("#view-saved").querySelectorAll("[data-hdel]").forEach(b=>b.onclick=()=>{hist.splice(+b.dataset.hdel,1);save(LS.history,hist);renderSaved();});
  const clear=$("#hist-clear"); if(clear) clear.onclick=()=>{save(LS.history,[]);renderSaved();};
}

/* ---------- 首頁入口 ---------- */
const EXAMPLES=["一個人走山脊，風很大","雪山頂上，雲被風吹開了","廬山雪後，亭子在霧裡","登頂了，腿在抖，心很靜","湖面很靜，山影倒在水裡","忽然有點想家"];
$("#examples").innerHTML=EXAMPLES.map(e=>`<button class="chip">${esc(e)}</button>`).join("");
$("#examples").querySelectorAll("button").forEach(b=>b.onclick=async()=>{
  $("#input").value=b.textContent; await runWrite();
});
async function runWrite(){
  const btn=$("#write-btn"), note=$("#write-note");
  const desc=$("#input").value.trim();
  if(!desc){ note.textContent="先說一句，眼前的景或此刻的感受都行。"; return; }
  btn.disabled=true; note.textContent="正在寫，稍等片刻……";
  await generate(desc);
  btn.disabled=false; note.textContent="";
}
$("#write-btn").onclick=runWrite;

let photoDataUrl=null;
$("#photo-input").onchange=e=>{
  const file=e.target.files[0]; if(!file) return;
  const reader=new FileReader();
  reader.onload=()=>{ photoDataUrl=reader.result; $("#photo-img").src=photoDataUrl; $("#photo-preview").classList.remove("hidden"); };
  reader.readAsDataURL(file);
};
$("#photo-btn").onclick=async()=>{
  const note=$("#photo-note"), desc=$("#photo-desc").value.trim();
  if(!photoDataUrl){ note.textContent="先選一張照片。"; return; }
  if(!desc){ note.textContent="這一版看不懂照片，請補一句當時看見的。"; return; }
  note.textContent="正在寫，稍等片刻……";
  await generate(desc,photoDataUrl);
  note.textContent="";
};

renderToday();
