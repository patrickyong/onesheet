// Gantt pane: detection, dragging, dependencies, formulas, row and column changes. Run: node tests/gantt.test.js
const {chromium}=require('playwright'),path=require('path'),F=require('url').pathToFileURL(path.join(__dirname,'..','onesheet.html')).href,SHOT=process.env.SHOTS;let n=0,bad=0;
const eq=(l,a,b)=>{n++;if(JSON.stringify(a)!==JSON.stringify(b)){bad++;console.log('FAIL',l,'got',JSON.stringify(a),'want',JSON.stringify(b))}};
(async()=>{const b=await chromium.launch(),p=await b.newPage({viewport:{width:1280,height:640}});p.setDefaultTimeout(4000);p.on('pageerror',e=>{bad++;console.log('ERR',e.stack.slice(0,500))});await p.goto(F);
const W=()=>p.waitForTimeout(120),raw=a=>p.evaluate(a=>onesheet.raw(a),a),text=a=>p.evaluate(a=>onesheet.text(a),a),shot=f=>SHOT&&p.screenshot({path:path.join(SHOT,f+'.png')}),undo=async()=>{await p.evaluate(()=>onesheet.undo());await W()};
const G=()=>p.evaluate(()=>onesheet.doc().sheets[onesheet.doc().active].gantt);
// position of a bar: x from the day, y from the row (default heights)
const bar=async(row,day,zoom=28)=>p.evaluate(([row,day,z])=>{const s=document.getElementById('gscr'),r=s.getBoundingClientRect(),o=window.__o;return[r.left+(day-o)*z-s.scrollLeft,r.top+40+(row-1)*25+12-document.getElementById('scr').scrollTop]},[row,day,zoom]);
const drag=async(x,y,dx)=>{await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+dx/2,y,{steps:3});await p.mouse.move(x+dx,y,{steps:3});await p.mouse.up();await W()};
await p.click('#tabs button:has-text("Project")');await W();await shot('g1');eq('sample has a chart',(await G()).start,'B');
const D=46390; // a Monday far enough from today's date to keep the timeline start predictable
const rows=[['Task','Start','End','Done','Depends on'],['One',D,D+2,.5,''],['Two',D+3,D+5,0,'One'],['Three',D+6,'',0,'two'],['Four',D+10,D+11,0,'Two, nope'],['Five','','',0,'']],cells={};rows.forEach((l,r)=>l.forEach((v,c)=>{if(v!=='')cells['ABCDE'[c]+(r+1)]=v}));
const load=async(extra={})=>{await p.evaluate(j=>onesheet.load(j),{format:'onesheet/workbook',sheets:[{name:'P',cells:{...cells,...extra},styles:[['B2:C9',{nf:'yyyy-mm-dd'}]]}]});await p.evaluate(()=>onesheet.select('A2'));await p.click('#t-gantt');await p.click('[data-z=day]');await W();
await p.evaluate(D=>{ // timeline start: 4 days of padding, then back to Monday; also covers today when it is close
 const now=Math.floor(Date.now()/864e5-new Date().getTimezoneOffset()/1440)+25569;let a=D,b=D+11;if(now>a-45&&now<b+45)a=Math.min(a,now);a-=4;a-=((new Date((a-25569)*864e5)).getUTCDay()+6)%7;window.__o=a},D)};
await load();const g=await G();eq('detected',[g.header,g.task,g.start,g.end,g.progress,g.depends],[1,'A','B','C','D','E']);await shot('g2');
let[x,y]=await bar(2,D+1);await drag(x+10,y,28);eq('move pushes dependents',[await raw('B2'),await raw('C2'),await raw('B3'),await raw('C3'),await raw('B4'),await raw('B5')],[D+1,D+3,D+4,D+6,D+6,D+10]);await undo();eq('one undo',[await raw('B2'),await raw('B3')],[D,D+3]);
[x,y]=await bar(3,D+6);await drag(x-3,y,56);eq('stretch end',[await raw('B3'),await raw('C3'),await raw('B4')],[D+3,D+7,D+7]);await undo();
[x,y]=await bar(3,D+3);await drag(x+2,y,28);eq('drag start',[await raw('B3'),await raw('C3')],[D+4,D+5]);await undo();
[x,y]=await bar(4,D+6);await drag(x+14,y,28);eq('milestone',[await raw('B4'),await raw('C4')===undefined],[D+7,true]);await undo();
[x,y]=await bar(6,D+2);await drag(x+5,y,56);eq('draw a new bar',[await text('B6'),await raw('C6')],[await p.evaluate(d=>new Date((d-25569)*864e5).toISOString().slice(0,10),D+2),D+4]);await undo();
[x,y]=await bar(5,D+10);await p.mouse.move(x+14,y);await W();eq('missing task named',(await p.textContent('#gtip')).includes('“nope”'),true);
// push off
await p.click('[data-g=more]');await p.click('#pop .it:has-text("Move dependent")');[x,y]=await bar(2,D+1);await drag(x+10,y,28);eq('push off',[await raw('B2'),await raw('B3')],[D+1,D+3]);await shot('g3');await undo();
// formulas are kept
await load({B3:'=C2+1',C3:'=B3+2'});[x,y]=await bar(3,D+4);await drag(x+5,y,56);eq('formula kept',[await raw('B3'),(await p.textContent('#toasts')).includes('formula')],['=C2+1',true]);
[x,y]=await bar(2,D+1);await drag(x+10,y,28);eq('through formulas',[await p.evaluate(()=>onesheet.get('B3')),await raw('B4')],[D+4,D+6]);
// circle
await load({E2:'Two'});[x,y]=await bar(2,D+1);await drag(x+10,y,56);eq('circle ends',(await p.textContent('#toasts')).includes('circle'),true);
// structure, save, zoom, hide, find columns after insert
await load();await p.evaluate(()=>onesheet.select('A1:A1'));const r=await p.evaluate(()=>{const e=document.getElementById('scr').getBoundingClientRect();return[e.left+100,e.top+52]});await p.mouse.click(r[0],r[1],{button:'right'});await p.click('#pop .it:has-text("Insert column left")');await W();eq('column insert',[(await G()).task,(await G()).start],['B','C']);await undo();
await p.mouse.click(r[0],r[1],{button:'right'});await p.click('#pop .it:has-text("Insert row above")');await W();eq('row insert',(await G()).header,2);await undo();
for(const z of['week','month']){await p.click(`[data-z=${z}]`);await W();await shot('g-'+z)}eq('zoom saved',(await G()).zoom,'month');eq('round trip',await p.evaluate(()=>{const a=JSON.stringify(onesheet.doc());onesheet.load(JSON.parse(a));return JSON.stringify(onesheet.doc())===a}),true);
await p.click('[data-g=x]');await W();eq('hidden',await p.isHidden('#gantt'),true);
// no table: offer a plan
await p.click('#add');await W();await p.click('#t-gantt');await p.click('#dlg button:has-text("New project plan")');await W();eq('new plan',[await raw('A2'),await p.isVisible('#gantt'),await p.evaluate(()=>onesheet.get('D2'))],['Research',true,5]);await shot('g4');
// scrolling stays aligned
await p.mouse.move(1000,300);await p.mouse.wheel(0,500);await p.waitForTimeout(250);eq('scroll sync',await p.evaluate(()=>[scr.scrollTop>400,Math.abs(scr.scrollTop-gscr.scrollTop)<2]),[true,true]);
const q=await b.newPage({viewport:{width:390,height:760},colorScheme:'dark'});q.on('pageerror',e=>{bad++;console.log('ERR',e.stack.slice(0,500))});await q.goto(F);await q.click('#tabs button:has-text("Project")');await q.waitForTimeout(200);if(SHOT)await q.screenshot({path:path.join(SHOT,'g5.png')});
console.log(n,'checks',bad,'failed');await b.close();process.exit(bad?1:0)})().catch(e=>{console.log('CRASH',e.message.slice(0,600));process.exit(1)})
