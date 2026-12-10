import { useEffect, useState } from 'react';
import { Info, RefreshCw } from 'lucide-react';
import { saveMediaMatch, useAppState, useWorkflowStatus, DEMO_MODE } from '../data/store';
import { canAssignIn, isManager } from '../data/perm';
import { mediaSourceKey } from '../data/media-matches';
import { mediaWriterStatus, writeMediaAuthor } from '../data/media-author-writer';
import { loadMediaTimeline, authorCohort } from '../data/media-season';
import type { PdData } from '../data/media-types';
import { FUNCTIONS_URL } from '../lib/supabase';
import { withDeadline } from '../lib/deadline';
import { surnameFirst } from '../lib/names';
import { useMe } from '../ui/hooks';
import { Button, Empty, Field, Input, Modal, Select, toast } from '../ui/kit';

const key = (s: string) => s.toLowerCase().replace(/ё/g,'е').replace(/\s+/g,' ').trim();
export function MediaMatchForm({ sourceName, data, onSaved }: { sourceName: string; data?: PdData; onSaved?: (group: string) => void }) {
  const s=useAppState(), me=useMe(), old=s.mediaMatches?.find(m=>m.id===mediaSourceKey(sourceName));
  const oldUser=old?.userId?s.users.find(u=>u.id===old.userId):null;
  const [group,setGroup]=useState(me.role==='coordinator'?me.districtId??'':old?.groupId??'');
  const [name,setName]=useState(oldUser?.name??(!sourceName.includes('.')&&sourceName.split(' ').length>=2?sourceName:''));
  const [target,setTarget]=useState(''),[cohort,setCohort]=useState<'adult'|'youth'>('adult');
  const [source,setSource]=useState<PdData|null>(data??null),[channels,setChannels]=useState<string[]>([]),[chosen,setChosen]=useState<string[]>([]);
  const [ready,setReady]=useState(false),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[revision,setRevision]=useState(0);
  useEffect(()=>{
    if(DEMO_MODE){setLoading(false);setError('Запись в рабочую таблицу выключена в демонстрации.');return;}
    let alive=true;setLoading(true);setError('');setReady(false);
    const controller=new AbortController();
    void Promise.all([mediaWriterStatus(),data?Promise.resolve(data):withDeadline(signal=>loadMediaTimeline(FUNCTIONS_URL+'/media-pd',signal),20000,'Не удалось дождаться выгрузки медиа.')]).then(([status,timeline])=>{
      if(!alive)return;setSource(timeline);
      const indices=new Set(timeline.people.flatMap(([n],i)=>key(n)===key(sourceName)?[i]:[]));
      const values=[...new Set(timeline.posts.filter(p=>indices.has(p[4])).map(p=>p[2]).filter(Boolean))];
      setChannels(values);setChosen(values);setReady(status.ready&&status.canAssign);
      if(!status.ready||!status.canAssign)setError('Сохранение привязок в таблицу ещё подключается. Попробуйте обновить.');
      else if(!values.length)setError('Автор уже сопоставлен или его каналы изменились. Обновите страницу медиа.');
    }).catch(e=>{if(alive)setError((e as Error).message);}).finally(()=>{if(alive)setLoading(false);});
    return()=>{alive=false;controller.abort();};
  },[sourceName,revision]);
  if(!me.active||me.pending||!['head','staff','coordinator'].includes(me.role))return null;
  const groups=(source?.groups??s.districts.map(d=>({id:d.id,num:d.num??0,name:d.name}))).filter(g=>isManager(me)||g.id===me.districtId);
  const members=(source?.roster?.members??[]).filter(i=>source?.people[i]?.[1]===group);
  const save=async()=>{
    if(!ready||!source)return;setBusy(true);setError('');
    try{
      await writeMediaAuthor({action:'assign',name,groupId:group,cohort,sourceName,channels:chosen});
      toast('Автор привязан к округу и сохранён в Google Таблице');
      onSaved?.(group);
    }catch(e){setError((e as Error).message);}finally{setBusy(false);}
  };
  return <div className="card card-pad col" style={{gap:12,marginTop:16}}>
    <h2>Привязать автора к округу</h2>
    <p className="small muted">Источник: {sourceName}. Полное имя появится в рабочей таблице, выбранные каналы будут связаны с этим человеком. Публикации и баллы сохранятся.</p>
    <Field label="Округ" required><Select value={group} disabled={busy||me.role==='coordinator'} onChange={e=>{setGroup(e.target.value);setTarget('');if(e.target.value==='hq')setCohort('adult');}} options={[{value:'',label:'Выберите округ'},...groups.map(g=>({value:g.id,label:g.num?g.num+' округ · '+g.name:g.name}))]}/></Field>
    {members.length>0&&<Field label="Человек из списка округа"><Select value={target} disabled={busy} onChange={e=>{setTarget(e.target.value);if(e.target.value&&source){const index=Number(e.target.value);setName(source.people[index][0]);setCohort(authorCohort(source,index)==='youth'?'youth':'adult');}}} options={[{value:'',label:'Добавить новое имя'},...members.map(i=>({value:String(i),label:surnameFirst(source!.people[i][0])}))]}/></Field>}
    <Field label="Фамилия и имя" required hint="Полное имя человека, без сокращений. Учётная запись сайта не создаётся."><Input value={name} disabled={busy} maxLength={120} onChange={e=>{setName(e.target.value);setTarget('');}}/></Field>
    <Field label="Состав"><Select value={cohort} disabled={busy} onChange={e=>setCohort(e.target.value as 'adult'|'youth')} options={[{value:'adult',label:'Взрослые'},...(group!=='hq'?[{value:'youth',label:'Молодёжка'}]:[])]}/></Field>
    {channels.length>0&&<fieldset className="content-plan-platforms" disabled={busy}><legend>Каналы этого человека</legend>{channels.map(channel=><label key={channel}><input type="checkbox" checked={chosen.includes(channel)} onChange={e=>setChosen(e.target.checked?[...chosen,channel]:chosen.filter(c=>c!==channel))}/>{channel}</label>)}</fieldset>}
    {loading&&<p className="small muted" role="status">Проверяю источник и связь с таблицей…</p>}
    {error&&<div className="callout danger" role="alert">{error}<Button size="sm" variant="ghost" icon={RefreshCw} disabled={busy||loading} onClick={()=>setRevision(r=>r+1)}>Обновить</Button></div>}
    <Button variant="primary" disabled={busy||loading||!ready||!group||!chosen.length||name.trim().split(/\s+/).length<2} onClick={()=>void save()}>{busy?'Сохраняю в таблицу…':'Привязать и сохранить в таблицу'}</Button>
  </div>;
}

