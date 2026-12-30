// The model is loaded only as the Inspector approaches the viewport.
(() => {
  'use strict';
  const byId = id => document.getElementById('it-' + id);
  const num = id => Number(byId(id).value);
  const fmt = x => x.toFixed(3);
  const sign = x => (x > 0 ? '+' : '') + fmt(x);
  const pct = x => x > 0 && x < 0.0001 ? '<0.01%' : (100*x).toFixed(2)+'%';
  const best = a => a.indexOf(Math.max(...a));
  const headName = i => (Math.floor(i/4)+1) + '.' + (i%4);
  const element = (tag, label) => {
    const el = document.createElement(tag);
    if (label !== undefined) el.textContent = label;
    return el;
  };
  const svg = (tag, attrs, label) => {
    const el = document.createElementNS('http://www.w3.org/2000/svg',tag);
    for (const [key,value] of Object.entries(attrs)) el.setAttribute(key,value);
    if (label !== undefined) el.textContent = label;
    return el;
  };
  function options(id, labels, index) {
    byId(id).replaceChildren(...labels.map((s,i)=>new Option(s,String(i))));
    byId(id).selectedIndex = index;
  }
  function heatMap(map, row) {
    const view = byId('map'), nodes = [];
    for (const i of [0, 4, 7, 11, 15, 19, 22]) {
      const xy = 30 + 13*i;
      nodes.push(svg('text',{x:xy, y:15},i), svg('text',{x:11,y:xy+4},i));
    }
    map.forEach((weights,t)=>{
      for (let j=0; j<=t; j++) {
        nodes.push(svg('rect',{x:24+13*j,y:24+13*t,width:12,height:12,
          rx:1,'fill-opacity':.07 + .93*Math.sqrt(weights[j])}));
      }
    });
    nodes.push(svg('rect',{x:22.5,y:23+13*row,width:301,height:14,
      class:'it-outline',rx:2}));
    view.replaceChildren(...nodes);
  }

  function inspector({models, prompts, vocab}) {
    const {decode, forward}=window.tinyEngine;
    const weights = {base:decode(models.base), guided:decode(models.guided)};
    const stories = prompts.filter((_,i)=>!(i%2));
    const switches = [];
    options('story', stories.map((s,i)=> (i+1)+'. '+vocab[s[1]]+' → '+vocab[s[7]]+', '+vocab[s[9]]+' → '+vocab[s[15]]),0);
    options('head',Array.from({length:8}, (_,i)=>'Head '+headName(i)),3);
    for(let i=0;i<8;i++){
      const label=element('label'), input=element('input');
      input.type='checkbox';
      input.setAttribute('aria-label','Turn off head '+headName(i));
      label.append(input,headName(i));
      byId('switches').append(label);
      switches.push(input);
    }
    function update(changed){
      if (changed==='action' && byId('action').value!=='mute') switches.forEach(box=>{box.checked=false;});
      if (changed==='checkbox') byId('action').value='mute';
      const story=num('story'), who=num('who') || 0;
      const index=2*story+who, x=prompts[index], twin=prompts[index^1];
      const {value:mode}=byId('model'), {value:action}=byId('action');
      const selected=num('head'), layer=Math.floor(selected/4), h=selected%4;
      const t=byId('row').selectedIndex<0?22:num('row');
      const words=x.map(i=>vocab[i]);
      if (['initial','story','who','reset'].includes(changed)) {
        options('who',[words[1],words[9]],who);
        options('row', words.map((token,i)=>i+' · '+token),t);
      }
      const prompt=words.slice(1,19).join(' ')+' ';
      byId('prompt').replaceChildren(prompt,element('mark',words[19]),' '+words.slice(20).join(' '));
      const mask=switches.reduce((n,box,i)=>box.checked?n|(1<<i):n,0);
      const original=forward(weights[mode],x);
      const edits=switches.flatMap((box,i)=>box.checked?[headName(i)]:[]);
      let description=mask?'Off at all positions · '+edits.join(', '):'All heads active · No edits';
      let patch=null;
      if (action!=='mute'){
        const donor=forward(weights[mode],twin);
        const name=vocab[twin[19]];
        if(action==='head'){
          patch={head:selected,row:22,donor};
          description='Swapped head '+headName(selected)+' at 22 (?) from the question about '+name+'.';
        }else{
          const stage={input:0,middle:1,final:2}[action];
          patch={state:stage,row:t,donor};
          description='Swapped stage '+stage+', row '+t+' ('+words[t]+') from the question about '+name+'.';
        }
      }
      const result=mask||patch?forward(weights[mode],x,mask,patch):original;
      const a=original.probs,b=result.probs;
      const correct=x[who?15:7],other=x[who?7:15];
      const margin=s=>s.logits[correct]-s.logits[other];
      byId('mode').textContent=description;
      byId('before').textContent=vocab[best(a)]+' · '+pct(Math.max(...a));
      byId('after').textContent=vocab[best(b)]+' · '+pct(Math.max(...b));
      byId('margins').textContent='Margin ('+vocab[correct]+' − '+vocab[other]+')   '+sign(margin(original))+' → '+sign(margin(result));
      byId('map-title').textContent='Head '+headName(selected)+' · '+(switches[selected].checked?'muted output':'attention');
      const map=result.maps[layer][h];
      heatMap(map,t);
      const bars=byId('bars');
      bars.replaceChildren();
      for (let i=6;i<=10;i++){
        const remainder=p=>Math.max(0,1-p[6]-p[7]-p[8]-p[9]);
        const before=i===10?remainder(a):a[i],after=i===10?remainder(b):b[i];
        const chart=svg('svg',{viewBox:'0 0 100 14',preserveAspectRatio:'none','aria-hidden':true});
        chart.append(svg('rect',{width:100,height:14,class:'it-bed'}),
          svg('rect',{width:before*100,height:3,class:'it-old'}),
          svg('rect',{width:after*100,height:8,y:6}));
        const line=element('div');
        line.append(element('span',i===10?'other':vocab[i]),chart,element('span',pct(after)));
        bars.append(line);
      }
      byId('key').textContent='Correct location · '+vocab[correct]+'. Other combines the remaining 15 tokens.';
      byId('source').textContent='What row '+t+' ('+words[t]+') reads';
      byId('weights').replaceChildren(...words.map((token,j)=>{
        const el=element('div');
        el.append(element('span',j+' · '+token),element('strong',j>t?'masked':pct(map[t][j])));
        if (j===best(map[t])) el.className='it-max';
        return el;
      }));
      byId('full').replaceChildren(...vocab.map((token,i)=>{
        const tr=element('tr');
        for (const val of [token,original.logits[i].toFixed(5),result.logits[i].toFixed(5),pct(a[i]),pct(b[i])]) tr.append(element('td',val));
        return tr;
      }));
    }
    byId('ui').addEventListener('change',e=>update(e.target.type==='checkbox'?'checkbox':e.target.id.slice(3)));
    byId('map').addEventListener('click',e=>{
      const rect=byId('map').getBoundingClientRect();
      const row=Math.floor(((e.clientY-rect.top)*330/rect.height-23)/13);
      if(row>=0&&row<23){
        byId('row').value=row;
        update('row');
      }
    });
    byId('reset').onclick=()=>{
      for(const [key,val] of Object.entries({story:0,who:0,head:3,row:22,action:'mute',model:'guided'})) byId(key).value=val;
      switches.forEach(box=>{box.checked=false;});
      update('reset');
    };
    update('initial');
    byId('ui').hidden=false;
    byId('reset').hidden=false;
    byId('loading').hidden=true;
  }
  const src=new URL('weights.js',document.currentScript.src);
  function load() {
    const tag=element('script');
    tag.src=src;
    byId('loading').textContent='Loading the two trained models…';
    tag.onload=()=>inspector(window.tinyTransformer);
    tag.onerror=()=>{
      const btn=element('button','Try again');
      btn.onclick=load;
      byId('loading').replaceChildren('The weights could not be loaded. ',btn);
    };
    document.head.append(tag);
  }
  if ('IntersectionObserver' in window) {
    const watch=new IntersectionObserver(entries=>{
      if (entries.some(entry=>entry.isIntersecting)){watch.disconnect();load();}
    },{rootMargin:'1100px'});
    watch.observe(byId('lab'));
  } else load();

  // Each checkpoint includes the opening pair's two vectors and held-out averages.
  const history=JSON.parse(byId('history').textContent);
  function showHistory(){
    const step=num('step'),stage=num('stage'),series=history[byId('run').value];
    const record=series[step/100][stage];
    const [distance,cos,owner,place,left,right]=record;
    byId('step-label').value=String(step);
    byId('stats').textContent='Mean distance '+fmt(distance)+' · Mean cosine '+cos.toFixed(5)
       +' · Owner '+owner+'/48 · Location '+place+'/48';
    const tiles=byId('tiles'), rowNames=stage===0?['maya','leo']:['Maya','Leo'];
    const limit=Math.max(...series.flatMap(r=>[...r[stage][4], ...r[stage][5]].map(Math.abs)));
    const elements=[];
    for (let i=0;i<2;i++) {
      elements.push(svg('text',{x:2,y:24+32*i},rowNames[i]));
      const state=i===0?left:right;
      state.forEach((x,j)=>{
        elements.push(svg('rect',{x:44+8*j, y:7+i*32,width:7.4,height:24,
          class:x<0?'it-neg':'it-pos','fill-opacity':Math.sqrt(Math.abs(x)/limit)}));
      });
    }
    for(const i of [0,11,23,35,47])elements.push(svg('text',{x:48+8*i,y:82,'text-anchor':'middle'},i));
    tiles.replaceChildren(...elements);
    byId('tiles-note').textContent=(stage===0?'Token table rows 2 and 3.':'Question mark at stage '+(stage-1)+' on the opening pair.')+
        ' Blue is positive, orange is negative. The colour scale is fixed across steps for this view.';
    const idx=num('coord');
    byId('coord-label').value=idx;
    byId('coord-text').textContent='Maya '+left[idx].toFixed(5)+' · Leo '+right[idx].toFixed(5)+' · Difference '+(left[idx]-right[idx]).toFixed(5);
    byId('stats').hidden=stage===0;
    byId('tokens-summary').hidden=stage!==0;
    byId('tokens-summary').textContent='Maya and Leo · Distance '+fmt(distance)+' · Cosine '+cos.toFixed(5);
    const plot=byId('plot'), nodes=[];
    for(const n of [0,12,24,36,48]){
      const y=115-2*n;
      nodes.push(svg('line',{x1:28,x2:307,y1:y,y2:y,class:'it-grid'}),svg('text',{x:18,y:y+4,'text-anchor':'end'},n));
    }
    [0,300,600,900].forEach(n=>nodes.push(svg('text',{x:30+n*.3,y:134,'text-anchor':'middle'},n)));
    nodes.push(svg('line',{x1:30+.3*step,x2:30+.3*step,y1:9,y2:117,class:'it-guide'}));
    for(const [block,metric,cl] of [[2,2,'it-owner'],[3,3,'it-location']]){
      const points=series.map((r,i)=>[30+30*i,115-2*r[block][metric]]);
      nodes.push(svg('polyline',{points:points.map(p=>p.join(',')).join(' '),class:cl}));
      const [cx,cy]=points[step/100];
      nodes.push(svg('circle',{cx,cy,r:4,class:cl}));
    }
    plot.replaceChildren(...nodes);
    const pair=series[step/100];
    byId('plot-label').textContent='Step '+step+' · Block 1 identifies '+pair[2][2]+'/48 names. Block 2 predicts '+pair[3][3]+'/48 locations.';
  }
  byId('timeline').addEventListener('input',showHistory);
  showHistory();
  byId('timeline').hidden=false;
})();
