
let data,approvals=[],mode='restriction',visibleRows=[];function setMode(m){mode=m;render()}function updateTabs(){for(let [id,m] of [['restrictionTab','restriction'],['historyTab','all'],['approvalTab','approvals']]){let el=document.getElementById(id);el.classList.toggle('active',mode===m);el.setAttribute('aria-pressed',String(mode===m))}document.getElementById('approvalSection').classList.toggle('hidden',mode!=='approvals');document.getElementById('summary').classList.toggle('hidden',mode==='approvals');document.getElementById('metrics').classList.toggle('hidden',mode==='approvals');document.getElementById('insights').classList.toggle('hidden',mode==='approvals');document.querySelector('.wrap').classList.toggle('hidden',mode==='approvals');document.getElementById('exportButton').classList.toggle('hidden',mode==='approvals')}const normalizeArea=x=>String(x??'').trim().replace(/\s+/g,' ').toLowerCase();const bad=x=>x==='Offline'||x==='Partially Online';const nextDay=d=>{let t=new Date(d+'T00:00:00Z');t.setUTCDate(t.getUTCDate()+1);return t.toISOString().slice(0,10)};const fmtDate=d=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(String(d)))return String(d??'');let [y,m,day]=d.split('-');return day+'/'+m+'/'+y};const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

