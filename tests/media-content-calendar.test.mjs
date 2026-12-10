import {test}from'node:test';import assert from'node:assert/strict';
import {contentCalendarDays,contentPostInput,buildAuthorRoster,buildSeason,buildTimeline,buildMediaReport,mediaReportText,mediaReportCsv,authorCohort}from'../.test-media/media-entry.js';
test('calendar weeks run Monday to Sunday across year and leap-month boundaries',()=>{
 const dec=contentCalendarDays('2026-12');assert.equal(dec[0],'2026-11-30');assert.equal(dec.at(-1),'2027-01-03');assert.equal(dec.length,35);
 const feb=contentCalendarDays('2028-02');assert.ok(feb.includes('2028-02-29'));assert.equal(feb.length%7,0);
 assert.throws(()=>contentCalendarDays('2026-13'));
});
test('post inputs preserve empty time and real dates; unsafe links and invalid times are rejected',()=>{
 const draft={publish_date:'2026-12-10',publish_time:null,title:' Тема ',body:'',platforms:['vk','vk'],materials:'',responsible_id:null,status:'planned',publication_url:''};
 assert.deepEqual(contentPostInput(draft).platforms,['vk']);assert.equal(contentPostInput(draft).publish_time,null);
 for(const change of[{publish_date:'2026-02-30'},{publish_time:'25:00'},{title:' '},{publication_url:'javascript:alert(1)'},{publication_url:'https://user@host/'},{platforms:['fake']},{status:'fake'}])assert.throws(()=>contentPostInput({...draft,...change}));
});
test('youth remains inside district totals, separate reports partition authors and publications',()=>{
 const roster=buildAuthorRoster('Округ,,,ФИО,Алиасы,Каналы,Состав\n119 округ,2,,Петров Иван,,,Взрослые\n,,,Жукова Татьяна,,,Молодёжка\n');
 const headers='Дата поста,ФИО,Источник,Очки,URL,Критерии,Канал/группа';
 const archive=buildSeason(headers,roster),data=buildTimeline(archive,buildSeason(headers+'\n2026-12-01,Петров И.,vk,3,https://vk.com/1,Выполнены,Иван\n2026-12-02,Жукова Т.,tg,2,https://t.me/1,Без критериев,Татьяна',archive));
 const all=buildMediaReport(data,'2026-12-10'),adult=buildMediaReport(data,'2026-12-10',undefined,'adult'),youth=buildMediaReport(data,'2026-12-10',undefined,'youth');
 assert.equal(data.people[1][1],'119');assert.equal(authorCohort(data,1),'youth');assert.equal(all.total.posts,2);assert.equal(all.total.registered,2);
 assert.equal(adult.total.posts,1);assert.equal(youth.total.posts,1);assert.equal(youth.total.writing,1);assert.equal(youth.total.ranked,0);
 assert.equal(all.total.posts,adult.total.posts+youth.total.posts);assert.equal(all.total.registered,adult.total.registered+youth.total.registered);
 assert.match(mediaReportText(youth),/Молодёжка/);assert.match(mediaReportCsv(youth),/Молодёжка/);
});
