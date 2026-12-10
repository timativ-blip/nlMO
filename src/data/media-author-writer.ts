import { sb, FUNCTIONS_URL } from '../lib/supabase';
import { withDeadline } from '../lib/deadline';
import { DEMO_MODE } from './store';
import type { PdData } from './media-types';
export interface AuthorWrite { action:'add'|'assign'; name:string; groupId:string; cohort?:'adult'|'youth'; sourceName?:string; channels?:string[] }
async function request(body: Record<string, unknown>, timeout=20000) {
  if (!sb || DEMO_MODE) throw new Error('Запись в таблицу доступна после входа в рабочую систему.');
  return withDeadline(async signal=>{
    const {data}=await sb!.auth.getSession();
    if(!data.session)throw new Error('Войдите на сайт снова.');
    const response=await fetch(`${FUNCTIONS_URL}/media-authors`,{method:'POST',signal,headers:{'Content-Type':'application/json',Authorization:`Bearer ${data.session.access_token}`,apikey:import.meta.env.VITE_SUPABASE_KEY},body:JSON.stringify(body)});
    const result=await response.json();
    if(!response.ok)throw new Error(result.error||'Таблица не подтвердила запись. Проверьте список перед повторной попыткой.');
    return result;
  },timeout,'Не удалось дождаться подтверждения. Проверьте таблицу перед повторной попыткой.');
}
export async function mediaWriterStatus():Promise<{ready:boolean;canAssign:boolean}> {return request({action:'status'});}
export async function writeMediaAuthor(input:AuthorWrite):Promise<{saved:boolean;exists:boolean;timeline?:PdData}> {
  const result=await request({...input},50000);
  if(result.saved!==true || input.action==='assign' && result.matched!==true)throw new Error('Таблица не подтвердила сохранение привязки. Проверьте список.');
  if(result.timeline)window.dispatchEvent(new CustomEvent('media-authors-changed',{detail:result.timeline}));
  return result;
}
