import { addDays, monthEnd, weekStart, weekday } from '../lib/date';
export type ContentPlanKey = 'regional' | 'lev';
export type ContentStatus = 'planned' | 'in_progress' | 'ready' | 'published';
export const CONTENT_STATUSES: Record<ContentStatus, string> = { planned: 'В плане', in_progress: 'В работе', ready: 'Готово', published: 'Опубликовано' };
export const CONTENT_PLATFORMS: Record<string, string> = { vk: 'ВКонтакте', tg: 'Telegram', youtube: 'YouTube', tiktok: 'TikTok', instagram: 'Instagram', other: 'Другое' };
export interface ContentPost {
  id: string; plan_key: ContentPlanKey; publish_date: string; publish_time: string | null;
  title: string; body: string; platforms: string[]; materials: string; responsible_id: string | null;
  status: ContentStatus; publication_url: string; archived: boolean; version: number;
  created_by: string; updated_by: string; created_at: string; updated_at: string;
}
export type ContentDraft = Pick<ContentPost, 'id'|'plan_key'|'publish_date'|'publish_time'|'title'|'body'|'platforms'|'materials'|'responsible_id'|'status'|'publication_url'> & { version?: number };
const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;
export function contentCalendarDays(month: string) {
  if (!/^\d{4}-\d{2}$/.test(month) || !validDate(month+'-01')) throw new Error('Выберите месяц.');
  const first = weekStart(month+'-01'), last = monthEnd(month+'-01'), end = addDays(last,6-weekday(last));
  const days: string[] = [];
  for (let day=first; day<=end; day=addDays(day,1)) days.push(day);
  return days;
}
export function contentPostInput(draft: ContentDraft) {
  const title=draft.title.trim();
  if (!validDate(draft.publish_date)) throw new Error('Выберите дату публикации.');
  if (!title || title.length>180) throw new Error('Тема публикации — от 1 до 180 символов.');
  const time=draft.publish_time?.slice(0,5) || null;
  if (time && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error('Проверьте время публикации.');
  if (draft.body.length>40000 || draft.materials.length>8000) throw new Error('Сократите текст или список материалов.');
  if (!(draft.status in CONTENT_STATUSES)) throw new Error('Выберите статус.');
  if (draft.platforms.some(p=>!(p in CONTENT_PLATFORMS))) throw new Error('Выберите площадку из списка.');
  const publication_url=draft.publication_url.trim();
  if (publication_url && (publication_url.length>2000 || !/^https:\/\/[^\s/@]+(?:[/?#]|$)/.test(publication_url))) throw new Error('Ссылка на пост должна начинаться с https://.');
  return { publish_date:draft.publish_date, publish_time:time, title, body:draft.body, platforms:[...new Set(draft.platforms)], materials:draft.materials, responsible_id:draft.responsible_id || null, status:draft.status, publication_url };
}
