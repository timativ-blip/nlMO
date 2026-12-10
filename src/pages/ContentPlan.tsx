import { CalendarDays, ChevronLeft, ChevronRight, ExternalLink, List, Plus, RefreshCw } from 'lucide-react';
import { useMemo, useState } from 'react';
import { archiveContentPost, saveContentPost, useContentCalendar } from '../data/content-calendar';
import { contentCalendarDays, CONTENT_PLATFORMS, CONTENT_STATUSES, type ContentDraft, type ContentPlanKey, type ContentPost, type ContentStatus } from '../data/content-calendar-model';
import { DEMO_MODE, useAppState } from '../data/store';
import { addMonths, fmtDate, fmtMonth, todayISO } from '../lib/date';
import { surnameFirst } from '../lib/names';
import { useMe } from '../ui/hooks';
import { Button, Empty, Modal, Segmented, toast } from '../ui/kit';

const daysOfWeek=['Понедельник','Вторник','Среда','Четверг','Пятница','Суббота','Воскресенье'];
export default function ContentPlan({plan}:{plan:ContentPlanKey}) {
  const me=useMe(), state=useAppState();
  const manager=me.active&&!me.pending&&['head','staff'].includes(me.role);
  const [month,setMonth]=useState(()=>todayISO().slice(0,7)), [view,setView]=useState<'calendar'|'list'>('calendar');
  const [draft,setDraft]=useState<ContentDraft|null>(null),[selected,setSelected]=useState<ContentPost|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const days=useMemo(()=>contentCalendarDays(month),[month]);
  const data=useContentCalendar(plan,days[0],days[days.length-1]);
  const title=plan==='lev'?'Контент-план Льва Закирова':'Контент-план региональной группы';
  const people=state.users.filter(u=>u.active&&!u.pending&&['head','staff','coordinator'].includes(u.role));
  const responsible=(id:string|null)=>state.users.find(u=>u.id===id)?.name??'';
  const open=(post:ContentPost)=>{setError('');setSelected(post);setDraft({...post});};
  const create=(day:string)=>{setError('');setSelected(null);setDraft({id:crypto.randomUUID(),plan_key:plan,publish_date:day,publish_time:null,title:'',body:'',platforms:[],materials:'',responsible_id:null,status:'planned',publication_url:''});};
  const close=()=>{if(!busy){setDraft(null);setSelected(null);}};
  const save=async()=>{if(!draft||!manager)return;setBusy(true);setError('');try{await saveContentPost(draft);setDraft(null);setSelected(null);data.refresh();toast('Публикация сохранена в контент-плане');}catch(e){setError((e as Error).message);}finally{setBusy(false);}};
  const archive=async()=>{if(!selected||!manager)return;setBusy(true);setError('');try{await archiveContentPost(selected);setDraft(null);setSelected(null);data.refresh();toast('Запись убрана из календаря');}catch(e){setError((e as Error).message);}finally{setBusy(false);}};
  const card=(post:ContentPost)=><button type="button" className={`content-plan-post content-status-${post.status}`} key={post.id} onClick={()=>open(post)}><span className="content-plan-post-meta">{post.publish_time?.slice(0,5)}<span>{CONTENT_STATUSES[post.status]}</span></span><b>{post.title}</b>{post.platforms.length>0&&<small>{post.platforms.map(p=>CONTENT_PLATFORMS[p]).join(', ')}</small>}{post.responsible_id&&<small>{surnameFirst(responsible(post.responsible_id))}</small>}</button>;
  const monthPosts=data.rows.filter(p=>p.publish_date.startsWith(month));
  return <section className="content-plan">
    <div className="row wrap content-plan-heading"><div className="grow"><h2>{title}</h2><p className="small muted">Общий календарь публикаций. Время московское.</p></div>{manager&&<Button variant="primary" icon={Plus} onClick={()=>create(month===todayISO().slice(0,7)?todayISO():month+'-01')}>Добавить публикацию</Button>}</div>
    <div className="toolbar content-plan-toolbar"><Button iconOnly size="sm" icon={ChevronLeft} aria-label="Предыдущий месяц" onClick={()=>setMonth(addMonths(month+'-01',-1).slice(0,7))}/><h3>{fmtMonth(month+'-01')}</h3><Button iconOnly size="sm" icon={ChevronRight} aria-label="Следующий месяц" onClick={()=>setMonth(addMonths(month+'-01',1).slice(0,7))}/><Button size="sm" onClick={()=>setMonth(todayISO().slice(0,7))}>Текущий месяц</Button><span className="spacer"/><span className="muted small">Публикаций: {monthPosts.length}</span><Segmented label="Вид контент-плана" value={view} onChange={setView} options={[{value:'calendar',label:'Календарь',icon:CalendarDays},{value:'list',label:'Список',icon:List}]}/></div>
    {data.error&&<div className="callout danger" role="alert">{data.error}<Button size="sm" icon={RefreshCw} onClick={data.refresh}>Повторить</Button></div>}
    {data.loading&&<p className="small muted" role="status">Обновляю календарь…</p>}
    {view==='calendar'?<div className="card table-wrap"><table className="content-plan-calendar" aria-label={`${title}, ${fmtMonth(month+'-01')}`}><thead><tr>{daysOfWeek.map(day=><th scope="col" key={day}>{day}</th>)}</tr></thead><tbody>{Array.from({length:days.length/7},(_,week)=><tr key={week}>{days.slice(week*7,week*7+7).map(day=><td key={day} className={`${day.startsWith(month)?'':'outside-month'} ${day===todayISO()?'content-plan-today':''}`}><div className="content-plan-day"><time dateTime={day}>{Number(day.slice(8))}</time>{manager&&<button type="button" onClick={()=>create(day)} aria-label={`Добавить публикацию на ${fmtDate(day)}`}><Plus size={15}/></button>}</div><div className="content-plan-day-posts">{data.rows.filter(p=>p.publish_date===day).map(card)}</div></td>)}</tr>)}</tbody></table></div>:<div className="card content-plan-list">{monthPosts.length?monthPosts.map(post=><div key={post.id} className="content-plan-list-item"><time dateTime={post.publish_date}>{fmtDate(post.publish_date)}</time>{card(post)}</div>):<Empty icon={CalendarDays} title="На этот месяц публикаций пока нет" text="План можно заполнить по дням в календаре."/>}</div>}
    <p className="small muted">Нажмите на публикацию, чтобы открыть её. {manager?'Штаб и руководство могут редактировать план.':'Изменения вносит штаб и руководство.'}</p>
    <Modal open={!!draft} onClose={close} title={selected?'Публикация контент-плана':'Новая публикация'} width={760} footer={<><Button disabled={busy} onClick={close}>Закрыть</Button>{manager&&selected&&<Button variant="ghost" disabled={busy||DEMO_MODE} onClick={()=>void archive()}>Убрать из календаря</Button>}{manager&&<Button variant="primary" disabled={busy||DEMO_MODE||!draft?.title.trim()} onClick={()=>void save()}>{busy?'Сохраняю…':'Сохранить'}</Button>}</>}>
      {draft&&<div className="col content-plan-editor">
        {error&&<div className="callout danger" role="alert">{error}</div>}
        <div className="row wrap"><label className="field grow">Дата<input className="input" type="date" required value={draft.publish_date} disabled={!manager||busy} onChange={e=>setDraft({...draft,publish_date:e.target.value})}/></label><label className="field grow">Время, МСК<input className="input" type="time" value={draft.publish_time?.slice(0,5)??''} disabled={!manager||busy} onChange={e=>setDraft({...draft,publish_time:e.target.value||null})}/></label><label className="field grow">Статус<select className="input" value={draft.status} disabled={!manager||busy} onChange={e=>setDraft({...draft,status:e.target.value as ContentStatus})}>{Object.entries(CONTENT_STATUSES).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label></div>
        <label className="field">Тема<input className="input" maxLength={180} required value={draft.title} disabled={!manager||busy} onChange={e=>setDraft({...draft,title:e.target.value})}/></label>
        <fieldset className="content-plan-platforms" disabled={!manager||busy}><legend>Площадки</legend>{Object.entries(CONTENT_PLATFORMS).map(([key,label])=><label key={key}><input type="checkbox" checked={draft.platforms.includes(key)} onChange={e=>setDraft({...draft,platforms:e.target.checked?[...draft.platforms,key]:draft.platforms.filter(p=>p!==key)})}/>{label}</label>)}</fieldset>
        <label className="field">Текст или заметки<textarea className="input" rows={6} maxLength={40000} value={draft.body} disabled={!manager||busy} onChange={e=>setDraft({...draft,body:e.target.value})}/></label>
        <label className="field">Материалы и ссылки<textarea className="input" rows={3} maxLength={8000} placeholder="Ссылки на фото, видео и документы" value={draft.materials} disabled={!manager||busy} onChange={e=>setDraft({...draft,materials:e.target.value})}/></label>
        <label className="field">Ответственный<select className="input" value={draft.responsible_id??''} disabled={!manager||busy} onChange={e=>setDraft({...draft,responsible_id:e.target.value||null})}><option value="">Не назначен</option>{people.map(u=><option key={u.id} value={u.id}>{surnameFirst(u.name)}</option>)}</select></label>
        <label className="field">Ссылка на опубликованный пост<input className="input" type="url" maxLength={2000} value={draft.publication_url} placeholder="https://" disabled={!manager||busy} onChange={e=>setDraft({...draft,publication_url:e.target.value})}/></label>
        {selected?.publication_url&&/^https:\/\//.test(selected.publication_url)&&<a className="btn btn-secondary" href={selected.publication_url} target="_blank" rel="noopener noreferrer">Открыть пост <ExternalLink size={15}/></a>}
      </div>}
    </Modal>
  </section>;
}
