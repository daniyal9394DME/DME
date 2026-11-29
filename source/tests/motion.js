const path=require('path');const N=path.join(__dirname,'node_modules')+'/';const U='file://'+path.join(__dirname,'..','dist','ric-dme-office.html');const OUT=path.join(__dirname,'out')+'/';require('fs').mkdirSync(OUT,{recursive:true});
/* Smoother movement (p70): pages rise in only when the page changes; side panels slide in and out (the closing picture
   cannot be found by code or tests, and goes away); a redrawn panel does not slide again; the phone menu dims gradually;
   messages fade out; My preferences → Animations Off, and devices asking for less movement, turn it all off. */
const expect=(ok,what)=>{if(!ok)console.log('ERR expected:',what);else console.log('ok:',what)};
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();
const R={'qrcode-generator@1.4.4/qrcode.js':'qrcode-generator/qrcode.js','jspdf.umd.min.js':'jspdf/dist/jspdf.umd.min.js','xlsx/0.18.5/xlsx.full.min.js':'xlsx/dist/xlsx.full.min.js'};
const open=async(o)=>{const ctx=await b.newContext({viewport:{width:1366,height:900},...o});for(const[k,v] of Object.entries(R))await ctx.route('**/'+k,r=>r.fulfill({path:N+v,contentType:'application/javascript'}));
 await ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));const d=await ctx.newPage();d.on('pageerror',e=>console.log('ERR',e.message));await d.goto(U);await d.waitForTimeout(1500);return d};
