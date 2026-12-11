"""Build the RIC DME&T Office app.
    python3 source/build.py            -> source/dist/ (live page and prototype)
    python3 source/build.py --deploy   -> also copies the live page and everything in source/hosting/ to the site root
The prototype uses source/private/ (real names, kept only on the Director's computer, never on GitHub)
when it is there, and the made-up demo data in source/sample/ otherwise."""
import os,sys,shutil
B=os.path.dirname(os.path.abspath(__file__))+'/'
OUT=B+'dist/'
os.makedirs(OUT,exist_ok=True)
PRIV=os.path.exists(B+'private/data.json')
DATA=B+('private/data.json' if PRIV else 'sample/demo-data.json')
RESULTS=B+('private/sample_results.json' if PRIV else 'sample/demo-results.json')
import re,base64
import json as _j
s=open(B+'app/src.html').read()
def rep(a,b,cnt=1):
    global s
    assert s.count(a)==cnt,(a[:70],s.count(a)); s=s.replace(a,b)
s=re.sub(r'const ROT_SPECS=.*?\n',"",s,count=1)
s=re.sub(r'const DUR=.*?\n',"",s,count=1)
s=re.sub(r'const SPEC_ORDER=.*?\n',lambda m:open(B+'build/specs.js').read(),s,count=1)
rep('const KEY="ric-dme-proto-v1";','const KEY="ric-dme-proto-v7";')
rep('leave_recent:7,cert_warn:90};','leave_recent:7,cert_warn:90,proposal_weeks:8};')
s,n=re.subn(r' d\.rules=\{[^\n]*\};\n',lambda m:''' d.specs=JSON.parse(JSON.stringify(DEF_SPECS));
 d.units=["Unit 1","Unit 2","Unit 3","Unit 4"];
 d.staff=[{name:"Dr. Daniyal Ahmad Kamal",email:"daniyal9394@gmail.com",role:"Admin",desig:"Director of Medical Education",seeAll:true,sections:[],me:true},{name:"Executive Director",desig:"Executive Director",email:"",role:"Viewer",seeAll:true,conduct:false,sections:["tasks","pgts","leaves","verify","faculty","supervisors","credentials","workshops","exams","orientation","audit"]},{name:"Training Officer",desig:"Training Officer",email:"",role:"Editor",seeAll:true,conduct:true,sections:["tasks","pgts","leaves","verify","faculty","supervisors","credentials","workshops","exams","orientation","audit"]},{name:"Data Entry Operator",desig:"Data Entry Operator",email:"",role:"Editor",seeAll:false,sections:["tasks","pgts","leaves","verify","faculty","supervisors","credentials"]},{name:"Library Assistant",desig:"Library Assistant",email:"",role:"Editor",seeAll:false,sections:["tasks","workshops"]}];
 d.workshops=seedWorkshops();
 d.tasks=seedTasks();
 d.exams=seedExams();
 d.orients=seedOrients();
 d.conduct=[];
''',s,count=1); assert n==1
rep('const rotational=!!ROT_SPECS[p.spec],rule=DB.rules[p.spec]||[2,3,.5,1.5,3];','const sp=specOf(p.spec),rotational=!!sp?.rotational&&!p.noRot,rule=sp?.rule||[2,3,.5,1.5,3];')
# the return to RIC follows the specialty's rule (years outside RIC), from the rotation start; a date set for the PGT wins (Dec 2026)
# post-IMM rotations on the PGT's timeline (p73.js)
rep(' DB.sups.filter(s=>s.pid===p.id).forEach(s=>ev.push({d:s.from,k:"sup",',' (DB.trots||[]).filter(r=>r.pid===p.id).forEach(r=>ev.push({d:r.start,k:"rot",e:`Post-IMM rotation: ${trWhere(r)} until ${fd(r.end)}`,n:r.notes||"",by:r.by||""}));\n DB.sups.filter(s=>s.pid===p.id).forEach(s=>ev.push({d:s.from,k:"sup",')
rep('const ret=rotational&&p.start?(rot?.ret||iso(addM(p.start,24))):null;','const ret=rotational&&p.start?(rot?.ret||iso(addM(rotStart,Math.round((p.program==="FCPS"?(rule[0]??2):(rule[3]??1.5))*12)))):null;')
rep('const bySpec=SPEC_ORDER.filter(','const bySpec=DB.specs.map(s=>s.name).filter(')
rep('${SPEC_ORDER.slice(0,9).map(s=>`<option ${UI.spec===s','${specNames(1).map(s=>`<option ${UI.spec===s')
rep('.sort((a,b)=>SPEC_ORDER.indexOf(a[0].spec)-SPEC_ORDER.indexOf(b[0].spec)','.sort((a,b)=>specIdx(a[0].spec)-specIdx(b[0].spec)')
rep('${SPEC_ORDER.map(s=>`<option ${UI.fspec===s','${specNames().map(s=>`<option ${UI.fspec===s')
rep('opt(SPEC_ORDER.slice(0,9),p.spec)','opt(specNames(1),p.spec)')
rep('opt(SPEC_ORDER,f.spec)','opt(specNames(),f.spec)')
rep('opt([["","None"],"Unit 1","Unit 2","Unit 3","Unit 4"],f.unit)','opt([["","None"],...DB.units],f.unit)')
rep('opt(DB.sites.map(s=>[s.short,s.name]),r?.site||"HFH")','opt(DB.sites.filter(s=>s.active||s.short===r?.site).map(s=>[s.short,s.name]),r?.site||"HFH")')
rep('const NAV=[["overview","Overview"],["pgts","PGTs"],["verify","Verification"],["faculty","Faculty"],["settings","Settings"],["audit","Audit log"]];',
    'const NAV=[["overview","Overview"],["tasks","Tasks"],["pgts","PGTs"],["leaves","Leave"],["verify","Verification"],["faculty","Faculty"],["supervisors","Supervisors"],["credentials","Faculty updates"],["workshops","Workshops"],["exams","Exams"],["orientation","Orientation"],["settings","Settings"],["audit","Audit log"]];')
