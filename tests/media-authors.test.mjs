import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {validateAuthor,createMediaAuthorsHandler} from '../.test-media/media-entry.js';
const actor={role:'coordinator',districtId:'118',active:true};
test('server enforces current district, active approval and valid full names',()=>{
 assert.deepEqual(validateAuthor(actor,{groupId:'118',name:'  Петров   Пётр  '}),{groupId:'118',name:'Петров Пётр'});
 for(const value of [{groupId:'119',name:'Петров Пётр'},{groupId:'hq',name:'Петров Пётр'},{groupId:'118',name:'=IMPORTDATA(test)'},{groupId:'118',name:'Петров'}])assert.throws(()=>validateAuthor(actor,value));
 for(const profile of [{...actor,active:false},{...actor,pending:true},{...actor,role:'member'}])assert.throws(()=>validateAuthor(profile,{groupId:'118',name:'Петров Пётр'}));
 assert.equal(validateAuthor({...actor,role:'staff'},{groupId:'119',name:'Петров Пётр'}).groupId,'119');
});
test('writer never calls Google for anonymous, wrong-district or unapproved requests; unknown saves are not retried',async()=>{
 let calls=0;
 const handler=createMediaAuthorsHandler({authorize:async token=>token==='valid'?actor:null,apiKey:'public',bridgeUrl:'https://script.google.com/exec',fetcher:async()=>{calls++;throw new Error('network');}});
 const req=(body,token='valid')=>new Request('https://site/media-authors',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(body)});
 assert.equal((await handler(req({action:'add',groupId:'118',name:'Петров Пётр'},'bad'))).status,401);
 assert.equal((await handler(req({action:'add',groupId:'119',name:'Петров Пётр'}))).status,403);assert.equal(calls,0);
 assert.equal((await handler(req({action:'add',groupId:'118',name:'Петров Пётр'}))).status,502);assert.equal(calls,1);
});
function bridge(profile=actor,options={}){
 const rows=options.rows??[['118 округ',1,'','Иванов Иван'],['119 округ',1,'','Петров Пётр'],['Штаб',1,'','Штабный Сотрудник']];let writes=0;
 const sheet={getDataRange:()=>({getValues:()=>rows.map(r=>r.slice())}),insertRowBefore:n=>{rows.splice(n-1,0,['','','','']);writes++;},getRange:(r,c)=>({setValue:value=>{rows[r-1][c-1]=value;writes++;},setValues:values=>{values.forEach((line,i)=>line.forEach((value,j)=>rows[r-1+i][c-1+j]=value));writes++;}})};
 const context=vm.createContext({ContentService:{createTextOutput:text=>({setMimeType:()=>JSON.parse(text)}),MimeType:{JSON:'json'}},UrlFetchApp:{fetch:url=>({getResponseCode:()=>200,getContentText:()=>JSON.stringify(url.includes('/auth/')?{id:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'}:[{data:profile}])})},LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>{}})},SpreadsheetApp:{openById:()=>({getSheetByName:title=>title==='Авторы'?sheet:{getDataRange:()=>({getValues:()=>options.source??[['ФИО','Канал/группа'],['Сидоров И.','Иван Сидоров'],['Сидоров И.','Сидоров говорит']]})}}),flush:()=>{}},Utilities:{},Error});
 vm.runInContext(readFileSync('docs/media-authors-bridge.gs','utf8'),context);
 const post=(groupId,name,extra={})=>context.doPost({postData:{contents:JSON.stringify({token:'x'.repeat(50),apiKey:'public',groupId,name,...extra})}});
 return {rows,post,writes:()=>writes,status:()=>context.doGet({parameter:{action:'status'}})};
}
test('Google bridge rechecks roles independently, inserts inside the right block and avoids duplicate retry',()=>{
 const b=bridge(); assert.equal(b.post('119','Новый Автор').ok,undefined);assert.equal(b.writes(),0);
 assert.equal(b.post('118','Новый Автор').ok,true);assert.equal(b.rows[0][1],2);assert.equal(b.rows[1][3],'Новый Автор');assert.equal(b.rows[2][0],'119 округ');assert.equal(b.rows[2][3],'Петров Пётр');
 const count=b.writes();assert.equal(b.post('118','Новый Автор').exists,true);assert.equal(b.writes(),count);
 assert.equal(bridge({...actor,pending:true}).post('118','Новый Автор').ok,undefined);
});
test('assignment writes the full name, source aliases, exact channels and youth cohort into the same Google row',()=>{
 const b=bridge();assert.equal(b.status().version,2);
 const input={action:'assign',sourceName:'Сидоров И.',channels:['Иван Сидоров','Сидоров говорит'],cohort:'youth'};
 const result=b.post('118','Сидоров Иван',input);assert.equal(result.matched,true);assert.equal(result.exists,false);
 assert.deepEqual(b.rows[1].slice(3,7),['Сидоров Иван','Сидоров И.','Иван Сидоров\nСидоров говорит','Молодёжка']);
 assert.equal(b.rows[0][1],2);assert.equal(b.rows[2][0],'119 округ');
 const length=b.rows.length;assert.equal(b.post('118','Иван Сидоров',input).exists,true);assert.equal(b.rows.length,length);
 assert.equal(b.post('118','Сидоров Иван',{cohort:'adult'}).ok,undefined);assert.equal(b.rows[1][6],'Молодёжка');
});
test('Google rejects fabricated channels and aliases already owned by another person without writing',()=>{
 const input={action:'assign',sourceName:'Сидоров И.',channels:['Иван Сидоров']};
 const fake=bridge();assert.equal(fake.post('118','Сидоров Иван',{...input,channels:['Чужой канал']}).ok,undefined);assert.equal(fake.writes(),0);
 const conflict=bridge(actor,{rows:[['118 округ',1,'','Иванов Иван'],['119 округ',1,'','Сидоров Иван','Сидоров И.','Иван Сидоров']]});
 assert.equal(conflict.post('118','Новый Автор',input).ok,undefined);assert.equal(conflict.writes(),0);
 assert.equal(fake.post('119','Сидоров Иван',input).ok,undefined);assert.equal(fake.writes(),0);
});
test('server never claims an assignment succeeded when an old Google endpoint only confirms the name',async()=>{
 let calls=0;
 const handler=createMediaAuthorsHandler({authorize:async()=>actor,apiKey:'public',bridgeUrl:'https://script.google.com/exec',fetcher:async()=>{calls++;return Response.json({ok:true,name:'Сидоров Иван',groupId:'118'});}});
 const response=await handler(new Request('https://site/media-authors',{method:'POST',headers:{authorization:'Bearer valid'},body:JSON.stringify({action:'assign',name:'Сидоров Иван',groupId:'118',sourceName:'Сидоров И.',channels:['Иван Сидоров']})}));
 assert.equal(response.status,502);assert.equal(calls,1);assert.notEqual((await response.json()).saved,true);
});