const anims=d=>d.evaluate(()=>[...document.querySelectorAll('#main > *')].reduce((n,e)=>n+e.getAnimations().length,0));
let d=await open({});
expect(await d.evaluate(()=>document.documentElement.classList.contains('fx')),'animations on by default');
// pages
await d.evaluate(()=>{location.hash='#tasks'});await d.waitForTimeout(30);expect(await anims(d)>0,'a new page rises in');
await d.waitForTimeout(700);expect(await anims(d)===0,'and the movement ends');
await d.evaluate(()=>render());expect(await anims(d)===0,'redrawing the same page does not move it');
// side panel: slides in, closing leaves nothing findable, the picture goes away
await d.click('[data-act="prefs"]');await d.waitForTimeout(30);
expect(await d.evaluate(()=>document.querySelector('#overlay .sheet').getAnimations().length===1),'the side panel slides in');
await d.waitForTimeout(500);await d.click('.sheet header [data-act="close"]');await d.waitForTimeout(30);
expect(await d.evaluate(()=>!document.querySelector('.sheet')&&!document.querySelector('#sheetform')&&!document.querySelector('.scrim')),'once closed, no code can find the panel');
expect(!(await d.isVisible('.sheet')),'and tests do not see it');
expect(await d.evaluate(()=>!!document.getElementById('fx-ghosts')&&document.getElementById('fx-ghosts').getBoundingClientRect().width>0),'its picture slides away');
await d.waitForTimeout(600);expect(await d.evaluate(()=>{const h=document.getElementById('fx-ghosts');return h.shadowRoot===null&&h.getBoundingClientRect&&true}),'the picture is in a closed shadow root');
// a panel redrawn in place does not slide again
await d.evaluate(()=>{openSheet('One','<p>1</p>',()=>true)});await d.waitForTimeout(500);
await d.evaluate(()=>{openSheet('Two','<p>2</p>',()=>true)});await d.waitForTimeout(20);
expect(await d.evaluate(()=>document.querySelector('#overlay .sheet').getAnimations().length===0&&document.querySelector('#overlay .scrim').getAnimations().length===0),'one panel replacing another: no second slide');
await d.evaluate(()=>closeSheet());await d.waitForTimeout(500);
// bell list redrawn after "Mark all as read": no second pop
await d.click('#bellbtn');await d.waitForTimeout(20);expect(await d.evaluate(()=>document.querySelector('.ntpanel').getAnimations().length===1),'the bell list pops in');
await d.waitForTimeout(400);await d.evaluate(()=>ntPanel());expect(await d.evaluate(()=>document.querySelector('.ntpanel').getAnimations().length===0),'redrawn bell list stays still');
await d.keyboard.press('Escape');await d.waitForTimeout(300);
// toast fades and is removed
await d.evaluate(()=>toast('Hello'));await d.waitForTimeout(2700);expect(await d.evaluate(()=>{const t=document.querySelector('.toast');return !!t&&t.classList.contains('fx-out')}),'the message fades out');
await d.waitForTimeout(400);expect(await d.evaluate(()=>!document.querySelector('.toast')),'and is removed');
// section buttons, Settings groups
await d.evaluate(()=>{location.hash='#settings'});await d.waitForTimeout(700);
await d.click('main .st-tab[data-sttab="trainees"]');await d.waitForTimeout(30);
expect(await d.evaluate(()=>[...document.querySelectorAll('main .st-grp:not([hidden]) > .panel')].some(p=>p.getAnimations().length)),'a Settings group fades in');
// phone menu: the page behind dims gradually
await d.setViewportSize({width:390,height:844});await d.waitForTimeout(300);
await d.click('[data-act="navtoggle"]');await d.waitForTimeout(60);
const op=await d.evaluate(()=>+getComputedStyle(document.querySelector('.navscrim')).opacity);expect(op>0&&op<1,'phone menu: the page behind dims gradually ('+op+')');
await d.waitForTimeout(500);expect(await d.evaluate(()=>+getComputedStyle(document.querySelector('.navscrim')).opacity)===1,'then fully');
await d.screenshot({path:OUT+'motion-phone-menu.png'});
await d.click('.navscrim',{position:{x:370,y:400}});await d.waitForTimeout(500);expect(await d.evaluate(()=>getComputedStyle(document.querySelector('.navscrim')).visibility)==='hidden','closing the menu: the dim goes and stops catching taps');
await d.setViewportSize({width:1366,height:900});
// My preferences → Animations Off
await d.click('[data-act="prefs"]');await d.waitForTimeout(500);expect(await d.isVisible('#fx-pref'),'Animations in My preferences');
await d.click('#fx-pref label:has([value="off"]) span');await d.waitForTimeout(100);
expect(await d.evaluate(()=>!document.documentElement.classList.contains('fx')&&localStorage.getItem('ric-dme-motion')==='off'),'Off is kept on this device');
await d.click('.sheet header [data-act="close"]');await d.waitForTimeout(20);
await d.evaluate(()=>{location.hash='#tasks'});await d.waitForTimeout(30);expect(await anims(d)===0,'Off: pages change at once');
await d.click('[data-act="prefs"]');await d.waitForTimeout(30);expect(await d.evaluate(()=>document.querySelector('#overlay .sheet').getAnimations().length===0),'Off: panels open at once');
await d.click('[data-act="prefs-reset"]');await d.waitForTimeout(100);expect(await d.evaluate(()=>document.documentElement.classList.contains('fx')),'Reset to the usual settings turns them back on');
await d.context().close();
// a device asking for less movement
d=await open({reducedMotion:'reduce'});
expect(await d.evaluate(()=>!document.documentElement.classList.contains('fx')),'device asks for less movement: off');
await d.evaluate(()=>{location.hash='#tasks'});await d.waitForTimeout(30);expect(await anims(d)===0,'and pages change at once');
await d.click('[data-act="prefs"]');await d.waitForTimeout(100);expect(await d.isChecked('#fx-pref [value="off"]'),'preferences show Off');
await d.click('#fx-pref label:has([value="auto"]) span');await d.waitForTimeout(100);expect(await d.evaluate(()=>document.documentElement.classList.contains('fx')&&localStorage.getItem('ric-dme-motion')==='on'),'choosing Smooth turns them on for this device');
await b.close()})();