rep('const m=h.match(/^(pgt|fac)-(\\w+)$/)','const m=h.match(/^(pgt|fac|ws|fb|task|fbedit|pfedit|pfill|prop|exam|orient|reg|rgedit)-(\\w+)$/)')
rep('const cur=route.v==="pgt"?"pgts":route.v==="fac"?"faculty":route.v;','const cur=route.v==="pgt"?"pgts":route.v==="fac"?"faculty":["ws","fb","fbedit","pfedit","pfill","prop","reg","rgedit","attend"].includes(route.v)?"workshops":route.v==="task"?"tasks":route.v==="exam"?"exams":route.v==="orient"?"orientation":route.v;')
rep('settings:vSettings,audit:vAudit}','settings:vSettings,audit:vAudit,leaves:vLeaves,credentials:vCreds,workshops:vWorkshops,ws:vWs,tasks:vTasks,task:vTask,fb:vFb,fbedit:vFbEdit,pfedit:vPfEdit,pfill:vPfill,prop:vProp,exams:vExams,exam:vExam,orientation:vOrients,orient:vOrient,supervisors:vSupervisors,reg:vReg,rgedit:vRgEdit}')
s,n=re.subn(r'function vSettings\(\)\{.*?\n(?=function vAudit\(\))','',s,flags=re.S); assert n==1
s,n=re.subn(r' if\(d\.lt!=null\)\{[^\n]*\n','',s); assert n==1
s,n=re.subn(r' if\(a==="addlt"\)\{[^\n]*\n','',s); assert n==1
rep(' if(t.dataset.rule&&t.value!==""){DB.rules[t.dataset.rule][+t.dataset.i]=+t.value;persist()}});',' });')
rep('if(t.dataset.rule){log(`Changed rotation rule for ${t.dataset.rule}`)}','')
rep('<div class="actions"><button class="btn" data-act="addcred" data-id="${f.id}">Add certificate</button>','<div class="actions"><button class="btn primary" data-act="cr-pick" data-id="${f.id}">Update credentials</button><button class="btn" data-act="addcred" data-id="${f.id}">Add certificate</button>')
s,n=re.subn(r'function vOverview\(\)\{.*?\n(?=/\* ---------- PGT LIST)','',s,flags=re.S); assert n==1
rep('/* ---------- events ---------- */',open(B+'app/new_modules.js').read().replace('/*__WS2__*/',open(B+'app/ws2.js').read())+open(B+'app/tasks.js').read()+open(B+'app/phase4.js').read()+open(B+'app/p5.js').read()+open(B+'app/p6.js').read()+open(B+'app/p7.js').read()+open(B+'app/p8.js').read()+open(B+'app/p9.js').read()+open(B+'app/p10.js').read()+open(B+'app/p11.js').read()+open(B+'app/p12.js').read()+open(B+'app/p13.js').read()+open(B+'app/p14.js').read()+open(B+'app/p15.js').read()+open(B+'app/p16.js').read()+open(B+'app/p17.js').read()+open(B+'app/p18.js').read()+open(B+'build/biodata.js').read()+open(B+'app/p19.js').read()+open(B+'app/p20.js').read()+open(B+'app/p21.js').read()+open(B+'app/p22.js').read()+open(B+'app/p23.js').read()+open(B+'app/p24.js').read()+open(B+'app/p25.js').read()+open(B+'app/p26.js').read()+open(B+'app/p27.js').read()+open(B+'app/p28.js').read()+open(B+'app/p29.js').read()+open(B+'omr/omrsheet.js').read()+open(B+'omr/omrread.js').read()+open(B+'app/p30.js').read()+open(B+'app/p31.js').read()+open(B+'app/p32.js').read()+open(B+'app/p33.js').read()+open(B+'app/p34.js').read()+open(B+'app/p35.js').read()+open(B+'app/p36.js').read()+open(B+'app/p37.js').read()+open(B+'app/p38.js').read()+open(B+'app/p39.js').read()+open(B+'app/p40.js').read()+open(B+'app/p41.js').read()+open(B+'app/p42.js').read()+open(B+'app/p43.js').read()+open(B+'app/p44.js').read()+open(B+'app/p45.js').read()+open(B+'app/p46.js').read()+open(B+'app/p47.js').read()+open(B+'app/p48.js').read()+open(B+'app/p49.js').read()+open(B+'app/p50.js').read()+open(B+'app/p51.js').read()+open(B+'app/p52.js').read()+open(B+'app/p53.js').read()+open(B+'app/p54.js').read()+open(B+'app/p55.js').read()+open(B+'app/p56.js').read()+open(B+'app/p57.js').read()+open(B+'app/p58.js').read()+open(B+'app/p59.js').read()+open(B+'app/p60.js').read()+open(B+'app/p61.js').read()+open(B+'app/p62.js').read()+open(B+'app/p63.js').read()+open(B+'app/p64.js').read()+open(B+'app/p65.js').read()+open(B+'app/p66.js').read()+open(B+'app/p67.js').read()+open(B+'app/p68.js').read()+open(B+'app/p69.js').read()+open(B+'app/p70.js').read()+open(B+'app/p71.js').read()+open(B+'app/p72.js').read()+open(B+'app/p73.js').read()+open(B+'app/p74.js').read()+open(B+'app/p75.js').read()+open(B+'app/p76.js').read()+open(B+'app/p77.js').read()+open(B+'app/p78.js').read()+open(B+'app/p79.js').read()+open(B+'app/p80.js').read()+open(B+'app/p81.js').read()+open(B+'app/p82.js').read()+open(B+'app/p83.js').read()+open(B+'app/p84.js').read()+open(B+'app/p85.js').read()+open(B+'app/p86.js').read()+open(B+'app/p87.js').read()+open(B+'app/p88.js').read()+open(B+'app/p89.js').read()+open(B+'app/p90.js').read()+open(B+'app/p91.js').read()+open(B+'app/p92.js').read()+open(B+'app/p93.js').read()+open(B+'app/p94.js').read()+open(B+'app/p95.js').read()+open(B+'app/p96.js').read()+open(B+'app/p97.js').read()+'\n'+open(B+'app/p98.js').read()+'\n'+open(B+'app/p99.js').read()+'\n'+open(B+'app/p100.js').read()+'\n'+open(B+'app/p101.js').read()+'\n'+open(B+'app/p102.js').read()+'\n'+open(B+'app/p103.js').read()+'\n'+open(B+'app/p104.js').read()+'\n'+open(B+'app/p105.js').read()+'\n/* ---------- events ---------- */')
# the bin lists more kinds now (p75.js)
rep('<div class="subt">${b.kind==="pgt"?"Trainee":"Faculty"}</div>','<div class="subt">${({pgt:"Trainee",fac:"Faculty",file:"File",exam:"Exam",reg:"Workshop registration",note:"Task update",accr:"Accreditation",biop:"Machine list"})[b.kind]||"Faculty"}</div>')

# second address for the database (p80): every Supabase request through netFetch
rep('SYNC.sb=window.supabase.createClient(SUPA.url,SUPA.anonKey,{auth:{persistSession:true,detectSessionInUrl:true}});','netInit();SYNC.sb=netWrap(window.supabase.createClient(SUPA.url,SUPA.anonKey,{auth:{persistSession:true,detectSessionInUrl:true},global:{fetch:netFetch}}));')
# workshop feedback: who has sent it (p79)
rep('${formHtml(w.fbq,{},"fb-",false)}<div class="err" id="fberr" role="alert"></div><button class="btn primary" type="button" data-act="pub-fb"','${formHtml(w.fbq,{},"fb-",false)}${fbWhoField(w)}<div class="err" id="fberr" role="alert"></div><button class="btn primary" type="button" data-act="pub-fb"')
rep('${formHtml(w.fbq,{},"fb-",false)}<div class="err" id="fberr" role="alert"></div><button class="btn primary" type="button" data-act="fb-submit"','${formHtml(w.fbq,{},"fb-",false)}${fbWhoField(w)}<div class="err" id="fberr" role="alert"></div><button class="btn primary" type="button" data-act="fb-submit"')
rep('Anonymous; responses go straight into this workshop.</p></div>','Anonymous; responses go straight into this workshop.</p>${fbWhoHtml(w)}</div>')
rep('{"Submitted":new Date(r.at).toLocaleString("en-GB")};w.fbq','{"Submitted":fbAtTxt(r.at)};w.fbq')
rep('{"Submitted":new Date(r.at).toLocaleString("en-GB"),"Role"','{"Submitted":fbAtTxt(r.at),"Role"')
# contacts for phone (p78): buttons on lists; observership form "Other" department
rep('<div class="actions">${xbtn("observers")}','<div class="actions">${vcfBtn("obs")}${xbtn("observers")}')
rep('<div class="actions">${xbtn("rotating")}','<div class="actions">${vcfBtn("rot")}${xbtn("rotating")}')
rep('${xbtn("regs:"+w.id,"Download list")}','${xbtn("regs:"+w.id,"Download list")}${vcfBtn("ws:"+w.id)}')
rep('${waBtn("pgts","WhatsApp these")}${xbtn("pgts")}','${waBtn("pgts","WhatsApp these")}${vcfBtn("pgt")}${xbtn("pgts")}')
rep('Each person gets their own copy with their name filled in.</p></div></div>','Each person gets their own copy with their name filled in.</p></div><div class="actions">${vcfBtn("all","Contacts for phone (save numbers first)")}</div></div>')
rep('<select name="unit">${opt(["",...(c.units&&c.units.length?c.units:ROT_UNITS)],"")}</select></label>','<select name="unit">${opt(["",...(c.units&&c.units.length?c.units:ROT_UNITS),["__other","Other (write the department)"]],"")}</select><input name="unitOther" class="otherbox" style="display:none" placeholder="Write the department" aria-label="Other department"></label>')
rep('if(!g("unit"))return bad("Choose the department.");','if(!g("unit"))return bad("Choose the department.");if(g("unit")==="__other"&&g("unitOther").length<3)return bad("Write the name of the department.");')
rep('unit:g("unit"),','unit:g("unit")==="__other"?g("unitOther"):g("unit"),')
rep('Trainees and faculty removed as dummy, duplicate or wrong entries. Restore puts the record back exactly as it wa','Trainees, faculty, files, exams, registrations and updates removed as dummy, duplicate or wrong entries. Restore puts the record back exactly as it wa')
rep('route=parse();render();\n</script>',open(B+'build/listeners.js').read()+'route=parse();render();\n</script>')
rep('@media (prefers-reduced-motion:no-preference){.sheet',open(B+'build/extra.css').read()+open(B+'build/extra9.css').read()+open(B+'build/extra10.css').read()+open(B+'build/extra11.css').read()+'@media (prefers-reduced-motion:no-preference){.sheet')

