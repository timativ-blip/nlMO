import { useEffect, useState } from 'react';
import { sb } from '../lib/supabase';
import { withDeadline } from '../lib/deadline';
import { humanError } from './backend';
import { DEMO_MODE } from './store';
import { contentPostInput, type ContentDraft, type ContentPlanKey, type ContentPost } from './content-calendar-model';

export function useContentCalendar(plan: ContentPlanKey, from: string, to: string) {
  const key=`${plan}:${from}:${to}`;
  const [snapshot,setSnapshot]=useState<{key:string;rows:ContentPost[]}>({key:'',rows:[]});
  const [error,setError]=useState(''), [loading,setLoading]=useState(true), [revision,setRevision]=useState(0);
  useEffect(()=>{
    let alive=true, busy=false;
    const load=async()=>{
      if (busy) return;
      if (DEMO_MODE) { setSnapshot({key,rows:[]});setLoading(false);setError('');return; }
      if (!sb) {setError('Войдите в рабочую систему.');setLoading(false);return;}
      busy=true;setLoading(true);
      try {
        const {data,error:failure}=await withDeadline(signal=>sb!.from('media_content_posts').select('*').eq('plan_key',plan).eq('archived',false).gte('publish_date',from).lte('publish_date',to).order('publish_date').order('publish_time',{nullsFirst:false}).order('created_at').abortSignal(signal),18000,'Не удалось дождаться контент-плана.');
        if (failure) throw new Error(/PGRST205|42P01/.test(failure.code) ? 'Контент-планы ещё подключаются. Попробуйте позже.' : humanError(failure.message));
        if (alive) {setSnapshot({key,rows:data as ContentPost[]});setError('');}
      }catch(e){if(alive)setError((e as Error).message);}
      finally {busy=false;if(alive)setLoading(false);}
    };
    void load(); const timer=setInterval(()=>void load(),30000);
    const focus=()=>void load();window.addEventListener('focus',focus);
    return ()=>{alive=false;clearInterval(timer);window.removeEventListener('focus',focus);};
  },[key,plan,from,to,revision]);
  return { rows:snapshot.key===key?snapshot.rows:[], loading:loading||snapshot.key!==key&&!error, error, refresh:()=>setRevision(r=>r+1) };
}

export async function saveContentPost(draft: ContentDraft):Promise<ContentPost> {
  if (!sb || DEMO_MODE) throw new Error('Сохранение доступно после входа в рабочую систему.');
  const input=contentPostInput(draft);
  const result=await withDeadline(signal=>draft.version
    ? sb!.from('media_content_posts').update(input).eq('id',draft.id).eq('version',draft.version).select().abortSignal(signal).maybeSingle()
    : sb!.from('media_content_posts').insert({...input,id:draft.id,plan_key:draft.plan_key}).select().abortSignal(signal).maybeSingle(),18000,'Не удалось получить подтверждение. Обновите календарь перед повторной попыткой.');
  if (result.error) {
    if (result.error.code==='23505' && !draft.version) {
      const found=await sb.from('media_content_posts').select('*').eq('id',draft.id).maybeSingle();
      const previous=found.data as ContentPost | null;
      if (previous && !previous.archived && previous.plan_key===draft.plan_key && JSON.stringify(contentPostInput(previous))===JSON.stringify(input)) return previous;
    }
    throw new Error(humanError(result.error.message));
  }
  if (!result.data) throw new Error('Запись уже изменена другим сотрудником. Обновите календарь и откройте её заново.');
  return result.data as ContentPost;
}

export async function archiveContentPost(post: ContentPost) {
  if (!sb || DEMO_MODE) throw new Error('Сохранение доступно после входа в рабочую систему.');
  const result=await withDeadline(signal=>sb!.from('media_content_posts').update({archived:true}).eq('id',post.id).eq('version',post.version).select('id').abortSignal(signal).maybeSingle(),18000,'Не удалось получить подтверждение. Обновите календарь.');
  if(result.error)throw new Error(humanError(result.error.message));
  if(!result.data)throw new Error('Запись уже изменилась. Обновите календарь.');
}
