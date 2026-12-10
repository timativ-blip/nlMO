import { ExternalLink, Landmark, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import deputies from '../data/deputies.json';
import { surnameFirst } from '../lib/names';
import { Button, Drawer, Empty } from '../ui/kit';

const levelLabel: Record<string, string> = { 'ГД': 'Государственная Дума', 'ЗС': 'Московская областная Дума', 'Мун': 'Муниципальный депутат' };
const normal = (s: string) => s.toLocaleLowerCase('ru').replace(/ё/g, 'е').trim();
const photoUrl = (value: string) => /^https:\/\/[^\s/@]+(?:[/?#]|$)/.test(value) ? value : '';

export default function Deputies() {
  const [query, setQuery] = useState(''), [level, setLevel] = useState(''), [district, setDistrict] = useState('');
  const [selected, setSelected] = useState<(typeof deputies)[number] | null>(null);
  const rows = useMemo(() => deputies.filter(p => (!level || p.level === level) && (!district || p.district === district) && (!query.trim() || normal(`${p.name} ${p.body} ${p.position}`).includes(normal(query)))), [query, level, district]);
  const districts = [...new Set(deputies.map(p => p.district).filter(d => /^\d+$/.test(d)))].sort();
  return <>
    <div className="row wrap" style={{ marginBottom: 18 }}><div className="grow"><h2>Наши депутаты</h2><p className="muted small">Государственная Дума, областная Дума и муниципальные советы.</p></div><span className="pill">{deputies.length} в справочнике</span></div>
    <div className="toolbar">
      <div className="search-input"><Search size={16}/><input className="input" value={query} onChange={e => setQuery(e.target.value)} placeholder="Фамилия, город или орган власти" aria-label="Поиск депутата"/></div>
      <select className="select" value={level} onChange={e => setLevel(e.target.value)} aria-label="Уровень депутата"><option value="">Все уровни</option>{Object.entries(levelLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
      <select className="select" value={district} onChange={e => setDistrict(e.target.value)} aria-label="Округ депутата"><option value="">Все округа</option>{districts.map(d => <option key={d} value={d}>{d} округ</option>)}</select>
      {(query || level || district) && <Button size="sm" variant="ghost" onClick={() => { setQuery(''); setLevel(''); setDistrict(''); }}>Сбросить</Button>}
      <span className="spacer"/><span className="small muted">Найдено: {rows.length}</span>
    </div>
    <div className="card table-wrap"><table className="tbl tbl-cards deputies-table"><thead><tr><th>Депутат</th><th>Округ</th><th>Представительный орган</th><th>Срок полномочий</th><th><span className="sr-only">Действие</span></th></tr></thead><tbody>{rows.map(p => <tr key={p.id}>
      <td className="t-title"><button type="button" className="media-report-district" onClick={() => setSelected(p)}>{surnameFirst(p.name)}</button><span className="small muted" style={{ display: 'block', fontWeight: 400 }}>{levelLabel[p.level] ?? p.level}</span></td>
      <td className="nowrap" data-label="Округ">{p.district === '-' ? 'Регион' : `${p.district} округ`}</td><td data-label="Орган власти">{p.body}</td><td className="nowrap" data-label="Срок полномочий">{p.term || 'Не указан'}</td><td><Button size="sm" onClick={() => setSelected(p)}>Карточка</Button></td>
    </tr>)}</tbody></table>{!rows.length && <Empty icon={Search} title="Депутаты не найдены" text="Измените запрос или сбросьте фильтры."/>}</div>
    {selected && <Drawer open onClose={() => setSelected(null)} head="Наши депутаты"><div className="col" style={{ gap: 20 }}>
      <Landmark size={30}/><h2>{surnameFirst(selected.name)}</h2><span className="badge badge-brand">{levelLabel[selected.level] ?? selected.level}</span>
      <div><h3>Представительный орган</h3><p>{selected.body}</p></div><div><h3>Должность</h3><p>{selected.position}</p></div>
      <div><h3>Округ</h3><p>{selected.district === '-' ? 'Региональный уровень' : `${selected.district} округ`}</p></div><div><h3>Срок полномочий</h3><p>{selected.term || 'Не указан'}</p></div>
      {selected.description && <div><h3>Описание</h3><p style={{ whiteSpace: 'pre-wrap' }}>{selected.description}</p></div>}
      {photoUrl(selected.photo) && <a className="btn btn-secondary" href={photoUrl(selected.photo)} target="_blank" rel="noopener noreferrer">Открыть фотографию <ExternalLink size={16}/></a>}
      {!photoUrl(selected.photo) && selected.photo && <p className="muted small">{selected.photo}</p>}
    </div></Drawer>}
  </>;
}
