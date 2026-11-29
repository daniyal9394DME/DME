/* The phone-notification sender (source/supabase/functions/dme-push/index.ts) run for real against the test database
   and a stand-in push service: it asks dme_push_pending, sends each notification encrypted and signed with the VAPID
   keys, records what was sent (dme_push_done), and removes a device the push service says is gone.
   Skipped unless PGURL is set (see public-form.js). */
const path=require('path'),fs=require('fs'),http=require('http'),https=require('https'),crypto=require('crypto'),{execFileSync}=require('child_process');
const expect=(ok,what)=>{if(!ok)console.log('ERR expected:',what);else console.log('ok:',what)};
const PG=process.env.PGURL;if(!PG){console.log('skipped: set PGURL to a test database loaded with 02_pilot_setup.sql');process.exit(0)}
const sql=q=>execFileSync('psql',[PG,'-q','-t','-A','-v','ON_ERROR_STOP=1','-f','-'],{encoding:'utf8',input:q+';'}).trim();
const webpush=require(path.join(__dirname,'node_modules','web-push'));
(async()=>{
 // the sender, as Supabase runs it, with the library import pointed at the local copy
 const src=fs.readFileSync(path.join(__dirname,'..','supabase','functions','dme-push','index.ts'),'utf8').replace('import webpush from "npm:web-push@3.6.7";','');
 const tmp=path.join(__dirname,'out','dme-push-test.ts');fs.mkdirSync(path.dirname(tmp),{recursive:true});fs.writeFileSync(tmp,src);
 const mod=await import(require('url').pathToFileURL(tmp)+'?'+Date.now());
 // a device's keys, as a browser makes them
 const ecdh=crypto.createECDH('prime256v1');ecdh.generateKeys();const b64=b=>Buffer.from(b).toString('base64url');
 const keys={p256dh:b64(ecdh.getPublicKey()),auth:b64(crypto.randomBytes(16))};
 // stand-in push service: device "ok" accepts, device "gone" answers 410
 /* a temporary certificate: push services are https only */
 const kd=path.join(__dirname,'out','tls');fs.mkdirSync(kd,{recursive:true});
 execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',kd+'/k.pem','-out',kd+'/c.pem','-days','1','-subj','/CN=127.0.0.1'],{stdio:'ignore'});
 process.env.NODE_TLS_REJECT_UNAUTHORIZED='0';
 const got=[];const srv=https.createServer({key:fs.readFileSync(kd+'/k.pem'),cert:fs.readFileSync(kd+'/c.pem')},(q,s)=>{let b=[];q.on('data',c=>b.push(c));q.on('end',()=>{got.push({path:q.url,h:q.headers,len:Buffer.concat(b).length});s.statusCode=q.url.includes('gone')?410:201;s.end()})});
 await new Promise(r=>srv.listen(0,r));const port=srv.address().port;
 // stand-in for Supabase's REST endpoint, answering from the test database
 const api=http.createServer((q,s)=>{let b='';q.on('data',c=>b+=c);q.on('end',()=>{try{const fn=q.url.split('/').pop();const out=fn==='dme_push_pending'?sql('select dme_push_pending()'):sql(`select dme_push_done('${JSON.parse(b).p?JSON.stringify(JSON.parse(b).p).replace(/'/g,"''"):'[]'}'::jsonb)`);s.setHeader('content-type','application/json');s.end(out)}catch(e){s.statusCode=500;s.end(String(e))}})});
 await new Promise(r=>api.listen(0,r));const aport=api.address().port;
 // test data: one staff member with two devices, one new observership application
 sql(`delete from dme_push_subs;delete from dme_push_sent;delete from dme_push_queue;delete from dme_records where coll in ('visitors') or (coll='meta' and id='staff')`);
 sql(`insert into dme_records(coll,id,ord,data) values('meta','staff',0,'[{"name":"Dr. Director","email":"dir@example.org","role":"Admin","sections":[]}]')`);
 for(const d of ['ok','gone'])sql(`insert into dme_push_subs(endpoint,email,sub,kinds,created) values('https://127.0.0.1:${port}/${d}','dir@example.org','${JSON.stringify({endpoint:`https://127.0.0.1:${port}/${d}`,keys})}','{obs_new}',now()-interval '1 hour')`);
 sql(`insert into dme_records(coll,id,ord,data) values('visitors','VP1',0,jsonb_build_object('kind','obs','name','Test Observer','unit','CCU','regAt',to_char(now() at time zone 'utc','YYYY-MM-DD"T"HH24:MI:SS"Z"')))`);
 const v=webpush.generateVAPIDKeys();
 const env={SUPABASE_URL:`http://127.0.0.1:${aport}`,SUPABASE_SERVICE_ROLE_KEY:'test',VAPID_PUBLIC_KEY:v.publicKey,VAPID_PRIVATE_KEY:v.privateKey,VAPID_SUBJECT:'mailto:test@example.org'};
 expect((await mod.run({...env,VAPID_PRIVATE_KEY:''},webpush)).error,'without the keys it says which secrets are missing');
 const r1=await mod.run(env,webpush);
 expect(r1.sent===1&&r1.failed===1,'sent to the working device, failed on the dead one: '+JSON.stringify(r1));
 const okReq=got.find(g=>g.path==='/ok');
 expect(okReq&&okReq.h['content-encoding']==='aes128gcm'&&/^vapid t=.+, k=/.test(okReq.h.authorization||'')&&okReq.len>100,'the notification is encrypted and signed with the VAPID keys');
 expect(sql(`select count(*) from dme_push_sent where nid='obs_new:VP1'`)==='1','recorded as sent');
 expect(sql(`select string_agg(endpoint,',') from dme_push_subs`)===`https://127.0.0.1:${port}/ok`,'the dead device is removed, the working one kept');
 const r2=await mod.run(env,webpush);expect(r2.sent===0&&r2.failed===0,'nothing is sent twice');
 // the project's newer secret key (sb_secret_...) is used when there, sent as apikey only
 const seen=[];const f=(u,o)=>{seen.push(o.headers);return Promise.resolve(new Response('[]',{status:200}))};
 await mod.run({...env,SUPABASE_SERVICE_ROLE_KEY:'eyJold',SUPABASE_SECRET_KEYS:'{"default":"sb_secret_new"}'},webpush,f);
 expect(seen[0].apikey==='sb_secret_new'&&!seen[0].Authorization,'uses the newer secret key, in apikey only');
 seen.length=0;await mod.run({...env,SUPABASE_SERVICE_ROLE_KEY:'eyJold',SUPABASE_SECRET_KEYS:undefined},webpush,f);
 expect(seen[0].apikey==='eyJold'&&seen[0].Authorization==='Bearer eyJold','falls back to the older key, as a token');
 // browsers (the app's Check and Test buttons) can read its answer
 const pre=await mod.handle(new Request('https://x/functions/v1/dme-push',{method:'OPTIONS'}),env,webpush);
 expect(pre.status===200&&pre.headers.get('access-control-allow-origin')==='*'&&/content-type/.test(pre.headers.get('access-control-allow-headers')||''),'answers the browser\'s permission check (CORS)');
 const res=await mod.handle(new Request('https://x/functions/v1/dme-push',{method:'POST',body:'{}'}),env,webpush);const jb=await res.json();
 expect(res.status===200&&res.headers.get('access-control-allow-origin')==='*'&&jb.sent===0,'its answer can be read by the app');
 sql(`delete from dme_push_subs;delete from dme_push_sent;delete from dme_records where coll='visitors' and id='VP1'`);
 srv.close();api.close();
})().catch(e=>{console.log('ERR',e.message);process.exit(1)});
