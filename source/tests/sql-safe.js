const fs=require('fs'),path=require('path');
/* Database scripts: every DELETE and UPDATE says which rows (WHERE). Supabase refuses them otherwise
   ("DELETE requires a WHERE clause"), which a local test database does not catch (Start over, Dec 2026). */
const expect=(ok,what)=>{if(!ok)console.log('ERR expected:',what);else console.log('ok:',what)};
const dir=path.join(__dirname,'..','sql'),bad=[];
fs.readdirSync(dir).filter(f=>/\.sql$/.test(f)&&f!=='00_reset.sql').forEach(f=>{
 const t=fs.readFileSync(path.join(dir,f),'utf8').replace(/--[^\n]*/g,'');
 t.split(';').forEach(st=>{const s=st.replace(/\s+/g,' ').trim(),m=s.match(/\b(delete\s+from|update)\s+(public\.)?(\w+)/i);if(!m)return;
  if(/\bcreate policy\b/i.test(s)||/\bfor\s*$/i.test(s.slice(0,m.index)))return;const rest=s.slice(m.index);if(/^update (or|on)\b/i.test(rest)||/execute function/i.test(s)||/do update/i.test(s)||/\bwhere\b/i.test(rest))return;bad.push(`${f}: ${rest.slice(0,80)}`)})});
expect(!bad.length,'every DELETE and UPDATE in the database scripts has a WHERE'+(bad.length?': '+bad.join(' | '):''));
