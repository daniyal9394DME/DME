/* =====================================================================
   P104 · ON LEAVE STILL COUNTS AS AT RIC IN THE FILTERS
   A PGT on leave who is based at RIC (not on rotation, not paused) stays
   in every "At RIC" filter: PGT attendance (Where), Fingerprint machine
   (Who), the enrolment list and Contacts for phone. "On leave until …"
   is shown against the name, so they can be enrolled or followed up as
   soon as the leave ends. "On leave" filters still work as before.
   ===================================================================== */
function bioAtRicLv(p){if(!p)return false;const c=CUR.get(p.id)||cur(p);return!!(c&&c.leave&&!c.departed&&c.pk!=="rot"&&c.pk!=="pause"&&!c.postRot)}
function bioLvTxt(p){const c=CUR.get(p.id)||cur(p);return c&&c.leave?`On leave until ${fd(c.leave.end)}`:""}
const bioWhereLbl=(p,w)=>bioAtRicLv(p)?`At RIC · ${bioLvTxt(p).replace(/^On/,"on")}`:w;

/* PGT attendance: Where = At RIC keeps them; Not at RIC leaves them out */
{const _o=bioWhereOk;bioWhereOk=function(p){const w=UI.bioWh;if(bioAtRicLv(p)){if(w==="ric")return true;if(w==="out")return false}return _o(p)}}
/* the day's reason says until when */
{const _w=bioWhy;bioWhy=function(p,D){const r=_w(p,D);if(r&&/leave$/.test(r)){const lv=DB.leaves.find(l=>l.pid===p.id&&l.start<=D&&l.end>=D);if(lv)return`${r} until ${fd(lv.end)}`}return r}}

/* Fingerprint machine: Who = PGTs at RIC keeps them; the name says on leave */
{const _o=zkWhOk;zkWhOk=function(r){const w=UI.zkWh,p=r&&r.w&&r.w.p;if(p&&bioAtRicLv(p)){if(w==="ric")return true;if(w==="out")return false}return _o(r)}}
{const _z=zkWho;zkWho=function(no){const w=_z(no);if(w&&w.p&&bioAtRicLv(w.p))w.s=(w.s||"")+` · At RIC, ${bioLvTxt(w.p).replace(/^On/,"on")}`;return w}}

/* every PGT attendance view: "On leave until …" by the name of a PGT on leave today */
{const _v=vBio;vBio=function(){const h=_v();return h.replace(/(<a href="#pgt-([^"]+)">[^<]*<\/a><div class="subt">)/g,(m,a,id)=>{const p=DB.pgts.find(x=>x.id===id),c=p&&(CUR.get(p.id)||cur(p));
 return c&&c.leave&&!c.departed?`${a}<span class="pill p-pend lv-tag">${esc(bioLvTxt(p))}</span> `:m})}}