rep('if(!DB||!DB.pgts)DB=seed();\n','')
rep('route=parse();render();\n</script>','if(!DB||!DB.pgts)DB=seed();\nroute=parse();render();\n</script>')
rep('${k==="verify"&&pend?`<span class="cnt">${pend}</span>`:""}','${k==="verify"&&pend?`<span class="cnt">${pend}</span>`:""}${k==="tasks"&&DB.tasks.filter(tOverdue).length?`<span class="cnt late">${DB.tasks.filter(tOverdue).length}</span>`:""}')
rep('<script>\nconst SEED','<script src="https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js"></script>\n<script src="https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js"></script>\n<script>\nconst SEED')
s,n=re.subn(r'function vPgts\(\)\{.*?\n(?=/\* ---------- PGT PROFILE)','',s,flags=re.S); assert n==1
rep('<button class="btn primary" data-act="addfac">Add faculty member</button></div>','<div class="actions">${xbtn("faculty")}<button class="btn primary" data-act="addfac">Add faculty member</button></div></div>')
rep(' return`<div class="head"><div><h2>Faculty</h2>',' LAST.faculty=rows;return`<div class="head"><div><h2>Faculty</h2>')
rep('In the live app this cannot be edited or deleted.</p></div></div>','In the live app this cannot be edited or deleted.</p></div><div class="actions">${xbtn("audit")}</div></div>')

rep('const ME="Dr. Daniyal Ahmad Kamal";','let ME="Dr. Daniyal Ahmad Kamal";try{ME=localStorage.getItem("ric-dme-me")||ME}catch(e){}')
rep('if(!DB||!DB.pgts)DB=seed();\nroute=parse();render();','if(!DB||!DB.pgts)DB=seed();\nif(!DB.staff.some(s=>s.name===ME))ME=DB.staff[0].name;\nroute=parse();render();')
s,n=re.subn(r'document\.getElementById\("nav"\)\.innerHTML=NAV\.map\(.*?\.join\(""\);',lambda _:'renderChrome(cur);if(!canSee(cur)){document.getElementById("main").innerHTML=`<div class="panel empty">You do not have access to this section. Ask the Director of Medical Education to change your access.</div>`;return}',s,count=1); assert n==1
rep('''<div class="appbar"><div class="wrap">
  <img src="__RIC__" alt="RIC logo">
  <div class="t"><h1>DME&T Office</h1><div class="s">Rawalpindi Institute of Cardiology · Medical Education and Training</div></div>
  <div class="user">Signed in as<br><b>Dr. Daniyal Ahmad Kamal</b> · Admin</div>
</div></div>
<nav class="tabs" aria-label="Sections"><div class="wrap" id="nav"></div></nav>''','''<div class="appbar"><div class="abwrap">
  <button class="navbtn" data-act="navtoggle" aria-label="Menu"><span></span><span></span><span></span></button>
  <img src="__DMETSEAL__" alt="DME&amp;T logo" class="dmet-logo" data-go-home="1"><img src="__RIC__" alt="RIC logo" class="ric-logo" data-go-home="1">
  <div class="t"><h1>DME&T Office</h1><div class="s"><span class="hide-sm">Rawalpindi Institute of Cardiology · </span><span id="crumb"></span></div></div>
  <div id="userbox"></div>
</div></div>''')
rep('<main class="wrap" id="main"></main>','<div class="shell"><aside class="sidenav" aria-label="Sections"><nav id="nav"></nav><div id="installbox" class="installbox"></div></aside><div class="navscrim" data-act="navclose"></div><main class="wrap" id="main"></main></div>')

rep(' ev.sort((a,b)=>(b.d||"9999")<(a.d||"9999")?-1',' ev.push(...extraTimeline(p));\n ev.sort((a,b)=>(b.d||"9999")<(a.d||"9999")?-1')
rep(""" ${f.length?`<div class="flag">${f.map(esc).join("<br>")}</div>`:""}
 <div class="cols side">
  <div class="panel"><h3>Timeline</h3>${timeline(p)}</div>""",""" ${f.length?`<div class="flag">${f.map(esc).join("<br>")}</div>`:""}
 ${pgtExamPanel(p)}${pgtConductPanel(p)}
 <div class="cols side">
  <div class="panel"><h3>Timeline</h3>${timeline(p)}</div>""")
rep('<button class="btn" data-act="editpgt" data-id="${p.id}">Edit details</button></div>','${canConduct()&&p.reg==="Verified"?`<button class="btn" data-act="cd-add" data-id="${p.id}">Add conduct record</button>`:""}<button class="btn" data-act="editpgt" data-id="${p.id}">Edit details</button></div>')
rep('<button class="btn" data-act="editpgt" data-id="${p.id}">Edit details</button></div>','<button class="btn" data-act="editpgt" data-id="${p.id}">Edit details</button>${isAdmin()?`<button class="btn danger" data-act="pgt-remove" data-id="${p.id}">Remove from register</button>`:""}</div>')
rep('.k-status{--k:var(--brand)}','.k-exam{--k:var(--ok)}.k-conduct{--k:var(--bad)}.k-status{--k:var(--brand)}')

rep('<span>${c.year?"Year "+c.year:""}</span>','<span>${esc(ricLabel(p))}</span>')

rep(' return d}\nlet DB',' d.pgts.filter(p=>p.example).forEach(p=>{const s=sessOf(p.start),pre=`PGT/${s.slice(4)}/${s.startsWith("Jan")?1:7}/`;p.code=pre+String(Math.max(0,...d.pgts.filter(x=>x!==p&&(x.code||"").startsWith(pre)).map(x=>+x.code.split("/")[3]||0))+1).padStart(2,"0")});\n d.exams.unshift(seedPastExam(d));\n return d}\nlet DB')
rep('if(a==="verify"){p.code=nextCode(p);','if(a==="verify"){if(!p.code||p.code==="—"||DB.pgts.some(x=>x!==p&&x.code===p.code))p.code=nextCode(p);')
rep('<dt>PGT ID on verification</dt><dd class="code">${nextCode(p)}</dd></dl>','<dt>PGT ID</dt><dd class="code">${p.code||nextCode(p)} <span class="subt">reserved in order of registration · roll no. ${rollOf(p)||"—"}</span></dd></dl>')
rep('<div class="who"><div class="code">${esc(p.code)||"No PGT ID yet"}</div><h2>${pgtName(p)}</h2>','<div class="who"><div class="code">${esc(p.code)||"No PGT ID yet"}${rollOf(p)?` · roll no. ${rollOf(p)}`:""}</div><h2>${pgtName(p)}</h2>')

