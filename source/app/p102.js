/* =====================================================================
   p102 · DETAILED FEEDBACK FORMS (trainees on supervisors and training;
   supervisors on their PGTs), built from what CPSP, UHS and PMDC ask of
   supervisors and trainees, and from the validated international
   questionnaires (SETQ, Maastricht Clinical Teaching Questionnaire, UK GMC
   National Training Survey, CanMEDS/ACGME in-training evaluations,
   CPSP Mini-CEX and DOPS).
   - tfDetQ(): anonymous trainee form. Keys of the short form are kept where
     the meaning is the same (sup_all, dep_all, wb_bully, ...), so results of
     older rounds still line up.
   - sfDetQ(): supervisor's form on each PGT, by the six core competencies
     (UHS) and CPSP's quarterly-feedback items; keeps "all" (overall) and
     "concern" (flag).
   - These become the standard questions; the short ones stay available
     (tfShortQ, sfShortQ). The question editors get "Detailed form" and
     "Short form" buttons. Rounds already made keep their own questions.
   ===================================================================== */
const tfShortQ=tfDefQ,sfShortQ=sfDefQ;
function tfDetQ(){const AG=TF_AG,PE=TF_PE;
 const S1="Your supervisor: availability and supervision",S2="Your supervisor: teaching, feedback and assessment",S3="Your supervisor: research, conduct and overall",
  S4="Your department and training post",S5="Teaching programme",S6="Wellbeing, safety and the DME&T office";
 const q=(k,t,o)=>Q(k,t,"scale",{...AG,req:true,...o});
 return[
 q("sup_avail","Is available and easy to reach when you need guidance, including during calls and emergencies",{section:S1}),
 q("sup_meet","Meets you regularly to review your progress (at least once every three months)",{section:S1}),
 q("sup_safe","Supervises you closely enough for the patients and procedures you are given",{section:S1}),
 q("sup_esc","You feel comfortable calling them for help at any time, day or night",{section:S1}),
 q("sup_goals","Has agreed clear learning goals with you for this stage of your training",{section:S1}),
 q("sup_teach","Teaches and explains during ward rounds, clinics and procedures",{section:S2}),
 q("sup_obs","Watches you assess patients or do procedures and shows you how to improve (for example Mini-CEX, DOPS)",{section:S2}),
 q("sup_fb","Gives timely, specific feedback: what you did well and what to improve",{section:S2}),
 q("sup_reason","Asks you to explain your clinical reasoning and decisions",{section:S2}),
 q("sup_ind","Gives you more responsibility step by step as your skills grow",{section:S2}),
 q("sup_log","Checks and verifies your e-log or logbook entries on time",{section:S2}),
 q("sup_assess","Assesses you fairly, and quarterly reports reflect your real performance",{section:S2}),
 q("sup_res","Guides your synopsis, dissertation or research papers",{section:S3}),
 q("sup_ws","Makes sure you can attend the mandatory workshops and courses",{section:S3}),
 q("sup_role","Is a good role model as a doctor and as a teacher",{section:S3}),
 q("sup_resp","Treats you with respect, and does not humiliate you in front of patients or staff",{section:S3}),
 q("sup_fair","Treats all trainees fairly, whatever their gender, background or year",{section:S3}),
 Q("sup_all","Overall, your supervisor as a trainer","scale",{...PE,req:true,section:S3}),
 Q("sup_best","What does your supervisor do well?","para",{section:S3,d:"Optional. Please do not write your name."}),
 Q("sup_c","What should your supervisor do differently?","para",{section:S3,d:"Optional. Please do not write your name."}),
 q("dep_ind","You had a proper induction when you joined (duties, roster, protocols, who to call)",{section:S4}),
 q("dep_case","You see enough patients, and enough variety, to learn",{section:S4}),
 q("dep_hands","You get to do procedures yourself, with supervision",{section:S4}),
 q("dep_areas","You get enough time in the areas your curriculum needs (wards, OPD, emergency, critical care, labs or theatre)",{section:S4}),
 q("dep_load","Workload and duty hours are reasonable",{section:S4}),
 q("dep_rest","You get rest after night duty or calls, as the roster says",{section:S4}),
 q("dep_hand","Handover between shifts is safe and complete",{section:S4}),
 q("dep_team","Consultants, seniors, colleagues and nurses are supportive",{section:S4}),
 q("dep_facil","Equipment, books, internet and a place to study are available",{section:S4}),
 Q("dep_all","Overall, training in your department","scale",{...PE,req:true,section:S4}),
 Q("dep_c","Comments about your department","para",{section:S4,d:"Optional."}),
 q("tp_reg","Teaching sessions happen as planned",{section:S5}),
 q("tp_time","You are allowed to leave ward work to attend teaching",{section:S5}),
 q("tp_use","Teaching sessions help you in your exams and practice",{section:S5}),
 q("tp_ws","Workshops (ACLS, BLS, research methods and others) meet your needs",{section:S5}),
 Q("tp_more","What would you like more of?","cb",{opts:["Case presentations","Journal club","Exam preparation","Hands-on skills","Research methods","Communication skills","Echo, ECG and imaging"],other:true,section:S5,d:"Tick all that apply"}),
 Q("wb_cope","How are you coping with training at the moment?","scale",{minL:"Struggling",maxL:"Coping well",req:true,section:S6}),
 Q("wb_burn","How often do you feel worn out or burnt out because of work?","mc",{opts:["Never","Sometimes","Often","Always"],req:true,section:S6}),
 q("wb_safe","You can raise a concern about patient safety or training without fear",{section:S6}),
 Q("wb_bully","In the last 3 months, have you faced bullying, harassment or discrimination at work?","mc",{opts:["No","Yes","Prefer not to say"],req:true,section:S6}),
 Q("wb_by","Who was it from?","cb",{opts:["Supervisor","Other consultants","Senior PGTs","Colleagues","Nurses or staff","Patients or attendants"],other:true,section:S6,d:"Tick all that apply. This stays anonymous.",show:[{k:"wb_bully",v:["Yes"]}]}),
 q("wb_pay","Your stipend is paid on time",{section:S6}),
 q("dme_help","The DME&T office helps when you need it",{section:S6}),
 Q("wb_rec","Would you recommend this training post to a friend?","mc",{opts:["Yes","Not sure","No"],req:true,section:S6}),
 Q("wb_c","Anything else the DME&T office should know","para",{section:S6,d:"Optional. Please do not write your name."})]}
