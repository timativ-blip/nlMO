import {before,after,beforeEach,test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
let db;
const ids={head:'10000000-0000-0000-0000-000000000001',staff:'10000000-0000-0000-0000-000000000002',coord:'10000000-0000-0000-0000-000000000003',member:'10000000-0000-0000-0000-000000000004',inactive:'10000000-0000-0000-0000-000000000005'};
const post='20000000-0000-0000-0000-000000000001';
async function as(who,fn,role='authenticated'){await db.query("select set_config('request.jwt.claim.sub',$1,false)",[who??'']);await db.exec('set role '+role);try{return await fn();}finally{await db.exec('reset role');}}
const insert=(who,plan='regional',id=post)=>as(who,()=>db.query('insert into media_content_posts(id,plan_key,publish_date,title)values($1,$2,$3,$4)returning *',[id,plan,'2026-12-10','Кейс недели']));
before(async()=>{
 db=new PGlite();
 await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create function auth.uid()returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated,anon;create table profiles(id uuid primary key,data jsonb not null);grant usage on schema public to authenticated,anon;grant select on profiles to authenticated;");
 const hq=readFileSync(new URL('../supabase/migrations/20261111072559_headquarters_workspace.sql',import.meta.url),'utf8');
 await db.exec(hq.slice(0,hq.indexOf('create table public.hq_resources')));
 for(const [name,id]of Object.entries(ids))await db.query('insert into profiles values($1,$2)',[id,JSON.stringify({role:name==='head'?'head':name==='staff'?'staff':name==='member'?'member':'coordinator',active:name!=='inactive',pending:false})]);
 await db.exec(readFileSync(new URL('../supabase/migrations/20261210114857_media_content_calendar.sql',import.meta.url),'utf8'));
});
after(async()=>db.close());
beforeEach(async()=>{await db.exec('truncate media_content_posts');});
test('HQ editors save both calendars; approved coordinators can only read',async()=>{
 await insert(ids.head);await insert(ids.staff,'lev','20000000-0000-0000-0000-000000000002');
 const rows=await as(ids.coord,()=>db.query('select * from media_content_posts order by plan_key'));
 assert.equal(rows.rows.length,2);
 for(const who of [ids.coord,ids.member,ids.inactive])await assert.rejects(insert(who));
 assert.equal((await as(ids.member,()=>db.query('select * from media_content_posts'))).rows.length,0);
 assert.equal((await as(ids.inactive,()=>db.query('select * from media_content_posts'))).rows.length,0);
 await assert.rejects(as(null,()=>db.query('select * from media_content_posts'),'anon'));
 assert.equal((await as(ids.coord,()=>db.query("update media_content_posts set title='Подмена' where id=$1 returning id",[post]))).rows.length,0);
 assert.equal((await db.query('select title from media_content_posts where id=$1',[post])).rows[0].title,'Кейс недели');
});
test('version guard prevents lost edits and metadata cannot be forged',async()=>{
 const created=(await insert(ids.head)).rows[0];assert.equal(created.created_by,ids.head);assert.equal(created.version,1);
 const first=await as(ids.staff,()=>db.query("update media_content_posts set title='Новая тема' where id=$1 and version=1 returning *",[post]));
 assert.equal(first.rows[0].version,2);assert.equal(first.rows[0].created_by,ids.head);assert.equal(first.rows[0].updated_by,ids.staff);
 const stale=await as(ids.head,()=>db.query("update media_content_posts set title='Устаревший текст' where id=$1 and version=1 returning id",[post]));assert.equal(stale.rows.length,0);
 await assert.rejects(as(ids.head,()=>db.query('update media_content_posts set version=100 where id=$1',[post])));
 await assert.rejects(as(ids.head,()=>db.query("update media_content_posts set plan_key='lev' where id=$1",[post])));
 await assert.rejects(as(ids.head,()=>db.query('update media_content_posts set created_by=$1 where id=$2',[ids.staff,post])));
});
test('archive retains the record and invalid values or assignments are rejected',async()=>{
 await insert(ids.head);
 await assert.rejects(as(ids.head,()=>db.query('update media_content_posts set responsible_id=$1 where id=$2',[ids.inactive,post])));
 await assert.rejects(as(ids.head,()=>db.query("update media_content_posts set publication_url='javascript:alert(1)' where id=$1",[post])));
 await assert.rejects(as(ids.head,()=>db.query("update media_content_posts set status='invented' where id=$1",[post])));
 await assert.rejects(as(ids.head,()=>db.query("update media_content_posts set platforms=array['unknown'] where id=$1",[post])));
 await as(ids.head,()=>db.query('update media_content_posts set archived=true where id=$1',[post]));
 assert.equal((await as(ids.coord,()=>db.query('select * from media_content_posts where not archived'))).rows.length,0);
 assert.equal((await db.query('select count(*)::int as count from media_content_posts')).rows[0].count,1);
 await assert.rejects(as(ids.head,()=>db.query('delete from media_content_posts')));
});