rep('<th>PGT</th><th>Prog.</th><th class="num">Year</th><th>Status</th><th>Completion</th>','<th>PGT</th><th>Prog.</th><th>Year at RIC</th><th>Status</th><th>Completion</th>')
rep('<td>${esc(p.program)}</td><td class="num">${k.year}</td><td>${phasePill(k)}</td>','<td>${esc(p.program)}</td><td>${esc(ricLabel(p))}</td><td>${phasePill(k)}</td>')

# ---------- v9 ----------
rep('const NAV=[["overview","Overview"],','const NAV=[["overview","Overview"],["exits","Left training"],')
rep('|orient|reg|rgedit)-(\\w+)$/)','|orient|reg|rgedit|cert|certx|attend)-(\\w+)$/)')
rep('route.v==="orient"?"orientation":route.v;','route.v==="orient"?"orientation":route.v==="cert"?"workshops":route.v==="certx"?"exams":route.v;')
rep('reg:vReg,rgedit:vRgEdit}','reg:vReg,rgedit:vRgEdit,exits:vExits,cert:vCertWs,certx:vCertEx}')
rep('opt(STATUSES,','opt(statusList(),',2)
rep('departed=["Completed","Resigned","Terminated"].includes(status);','departed=status==="Completed"||isExit(status);')
rep('if(k==="bad")return["Resigned","Terminated"].includes(c.status);','if(k==="bad")return isExit(c.status);')
rep('["bad","Departed"]','["bad","Left training"]')
rep('if(!DB||!DB.pgts)DB=seed();\nif(!DB.staff.some(s=>s.name===ME))ME=DB.staff[0].name;\nroute=parse();render();\n</script>','bootApp();\n</script>')
rep('const persist=()=>{try{localStorage.setItem(KEY,JSON.stringify(DB))}catch(e){}};','const persist=()=>{if(typeof isViewer==="function"&&isViewer())return;if(SYNC&&SYNC.on){SYNC.dirty();return}if(LIVE)return;try{localStorage.setItem(KEY,JSON.stringify(DB))}catch(e){}};')
rep('DB.audit.unshift({at:new Date().toISOString(),by:ME,what,ref:ref||""})','DB.audit.unshift({id:uid("A"),at:new Date().toISOString(),by:ME,what,ref:ref||""})')
rep('<dt>Father\'s name</dt><dd class="masked">hidden in prototype</dd><dt>CNIC</dt><dd class="masked">hidden in prototype</dd><dt>PMDC</dt><dd class="masked">hidden in prototype</dd><dt>Mobile · email</dt><dd class="masked">hidden in prototype</dd>','${personalHtml(p)}')
rep('<div class="docs">${["Photo","CNIC copy","PMDC copy","Joining letter"].map(d=>`<div class="doc"><b>${d}</b>${p.example?"Uploaded":"Not on file for imported records"}</div>`).join("")}</div>','<div class="docs">${docsHtml(p)}</div>')
rep('<div class="docs">${["Photo","CNIC copy","PMDC copy","Joining letter"].map(d=>`<div class="doc"><b>${d}</b>Tap to view (live app)</div>`).join("")}</div>','<div class="docs">${docsHtml(p)}</div>')
rep('<div class="panel"><h3>Documents</h3><div class="docs">${docsHtml(p)}</div>','${bioPanel(p)}<div class="panel"><h3>Documents</h3><div class="docs">${docsHtml(p)}</div>')
rep('<a class="btn" href="#pgt-${p.id}">Open</a></div></div>','${p.bio?`<button class="btn" data-act="bio-pdf" data-id="${p.id}">Bio data PDF</button>`:""}<a class="btn" href="#pgt-${p.id}">Open</a></div></div>')
rep('<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Source+Serif+4','<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cinzel:wght@600;700&family=Cormorant+Garamond:ital,wght@0,500;0,700;1,500&family=Great+Vibes&family=Montserrat:wght@600&display=swap">\n<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Source+Serif+4')
rep('<script src="https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js"></script>','<!-- LIVE CONFIG -->\n<script src="https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js"></script>')
rep('<h2>Verification</h2><p>Registrations submitted through the PGT link. Check details against the documents, then verify.</p></div></div>','<h2>Verification</h2><p>Registrations submitted through the PGT link. Check details against the documents, then verify.</p></div></div>${regLinkPanel("pgt")}')
rep('function render(){\n recompute();','function render(){\n TODAY.setTime(new Date(new Date().toDateString()).getTime());\n recompute();')
rep('const NAV=[["overview","Overview"],','const NAV=[["search","Search"],["overview","Overview"],')
rep('reg:vReg,rgedit:vRgEdit,exits:vExits,','reg:vReg,rgedit:vRgEdit,attend:vAttend,search:vSearch,exits:vExits,')
rep(' <div class="flag info">Leave does not change the completion date. Use "Edit details" to set a new completion date if needed.</div>`,()=>{',' <div class="flag info">Leave does not change the completion date. Use "Edit details" to set a new completion date if needed.</div>${l?`<button type="button" class="btn link" style="justify-self:start;color:var(--bad)" data-act="rec-del" data-k="leaves" data-id="${l.id}">Delete this leave</button>`:""}`,()=>{')
rep(' <div class="flag info">The latest rotation entry replaces the dates calculated from the rotation rules.</div>`,()=>{',' <div class="flag info">The latest rotation entry replaces the dates calculated from the rotation rules.</div>${r?`<button type="button" class="btn link" style="justify-self:start;color:var(--bad)" data-act="rec-del" data-k="rots" data-id="${r.id}">Delete this rotation</button>`:""}`,()=>{')
rep('<label class="f">Notes<textarea name="notes">${esc(s.notes)}</textarea></label>`,()=>{Object.assign(s,{status:','<label class="f">Notes<textarea name="notes">${esc(s.notes)}</textarea></label>${DB.status.filter(x=>x.pid===p.id).length>1?`<button type="button" class="btn link" style="justify-self:start;color:var(--bad)" data-act="rec-del" data-k="status" data-id="${s.id}">Delete this status entry</button>`:""}`,()=>{Object.assign(s,{status:')
rep('const pgtName=p=>`Dr. ${esc(p.name)}`;','const pgtName=p=>p&&p.guest?`<span>${esc(candName(p))}</span> <span class="pill p-rot">not a PGT</span>`:`<span class="pn" data-pid="${p.id}" tabindex="0">Dr. ${esc(p.name)}</span>`;')
rep('<dt>Supervisor</dt><dd>${esc(facName(c.sup))}</dd>','<dt>Supervisor</dt><dd>${facLink(c.sup)}</dd>')
rep('<td>${c.sup?esc(facName(c.sup)):','<td>${c.sup?facLink(c.sup):')
rep('<div id="userbox"></div>','<input id="topq" class="topq" type="search" placeholder="Search trainees, observers, faculty, exams…  ( / )" aria-label="Search" autocomplete="off"><a class="topsearch" href="#search" aria-label="Search"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg></a><div id="userbox"></div>')
for a_,b_ in [('<h2>Overview</h2>','<h2>Dashboard</h2>'),('<h2>PGTs</h2>','<h2>Trainee register</h2>'),('<h2>Verification</h2>','<h2>New registrations</h2>'),('<h2>Faculty updates</h2>','<h2>Credentials</h2>'),('<h2>Faculty</h2>','<h2>Faculty directory</h2>')]:
    rep(a_,b_)