function sfDetQ(){const S1="Patient care and clinical skills",S2="Medical knowledge",S3="Communication",S4="Professionalism",S5="Training progress",S6="Overall";
 const EX={minL:"Well below expected for the year",maxL:"Well above expected for the year"};
 const q=(k,t,o)=>Q(k,t,"scale",{...EX,req:true,...o});
 return[
 q("hx","History taking and physical examination",{section:S1}),
 q("judg","Clinical judgement: diagnosis, investigations and management plans",{section:S1}),
 q("skill","Procedural skills expected for the year of training",{section:S1}),
 q("emerg","Handling of emergencies and very ill patients",{section:S1}),
 q("safety","Patient safety: knows own limits and asks for help in time",{section:S1}),
 q("knw","Knowledge of the specialty for the year of training",{section:S2}),
 q("ebm","Use of guidelines and evidence in patient care",{section:S2}),
 q("comm","Communication with patients and attendants (consent, counselling, breaking bad news)",{section:S3}),
 q("notes","Medical records: notes, discharge summaries and handover",{section:S3}),
 q("present","Case presentations and teaching of juniors",{section:S3}),
 q("punct","Punctuality and attendance",{section:S4}),
 q("resp","Reliability on duty: completes tasks and stays until handover",{section:S4}),
 q("ethic","Honesty, integrity and patient confidentiality",{section:S4}),
 q("team","Teamwork with colleagues, nurses and staff",{section:S4}),
 q("fbk","Accepts feedback and acts on it",{section:S4}),
 q("log","E-log or logbook kept up to date, with genuine entries",{section:S5}),
 Q("wpba","Workplace-based assessments this quarter (Mini-CEX, DOPS, case-based discussion)","mc",{opts:["All done","Some done","None done"],req:true,section:S5}),
 q("res","Research on schedule (synopsis, dissertation or papers)",{section:S5}),
 Q("ws","Mandatory workshops for this stage of training","mc",{opts:["Completed","Partly completed","Not completed","Not due yet"],req:true,section:S5}),
 q("all","Overall performance compared with the level expected for the year",{section:S6}),
 Q("level","How much supervision does this PGT need now?","mc",{opts:["Close supervision for most work","Supervision for complex work","Distant supervision (can be called)","Ready to work independently"],req:true,section:S6}),
 Q("concern","Do you have a concern about this PGT that the DME&T office should know?","mc",{opts:["No","Yes"],req:true,section:S6}),
 Q("concern_d","What is the concern?","para",{req:true,section:S6,show:[{k:"concern",v:["Yes"]}]}),
 Q("strength","Strengths","para",{section:S6,d:"Optional."}),
 Q("improve","Areas to improve, and what you have agreed with the PGT","para",{section:S6,d:"Optional."}),
 Q("talked","Have you discussed this feedback with the PGT?","mc",{opts:["Yes","Not yet"],req:true,section:S6})]}
/* the detailed forms are now the standard ones ("Reset to standard" and a first round) */
tfDefQ=function(){return tfDetQ()};sfDefQ=function(){return sfDetQ()};
/* the question editors: choose the detailed or the short form */
const FQ_SETS={tf:{det:tfDetQ,short:tfShortQ},sf:{det:sfDetQ,short:sfShortQ}};
function fqSetBar(){if(!["tfedit","sfedit"].includes(route.v)||!UI.fd)return;const main=document.getElementById("main");if(!main||main.querySelector("#fq-sets"))return;
 const act=main.querySelector(".head .actions");if(!act)return;const n=(UI.fd.qs||[]).length;
 act.insertAdjacentHTML("afterbegin",`<span id="fq-sets" class="fq-sets" role="group" aria-label="Question set"><button class="btn" data-fqset="det" title="${route.v==="tfedit"?"About 45 questions, 10 to 12 minutes":"About 25 questions, 5 to 7 minutes per PGT"}">Detailed form</button><button class="btn" data-fqset="short" title="${route.v==="tfedit"?"About 20 questions, 5 minutes":"About 13 questions, 2 to 3 minutes per PGT"}">Short form</button></span>`)}
{const _r=render;render=function(){const r=_r.apply(this,arguments);try{fqSetBar()}catch(e){console.error(e)}return r}}
document.addEventListener("click",e=>{const b=e.target.closest("[data-fqset]");if(!b||!UI.fd)return;const kind=route.v==="tfedit"?"tf":route.v==="sfedit"?"sf":"";if(!kind||UI.fd.kind!==kind)return;
 e.preventDefault();e.stopPropagation();const set=b.dataset.fqset;const L=FQ_SETS[kind][set]();
 if(!confirm(`Replace these questions with the ${set==="det"?"detailed":"short"} form (${L.length} questions)? Nothing is saved until you press Save.`))return;UI.fd.qs=L;render()},true);
