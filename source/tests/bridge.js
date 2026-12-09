const path=require('path'),fs=require('fs'),os=require('os'),http=require('http'),{execFileSync,spawn}=require('child_process');
/* Fingerprint attendance, database and bridge (sql/12_biometric.sql, hosting/dme-bridge.py).
   The real bridge program runs against a stand-in ZKTeco machine (a fake "zk" package) and sends to a stand-in app
   server that runs the real database functions in a local Postgres (PGURL, as public-form.js). Checks: only a valid
   bridge key is accepted, punches are saved once (repeat sends add nothing), names on the machine are kept, the
   machine clock is put right, staff can read punches and upload a machine file, others cannot, Admins make and
   switch off keys. Skipped when PGURL is not set. */
const expect=(ok,what)=>console.log(ok?'ok:':'ERR expected:',what);
const PG=process.env.PGURL;if(!PG){console.log('skipped: set PGURL to a test database loaded with 02_pilot_setup.sql');process.exit(0)}
const sql=(q,p)=>execFileSync('psql',[PG,'-q','-t','-A','-v','ON_ERROR_STOP=1','-v','p='+(p||''),'-f','-'],{encoding:'utf8',input:q+';'}).trim();
const py=['python3','python'].find(c=>{try{execFileSync(c,['--version']);return true}catch(e){return false}});if(!py){console.log('skipped: no python');process.exit(0)}
(async()=>{
 const admin='22222222-2222-2222-2222-222222222222',ed='33333333-3333-3333-3333-333333333333';
 sql(`insert into dme_staff(email,name,role,active,uid) values('bio-admin@example.org','Test Admin','Admin',true,'${admin}'),('bio-ed@example.org','Test Editor','Editor',true,'${ed}'),('bio-view@example.org','Test Viewer','Viewer',true,'44444444-4444-4444-4444-444444444444') on conflict(email) do update set active=true,uid=excluded.uid,role=excluded.role`);
 const as=(e,u)=>`set request.jwt.claims='{"email":"${e}"}';set request.jwt.claim.sub='${u}';`;
 sql("delete from dme_bio_punch where sn like 'TEST%' or sn='usb';delete from dme_bio_user where sn like 'TEST%';delete from dme_bio_key where label like 'Test%'");
 // keys
 expect(JSON.parse(sql(as('bio-ed@example.org',ed)+"select dme_bio_key_new('Test PC')")).error==='not_admin','only an Admin makes a bridge key');
 const k=JSON.parse(sql(as('bio-admin@example.org',admin)+"select dme_bio_key_new('Test PC')"));expect(k.ok&&/^[0-9a-f]{64}$/.test(k.key),'Admin makes a bridge key (64 characters, shown once)');
 expect(!sql(`select count(*) from dme_bio_key where hash='${k.key}'`).startsWith('1')&&sql(`select count(*) from dme_bio_key where hash=dme_bio_hash('${k.key}')`)==='1','only a hash of the key is kept');
 // the stand-in app server: the bridge's calls go to the real functions
 const calls=[];const srv=http.createServer((req,res)=>{let b='';req.on('data',c=>b+=c);req.on('end',()=>{calls.push({url:req.url,h:req.headers,body:b});
  if(req.url==='/rest/v1/rpc/dme_bio_roster'){const q=JSON.parse(b);res.writeHead(200,{'content-type':'application/json'});return res.end(sql(`select dme_bio_roster(:'p'::jsonb->>'p_key')`,JSON.stringify(q)))}
  const q0=b?JSON.parse(b):{},J=x=>{res.writeHead(200,{'content-type':'application/json'});res.end(x)};
  if(req.url==='/rest/v1/rpc/dme_bio_cmd_next')return J(sql(`select dme_bio_cmd_next(:'p'::jsonb->>'p_key',:'p'::jsonb->>'p_ver')`,JSON.stringify(q0)));
  if(req.url==='/rest/v1/rpc/dme_bio_cmd_done')return J(sql(`select dme_bio_cmd_done(:'p'::jsonb->>'p_key',(:'p'::jsonb->>'p_id')::bigint,(:'p'::jsonb->>'p_ok')::boolean,:'p'::jsonb->'p_result')`,JSON.stringify(q0)));
  if(req.url==='/rest/v1/rpc/dme_bio_fp')return J(sql(`select dme_bio_fp(:'p'::jsonb->>'p_key',:'p'::jsonb->>'p_sn',:'p'::jsonb->'p_list')`,JSON.stringify(q0)));
  if(req.url==='/rest/v1/rpc/dme_bio_user_keep')return J(sql(`select dme_bio_user_keep(:'p'::jsonb->>'p_key',:'p'::jsonb->>'p_sn',:'p'::jsonb->'p_uids')`,JSON.stringify(q0)));
  if(req.url!=='/rest/v1/rpc/dme_bio_push'){res.writeHead(404);return res.end('{}')}const q=JSON.parse(b);
  const out=sql(`select dme_bio_push(:'p'::jsonb->>'p_key',:'p'::jsonb->>'p_sn',:'p'::jsonb->'p_rows',:'p'::jsonb->'p_users',:'p'::jsonb->'p_info')`,JSON.stringify(q));res.writeHead(200,{'content-type':'application/json'});res.end(out)})});
 await new Promise(r=>srv.listen(0,'127.0.0.1',r));const port=srv.address().port;
 // a folder with the bridge, its settings, and a stand-in machine
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dme-bridge-'));fs.copyFileSync(path.join(__dirname,'..','hosting','dme-bridge.py'),path.join(dir,'dme-bridge.py'));
 fs.mkdirSync(path.join(dir,'fake','zk'),{recursive:true});
 fs.writeFileSync(path.join(dir,'fake','zk','__init__.py'),`import datetime, json, os
F = os.environ["FAKE_MACHINE"]
class _A:
    def __init__(s, u, t, st, p): s.user_id, s.timestamp, s.status, s.punch = u, t, st, p
class _U:
    def __init__(s, i, r):
        s.uid, s.user_id, s.name = r[2] if len(r) > 2 else i + 1, r[0], r[1]
        s.privilege, s.password, s.group_id, s.card = (r[3] if len(r) > 3 else 0), (r[4] if len(r) > 4 else ""), "", (r[5] if len(r) > 5 else 0)
class _T:
    def __init__(s, uid, fid): s.uid, s.fid, s.valid, s.template = uid, fid, 1, b"x"
class _C:
    def __init__(s): s.m = json.load(open(F))
    def get_serialnumber(s): return s.m["sn"]
    def get_attendance(s): return [_A(r[0], datetime.datetime.strptime(r[1], "%Y-%m-%d %H:%M:%S"), 1, 0) for r in s.m["punches"]]
    user_packet_size = 72
    def get_users(s): return [_U(i, r) for i, r in enumerate(s.m["users"])]
    def disable_device(s): s.m["disabled"] = s.m.get("disabled", 0) + 1; s.m["disabled_now"] = 1
    def enable_device(s): s.m["enabled"] = s.m.get("enabled", 0) + 1; s.m["disabled_now"] = 0; json.dump(s.m, open(F, "w"))
    def set_user(s, uid=None, name="", privilege=0, password="", group_id="", user_id="", card=0):
        if uid is None: raise Exception("uid must be given")
        if user_id in s.m.get("refuse", []): raise Exception("Can't set user")
        if user_id in s.m.get("ignore", []): s.m.setdefault("ignored", []).append(user_id); json.dump(s.m, open(F, "w")); return
        for r in s.m["users"]:
            if (r[2] if len(r) > 2 else None) == uid or r[0] == user_id:
                if r[0] != user_id: raise Exception("would overwrite another user")
                r[1] = name; r[2:] = [uid, privilege, password, card]; break
        else:
            s.m["users"].append([user_id, name, uid, privilege, password, card])
        s.m.setdefault("writes", []).append([uid, user_id, name]); json.dump(s.m, open(F, "w"))
    def save_user_template(s, user, fingers=[]):
        if any(r[0] == user.user_id for r in s.m["users"]): raise Exception("already there")
        s.m["users"].append([user.user_id, user.name, user.uid, user.privilege, user.password, user.card]); s.m.setdefault("templ", []).append(user.user_id); json.dump(s.m, open(F, "w"))
    def read_sizes(s):
        s.m["looked"] = s.m.get("looked", 0) + 1; json.dump(s.m, open(F, "w"))
        s.records, s.users, s.fingers, s.users_cap, s.fingers_cap, s.rec_cap = len(s.m["punches"]), len(s.m["users"]), (len(s.m["fp"]) if "fp" in s.m else 3), 3000, 3000, 100000
    def get_templates(s):
        s.m["tread"] = s.m.get("tread", 0) + 1; json.dump(s.m, open(F, "w"))
        slot = {r[0]: (r[2] if len(r) > 2 else i + 1) for i, r in enumerate(s.m["users"])}
        return [_T(slot.get(x[0], 999), x[1]) for x in s.m.get("fp", []) if x[0] in slot]
    def get_firmware_version(s): return "Ver 6.60 TEST"
    def get_platform(s): return "ZMM220_TFT"
    def get_device_name(s): return "K50"
    def delete_user(s, uid=0, user_id=""):
        s.m["users"] = [r for r in s.m["users"] if (r[2] if len(r) > 2 else None) != uid]; json.dump(s.m, open(F, "w"))
    def restart(s): s.m["restarted"] = 1; json.dump(s.m, open(F, "w"))
    def clear_attendance(s):
        if not s.m.get("disabled_now"): raise Exception("not paused while clearing")
        s.m["punches"] = []; s.m["cleared"] = 1; json.dump(s.m, open(F, "w"))
    def enroll_user(s, uid=0, temp_id=0, user_id=""):
        s.m.setdefault("enrolled", []).append([user_id, temp_id]); json.dump(s.m, open(F, "w")); return True
    def get_time(s): return datetime.datetime.now() + datetime.timedelta(seconds=s.m.get("drift", 0))
    def set_time(s, t): s.m["clock_set"] = t.isoformat(); json.dump(s.m, open(F, "w"))
    def disconnect(s): pass
class ZK:
    def __init__(s, ip, port=4370, timeout=60, password=0, force_udp=False, ommit_ping=False, **k):
        if ip == "10.0.0.99": raise Exception("timed out")
    def connect(s): return _C()
`);
 fs.writeFileSync(path.join(dir,'fake','zk','user.py'),`class User:
    def __init__(s, uid, name, privilege, password="", group_id="", user_id="", card=0):
        s.uid, s.name, s.privilege, s.password, s.group_id, s.user_id, s.card = uid, name, privilege, password, group_id, user_id, card
`);
 const mach=path.join(dir,'machine.json'),now=new Date(),d=n=>{const x=new Date(now);x.setDate(x.getDate()+n);return x.toISOString().slice(0,10)};
 fs.writeFileSync(mach,JSON.stringify({sn:'TEST-K50-001',drift:400,users:[['1','ZARA'],['2','ALI'],['77','VISITOR']],punches:[['1',d(-1)+' 08:02:10'],['1',d(-1)+' 15:31:00'],['2',d(-1)+' 08:40:00'],['77',d(-1)+' 09:00:00']]}));
 const conf=o=>fs.writeFileSync(path.join(dir,'dme-bridge.json'),JSON.stringify({device_ip:'10.0.0.5',device_port:4370,device_password:0,app_url:`http://127.0.0.1:${port}`,app_key:'sb_publishable_test',bridge_key:k.key,every_minutes:5,sync_clock:true,label:'Test PC',...o}));
 /* run the bridge without blocking, so the stand-in app server here can answer it */
 const run=(...a)=>new Promise(res=>{const c=spawn(py,[path.join(dir,'dme-bridge.py'),...a],{env:{...process.env,PYTHONPATH:path.join(dir,'fake'),FAKE_MACHINE:mach}});let out='';c.stdout.on('data',x=>out+=x);c.stderr.on('data',x=>out+=x);
  const t=setTimeout(()=>c.kill(),60000);c.on('close',()=>{clearTimeout(t);res({stdout:out})})});
 const count=()=>+sql("select count(*) from dme_bio_punch where sn='TEST-K50-001'");
 // not set up yet
 let r=await run('--once');expect(/Not set up yet/.test(r.stdout),'not set up: says to run --setup');
 conf({});r=await run('--test');expect(/4 punches stored, 3 people enrolled/.test(r.stdout)&&/everything is ready/.test(r.stdout),'--test: finds the machine and the app accepts the key: '+r.stdout.trim().split('\n').pop());
 expect(count()===0,'--test sends no punches');
 r=await run('--once');expect(/sent 4 punches \(4 new\)/.test(r.stdout),'--once: sends the punches: '+r.stdout.trim().split('\n').pop());
 expect(count()===4,'punches saved in the database');
 expect(sql("select name from dme_bio_user where sn='TEST-K50-001' and uid='1'")==='ZARA','names on the machine kept');
 expect(!!JSON.parse(fs.readFileSync(mach)).clock_set,'machine clock 400 s out: put right');
 const h=calls.filter(c=>c.url==='/rest/v1/rpc/dme_bio_push').pop().h;expect(h.apikey==='sb_publishable_test'&&!h.authorization,'sends the public key as apikey (newer keys: no token)');
 // again: nothing new; then one new punch
 r=await run('--once');expect(count()===4&&/\(0 new\)|no new punches/.test(r.stdout),'running again adds nothing twice: '+r.stdout.trim().split('\n').pop());
 const m=JSON.parse(fs.readFileSync(mach));m.punches.push(['2',d(0)+' 08:05:00']);fs.writeFileSync(mach,JSON.stringify(m));
 r=await run('--once');expect(count()===5,'a new punch is sent next time');
 const st=JSON.parse(sql("select last_info from dme_bio_key where label='Test PC' and not revoked order by id desc limit 1"));expect(st&&st.stored===5&&st.pc==='Test PC','the app knows the last send (machine stored 5)');
 // problems are reported plainly
 conf({device_ip:'10.0.0.99'});r=await run('--once');expect(/could not connect to the machine at 10\.0\.0\.99/.test(r.stdout),'machine off: says so plainly');
 conf({bridge_key:'0'.repeat(64)});r=await run('--once');expect(/did not accept the bridge key/.test(r.stdout)&&count()===5,'wrong key: refused, nothing saved');
 conf({app_url:'http://127.0.0.1:9'});r=await run('--once');expect(/could not reach the app/.test(r.stdout),'no internet: says so plainly');
 // staff reading, USB upload
 const g=JSON.parse(sql(as('bio-ed@example.org',ed)+`select dme_bio_get('${d(-1)}','${d(0)}')`));expect(g.rows.filter(x=>x.sn==='TEST-K50-001').length===5&&g.users.some(u=>u.n==='ZARA'),'staff read the punches and names');
 expect(JSON.parse(sql(`select dme_bio_get('${d(-1)}','${d(0)}')`)).error==='not_staff','not shown to anyone who is not staff');
 const up=JSON.parse(sql(as('bio-ed@example.org',ed)+`select dme_bio_import('usb',:'p'::jsonb)`,JSON.stringify([{u:'3',t:d(-1)+' 08:15:00'},{u:'3',t:d(-1)+' 08:15:00'},{u:'bad id!',t:d(-1)+' 08:15:00'},{u:'4',t:'not a date'}])));
 expect(up.ok&&up.added===1,'USB file: good punches saved once, bad lines skipped');
 expect(JSON.parse(sql(as('bio-view@example.org','44444444-4444-4444-4444-444444444444')+`select dme_bio_import('usb','[]'::jsonb)`)).error==='not_staff','viewers cannot upload');
 const s=JSON.parse(sql(as('bio-ed@example.org',ed)+'select dme_bio_status()'));expect(s.keys.some(x=>x.label==='Test PC'&&x.seen)&&s.total>=6,'status: when the computer last sent');
 // switch the key off
 expect(JSON.parse(sql(as('bio-admin@example.org',admin)+`select dme_bio_key_off(${k.id})`)).ok,'Admin switches the key off');
 conf({});r=await run('--once');expect(/did not accept the bridge key/.test(r.stdout),'a switched-off key is refused');
 expect(JSON.parse(sql(`select dme_bio_push('x','y','[]'::jsonb)`)).error==='bad_key','anyone without a key is refused');
 // ---- names from the app onto the machine (13_bio_names.sql, bridge 1.1)
 const k2=JSON.parse(sql(as('bio-admin@example.org',admin)+"select dme_bio_key_new('Test PC 2')"));conf({bridge_key:k2.key});
 sql("delete from dme_records where coll='pgts' and id in ('PBX1','PBX2','PBX3')");
 const pg=(id,name,spec,no,reg)=>sql(`insert into dme_records(coll,id,ord,data) values('pgts','${id}',0,:'p'::jsonb)`,JSON.stringify({id,name,spec,program:'FCPS',reg:reg||'Verified',bioNo:no}));
 pg('PBX1','Dr. Zara Madeup','General Cardiology','11');pg('PBX2','Ali Testcase','Cardiac Surgery','12');pg('PBX3','Not Verified','Radiology','13','Pending');
 const ro=JSON.parse(sql(`select dme_bio_roster('${k2.key}')`));
 expect(ro.list.length===2&&ro.list[0].u==='11'&&ro.list[0].n==='Zara Madeup GC'&&ro.list[1].n==='Ali Testcase CS','roster: verified PGTs with numbers, name + specialty tag: '+JSON.stringify(ro.list));
 expect(JSON.parse(sql("select dme_bio_roster('wrong')")).error==='bad_key','roster only with a valid bridge key');
 // staff and others (14_bio_people.sql): on the roster with their own tag; someone switched off is left out
 const hadMeta=sql("select count(*) from dme_records where coll='meta' and id='settings'")==='1';
 if(!hadMeta)sql(`insert into dme_records(coll,id,ord,data) values('meta','settings',0,'{}'::jsonb)`);
 const oldBio=sql("select coalesce(data->'bio','null'::jsonb)::text from dme_records where coll='meta' and id='settings'");
 sql(`update dme_records set data=jsonb_set(data,'{bio}',coalesce(data->'bio','{}'::jsonb)||:'p'::jsonb) where coll='meta' and id='settings'`,JSON.stringify({people:[{id:'a',no:'3',name:'Imran Ahmed',tag:'DMET'},{id:'b',no:'4',name:'Gone Person',tag:'DMET',off:true}]}));
 const ro2=JSON.parse(sql(`select dme_bio_roster('${k2.key}')`)).list;
 expect(ro2.some(x=>x.u==='3'&&x.n==='Imran Ahmed DMET')&&!ro2.some(x=>x.u==='4')&&ro2.some(x=>x.u==='11'),'roster: staff on their numbers with their tag; switched off left out; PGTs still there');
 sql(`update dme_records set data=jsonb_set(data,'{bio}',:'p'::jsonb) where coll='meta' and id='settings'`,oldBio);if(!hadMeta)sql("delete from dme_records where coll='meta' and id='settings'");
 sql("insert into dme_bio_punch(sn,uid,ts) values('TEST-SEEN','11','2026-12-01 08:00'),('TEST-SEEN','11','2026-12-02 08:00')");
 const seen=JSON.parse(sql(as('bio-ed@example.org',ed)+'select dme_bio_seen()'));expect(seen.list.some(x=>x.u==='11'&&x.n>=2),'who has punched: number 11');
 expect(JSON.parse(sql('select dme_bio_seen()')).error==='not_staff','not shown to anyone who is not staff');
 sql("delete from dme_bio_punch where sn='TEST-SEEN'");
 const m2={sn:'TEST-K50-002',drift:0,users:[['1','DIRECTOR',1,14,'1234',0],['2','TEST',2,0,'',0]],punches:[]};fs.writeFileSync(mach,JSON.stringify(m2));
 r=await run('--test');expect(/names from the app: 2 to add, 0 to correct/.test(r.stdout)&&!JSON.parse(fs.readFileSync(mach)).writes,'--test: says what it would add, changes nothing');
 r=await run('--once');let M=JSON.parse(fs.readFileSync(mach));
 expect(M.users.some(u=>u[0]==='11'&&u[1]==='Zara Madeup GC')&&M.users.some(u=>u[0]==='12'&&u[1]==='Ali Testcase CS'),'numbers 11 and 12 added to the machine with their names');
 expect(JSON.stringify(M.users.find(u=>u[0]==='1'))===JSON.stringify(['1','DIRECTOR',1,14,'1234',0])&&M.users.find(u=>u[0]==='2')[1]==='TEST','the admin and the test user on the machine are untouched');
 expect(M.writes.every(w=>w[0]>2)&&M.disabled===1&&M.enabled===1,'new users get free slots; the machine is paused only while writing');
 r=await run('--once');M=JSON.parse(fs.readFileSync(mach));expect(M.writes.length===2,'nothing written again when the names are right');
 sql(`update dme_records set data=jsonb_set(data,'{name}','"Zara Newname"') where coll='pgts' and id='PBX1'`);
 const priv=M.users.find(u=>u[0]==='11');M.users.find(u=>u[0]==='11')[3]=14;fs.writeFileSync(mach,JSON.stringify(M));
 r=await run('--once');M=JSON.parse(fs.readFileSync(mach));const u11=M.users.find(u=>u[0]==='11');
 expect(u11[1]==='Zara Newname GC'&&u11[3]===14&&u11[2]===priv[2],'a changed name is corrected; slot and rights kept');
 expect(/names corrected/.test(r.stdout),'the bridge window says so');
 sql(`update dme_records set data=jsonb_set(coalesce(data,'{}'::jsonb),'{bio}',coalesce(data->'bio','{}'::jsonb)||'{"tags":{"General Cardiology":"CARD"}}'::jsonb) where coll='meta' and id='settings'`);
 if(sql("select count(*) from dme_records where coll='meta' and id='settings'")==='1'){r=await run('--once');M=JSON.parse(fs.readFileSync(mach));expect(M.users.find(u=>u[0]==='11')[1]==='Zara Newname CARD','a tag changed in the app reaches the machine')}
 const st2=JSON.parse(sql(as('bio-ed@example.org',ed)+'select dme_bio_status()'));expect(st2.keys.some(x=>x.label==='Test PC 2'&&x.info&&x.info.version==='1.5'&&x.info.pending===0&&!x.info.nameerr),'status: bridge 1.5, names up to date');
 // the machine refuses one number: the others are still written, punches still sent, the app is told (bridge 1.2)
 pg('PBX4','Third Person','Cardiac Surgery','14');pg('PBX5','Fourth Person','Cardiac Surgery','15');
 M=JSON.parse(fs.readFileSync(mach));M.refuse=['14'];M.punches.push(['11',d(0)+' 08:00:00']);fs.writeFileSync(mach,JSON.stringify(M));
 const before=+sql("select count(*) from dme_bio_punch where sn='TEST-K50-002'");
 r=await run('--once');M=JSON.parse(fs.readFileSync(mach));
 expect(M.users.some(u=>u[0]==='15'&&u[1]==='Fourth Person CS')&&!M.users.some(u=>u[0]==='14'),'one number refused by the machine: the next one is still added');
 expect(+sql("select count(*) from dme_bio_punch where sn='TEST-K50-002'")>before&&/machine refused number 14/.test(r.stdout),'punches still sent; the bridge window names the refused number');
 let st3=JSON.parse(sql(as('bio-ed@example.org',ed)+'select dme_bio_status()')).keys.find(x=>x.label==='Test PC 2').info;
 expect(st3.pending===1&&st3.refused.length===1&&st3.refused[0][0]==='14',"the app is told: 1 waiting, number 14 refused");
 expect(sql("select count(*) from dme_bio_user where sn='TEST-K50-002' and uid='15'")==='1','the machine\'s list is sent to the app straight after names are written');
 M.refuse=[];fs.writeFileSync(mach,JSON.stringify(M));r=await run('--once');M=JSON.parse(fs.readFileSync(mach));
 st3=JSON.parse(sql(as('bio-ed@example.org',ed)+'select dme_bio_status()')).keys.find(x=>x.label==='Test PC 2').info;
 expect(M.users.some(u=>u[0]==='14')&&st3.pending===0&&!st3.refused.length,'next round: added, nothing waiting');
 // bridge 1.3: a machine that answers but does not keep a name. A new person is added the second way (no fingerprints
 // yet); a name change it does not keep is reported, not counted as done; the machine's list goes to the app every round.
 pg('PBX6','Fifth Person','Cardiac Surgery','16');sql(`update dme_records set data=jsonb_set(data,'{name}','"Zara Thirdname"') where coll='pgts' and id='PBX1'`);
 M=JSON.parse(fs.readFileSync(mach));M.ignore=['16','11'];fs.writeFileSync(mach,JSON.stringify(M));
 r=await run('--once');M=JSON.parse(fs.readFileSync(mach));
 st3=JSON.parse(sql(as('bio-ed@example.org',ed)+'select dme_bio_status()')).keys.find(x=>x.label==='Test PC 2').info;
 expect(M.users.some(u=>u[0]==='16'&&u[1]==='Fifth Person CS')&&(M.templ||[]).includes('16'),'a new person the machine did not keep is added the second way');
 expect(!(M.templ||[]).includes('11')&&/Zara Newname/.test(M.users.find(u=>u[0]==='11')[1]),'a person already on the machine is never written the second way (fingerprints safe)');
 expect(st3.pending===1&&JSON.stringify(st3.notkept)==='["11"]'&&/did not keep number 11/.test(r.stdout),'the app is told: number 11 answered but not kept, 1 waiting ('+JSON.stringify(st3)+')');
 expect(/Zara Newname/.test(sql("select name from dme_bio_user where sn='TEST-K50-002' and uid='11'"))&&sql("select count(*) from dme_bio_user where sn='TEST-K50-002' and uid='16'")==='1','the app has the machine\'s list as it is now');
 M.ignore=[];fs.writeFileSync(mach,JSON.stringify(M));r=await run('--once');M=JSON.parse(fs.readFileSync(mach));
 st3=JSON.parse(sql(as('bio-ed@example.org',ed)+'select dme_bio_status()')).keys.find(x=>x.label==='Test PC 2').info;
 expect(/Zara Thirdname/.test(M.users.find(u=>u[0]==='11')[1])&&st3.pending===0&&!st3.notkept.length&&/Zara Thirdname/.test(sql("select name from dme_bio_user where sn='TEST-K50-002' and uid='11'")),'next round: kept, nothing waiting, the app sees the new name');
 // ---- bridge 1.4: a light look at the machine; requests from the app (20_bio_machine_requests.sql)
 r=await run('--quick');expect(/nothing new on the machine/.test(r.stdout),'quick look: nothing new, the full list is not read');
 M=JSON.parse(fs.readFileSync(mach));M.punches.push(['12',d(0)+' 09:10:00']);fs.writeFileSync(mach,JSON.stringify(M));
 r=await run('--quick');expect(/new punches or people/.test(r.stdout)&&sql(`select count(*) from dme_bio_punch where sn='TEST-K50-002' and uid='12'`)==='1','quick look: a new punch on the machine is read and sent at once');
 const vw='44444444-4444-4444-4444-444444444444',cmd=(e,u,k,a)=>JSON.parse(sql(as(e,u)+`select dme_bio_cmd_add('${k}',:'p'::jsonb)`,JSON.stringify(a||{})));
 expect(cmd('bio-view@example.org',vw,'check').error==='not_staff','viewers cannot make requests');
 expect(cmd('bio-ed@example.org',ed,'restart').error==='not_admin','only Admins restart, remove, give admin rights, clear, enrol');
 const c1=cmd('bio-ed@example.org',ed,'check'),c1b=cmd('bio-ed@example.org',ed,'check');expect(c1.ok&&c1b.again&&c1b.id===c1.id,'"Check now" twice: one request');
 expect(cmd('bio-admin@example.org',admin,'remove',{no:'x'}).error==='bad_no','a request for a number needs a number');
 cmd('bio-ed@example.org',ed,'info');
 r=await run('--requests');let L=JSON.parse(sql(as('bio-ed@example.org',ed)+'select dme_bio_cmd_list()'));
 expect(L.list.filter(x=>['check','info'].includes(x.kind)).every(x=>x.status==='done')&&L.info&&L.info.result.users>=4&&L.info.result.firmware==='Ver 6.60 TEST'&&L.info.result.rec_cap===100000,'check and machine information done; the information is in the app');
 expect(L.asks.some(x=>x.ver==='1.5'),'the app sees that the office computer asks for requests (bridge 1.4)');
 // admin rights: give, and never take away the only admin
 cmd('bio-admin@example.org',admin,'admin',{no:'11',on:true});r=await run('--requests');M=JSON.parse(fs.readFileSync(mach));
 expect(M.users.find(u=>u[0]==='11')[3]===14&&M.users.find(u=>u[0]==='11')[1].startsWith('Zara'),'admin rights given; name kept');
 cmd('bio-admin@example.org',admin,'admin',{no:'1',on:false});cmd('bio-admin@example.org',admin,'admin',{no:'11',on:false});r=await run('--requests');M=JSON.parse(fs.readFileSync(mach));
 L=JSON.parse(sql(as('bio-ed@example.org',ed)+'select dme_bio_cmd_list()'));
 expect(M.users.find(u=>u[0]==='1')[3]===0&&M.users.find(u=>u[0]==='11')[3]===14&&L.list.find(x=>x.kind==='admin'&&x.arg.no==='11'&&!x.arg.on).status==='fail'&&/only admin/.test(L.list.find(x=>x.kind==='admin'&&x.arg.no==='11'&&!x.arg.on).result.why),'admin rights taken away, except from the only admin left');
 // remove: refused while the number is given to someone in the app
 cmd('bio-admin@example.org',admin,'remove',{no:'12'});cmd('bio-admin@example.org',admin,'remove',{no:'2'});r=await run('--requests');M=JSON.parse(fs.readFileSync(mach));
 expect(M.users.some(u=>u[0]==='12')&&!M.users.some(u=>u[0]==='2'),'remove: a number still in use in the app is refused; an unused one is removed');
 r=await run('--once');expect(sql("select count(*) from dme_bio_user where sn='TEST-K50-002' and uid='2'")==='0'&&sql("select count(*) from dme_bio_user where sn='TEST-K50-002' and uid='12'")==='1','the app forgets a number no longer on the machine');
 // clear old punches: everything sent first, the machine paused while emptied
 const nb=+sql("select count(*) from dme_bio_punch where sn='TEST-K50-002'");M=JSON.parse(fs.readFileSync(mach));M.punches.push(['14',d(0)+' 09:30:00']);fs.writeFileSync(mach,JSON.stringify(M));
 cmd('bio-admin@example.org',admin,'clear');r=await run('--requests');M=JSON.parse(fs.readFileSync(mach));
 expect(M.cleared&&!M.punches.length&&!M.disabled_now&&+sql("select count(*) from dme_bio_punch where sn='TEST-K50-002'")===nb+1,'clear: every punch saved in the app first, then the machine emptied (paused meanwhile)');
 // enrolment, clock, restart
 cmd('bio-admin@example.org',admin,'enrol',{no:'12',finger:6});cmd('bio-admin@example.org',admin,'enrol',{no:'99'});cmd('bio-admin@example.org',admin,'time');cmd('bio-admin@example.org',admin,'restart');
 r=await run('--requests');M=JSON.parse(fs.readFileSync(mach));L=JSON.parse(sql(as('bio-ed@example.org',ed)+'select dme_bio_cmd_list()'));
 expect(JSON.stringify(M.enrolled)==='[["12",6]]'&&L.list.find(x=>x.kind==='enrol'&&x.arg.no==='99').status==='fail','enrolment started for a number on the machine; not for one missing');
 expect(M.restarted&&M.clock_set&&L.list.find(x=>x.kind==='time').status==='done','clock set and restart done');
 // cancel, and an old request is dropped
 const c9=cmd('bio-ed@example.org',ed,'info');expect(JSON.parse(sql(as('bio-ed@example.org',ed)+`select dme_bio_cmd_cancel(${c9.id})`)).ok,'a waiting request can be cancelled');
 const c10=cmd('bio-admin@example.org',admin,'restart');sql(`update dme_bio_cmd set at=now()-interval '2 hours' where id=${c10.id}`);M=JSON.parse(fs.readFileSync(mach));delete M.restarted;fs.writeFileSync(mach,JSON.stringify(M));
 r=await run('--requests');M=JSON.parse(fs.readFileSync(mach));expect(!M.restarted&&sql(`select status from dme_bio_cmd where id=${c10.id}`)==='fail','a request not picked up within an hour is dropped (no restart hours later)');
 expect(JSON.parse(sql("select dme_bio_cmd_next('wrong')")).error==='bad_key','requests only with a valid bridge key');
 // the always-running bridge: picks up a request within seconds, and a new punch at the next light look
 conf({bridge_key:k2.key,ask_seconds:2,quick_seconds:3});const cl=cmd('bio-ed@example.org',ed,'info');
 const live=spawn(py,[path.join(dir,'dme-bridge.py')],{env:{...process.env,PYTHONPATH:path.join(dir,'fake'),FAKE_MACHINE:mach}});let lo='';live.stdout.on('data',x=>lo+=x);live.stderr.on('data',x=>lo+=x);
 await new Promise(r=>setTimeout(r,4000));M=JSON.parse(fs.readFileSync(mach));M.punches.push(['12',d(0)+' 10:45:00']);fs.writeFileSync(mach,JSON.stringify(M));
 await new Promise(r=>setTimeout(r,18000));live.kill();
 expect(sql(`select status from dme_bio_cmd where id=${cl.id}`)==='done'&&sql(`select count(*) from dme_bio_punch where sn='TEST-K50-002' and uid='12' and ts::text like '%10:45:00'`)==='1','running bridge: request done within seconds; a new punch sent within the light look ('+lo.split('\n').filter(Boolean).slice(-3).join(' | ')+')');
 conf({bridge_key:k2.key});
 // ---- bridge 1.5: which numbers have a fingerprint (counts only), read only when the machine's count changes
 M=JSON.parse(fs.readFileSync(mach));M.fp=[['11',0],['11',6],['12',1],['99',1]];delete M.tread;fs.writeFileSync(mach,JSON.stringify(M));
 r=await run('--once');M=JSON.parse(fs.readFileSync(mach));
 const fpOf=u=>sql(`select coalesce(fp::text,'-') from dme_bio_user where sn='TEST-K50-002' and uid='${u}'`);
 expect(M.tread===1&&fpOf('11')==='2'&&fpOf('12')==='1'&&fpOf('16')==='0'&&/fingerprints: 2 of \d+ numbers have one/.test(r.stdout),'fingerprints: the count per number reaches the app ('+fpOf('11')+','+fpOf('12')+','+fpOf('16')+')');
 r=await run('--once');M=JSON.parse(fs.readFileSync(mach));expect(M.tread===1,'the list of fingerprints is not read again while the machine\'s count is the same');
 M.fp.push(['16',2]);fs.writeFileSync(mach,JSON.stringify(M));r=await run('--once');M=JSON.parse(fs.readFileSync(mach));
 expect(M.tread===2&&fpOf('16')==='1','a new fingerprint: read again, the app sees it');
 const fg=JSON.parse(sql(as('bio-ed@example.org',ed)+'select dme_bio_fp_get()'));expect(fg.list.some(x=>x.u==='11'&&x.f===2&&x.sn==='TEST-K50-002')&&fg.at,'staff read the counts');
 expect(JSON.parse(sql(as('bio-view@example.org',vw)+'select dme_bio_fp_get()')).list,'viewers can read the counts too');
 expect(JSON.parse(sql("select dme_bio_fp('wrong','X','[]'::jsonb)")).error==='bad_key'&&JSON.parse(sql("select dme_bio_fp_get()")).error==='not_staff','counts only with a bridge key; read only by staff');
 expect(JSON.parse(sql(as('bio-ed@example.org',ed)+'select dme_bio_get(current_date-3,current_date)')).rows.every(x=>'v' in x),'punches come with the key pressed (23_bio_punch_key.sql)');
 // a settings file that is no longer in use: the message says where to get a new one
 conf({bridge_key:'not-a-key'});r=await run('--once');expect(/Fingerprint machine -> Office computer -> Settings file/.test(r.stdout),'old settings file: the message points to Fingerprint machine → Office computer → Settings file');
 conf({bridge_key:k2.key});
 sql("delete from dme_bio_cmd where true");
 sql("delete from dme_records where coll='pgts' and id in ('PBX4','PBX5','PBX6')");
 // ---- start over
 const pad=n=>String(n).padStart(2,'0'),loc=x=>`${x.getFullYear()}-${pad(x.getMonth()+1)}-${pad(x.getDate())} ${pad(x.getHours())}:${pad(x.getMinutes())}:${pad(x.getSeconds())}`;
 expect(JSON.parse(sql(as('bio-ed@example.org',ed)+'select dme_bio_reset()')).error==='not_admin','only an Admin can start over');
 const rs=JSON.parse(sql(as('bio-admin@example.org',admin)+'select dme_bio_reset()'));expect(rs.ok&&+sql('select count(*) from dme_bio_punch')===0,'start over: all punches deleted');
 const cut=rs.cut,later=sql(`select to_char('${cut}'::timestamp + interval '1 minute','YYYY-MM-DD HH24:MI:SS')`);
 const add=JSON.parse(sql(`select dme_bio_push('${k2.key}','TEST-K50-002',:'p'::jsonb)`,JSON.stringify([{u:'11',t:'2026-01-05 08:00:00'},{u:'11',t:later}])));
 expect(add.added===1,'after starting over, old punches still on the machine are ignored; new ones count');
 sql("delete from dme_bio_conf where k='cut'");
 sql("delete from dme_records where coll='pgts' and id in ('PBX1','PBX2','PBX3');delete from dme_bio_punch where sn like 'TEST%' or sn='usb';delete from dme_bio_user where sn like 'TEST%';delete from dme_bio_key where label like 'Test%';delete from dme_staff where email like 'bio-%@example.org'");
 srv.close();fs.rmSync(dir,{recursive:true,force:true})})();