s=s.replace('<h2>PGT examinations</h2>','<h2>Examinations</h2>')
rep('const NAV=[["search","Search"],','const NAV=[["datacheck","Data checks"],["search","Search"],')
rep('|cert|certx|attend)-(\\w+)$/)','|cert|certx|attend|cred|rot|obs)-(\\w+)$/)')
rep('route.v==="cert"?"workshops":route.v==="certx"?"exams":route.v;','route.v==="cert"?"workshops":route.v==="certx"?"exams":route.v==="cred"?"credentials":route.v==="rot"||route.v==="kiosk"?"rotating":route.v==="surform"?"status":route.v;')
rep('attend:vAttend,search:vSearch,','attend:vAttend,search:vSearch,datacheck:vDataCheck,cred:()=>{if(UI.credFac!==route.id){UI.credFac=route.id;UI.credType=null}return vCreds()},')
rep('<div class="actions">${xbtn("faculty")}','<div class="actions">${waBtn("faculty","WhatsApp these")}${xbtn("faculty")}')
rep('const NAV=[["datacheck","Data checks"],','const NAV=[["observers","Observership"],["rotating","Rotating trainees"],["status","Training status"],["surform","Training status form"],["kiosk","Attendance kiosk"],["calendar","Academic calendar"],["messages","WhatsApp"],["datacheck","Data checks"],')
rep('search:vSearch,datacheck:vDataCheck,','search:vSearch,datacheck:vDataCheck,messages:vMessages,calendar:vCalendar,rotating:vRotating,observers:vObservers,obs:vObs,status:vStatus,surform:vSurForm,rot:vRot,kiosk:vKiosk,')
rep('observers:vObservers,obs:vObs,','observers:vObservers,obs:vObs,accr:vAccr,induct:vInduct,bio:vBio,')
rep('const NAV=[["observers","Observership"],','const NAV=[["accr","Accreditation"],["induct","Induction data"],["bio","PGT attendance"],["observers","Observership"],')
rep('if(k==="datacheck")k="pgts";','if(k==="datacheck"||k==="accr"||k==="induct"||k==="bio")k="pgts";')
# settings that used to be fixed numbers (p59.js)
rep('const OBS_WAIT=14;','let OBS_WAIT=14;')
rep('rotDaysLeft(v)<=3&&!(v.told','rotDaysLeft(v)<=stN("obs_end")&&!(v.told')
rep('ending in 3 days','ending in ${stN("obs_end")} days')
rep('tDue(t)<=3;','tDue(t)<=stN("task_soon");')
rep('"Tasks due in 3 days"','`Tasks due in ${stN("task_soon")} days`')
rep('if(a!=null&&a<7)return"";','if(a!=null&&a<stN("backup_days"))return"";')
rep('<b>Weekly backup due.</b>','<b>${stN("backup_days")===7?"Weekly backup":"Backup"} due.</b>')
# workshop registration: closing date, close when full, seats filled (p61.js, 08_ws_reg_close.sql)
rep('if(!w.regOpen||(w.date&&w.date<iso(TODAY)))return pubShell(`<div class="panel fbform">${head(w.title,"Registration")}<p>Registration is ${w.date&&w.date<iso(TODAY)?"closed":"not open"}.</p></div>`);','{const st=wsFormState(w);if(!st.open)return pubShell(`<div class="panel fbform">${head(w.title,"Registration")}<p>${esc(wsClosedMsg(w,st))}</p>${st.why==="full"?wsSeatBox(w):""}</div>`)}')
rep('${full?`<div class="flag">All seats are taken. You can still register for the waiting list.</div>`:`<div class="flag info">${left} of ${w.seats} seats left</div>`}','${wsSeatBox(w)}')
rep('${full?`<div class="flag">All seats are taken. You can still register for the waiting list.</div>`:`<div class="flag info">${seatsLeft(w)} of ${w.seats} seats left</div>`}','${wsSeatBox(w)}')
rep('if(!w.regOpen)return back+`<div class="panel fbform"><h2>${esc(w.title)}</h2><p>Registration is not open.</p></div>`;','{const st=wsFormState(w);if(!st.open)return back+`<div class="panel fbform"><h2>${esc(w.title)}</h2><p>${esc(wsClosedMsg(w,st))}</p>${st.why==="full"?wsSeatBox(w):""}</div>`}')
rep('closed:"Registration has just closed.','full:"All seats have just been filled. Registration is closed.",closed:"Registration has just closed.')
# DME&T logo on posters and printed papers (p63.js)
rep("""const lg=document.querySelector('img[alt="RIC logo"]');if(lg&&lg.complete){try{g.drawImage(lg,W/2-75,45,150,150)}catch(e){}}""","""qrLogos(g,W,45,150);""")
rep('if(logo&&logo.startsWith("data:"))try{d.addImage(logo,"JPEG",M,10,18,18)}catch(e){}','if(logo&&logo.startsWith("data:"))try{d.addImage(logo,"JPEG",M,10,18,18)}catch(e){}dmetPdfLogo(d,W-M-18,10,18);')
rep('if(logo&&logo.startsWith("data:"))try{doc.addImage(logo,"JPEG",M,10,18,18)}catch(e){}','if(logo&&logo.startsWith("data:"))try{doc.addImage(logo,"JPEG",M,10,18,18)}catch(e){}dmetPdfLogo(doc,W-M-18,10,18);')
# both logos on every printed paper and header (p63.js; RIC first, then DME&T)
rep('d.addImage(logo,"JPEG",W/2-32,40,64,64)}catch(e){}','d.addImage(logo,"JPEG",W/2-70,40,64,64)}catch(e){}dmetPdfLogo(d,W/2+6,40,64);')
rep("""<div class="kio-h"><img src="${esc(document.querySelector('img[alt="RIC logo"]')?.src||"")}" alt="">""","""<div class="kio-h"><img src="${esc(document.querySelector('img[alt="RIC logo"]')?.src||"")}" alt=""><img class="kio-dmet" src="${DMET_EMBLEM}" alt="">""")
rep('const formHead=(w,title,sub)=>`<div class="fbhead"><img src="${document.querySelector(".appbar img").src}" alt="">','const formHead=(w,title,sub)=>`<div class="fbhead">${dmetHeadLogos()}')
rep('<div class="panel attsheet"><div class="fbhead"><img src="${document.querySelector(".appbar img")?.src||""}" alt="">','<div class="panel attsheet"><div class="fbhead">${dmetHeadLogos()}')
rep('if(ric&&ric.startsWith("data:"))try{doc.addImage(ric,"JPEG",M,9,23,23)}catch(e){}','if(ric&&ric.startsWith("data:"))try{doc.addImage(ric,"JPEG",M,10,20,20)}catch(e){}dmetPdfLogo(doc,M+20,10.5,19);')
rep('T("RAWALPINDI INSTITUTE OF CARDIOLOGY",W/2,16.5,{f:"times",b:1,s:16,c:BR,a:"center"});','T("RAWALPINDI INSTITUTE OF CARDIOLOGY",W/2,16.5,{f:"times",b:1,s:13,c:BR,a:"center"});')
rep('if(ric&&ric.startsWith("data:"))try{doc.addImage(ric,"JPEG",M,7,10,10)}catch(e){}\n  T("RAWALPINDI INSTITUTE OF CARDIOLOGY",M+13,11,{f:"times",b:1,s:10,c:BR});T(`Result · ${x.title} · ${x.session}`,M+13,15.5,{s:7.8,c:GR});','if(ric&&ric.startsWith("data:"))try{doc.addImage(ric,"JPEG",M,7,10,10)}catch(e){}dmetPdfLogo(doc,M+10.5,7,10);\n  T("RAWALPINDI INSTITUTE OF CARDIOLOGY",M+23,11,{f:"times",b:1,s:10,c:BR});T(`Result · ${x.title} · ${x.session}`,M+23,15.5,{s:7.8,c:GR});')
rep('if(logo&&logo.startsWith("data:"))try{d.addImage(logo,"JPEG",M+.5,y0+2.4,15.5,15.5)}catch(e){}\n  T("RAWALPINDI INSTITUTE OF CARDIOLOGY",M+19,y0+7.2,{b:1,s:11.2});T("RAWAL ROAD, RAWALPINDI",M+19,y0+11.4,{b:1,s:7,c:[60,60,60]});T("Accounts Office",M+19,y0+15.6,{b:1,s:8.4,c:RED});','if(logo&&logo.startsWith("data:"))try{d.addImage(logo,"JPEG",M+.5,y0+2.4,15.5,15.5)}catch(e){}dmetPdfLogo(d,M+16.5,y0+2.4,15.5);\n  T("RAWALPINDI INSTITUTE OF CARDIOLOGY",M+33,y0+7.2,{b:1,s:11.2});T("RAWAL ROAD, RAWALPINDI",M+33,y0+11.4,{b:1,s:7,c:[60,60,60]});T("Accounts Office",M+33,y0+15.6,{b:1,s:8.4,c:RED});')
rep('sections:s.sections,logo:logo&&logo.startsWith("data:")?logo:null};','sections:s.sections,logo:logo&&logo.startsWith("data:")?logo:null,logo2:typeof DMET_EMBLEM!=="undefined"&&/^data:image[/]png/.test(DMET_EMBLEM)?DMET_EMBLEM:null};')
# start-up screen with the animated DME&T emblem (build/splash.html, p64.js)
rep('<div class="appbar"><div class="abwrap">',open(B+'build/splash.html').read()+'<div class="appbar"><div class="abwrap">')
rep('screen(`<p class="subt">Connecting…</p>`);','splashMsg("Connecting…");')
rep('screen(`<p class="subt">Loading the DME&T records…</p>`);','splashMsg("Loading the DME&T records…");')
# anonymous feedback on training (p81, sql/17_training_feedback.sql)
rep('const pk=["reg","fb","prop","rot","obs","bio","att","sur"].find','const pk=["reg","fb","prop","rot","obs","bio","att","sur","tfb"].find')
rep('if(pk==="sur")return surPublicPage();','if(pk==="sur")return surPublicPage();\n  if(pk==="tfb")return tfPublicPage(q.get("tfb"));')
rep('|cert|certx|attend|cred|rot|obs)-(\\w+)$/)','|cert|certx|attend|cred|rot|obs|tfr|tfedit|tfpre)-(\\w+)$/)')
rep('route.v==="surform"?"status":route.v;','route.v==="surform"?"status":["tfr","tfedit","tfpre"].includes(route.v)?"tfb":route.v;')
rep('accr:vAccr,induct:vInduct,bio:vBio,','accr:vAccr,induct:vInduct,bio:vBio,tfb:vTfb,tfr:vTfr,tfedit:vTfEdit,tfpre:vTfPre,')
rep('const NAV=[["accr","Accreditation"],','const NAV=[["tfb","Training feedback"],["accr","Accreditation"],')
rep('if(k==="messages"||k==="calendar")return true;','if(k==="messages"||k==="calendar"||k==="tfb")return true;')
rep('if(!["fbedit","pfedit","rgedit"].includes(route.v))UI.fd=null','if(!["fbedit","pfedit","rgedit","tfedit","sfedit"].includes(route.v))UI.fd=null')
# opening on slow or blocking networks (p87)
rep('loadScript(SUPA_JS).then(()=>{','loadSupa().then(()=>{')
rep('<p class="subt">Check the internet connection and reload the page.</p>','<p class="subt">Check the internet connection and try again.</p><div class="actions" style="justify-content:flex-start"><button class="btn primary" type="button" data-netslow="again">Try again</button>${String(window.DME_PROXY||"").trim()?`<button class="btn" type="button" data-netslow="proxy">Use the second address</button>`:""}<a class="btn" href="check.html">Test the connection</a></div>')
rep('return screen(`<h2>Cannot load</h2><p>${esc(err.message||err)}</p>`)','return screen(`<h2>Cannot load</h2><p>${esc(err.message||err)}</p><div class="actions" style="justify-content:flex-start"><button class="btn primary" type="button" data-netslow="again">Try again</button><a class="btn" href="check.html">Test the connection</a></div>`)')
# supervisors' feedback (p82), weekly attendance review (p83), lockers (p84); sql/18_sup_feedback_bio_review.sql
rep('"sur","tfb"].find','"sur","tfb","sfb","brev"].find')
rep('if(pk==="tfb")return tfPublicPage(q.get("tfb"));','if(pk==="tfb")return tfPublicPage(q.get("tfb"));\n  if(pk==="sfb")return sfPublicPage(q.get("sfb"));\n  if(pk==="brev")return brevPublicPage(q.get("brev"));')
rep('|tfr|tfedit|tfpre)-(\\w+)$/)','|tfr|tfedit|tfpre|sfr|sfedit|sfpre|brev|brevpre)-(\\w+)$/)')
rep('["tfr","tfedit","tfpre"].includes(route.v)?"tfb":route.v;','["tfr","tfedit","tfpre","sfr","sfedit","sfpre"].includes(route.v)?"tfb":route.v==="brev"||route.v==="brevpre"?"bio":route.v;')
rep('tfb:vTfb,tfr:vTfr,tfedit:vTfEdit,tfpre:vTfPre,','tfb:vTfb,tfr:vTfr,tfedit:vTfEdit,tfpre:vTfPre,sfr:vSfr,sfedit:vSfEdit,sfpre:vSfPre,brev:vBrev,brevpre:vBrevPre,lockers:vLockers,')
rep('const NAV=[["tfb","Training feedback"],','const NAV=[["tfb","Training feedback"],["lockers","Lockers"],')
rep('if(k==="datacheck"||k==="accr"||k==="induct"||k==="bio")k="pgts";','if(k==="datacheck"||k==="accr"||k==="induct"||k==="bio"||k==="lockers")k="pgts";')
rep('[["day","Day"],["month","Month"]].map(','[["day","Day"],["month","Month"],["week","Weekly review"]].map(')
rep('return head+bar+(UI.bioView==="month"?bioMonthHtml():bioDayHtml())}','return head+(UI.bioView==="week"?brevHtml():bar+(UI.bioView==="month"?bioMonthHtml():bioDayHtml()))}')
# workshops: registrants confirm attendance through a link; posters (p91, sql/19_ws_confirm_poster.sql)
rep('"sfb","brev"].find','"sfb","brev","wsc"].find')
rep('if(pk==="brev")return brevPublicPage(q.get("brev"));','if(pk==="brev")return brevPublicPage(q.get("brev"));\n  if(pk==="wsc")return wscPublicPage(q.get("wsc"));')
# the exam's own History tab is not folded (p90)
rep('${exTimeline(x)}<div class="panel flush"><h3>History</h3>','${exTimeline(x)}<div class="panel flush" data-nofold><h3>History</h3>')
# training extension policy page (p93)
rep('if(k==="datacheck"||k==="accr"||k==="induct"||k==="bio"||k==="lockers")k="pgts";','if(k==="datacheck"||k==="accr"||k==="induct"||k==="bio"||k==="lockers")k="pgts";if(k==="expol")k="exams";')
rep('brevpre:vBrevPre,lockers:vLockers,','brevpre:vBrevPre,lockers:vLockers,expol:vExpol,')
rep('["lockers","Lockers"],','["lockers","Lockers"],["expol","Extension policy"],')
# fingerprint machine page and the new menu (p94)
rep('if(k==="expol")k="exams";','if(k==="expol")k="exams";if(k==="zk")k="pgts";')
rep('lockers:vLockers,expol:vExpol,','lockers:vLockers,expol:vExpol,zk:vZk,')
rep('["expol","Extension policy"],','["expol","Extension policy"],["zk","Fingerprint machine"],')
rep('<a href="#settings" data-bio-set="1">Set it up in Settings → Biometric attendance</a>.`:"Ask an Admin to set it up in Settings → Biometric attendance."','<a href="#zk" data-zk-tab="computer">Set it up on the Fingerprint machine page</a>.`:"Ask an Admin to set it up on the Fingerprint machine page."')
rep('<a href="#settings" data-bio-set="1" data-act="close">Change the rules</a>','<a href="#zk" data-zk-tab="numbers" data-act="close">Change the rules</a>')
rep('is kept free for staff (Settings → Biometric attendance).','is kept free for staff (Fingerprint machine → Numbers and names).')
# attendance: in and out for every day, where filter, month filters (p89)
rep('return head+(UI.bioView==="week"?brevHtml():','return head+(UI.bioView==="week"?brevHtml():UI.bioView==="io"?bar+bioIoHtml():')
rep('${UI.bioView==="day"?`<button class="btn small" data-bio-step','${UI.bioView==="io"?bioIoNav():UI.bioView==="day"?`<button class="btn small" data-bio-step')
rep('const bioMatch=p=>(','const bioMatch=p=>bioWhereOk(p)&&(')
rep('const R=bioMonthRows(m).filter(o=>bioMatch(o.p))','const R=bioMonthRows(m).filter(o=>bioMatch(o.p)&&bioMonthOk(o))')
rep('bioMonthRows(UI.bioM).filter(o=>bioMatch(o.p))','bioMonthRows(UI.bioM).filter(o=>bioMatch(o.p)&&bioMonthOk(o))')
rep('${last>iso(TODAY)?" · so far":""}</h3>','${last>iso(TODAY)?" · so far":""}</h3>${bioMonthChips()}')
# duty hours by department, date range (p97)
rep('function bdFix(r,D){const o=bdOpt(),','function bdFix(r,D){const o=bdOptP(r.p),')
rep('const d=duty||W[0],today=','const d=duty||bdUsual(r.p),today=')
rep('<option value="">Usual duty: ${esc(bdName(W[0].k))}</option><optgroup label="Duty">${W.slice(1).map(','<option value="">Usual duty: ${esc(bdName(bdUsual(p).k))}</option><optgroup label="Duty">${W.filter(d=>d.k!==bdUsual(p).k).map(')
rep('return h.includes(k)?h.replace(k,tbl+k):h}}','return h.includes(k)?h.replace(k,bdSetLink()+k):h}}')
rep('UI.bioView==="io"?bar+bioIoHtml():','UI.bioView==="io"?bar+bioIoHtml():UI.bioView==="range"?bar+bioRangeHtml():UI.bioView==="duty"?bar+bioDutyHtml():')
rep('${UI.bioView==="io"?bioIoNav():','${UI.bioView==="io"?bioIoNav():UI.bioView==="range"?bioRangeNav():UI.bioView==="duty"?"":')
# office computers: delete, settings file again (p96)
rep('${adm?`<td>${k.off?"":`<button class="btn small" data-act="biok-off" data-id="${k.id}">Switch off</button>`}</td>`:""}','${adm?`<td>${bioKeyActs(k)}</td>`:""}')
rep('<div class="subt">made ${fd(dDay(k.created))}${k.by?" by "+esc(k.by):""}</div>','<div class="subt">made ${fd(dDay(k.created))}${k.by?" by "+esc(k.by):""}</div>${bioKeyNote(k)}')
rep('UI.bioNewKey={key:data.key,label,ip:""}','UI.bioNewKey={key:data.key,label,ip:"",id:data.id}')
# punches from the day before the first day, so a night duty ending that morning is seen (p99)
rep('SYNC.sb.rpc("dme_bio_get",{p_from:from,p_to:to})','SYNC.sb.rpc("dme_bio_get",{p_from:(P(to)-P(from))/864e5<62?bioAdd(from,-1):from,p_to:to})')
rep('BIO.rows=(DB.bioLocal||[]).filter(r=>r.t>=from&&r.t<end)','BIO.rows=(DB.bioLocal||[]).filter(r=>r.t>=bioAdd(from,-1)&&r.t<end)')
# waiting list by default, links that end after the chosen time, moved-up pill (p100)
rep('const wscTargets=w=>regsOf(w).filter(r=>holdsSeat(r)&&!wscOf(r));','const wscTargets=w=>regsOf(w).filter(r=>holdsSeat(r)&&!wscOf(r)&&!(r.wscUntil&&r.wscUntil>new Date().toISOString()));')
rep('const wsWhenFull=w=>w.whenFull==="wait"?"wait":"close";','const wsWhenFull=w=>w.whenFull==="close"?"close":"wait";')
rep('Please tell us whether you will attend. Tap the link and choose:\\n{link}\\nDME&T office, RIC`;','Please tell us within ${wscSpan(w)} whether you will attend. Tap the link and choose:\\n{link}\\nIf you have not said you will attend within ${wscSpan(w)}, your seat goes to the waiting list.\\nDME&T office, RIC`;')
rep('const wscPill=r=>{const a=wscOf(r);if(a){','const wscPill=r=>wscUp(r)+wscPill0(r);const wscPill0=r=>{const a=wscOf(r);if(a){')
rep("' <span class=\"pill p-done\">Asked, no reply</span>':\"\"};","' <span class=\"pill p-done\">Asked, no reply</span>'+(r.wscUntil?`<div class=\"subt\">link ends ${fdt(r.wscUntil)}</div>`:\"\"):\"\"};")
rep('full:"All seats have just been filled. Registration is closed.",','full:"All seats have just been filled. Registration is closed.",wait_full:"All seats and the waiting list have just been filled. Registration is closed.",')
# trainee register: one completion column (the second showed the same date), status after the programme so it is in view (p101)
rep('${th("ry","Year at RIC")}${th("ind","Inducted")}${th("arr","Joins RIC")}${th("comp","Completes")}<th>Status</th>${th("sup","Supervisor")}<th>Expected completion</th></tr>','<th>Status</th>${th("ry","Year at RIC")}${th("ind","Inducted")}${th("arr","Joins RIC")}${th("comp","Completes")}${th("sup","Supervisor")}</tr>')
rep('<td>${esc(p.program)}</td><td>${(()=>{const r=ricInfo(p);','<td>${esc(p.program)}</td><td>${phasePill(c)}</td><td>${(()=>{const r=ricInfo(p);')
rep('<td>${sessOf(c.comp)||"—"}</td><td>${phasePill(c)}</td><td>${c.sup?facLink(c.sup):','<td title="${c.comp?fd(c.comp):""}">${sessOf(c.comp)||"—"}</td><td>${c.sup?facLink(c.sup):')
rep('<span class="pill p-bad">None</span>\'}</td><td>${fd(c.comp)}</td></tr>`}).join("")||`<tr><td colspan="12" class="empty">','<span class="pill p-bad">None</span>\'}</td></tr>`}).join("")||`<tr><td colspan="11" class="empty">')
# "starts in 1 days", "starts in 0 days" (p101 startsIn)
rep(':UI.rotTab==="Upcoming"?`starts in ${days(P(v.start),TODAY)} days`:',':UI.rotTab==="Upcoming"?startsIn(days(P(v.start),TODAY)):')
rep('st==="Upcoming"?` · starts in ${days(P(v.start),TODAY)} days`:""','st==="Upcoming"?` · ${startsIn(days(P(v.start),TODAY))}`:""')
# on leave but based at RIC: kept in "At RIC" on the enrolment list and Contacts for phone (p104)
rep('if(F.where==="ric"&&w!=="At RIC")return;if(F.where==="rot"','if(F.where==="ric"&&w!=="At RIC"&&!bioAtRicLv(p))return;if(F.where==="rot"')
rep('prog:p.program||"",where:w,mach:bioMachineName(p)','prog:p.program||"",where:bioWhereLbl(p,w),mach:bioMachineName(p)')
rep('const w=bioWhereNow(p);return F.where==="ric"?w==="At RIC":','const w=bioWhereNow(p);return F.where==="ric"?(w==="At RIC"||bioAtRicLv(p)):')
# date arrows kept together, month arrows (p95)
rep('<button class="btn small" data-bio-step="-1" aria-label="Previous day">‹</button>','<span class="dstep"><button class="btn small" data-bio-step="-1" aria-label="Previous day">‹</button>')
rep('<button class="btn small" data-bio-step="0">Today</button>`','<button class="btn small" data-bio-step="0">Today</button></span>`')
rep('`<input type="month" id="bio-m" value="${UI.bioM}">`}','`<span class="dstep"><button class="btn small" data-bio-mstep="-1" aria-label="Previous month">‹</button><input type="month" id="bio-m" value="${UI.bioM}"><button class="btn small" data-bio-mstep="1" aria-label="Next month">›</button><button class="btn small" data-bio-mstep="0">This month</button></span>`}')
rep('return`<button class="btn small" data-iow="-7" aria-label="Previous week">‹</button>','return`<span class="dstep"><button class="btn small" data-iow="-7" aria-label="Previous week">‹</button>')
rep('<button class="btn small" data-iow="0">This week</button>`}','<button class="btn small" data-iow="0">This week</button></span>`}')
rep('<button class="btn small" data-brw="-7" aria-label="Previous week">‹</button><b id="brev-week">${brevWeekTxt(from,to)}</b><button class="btn small" data-brw="7" aria-label="Next week">›</button>','<span class="dstep"><button class="btn small" data-brw="-7" aria-label="Previous week">‹</button><b id="brev-week">${brevWeekTxt(from,to)}</b><button class="btn small" data-brw="7" aria-label="Next week">›</button></span>')
for bad in ['SPEC_ORDER','DB.rules','ROT_SPECS','DUR[']: assert bad not in s,bad

