
let data,approvals=[],mode='restriction',visibleRows=[];function setMode(m){mode=m;render()}function updateTabs(){for(let [id,m] of [['restrictionTab','restriction'],['historyTab','all']]){let el=document.getElementById(id);el.classList.toggle('active',mode===m);el.setAttribute('aria-pressed',String(mode===m))}document.getElementById('summary').classList.toggle('hidden',mode==='approvals');document.getElementById('metrics').classList.toggle('hidden',mode==='approvals');document.getElementById('insights').classList.toggle('hidden',mode==='approvals');document.querySelector('.wrap').classList.toggle('hidden',mode==='approvals');}const normalizeArea=x=>String(x??'').trim().replace(/\s+/g,' ').toLowerCase();const bad=x=>x==='Offline'||x==='Partially Online';const nextDay=d=>{let t=new Date(d+'T00:00:00Z');t.setUTCDate(t.getUTCDate()+1);return t.toISOString().slice(0,10)};const fmtDate=d=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(String(d)))return String(d??'');let [y,m,day]=d.split('-');return day+'/'+m+'/'+y};const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

function render(){if(!data)return;updateTabs();if(!data.dates.length){visibleRows=[];document.getElementById('metrics').innerHTML='';document.getElementById('insights').innerHTML='';document.getElementById('summary').textContent='No records yet. Import existing JSON or upload a daily Excel report.';document.getElementById('grid').innerHTML='';document.getElementById('restrictionButtonLabel').textContent='Load Restriction';return;}let ds=data.dates,latest=ds.at(-1),q=document.getElementById('search').value.toLowerCase(),a=document.getElementById('area').value;let rs=Object.entries(data.outlets).map(([id,o])=>{let st=ds.map(d=>o.statuses[d]||'Not Available'),con=0;for(let v of [...st].reverse()){if(bad(v))con++;else break}return {id,o,st,con,off:st.filter(v=>v==='Offline').length,part:st.filter(v=>v==='Partially Online').length}}).filter(r=>(mode==='all'||(bad(r.st.at(-1))&&!isApproved(r.id,nextDay(latest))))&&(!a||normalizeArea(r.o.area)===normalizeArea(a))&&(r.id.toLowerCase().includes(q)||String(r.o.name).toLowerCase().includes(q))).sort((a,b)=>(b.off+b.part)-(a.off+a.part)||b.con-a.con);visibleRows=rs;let total=rs.length,offlineNow=rs.filter(r=>r.st.at(-1)==='Offline').length,partialNow=rs.filter(r=>r.st.at(-1)==='Partially Online').length,repeat=rs.filter(r=>r.off+r.part>=5).length;document.getElementById('metrics').innerHTML=[[mode==='all'?'Outlets in history':'Restricted outlets on '+fmtDate(nextDay(latest)),total,'#1d4ed8'],['Offline on '+fmtDate(latest),offlineNow,'#dc3545'],['Partially online on '+fmtDate(latest),partialNow,'#d97706'],['Affected 5+ days',repeat,'#7c3aed']].map(([label,value,color])=>'<div class="metric" style="--accent:'+color+'"><span>'+label+'</span><strong>'+value+'</strong></div>').join('');let leaders=rs.filter(r=>r.off+r.part>0).sort((a,b)=>(b.off+b.part)-(a.off+a.part)).slice(0,8);document.getElementById('insights').innerHTML='<div class="insights-head"><div><strong>Repeated Offline and Partially Online Issues</strong><small>Most affected outlets in the selected view, last 7 days</small></div><span>Offline / Partially Online</span></div><div class="bars">'+leaders.map(r=>'<div class="barrow"><span title="'+esc(r.o.name)+'">'+esc(r.o.name)+'</span><div class="bartrack"><div class="baroff" style="width:'+(r.off/7*100)+'%"></div><div class="barpartial" style="width:'+(r.part/7*100)+'%"></div></div><b>'+ (r.off+r.part)+'/7</b></div>').join('')+'</div>';let hdr=['RO ID','Retail Outlet','Sales Area',...ds.map(fmtDate),'Offline Days','Partial Days','Affected Days'];let html='<thead><tr>'+hdr.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>';for(let r of rs){let vals=[r.id,r.o.name,r.o.area,...r.st,r.off,r.part,r.off+r.part];html+='<tr>'+vals.map((v,i)=>'<td class="'+(i>=3&&i<3+ds.length?String(v).replaceAll(' ',''):'')+'">'+esc(v)+'</td>').join('')+'</tr>'}document.getElementById('grid').innerHTML=html+'</tbody>';document.getElementById('restrictionButtonLabel').textContent=fmtDate(nextDay(latest))+' Load Restriction';document.getElementById('summary').textContent=`${mode==='all'?'All outlets':'Restriction list'}: ${rs.length} | Period: ${fmtDate(ds[0])} to ${fmtDate(latest)} | Restriction date: ${fmtDate(nextDay(latest))}`}

function isApproved(ro,day){return approvals.some(x=>x.ro===ro&&day<=x.end)}
const statuses=new Set(['Fully Online','Partially Online','Offline']);
const validDay=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&!isNaN(Date.parse(d+'T00:00:00Z'))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const msg=(id,s)=>document.getElementById(id).textContent=s;
function syncView(){
  let select=document.getElementById('area'),old=select.value;
  let areas=[...new Set(Object.values(data.outlets).map(o=>String(o.area??'').trim().replace(/\s+/g,' ')))].sort();
  select.replaceChildren(new Option('All sales areas',''),...areas.filter(Boolean).map(a=>new Option(a,a)));
  if(areas.includes(old))select.value=old;

  render();
}

function validateData(d){
  if(!d||!Array.isArray(d.dates)||d.dates.length>7||!d.outlets||typeof d.outlets!=='object'||Array.isArray(d.outlets))throw Error('Invalid data JSON');
  if(d.dates.some(x=>!validDay(x))||new Set(d.dates).size!==d.dates.length)throw Error('Invalid report dates');
  const dates=[...d.dates].sort(),outlets=Object.create(null);
  for(const [id,o] of Object.entries(d.outlets)){
    if(!id.trim()||!o||!o.statuses||typeof o.statuses!=='object'||Array.isArray(o.statuses))throw Error('Invalid outlet record');
    const st=Object.entries(o.statuses);
    if(st.some(([day,s])=>!dates.includes(day)||!statuses.has(s)))throw Error('Invalid outlet status');
    if(st.length)outlets[id]={name:String(o.name??''),area:String(o.area??''),statuses:Object.fromEntries(st)};
  }
  return {dates,outlets};
}
function validateApprovals(a){
  if(!Array.isArray(a))throw Error('Invalid approval JSON');
  return a.map(x=>{
    const ro=String(x?.ro??'').trim(),start=x?.start||'0001-01-01',end=x?.end;
    if(!ro||!validDay(start)||!validDay(end)||start>end)throw Error('Invalid saved approval');
    return {ro,start,end};
  });
}

let loading=false;
async function refreshPublished(){
  if(loading)return;loading=true;
  try{
    const get=async file=>{
      const r=await fetch('./'+file+'?v='+Date.now(),{cache:'no-store'});
      if(!r.ok)throw Error(file+' returned HTTP '+r.status);
      return r.json()
    };
    const {data:d,approvals:a}=await get('dashboard.json');
    const nextData=validateData(d),nextApprovals=validateApprovals(a);data=nextData;approvals=nextApprovals;syncView();
    msg('storageStatus','Read-only • Checked '+new Date().toLocaleTimeString()+' • '+Object.keys(data.outlets).length+' outlets');
  }catch(e){msg('storageStatus','Unable to refresh: '+e.message+(data?' — displaying last successful load.':''))}
  finally{loading=false}
}
refreshPublished();setInterval(refreshPublished,60000);