function render(){if(!data)return;updateTabs();if(!data.dates.length){visibleRows=[];document.getElementById('metrics').innerHTML='';document.getElementById('insights').innerHTML='';document.getElementById('summary').textContent='No records yet. Upload a daily Excel report.';document.getElementById('grid').innerHTML='';document.getElementById('restrictionButtonLabel').textContent='Load Restriction';return;}let ds=data.dates,latest=ds.at(-1),q=document.getElementById('search').value.toLowerCase(),a=document.getElementById('area').value;let rs=Object.entries(data.outlets).map(([id,o])=>{let st=ds.map(d=>o.statuses[d]||'Not Available'),con=0;for(let v of [...st].reverse()){if(bad(v))con++;else break}return {id,o,st,con,off:st.filter(v=>v==='Offline').length,part:st.filter(v=>v==='Partially Online').length}}).filter(r=>(mode==='all'||(bad(r.st.at(-1))&&!isApproved(r.id,nextDay(latest))))&&(!a||normalizeArea(r.o.area)===normalizeArea(a))&&(r.id.toLowerCase().includes(q)||String(r.o.name).toLowerCase().includes(q))).sort((a,b)=>(b.off+b.part)-(a.off+a.part)||b.con-a.con);visibleRows=rs;let total=rs.length,offlineNow=rs.filter(r=>r.st.at(-1)==='Offline').length,partialNow=rs.filter(r=>r.st.at(-1)==='Partially Online').length,repeat=rs.filter(r=>r.off+r.part>=5).length;document.getElementById('metrics').innerHTML=[[mode==='all'?'Outlets in history':'Restricted outlets on '+fmtDate(nextDay(latest)),total,'#1d4ed8'],['Offline on '+fmtDate(latest),offlineNow,'#dc3545'],['Partially online on '+fmtDate(latest),partialNow,'#d97706'],['Affected 5+ days',repeat,'#7c3aed']].map(([label,value,color])=>'<div class="metric" style="--accent:'+color+'"><span>'+label+'</span><strong>'+value+'</strong></div>').join('');let leaders=rs.filter(r=>r.off+r.part>0).sort((a,b)=>(b.off+b.part)-(a.off+a.part)).slice(0,8);document.getElementById('insights').innerHTML='<div class="insights-head"><div><strong>Repeated Offline and Partially Online Issues</strong><small>Most affected outlets in the selected view, last 7 days</small></div><span>Offline / Partially Online</span></div><div class="bars">'+leaders.map(r=>'<div class="barrow"><span title="'+esc(r.o.name)+'">'+esc(r.o.name)+'</span><div class="bartrack"><div class="baroff" style="width:'+(r.off/7*100)+'%"></div><div class="barpartial" style="width:'+(r.part/7*100)+'%"></div></div><b>'+ (r.off+r.part)+'/7</b></div>').join('')+'</div>';let hdr=['RO ID','Retail Outlet','Sales Area',...ds.map(fmtDate),'Offline Days','Partial Days','Affected Days'];let html='<thead><tr>'+hdr.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>';for(let r of rs){let vals=[r.id,r.o.name,r.o.area,...r.st,r.off,r.part,r.off+r.part];html+='<tr>'+vals.map((v,i)=>'<td class="'+(i>=3&&i<3+ds.length?String(v).replaceAll(' ',''):'')+'">'+esc(v)+'</td>').join('')+'</tr>'}document.getElementById('grid').innerHTML=html+'</tbody>';document.getElementById('restrictionButtonLabel').textContent=fmtDate(nextDay(latest))+' Load Restriction';document.getElementById('summary').textContent=`${mode==='all'?'All outlets':'Restriction list'}: ${rs.length} | Period: ${fmtDate(ds[0])} to ${fmtDate(latest)} | Restriction date: ${fmtDate(nextDay(latest))}`}

function isApproved(ro,day){return approvals.some(x=>x.ro===ro&&day<=x.end)}
function renderApprovals(){if(!data.dates.length){document.getElementById('approvalsTable').textContent='Upload connectivity records first.';return;}let latest=nextDay(data.dates.at(-1));document.getElementById('approvalsTable').innerHTML='<p>Saved approvals: '+approvals.length+' | Active for restriction date ('+fmtDate(latest)+'): '+approvals.filter(x=>latest<=x.end).length+'</p><table><tr><th>RO ID</th><th>Valid through</th><th>Status for '+esc(fmtDate(latest))+'</th><th>Action</th></tr>'+approvals.map((x,i)=>'<tr><td>'+esc(x.ro)+'</td><td>'+esc(fmtDate(x.end))+'</td><td>'+(latest<=x.end?'Active':'Inactive')+'</td><td><button onclick="removeApproval('+i+')">Remove</button></td></tr>').join('')+'</table>'}
async function saveApproval(){let ro=document.getElementById('approvalRo').value.trim(),end=document.getElementById('approvalEnd').value;if(!ro||!end){alert('Enter RO ID and valid through date');return}if(!confirm('Save HQ approval for RO '+ro+' through '+end+' (inclusive)?'))return;await approvalRequest({action:'add',ro,end})}
async function removeApproval(i){let x=approvals[i];if(confirm('Remove approval for RO '+x.ro+'?'))await approvalRequest({action:'remove',ro:x.ro,start:x.start,end:x.end})}

let busy=false;
const msg=(id,s)=>document.getElementById(id).textContent=s;
function syncView(){
  const select=document.getElementById('area'),old=select.value;
  const areas=[...new Set(Object.values(data.outlets).map(o=>String(o.area??'').trim().replace(/\s+/g,' ')))].sort();
  select.replaceChildren(new Option('All sales areas',''),...areas.filter(Boolean).map(a=>new Option(a,a)));
  if(areas.includes(old))select.value=old;
  msg('storageStatus',Object.keys(data.outlets).length+' outlets • '+data.dates.length+'/7 report dates • '+approvals.length+' saved approvals • Saved locally');
  render();renderApprovals();
}
async function request(path,options){
  const r=await fetch(path,{cache:'no-store',...options});
  if(!r.ok){let e;try{e=(await r.json()).error}catch{}throw Error(e||'HTTP '+r.status);}
  return r;
}
async function load(){
  try{
    const state=await (await request('/dashboard.json')).json();
    data=state.data;approvals=state.approvals;syncView();
  }catch(e){msg('storageStatus','Cannot load dashboard: '+e.message+'. Start the Python editor server.');throw e;}
}
async function upload(){
  const f=document.getElementById('file').files[0],day=document.getElementById('date').value;
  if(busy)return;
  if(!f||!day){msg('message','Choose an Excel file and report date.');return;}
  if(!confirm('Replace report for '+fmtDate(day)+' with '+f.name+'?'))return;
  busy=true;msg('message','Processing…');
  try{
    const x=await (await request('/upload?date='+encodeURIComponent(day),{method:'POST',headers:{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'},body:f})).json();
    await load();msg('message',x.message+' Saved locally. Commit and push to publish.');
  }catch(e){msg('message','Error: '+e.message)}finally{busy=false}
}
async function approvalRequest(payload){
  if(busy)return;busy=true;
  try{
    const x=await (await request('/approval',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)})).json();
    await load();msg('approvalMessage',x.message+' Saved locally. Commit and push to publish.');
  }catch(e){msg('approvalMessage','Error: '+e.message)}finally{busy=false}
}
function downloadFile(blob,name){
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
async function exportReport(){
  if(!data?.dates.length){alert('Upload data first.');return}
  if(mode==='restriction'){
    try{
      const r=await request('/export-restriction',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ids:visibleRows.map(r=>r.id)})});
      downloadFile(await r.blob(),'Load_Restriction_'+fmtDate(nextDay(data.dates.at(-1))).replaceAll('/','-')+'.xlsx');
    }catch(e){alert(e.message)}
  }else{
    const rows=[...document.querySelectorAll('#grid tr')].map(tr=>[...tr.children].map(c=>{let v=c.textContent;if(/^[=+@\-\t\r]/.test(v))v="'"+v;return '"'+v.replaceAll('"','""')+'"'}).join(','));
    downloadFile(new Blob(['\uFEFF'+rows.join('\r\n')],{type:'text/csv;charset=utf-8'}),'Gulbarga_7_Day_History.csv');
  }
}
document.getElementById('date').value=new Date(Date.now()+19800000).toISOString().slice(0,10);
load().catch(()=>{});