import collections as _c
_decl=_c.defaultdict(set)
for _m in re.finditer(r'(?:^|[;}\n])\s*(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(([^)]*)\)',s):_decl[_m.group(1)].add(_m.group(2).replace(' ',''))
_clash={k:v for k,v in _decl.items() if len(v)>1}
assert not _clash,'two different functions share a name (the later one silently replaces the earlier): '+str(_clash)
open(B+'app/src2.html','w').write(s)
s=s.replace('__RIC__','data:image/jpeg;base64,'+base64.b64encode(open(B+'img/logo-000-s.jpg','rb').read()).decode()).replace('__PUNJAB__','data:image/jpeg;base64,'+base64.b64encode(open(B+'img/logo-001-s.jpg','rb').read()).decode()).replace('__DATA__',open(DATA).read()).replace('__SAMPLE__',open(RESULTS).read())
s=s.replace('__CERTLOGO__','data:image/png;base64,'+base64.b64encode(open(B+'build/cert/logo480.png','rb').read()).decode()).replace('__CERTWM__','data:image/png;base64,'+base64.b64encode(open(B+'build/cert/wm.png','rb').read()).decode())
s=s.replace('__DMET__','data:image/png;base64,'+base64.b64encode(open(B+'img/dmet-emblem.png','rb').read()).decode()).replace('__DMETSEAL__','data:image/png;base64,'+base64.b64encode(open(B+'img/dmet-seal.png','rb').read()).decode())
s=s.replace('__PUSHFN__',_j.dumps(open(B+'supabase/functions/dme-push/index.ts').read())).replace('__PUSHSQL__',_j.dumps(open(B+'sql/10_push.sql').read()))
assert '__CERT' not in s
open(OUT+'ric-dme-office.html','w').write(s)
cfg='''<!-- Supabase settings live in config.js, next to this file; net.js has the second address for blocked networks -->
<script src="config.js"></script>
<script src="net.js"></script>'''
# the install links must be in the page head (browsers ignore a manifest link in the body)
pwa='''<link rel="manifest" href="manifest.webmanifest"><meta name="theme-color" content="#FFFFFF">
<link rel="apple-touch-icon" href="apple-touch-icon.png"><link rel="icon" href="icon-192.png">
<meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="DME&T Office"><meta name="apple-mobile-web-app-status-bar-style" content="default">\n'''
h=open(B+'app/src2.html').read().replace('__RIC__','data:image/jpeg;base64,'+base64.b64encode(open(B+'img/logo-000-s.jpg','rb').read()).decode()).replace('__PUNJAB__','data:image/jpeg;base64,'+base64.b64encode(open(B+'img/logo-001-s.jpg','rb').read()).decode()).replace('__DATA__','{"pgts":[],"faculty":[],"creds":[],"status":[],"rots":[],"sups":[],"leaves":[]}').replace('__SAMPLE__','[]')
h=h.replace('__CERTLOGO__','data:image/png;base64,'+base64.b64encode(open(B+'build/cert/logo480.png','rb').read()).decode()).replace('__CERTWM__','data:image/png;base64,'+base64.b64encode(open(B+'build/cert/wm.png','rb').read()).decode())
h=h.replace('__DMET__','data:image/png;base64,'+base64.b64encode(open(B+'img/dmet-emblem.png','rb').read()).decode()).replace('__DMETSEAL__','data:image/png;base64,'+base64.b64encode(open(B+'img/dmet-seal.png','rb').read()).decode())
h=h.replace('__PUSHFN__',_j.dumps(open(B+'supabase/functions/dme-push/index.ts').read())).replace('__PUSHSQL__',_j.dumps(open(B+'sql/10_push.sql').read()))
assert '"declYear"' not in h, 'prototype data must never be in the live page'
import json as _j
if PRIV:open(OUT+'dme-initial-data.json','w').write(_j.dumps({'seed':_j.load(open(DATA)),'sample':_j.load(open(RESULTS))}))
_o='<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">\n'+pwa+h.replace('<!-- LIVE CONFIG -->',cfg)
import hashlib as _h
# the live page loads its libraries from this site (the CDN only if that fails) and does not wait for the fonts
for _cdn,_loc,_g in [('https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js','lib-qrcode.js','qrcode'),('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js','lib-xlsx.js','XLSX')]:
    _t='<script src="'+_cdn+'"></script>'
    assert _o.count(_t)==1, _t
    _o=_o.replace(_t,'<script src="'+_loc+'"></script>\n<script>window.'+_g+'||document.write(\'<script src="'+_cdn+'"><\\/script>\')</script>')
_n=_o.count('<link rel="stylesheet" href="https://fonts.googleapis.com/')
assert _n>=1
_o=_o.replace('<link rel="stylesheet" href="https://fonts.googleapis.com/','<link rel="stylesheet" media="print" onload="this.media=\'all\'" href="https://fonts.googleapis.com/')
_o=_o.replace('__BUILD__',_h.sha1(_o.encode()).hexdigest()[:12])
open(OUT+'index.html','w').write(_o)
if '--deploy' in sys.argv:
    ROOT=os.path.dirname(B.rstrip('/'))+'/'
    assert os.path.exists(ROOT+'config.js'), 'deploy: the site root (with config.js) is not the folder above source/'
    shutil.copyfile(OUT+'index.html',ROOT+'index.html')
    for f in sorted(os.listdir(B+'hosting')):
        if f!='config.js':shutil.copyfile(B+'hosting/'+f,ROOT+f)
    print('deployed index.html and the files in source/hosting/ to',ROOT)
print("built", "(prototype with private data)" if PRIV else "(prototype with demo data)")
