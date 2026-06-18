import { useEffect, useRef, useState } from 'react';
import { Send, RefreshCw, LogOut, MessageSquare } from 'lucide-react';
import { postJson, getJson } from './lib/api.js';

const KEY_STORE = 'olan-operator-key';

function formatTime(iso) {
  try {
    return new Date(iso).toLocaleString('ru-RU', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });
  } catch {
    return '';
  }
}

export default function App() {
  const [key, setKey] = useState(() => {
    if (typeof window === 'undefined') return '';
    try { return localStorage.getItem(KEY_STORE) || ''; } catch { return ''; }
  });
  const [loginInput, setLoginInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [authError, setAuthError] = useState('');
  const [chats, setChats] = useState([]);
  const [selected, setSelected] = useState(null);
  const [thread, setThread] = useState(null);
  const [reply, setReply] = useState('');
  const [error, setError] = useState('');
  const [online, setOnline] = useState(true);
  const scrollRef = useRef(null);

  const doLogin = async () => {
    const login = loginInput.trim();
    const password = passwordInput;
    if (!login || !password) { setAuthError('Введите логин и пароль.'); return; }
    try {
      await postJson('/api/operator/login', { login, password });
      try { localStorage.setItem(KEY_STORE, password); } catch { /* ignore */ }
      setKey(password);
      setAuthError('');
      setPasswordInput('');
    } catch (e) {
      if (/логин|парол|401|unauthorized/i.test(e.message)) setAuthError('Неверный логин или пароль.');
      else setAuthError('Сервер недоступен. Запущен ли он? (npm run server)');
    }
  };

  const logout = () => {
    try { localStorage.removeItem(KEY_STORE); } catch { /* ignore */ }
    setKey('');
    setChats([]);
    setSelected(null);
    setThread(null);
  };

  const loadChats = async () => {
    if (!key) return;
    try {
      const data = await getJson(`/api/operator/chats?key=${encodeURIComponent(key)}`);
      setChats(data.chats || []);
      setOnline(true);
      setError('');
    } catch (e) {
      if (/ключ|401|unauthorized/i.test(e.message)) { setAuthError('Сессия недействительна. Войдите снова.'); setKey(''); }
      else { setError('Сервер чата недоступен. Запущен ли он? (npm run server)'); setOnline(false); }
    }
  };

  const loadThread = async (sessionId) => {
    if (!key || !sessionId) return;
    try {
      const data = await getJson(`/api/operator/history?key=${encodeURIComponent(key)}&sessionId=${encodeURIComponent(sessionId)}`);
      setThread(data);
    } catch (e) {
      setError(e.message);
    }
  };

  useEffect(() => {
    if (!key) return undefined;
    loadChats();
    const t = setInterval(loadChats, 4000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    if (!selected) return undefined;
    loadThread(selected);
    const t = setInterval(() => loadThread(selected), 3000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, key]);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [thread]);

  const sendReply = async () => {
    const text = reply.trim();
    if (!text || !selected) return;
    setReply('');
    try {
      await postJson('/api/operator/reply', { key, sessionId: selected, text });
      await loadThread(selected);
      await loadChats();
    } catch (e) {
      setError(e.message);
    }
  };

  // ----- Экран входа -----
  if (!key) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-black px-4 text-white">
        <div className="w-full max-w-md rounded-3xl border border-cyan-500/20 bg-slate-950 p-8 shadow-2xl shadow-cyan-500/10">
          <div className="mb-6 text-center">
            <div className="bg-gradient-to-r from-cyan-400 to-blue-500 bg-clip-text text-2xl font-bold text-transparent">OLAN — Кабинет оператора</div>
            <p className="mt-2 text-sm text-slate-400">Введите логин и пароль, чтобы видеть чаты клиентов и отвечать им.</p>
          </div>
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-400">Логин</label>
          <input
            value={loginInput}
            onChange={(e) => setLoginInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') doLogin(); }}
            type="text"
            autoComplete="username"
            placeholder="Логин"
            className="mb-4 w-full rounded-2xl border border-cyan-500/20 bg-slate-900 px-4 py-3 text-sm text-white outline-none focus:border-cyan-500"
          />
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-400">Пароль</label>
          <input
            value={passwordInput}
            onChange={(e) => setPasswordInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') doLogin(); }}
            type="password"
            autoComplete="current-password"
            placeholder="Пароль"
            className="w-full rounded-2xl border border-cyan-500/20 bg-slate-900 px-4 py-3 text-sm text-white outline-none focus:border-cyan-500"
          />
          {authError && <div className="mt-3 rounded-xl bg-red-500/10 px-3 py-2 text-sm text-red-300">{authError}</div>}
          <button type="button" onClick={doLogin} className="mt-4 w-full rounded-2xl bg-gradient-to-r from-cyan-500 to-blue-600 px-5 py-3 text-sm font-semibold text-white transition hover:scale-[1.02]">
            Войти
          </button>
        </div>
      </div>
    );
  }

  // ----- Кабинет -----
  return (
    <div className="flex h-screen flex-col overflow-hidden bg-black text-white">
      <header className="flex shrink-0 items-center justify-between border-b border-cyan-500/15 bg-slate-950 px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="bg-gradient-to-r from-cyan-400 to-blue-500 bg-clip-text text-lg font-bold text-transparent">OLAN — Кабинет оператора</div>
          <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs ${online ? 'bg-emerald-500/15 text-emerald-300' : 'bg-red-500/15 text-red-300'}`}>
            <span className={`h-2 w-2 rounded-full ${online ? 'bg-emerald-400' : 'bg-red-400'}`} />
            {online ? 'на связи' : 'нет сервера'}
          </span>
        </div>
        <button type="button" onClick={logout} className="inline-flex items-center gap-2 rounded-full border border-cyan-500/20 px-4 py-2 text-sm text-slate-300 transition hover:text-white">
          <LogOut className="h-4 w-4" /> Выйти
        </button>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-0 md:grid-cols-[340px_1fr]">
        {/* Список чатов */}
        <aside className="flex min-h-0 flex-col overflow-hidden border-r border-cyan-500/15 bg-slate-950 max-md:max-h-[40vh]">
          <div className="flex shrink-0 items-center justify-between px-4 py-3">
            <span className="text-sm font-semibold text-slate-400">Чаты клиентов ({chats.length})</span>
            <button type="button" onClick={loadChats} className="text-slate-500 transition hover:text-cyan-400"><RefreshCw className="h-4 w-4" /></button>
          </div>
          <div className="min-h-0 flex-1 space-y-1 overflow-y-auto px-2 pb-4">
            {chats.length === 0 && (
              <div className="px-3 py-10 text-center text-sm text-slate-500">Пока нет обращений</div>
            )}
            {chats.map((c) => (
              <button
                key={c.sessionId}
                type="button"
                onClick={() => setSelected(c.sessionId)}
                className={`w-full rounded-2xl border p-3 text-left transition ${selected === c.sessionId ? 'border-cyan-500 bg-cyan-500/10' : 'border-transparent hover:bg-slate-900'}`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-white">{c.name}</span>
                  <span className="flex items-center gap-2">
                    {c.lastFrom === 'user' && <span className="h-2 w-2 rounded-full bg-cyan-400" title="Новое от клиента" />}
                    <span className="text-[11px] text-slate-500">{formatTime(c.lastAt)}</span>
                  </span>
                </div>
                <div className="mt-1 truncate text-xs text-slate-400">{c.lastText || '—'}</div>
                <div className="mt-1 truncate text-[11px] text-slate-500">{c.email} · {c.phone}</div>
              </button>
            ))}
          </div>
        </aside>

        {/* Переписка */}
        <section className="flex min-h-0 flex-col bg-black">
          {!thread ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 text-slate-500">
              <MessageSquare className="h-10 w-10 opacity-40" />
              <span className="text-sm">Выберите чат слева, чтобы ответить клиенту</span>
            </div>
          ) : (
            <>
              <div className="shrink-0 border-b border-cyan-500/15 bg-slate-950 px-5 py-3">
                <div className="text-2xl font-bold text-white">{thread.name}</div>
                <div className="text text-slate-400">Email: {thread.email} Тел: {thread.phone}</div>
              </div>
              <div ref={scrollRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
                {thread.messages.length === 0 && (
                  <div className="py-8 text-center text-sm text-slate-500">Сообщений пока нет</div>
                )}
                {thread.messages.map((m) => (
                  <div key={m.id} className={`flex ${m.from === 'operator' ? 'justify-end' : 'justify-start'}`}>
                    <div className={`max-w-[75%] whitespace-pre-wrap break-words rounded-2xl px-4 py-2 text-sm ${m.from === 'operator' ? 'rounded-tr-sm bg-gradient-to-r from-cyan-500 to-blue-600 text-white' : 'rounded-tl-sm bg-slate-900 text-slate-100'}`}>
                      <div>{m.text}</div>
                      <div className={`mt-1 text-[10px] ${m.from === 'operator' ? 'text-cyan-100' : 'text-slate-500'}`}>{formatTime(m.at)}</div>
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex shrink-0 items-center gap-2 border-t border-cyan-500/15 bg-slate-950 p-3">
                <input
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendReply(); } }}
                  placeholder="Ответ клиенту…"
                  className="flex-1 rounded-2xl border border-cyan-500/20 bg-slate-900 px-4 py-2.5 text-sm text-white outline-none focus:border-cyan-500"
                />
                <button type="button" onClick={sendReply} disabled={!reply.trim()} className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-r from-cyan-500 to-blue-600 text-white transition hover:scale-105 disabled:opacity-50">
                  <Send className="h-5 w-5" />
                </button>
              </div>
            </>
          )}
        </section>
      </div>

      {error && <div className="bg-red-500/10 px-5 py-2 text-center text-sm text-red-300">{error}</div>}
    </div>
  );
}
