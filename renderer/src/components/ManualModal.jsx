import { useState } from 'react';
import { CATS, api } from '../lib.js';

export default function ManualModal({ onClose }) {
  const [form, setForm] = useState({ name: '', url: '', category: CATS[0] });
  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }));

  const submit = () => {
    if (!form.name.trim()) return;
    onClose();
    api.addManual({ name: form.name.trim(), url: form.url.trim(), category: form.category });
  };

  return (
    <>
      <h3>사이트 직접 추가</h3>
      <label>이름</label>
      <input autoFocus value={form.name} onChange={set('name')} />
      <label>주소</label>
      <input placeholder="example.com" value={form.url} onChange={set('url')} />
      <label>카테고리</label>
      <select value={form.category} onChange={set('category')}>
        {CATS.map(c => <option key={c}>{c}</option>)}
      </select>
      <div className="row">
        <button className="ghost" onClick={onClose}>취소</button>
        <button className="primary" onClick={submit}>추가</button>
      </div>
    </>
  );
}