export function MediaAssignments() {
  const s = useAppState(),
    me = useMe(),
    status = useWorkflowStatus();
  const [open, setOpen] = useState(false),
    [edit, setEdit] = useState<string | null>(null),
    [busy, setBusy] = useState(false);
  const matches = (s.mediaMatches ?? []).filter((m) => m.active);
  const remove = async (id: string) => {
    const match = matches.find((m) => m.id === id)!;
    setBusy(true);
    try {
      await saveMediaMatch(match.sourceName, match.groupId, match.userId, false);
      toast('Сопоставление отменено, исходные данные восстановлены');
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)}>
        Сопоставления · {matches.length}
      </Button>
      {open && (
        <Modal
          open
          onClose={() => {
            setOpen(false);
            setEdit(null);
          }}
          title="Сопоставления авторов медиа"
          width={650}
        >
          <div className="col" style={{ gap: 12 }}>
            <p className="small muted">
              Привязки из исходного документа имеют приоритет. Эти сопоставления применяются к авторам без округа во всех сезонах
              и разделах сайта.
            </p>
            {!matches.length && (
              <Empty
                icon={Info}
                title="Сопоставлений пока нет"
                text="Откройте автора во вкладке «Без округа» и выберите округ."
              />
            )}
            {matches.map((match) => {
              const canEdit = isManager(me) || canAssignIn(me, match.groupId);
              return (
                <div className="card card-pad col" key={match.id}>
                  <b>{match.sourceName}</b>
                  <span className="small muted">
                    {s.districts.find((d) => d.id === match.groupId)?.name ?? 'Штаб'}
                    {match.userId ? ` · ${s.users.find((u) => u.id === match.userId)?.name ?? ''}` : ''}
                  </span>
                  {canEdit && (
                    <div className="row wrap">
                      <Button
                        size="sm"
                        disabled={busy || !status.ready}
                        onClick={() => setEdit(edit === match.id ? null : match.id)}
                      >
                        Изменить
                      </Button>
                      <Button size="sm" variant="ghost" disabled={busy || !status.ready} onClick={() => remove(match.id)}>
                        Отменить привязку
                      </Button>
                    </div>
                  )}
                  {edit === match.id && (
                    <MediaMatchForm key={match.id} sourceName={match.sourceName} onSaved={() => setEdit(null)} />
                  )}
                </div>
              );
            })}
          </div>
        </Modal>
      )}
    </>
  );
}
