import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Activity, Brain, Briefcase, Flame, Heart, House, Medal, Play, Target, Trophy, Zap, ChevronRight, Sparkles, LogOut, LoaderCircle } from 'lucide-react';
import { lessons } from './data/course';
import { api, clearToken, getToken, setToken, type ServerProgress, type User, type ReviewCard, type ReviewRating, type LeagueBoard, type AiraRecommendation } from './api';

type Tab = 'home' | 'path' | 'reviews' | 'leagues' | 'profile';
type Progress = ServerProgress;
const emptyProgress: Progress = { xp:0, streak:0, hearts:5, level:1, completed:[] };

export default function App() {
  const [user,setUser] = useState<User|null>(null);
  const [p,setP] = useState<Progress>(emptyProgress);
  const [booting,setBooting] = useState(true);
  const [tab,setTab] = useState<Tab>('home');
  const [lessonId,setLessonId] = useState<string|null>(null);
  const [step,setStep] = useState(0);
  const [choice,setChoice] = useState('');
  const [multiSelections,setMultiSelections] = useState<string[]>([]);
  const [orderSelections,setOrderSelections] = useState<string[]>([]);
  const [answers,setAnswers] = useState<string[]>([]);
  const [checked,setChecked] = useState(false);
  const [correct,setCorrect] = useState(false);
  const [complete,setComplete] = useState(false);
  const [saving,setSaving] = useState(false);
  const [error,setError] = useState('');
  const [clock,setClock] = useState(Date.now());
  const [reviewCards,setReviewCards] = useState<ReviewCard[]>([]);
  const [reviewLoading,setReviewLoading] = useState(false);
  const [reviewMode,setReviewMode] = useState(false);
  const [reviewAwaitingRating,setReviewAwaitingRating] = useState(false);
  const [leagueBoard,setLeagueBoard] = useState<LeagueBoard|null>(null);
  const [leagueLoading,setLeagueLoading] = useState(false);
  const [aira,setAira] = useState<AiraRecommendation|null>(null);
  const [airaLoading,setAiraLoading] = useState(false);
  const heartRefreshRequested = useRef(0);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => { heartRefreshRequested.current = 0; }, [p.heartsNextAt]);

  useEffect(() => {
    if (!user || tab !== 'leagues') return;
    let alive = true;
    setLeagueLoading(true);
    api.league().then(data => { if (alive) setLeagueBoard(data); })
      .catch(err => { if (alive) setError(err instanceof Error ? err.message : 'Не удалось загрузить лигу.'); })
      .finally(() => { if (alive) setLeagueLoading(false); });
    return () => { alive = false; };
  }, [user, tab, p.xp]);

  useEffect(() => {
    if (!user) { setReviewCards([]); return; }
    let alive = true;
    setReviewLoading(true);
    api.reviewQueue().then(data => { if (alive) setReviewCards(data.reviews); })
      .catch(() => {})
      .finally(() => { if (alive) setReviewLoading(false); });
    return () => { alive = false; };
  }, [user, p.completed]);

  useEffect(() => {
    if (!user) { setAira(null); return; }
    let alive = true;
    setAiraLoading(true);
    api.aira().then(data => { if (alive) setAira(data.recommendation); })
      .catch(() => { if (alive) setAira(null); })
      .finally(() => { if (alive) setAiraLoading(false); });
    return () => { alive = false; };
  }, [user, tab, p.completed, p.hearts]);

  useEffect(() => {
    if (!user || p.hearts >= 5 || !p.heartsNextAt || (heartRefreshRequested.current && clock - heartRefreshRequested.current < 15000)) return;
    if (new Date(p.heartsNextAt).getTime() <= clock) {
      heartRefreshRequested.current = clock;
      api.me().then(data => setP(data.progress)).catch(() => {});
    }
  }, [user, p.hearts, p.heartsNextAt, clock]);

  useEffect(() => {
    let alive = true;
    if (!getToken()) { setBooting(false); return () => { alive=false; }; }
    api.me().then(data => {
      if (!alive) return;
      setUser(data.user); setP(data.progress);
    }).catch(err => {
      if (!alive) return;
      clearToken(); setError(err.message || 'Сессия завершена. Войди снова.');
    }).finally(() => { if (alive) setBooting(false); });
    return () => { alive=false; };
  }, []);

  function acceptSession(data: {user:User;accessToken:string;progress?:Progress}) {
    setToken(data.accessToken); setUser(data.user);
    if (data.progress) setP(data.progress);
    setError(''); setTab('home');
  }
  function logout() {
    clearToken(); setUser(null); setP(emptyProgress); setLessonId(null); setComplete(false); setError('');
  }
  function start(id:string) {
    if (p.hearts <= 0) { setError('Жизни закончились. Следующая восстановится через '+formatCountdown(p.heartsNextAt, clock)+'.'); return; }
    setLessonId(id); setStep(0); setChoice(''); setMultiSelections([]); setOrderSelections([]); setAnswers([]); setChecked(false); setComplete(false); setReviewMode(false); setReviewAwaitingRating(false); setTab('home'); setError('');
  }
  function startReview(id:string) {
    setLessonId(id); setStep(0); setChoice(''); setMultiSelections([]); setOrderSelections([]); setAnswers([]); setChecked(false);
    setComplete(false); setReviewMode(true); setReviewAwaitingRating(false); setTab('home'); setError('');
  }

  async function submitReview(rating:ReviewRating) {
    if (!lesson || saving) return;
    setSaving(true); setError('');
    try {
      await api.submitReview(lesson.id, rating);
      const queue = await api.reviewQueue();
      setReviewCards(queue.reviews);
      setLessonId(null); setReviewMode(false); setReviewAwaitingRating(false); setTab('reviews');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сохранить повторение.');
    } finally { setSaving(false); }
  }

  const lesson = lessons.find(x => x.id === lessonId);
  const ex = lesson?.exercises[step];
  const canVerify = ex?.kind === 'multi' ? multiSelections.length > 0
    : ex?.kind === 'order' ? orderSelections.length === ex.options.length
    : Boolean(choice.trim());

  function toggleMulti(option:string) {
    setMultiSelections(previous => {
      const next = previous.includes(option) ? previous.filter(item => item !== option) : [...previous, option];
      setChoice(JSON.stringify(ex?.options.filter(item => next.includes(item)) || []));
      return next;
    });
  }

  function chooseOrder(option:string) {
    setOrderSelections(previous => {
      if (previous.includes(option) || !ex || previous.length >= ex.options.length) return previous;
      const next = [...previous, option];
      setChoice(JSON.stringify(next));
      return next;
    });
  }

  function resetExerciseInput() {
    setChoice('');
    setMultiSelections([]);
    setOrderSelections([]);
  }

  function normalizeInput(value:string) {
    return value.trim().toLocaleLowerCase('ru').replace(/[.!?]/g, '').replace(/\s+/g, ' ');
  }

  async function verifyAnswer() {
    if (!ex || !canVerify || saving) return;
    if (!reviewMode && p.hearts <= 0) { setError('Жизни закончились. Подожди восстановления.'); return; }
    const isCorrect = ex.kind === 'fill' ? normalizeInput(choice) === normalizeInput(ex.answer) : choice === ex.answer;
    setCorrect(isCorrect); setChecked(true);
    if (isCorrect) setAnswers(previous => { const next=[...previous]; next[step]=choice; return next; });
    if (!isCorrect && !reviewMode) {
      setSaving(true); setError('');
      try { const result = await api.incorrectAnswer(); setP(result.progress); }
      catch (err) { setError(err instanceof Error ? err.message : 'Не удалось сохранить ответ.'); }
      finally { setSaving(false); }
    }
  }

  async function next() {
    if (!lesson || saving) return;
    if (!reviewMode && p.hearts <= 0) { setError('Жизни закончились. Подожди восстановления.'); return; }
    if (step + 1 < lesson.exercises.length) {
      setStep(step+1); resetExerciseInput(); setChecked(false); return;
    }
    if (reviewMode) { setReviewAwaitingRating(true); return; }
    setSaving(true); setError('');
    try {
      const result = await api.completeLesson(lesson.id, answers);
      setP(result.progress);
      setLessonId(null); setComplete(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сохранить урок.');
    } finally { setSaving(false); }
  }

  if (booting) return <div className="auth-screen"><div className="auth-card"><div className="auth-mark">A</div><LoaderCircle className="spin"/><p>Загружаем твой профиль…</p></div></div>;
  if (!user) return <AuthScreen onAuthenticated={acceptSession} initialError={error} />;

  const nav = [['home','Главная',House],['path','Мой путь',Target],['reviews','Повторение',Brain],['leagues','Лиги',Trophy],['profile','Профиль',Activity]] as const;
  return <div className="app">
    <aside className="side">
      <div className="brand"><b>A</b><span>ASCEND <i>2</i><small>PERSONAL GROWTH OS</small></span></div>
      <label>ПРОСТРАНСТВО</label>
      {nav.map(([id,n,I])=><button className={tab===id?'nav active':'nav'} onClick={()=>{setTab(id);setLessonId(null);setComplete(false);setError('')}} key={id}><I size={18}/>{n}</button>)}
      <div className="mentor"><Sparkles/><span><b>AIRA</b><small>Твой AI-наставник</small></span></div>
    </aside>
    <main>
      <header><small>ТВОЁ РАЗВИТИЕ / {tab.toUpperCase()}</small><div className="stats"><span><Flame/> {p.streak}</span><span><Zap/> {p.xp} XP</span><span className="heart-stat"><Heart/> {p.hearts}{p.hearts<5&&p.heartsNextAt&&<small>{formatCountdown(p.heartsNextAt,clock)}</small>}</span><b className="avatar">{user.email.slice(0,1).toUpperCase()}</b><button className="logout" onClick={logout} title="Выйти"><LogOut size={16}/></button></div></header>
      {error && <div className="notice-error" role="alert">{error}</div>}
      {lesson&&reviewAwaitingRating ? <section className="lesson review-rating"><small>ИНТЕРВАЛЬНОЕ ПОВТОРЕНИЕ</small><h1>Насколько легко вспомнил материал?</h1><p>Оцени своё воспоминание — система подберёт следующий интервал.</p><div className="review-ratings"><button disabled={saving} onClick={()=>submitReview('again')}><b>Забыл</b><small>Повторить скоро</small></button><button disabled={saving} onClick={()=>submitReview('hard')}><b>Сложно</b><small>Нужна практика</small></button><button disabled={saving} onClick={()=>submitReview('good')}><b>Хорошо</b><small>Вспомнил</small></button><button disabled={saving} onClick={()=>submitReview('easy')}><b>Легко</b><small>Уверенно знаю</small></button></div></section> : lesson&&ex ? <section className="lesson">
        <button className="back" onClick={()=>setLessonId(null)}>← Выйти из урока</button>
        <div className="progress"><span style={{width:((step+1)/lesson.exercises.length*100)+'%'}}/></div>
        <small>{ex.kind==='scenario'?'ПРАКТИЧЕСКАЯ СИТУАЦИЯ':ex.kind==='truefalse'?'ВЕРНО ИЛИ НЕТ':ex.kind==='multi'?'ВЫБЕРИ НЕСКОЛЬКО':ex.kind==='fill'?'ВВЕДИ ОТВЕТ':ex.kind==='order'?'ПРАВИЛЬНАЯ ПОСЛЕДОВАТЕЛЬНОСТЬ':'ВОПРОС НА ЗНАНИЯ'} · {step+1} ИЗ {lesson.exercises.length}</small><h1>{ex.prompt}</h1><p>{ex.kind==='multi'?'Отметь все подходящие варианты.':ex.kind==='order'?'Нажимай пункты в правильном порядке.':ex.kind==='fill'?'Введи ответ своими словами.':'Выбери правильный ответ.'}</p>
        {ex.kind==='fill' ? <input className="fill-answer" value={choice} disabled={checked} onChange={event=>setChoice(event.target.value)} onKeyDown={event=>{if(event.key==='Enter'&&canVerify&&!checked)verifyAnswer()}} placeholder="Твой ответ…" autoComplete="off"/> :
          ex.kind==='multi' ? <><div className="options">{ex.options.map(o=><button type="button" disabled={checked} aria-pressed={multiSelections.includes(o)} className={multiSelections.includes(o)?'chosen':'option'} onClick={()=>toggleMulti(o)} key={o}><span>{multiSelections.includes(o)?'✓':'+'}</span>{o}</button>)}</div><small className="selection-count">Выбрано: {multiSelections.length}</small></> :
          ex.kind==='order' ? <><div className="options order-options">{ex.options.map(o=><button type="button" disabled={checked||orderSelections.includes(o)} className={orderSelections.includes(o)?'chosen':'option'} onClick={()=>chooseOrder(o)} key={o}><span className="order-number">{orderSelections.includes(o)?orderSelections.indexOf(o)+1:'·'}</span>{o}<ChevronRight/></button>)}</div><div className="order-footer"><small>Шагов: {orderSelections.length}/{ex.options.length}</small><button type="button" disabled={checked||!orderSelections.length} onClick={resetExerciseInput}>Сбросить</button></div></> :
          <div className="options">{ex.options.map(o=><button type="button" disabled={checked} aria-pressed={choice===o} className={choice===o?'chosen':'option'} onClick={()=>setChoice(o)} key={o}>{o}<ChevronRight/></button>)}</div>}
        {checked&&<div className={correct?'good':'bad'}><b>{correct?'Верно!':'Пока не совсем.'}</b><p>{correct?'Отличная работа.':'Подсказка: '+ex.hint}</p></div>}
        {!checked ? <button className="primary" disabled={!canVerify||saving} onClick={verifyAnswer}>Проверить</button> : <button className="primary" disabled={saving} onClick={()=>correct?next():(resetExerciseInput(),setChecked(false))}>{saving?'Сохраняем…':correct?'Продолжить':'Попробовать ещё'} <ChevronRight/></button>}
      </section> : complete ? <section className="lesson center"><Medal size={50}/><h1>Урок завершён!</h1><p>Результат сохранён в твоём аккаунте.</p><div className="earned">Твой баланс: {p.xp} XP</div><button className="primary" onClick={()=>{setComplete(false);setTab('path')}}>К маршруту</button></section>
      : tab==='home' ? <>
        <section className="hero"><small>✦ ТВОЙ ПЕРСОНАЛЬНЫЙ ПРОГРЕСС</small><h1>Становись сильнее.<br/><em>Каждый день.</em></h1><p>Маленькие действия. Большие изменения.</p><button className="primary" onClick={()=>start(lessons.find(x=>!p.completed.includes(x.id))?.id||lessons[0].id)}><Play size={16}/> Продолжить путь</button><div className="hero-level">УРОВЕНЬ<b>{p.level}</b>ASCENDER</div></section>
        <h2>Твой прогресс</h2><section className="metrics"><article><Zap/><small>ОПЫТ</small><b>{p.xp} XP</b><div className="bar"><span style={{width:(p.xp%100)+'%'}}/></div></article><article><Flame/><small>СЕРИЯ</small><b>{p.streak} дней</b><p>Не прерывай ритм</p></article><article><Medal/><small>УРОКИ</small><b>{p.completed.length}/{lessons.length}</b><p>Завершено</p></article></section>
        <h2>Миссии дня</h2><section className="mission-grid">{(p.missions||[]).map(m=><article className="mission-card" key={m.id}><div className="mission-top"><b>{m.title}</b><span>{m.claimed?'✓':'+'+m.reward+' XP'}</span></div><p>{m.description}</p><div className="mission-progress"><span style={{width:(m.progress/m.target*100)+'%'}}/></div><small>{m.progress}/{m.target} · {m.claimed?'Награда получена':'В процессе'}</small></article>)}</section>
        <h2>Достижения</h2><section className="achievement-grid">{(p.achievements||[]).map(a=><article className={a.unlocked?'achievement unlocked':'achievement'} key={a.id}><Medal size={18}/><div><b>{a.title}</b><small>{a.description}</small></div></article>)}</section>
        <h2>Направления развития</h2><section className="tracks"><Track icon={<Brain/>} name="Интеллект" detail="Мышление, память и фокус" color="violet"/><Track icon={<Activity/>} name="Физическая форма" detail="Сила и выносливость" color="teal"/><Track icon={<Briefcase/>} name="Карьера" detail="Навыки и рост" color="gold"/><Track icon={<Target/>} name="Самодисциплина" detail="Привычки и эффективность" color="coral"/></section>
        <section className="aira"><Sparkles/><div className="aira-content"><small>AIRA · ТВОЙ НАСТАВНИК</small><b>{airaLoading?'Анализирую твой прогресс…':aira?.title||'Твой следующий шаг'}</b><p>{airaLoading?'Подбираю действие по твоему прогрессу.':aira?.reason||'Рекомендации временно недоступны.'}</p>{!airaLoading&&aira?.action&&<button className="aira-action" onClick={()=>aira.kind==='review'?startReview(aira.action!):start(aira.action!)}>{aira.kind==='review'?'Повторить материал':'Начать урок'} <ChevronRight size={14}/></button>}</div></section>
      </> : tab==='path' ? <>
        <h1>Твой маршрут</h1><p>Проходи короткие уроки и открывай новые этапы.</p>
        {[...new Set(lessons.map(l=>l.area))].map(area=><section className="path-group" key={area}><h2>{area}</h2>{lessons.filter(l=>l.area===area).map(l=><article className="pathcard" key={l.id}><b className="number">{p.completed.includes(l.id)?'✓':lessons.indexOf(l)+1}</b><div><small>{p.completed.includes(l.id)?'ЗАВЕРШЕНО':'ЭТАП РАЗВИТИЯ'}</small><h3>{l.title}</h3><p>{l.description} · {l.exercises.length} заданий · {l.xp} XP</p></div><button className="primary" onClick={()=>start(l.id)}>{p.completed.includes(l.id)?'Повторить':'Начать'}</button></article>)}</section>)}
      </> : tab==='reviews' ? <><h1>Повторение</h1><p>Материалы, которые пора закрепить.</p>{reviewLoading?<div className="empty">Загружаем очередь…</div>:reviewCards.length?<section className="review-list">{reviewCards.map(card=>{const item=lessons.find(x=>x.id===card.lessonId);if(!item)return null;return <article className="review-card" key={card.lessonId}><div><small>{card.reviewCount?'ПОВТОРЕНИЕ':'ПЕРВОЕ ЗАКРЕПЛЕНИЕ'}</small><h3>{item.title}</h3><p>{item.area} · {card.reviewCount} повторений</p></div><button className="primary" onClick={()=>startReview(card.lessonId)}>Начать <ChevronRight/></button></article>})}</section>:<div className="empty"><Brain size={40}/><h3>Всё закреплено</h3><p>Новые материалы появятся здесь после прохождения уроков.</p></div>}</> : tab==='leagues' ? <><div className="league-heading"><div><small>СЕЗОННАЯ СОРЕВНОВАТЕЛЬНОСТЬ</small><h1>Лига</h1><p>Соревнуйся с другими участниками и набирай XP за уроки.</p></div>{leagueBoard&&<div className="division-badge"><Trophy/><span><small>ДИВИЗИОН</small><b>{leagueBoard.division.name} {leagueBoard.division.number}</b><small className={leagueBoard.division.change>0?'tier-up':leagueBoard.division.change<0?'tier-down':'tier-stable'}>{leagueBoard.division.change>0?'↑ ПОВЫШЕНИЕ':leagueBoard.division.change<0?'↓ ПОНИЖЕНИЕ':'ТЕКУЩИЙ УРОВЕНЬ'}</small></span></div>}</div>{leagueLoading?<div className="empty">Загружаем рейтинг…</div>:leagueBoard?<><section className="league-summary"><article><small>ТВОЁ МЕСТО</small><b>{leagueBoard.currentUser?'#'+leagueBoard.currentUser.rank:'—'}</b></article><article><small>ТВОЙ РЕЗУЛЬТАТ</small><b>{leagueBoard.currentUser?.xp??0} XP</b></article><article><small>УЧАСТНИКИ</small><b>{leagueBoard.leaderboard.length}/30</b></article></section><section className="league-panel"><div className="league-panel-head"><div><b>Таблица дивизиона</b><small>{new Date(leagueBoard.season.startsAt).toLocaleDateString('ru-RU')} — {new Date(leagueBoard.season.endsAt).toLocaleDateString('ru-RU')}</small></div><span>НЕДЕЛЯ</span></div>{leagueBoard.leaderboard.map(member=><article className={member.isCurrentUser?'league-row current':'league-row'} key={member.userId}><b className="league-rank">{member.rank===1?'♛':member.rank}</b><div className="league-player"><b>{member.displayName}{member.isCurrentUser?' · Ты':''}</b><small>{member.isCurrentUser?'Твой результат':'Участник дивизиона'}</small></div><strong>{member.xp} XP</strong></article>)}{leagueBoard.leaderboard.length<30&&<div className="league-footnote">Топ-5 переходят выше, нижние 5 — ниже при составе от 10 участников. Новые игроки начинают с Bronze.</div>}</section></>:<div className="empty"><Trophy size={40}/><h3>Не удалось загрузить лигу</h3><p>Попробуй открыть вкладку ещё раз.</p></div>}</>
      : <><h1>Профиль</h1><div className="profile"><b className="avatar">{user.email.slice(0,1).toUpperCase()}</b><div><h3>{user.email}</h3><p>Уровень {p.level} · Ascender</p></div></div><section className="metrics"><article><small>ОПЫТ</small><b>{p.xp} XP</b></article><article><small>СЕРИЯ</small><b>{p.streak} дней</b></article><article><small>УРОКИ</small><b>{p.completed.length}</b></article></section></>}
    </main>
  </div>;
}

function formatCountdown(nextAt:string|undefined|null, now:number) {
  if (!nextAt) return '30:00';
  const seconds=Math.max(0,Math.ceil((new Date(nextAt).getTime()-now)/1000));
  return String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');
}

function AuthScreen({onAuthenticated,initialError}:{onAuthenticated:(data:{user:User;accessToken:string;progress?:Progress})=>void;initialError:string}) {
  const [mode,setMode]=useState<'login'|'register'>('login');
  const [email,setEmail]=useState(''); const [password,setPassword]=useState('');
  const [busy,setBusy]=useState(false); const [error,setError]=useState(initialError);
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const result=mode==='register'?await api.register(email,password):await api.login(email,password);
      setToken(result.accessToken);
      const profile=await api.me();
      onAuthenticated({...result,progress:profile.progress});
    } catch(err) { clearToken(); setError(err instanceof Error?err.message:'Не удалось выполнить вход.'); }
    finally { setBusy(false); }
  }
  return <div className="auth-screen"><form className="auth-card" onSubmit={submit}>
    <div className="auth-mark">A</div><div className="eyebrow">PERSONAL GROWTH OS</div>
    <h1>{mode==='login'?'С возвращением':'Создай аккаунт'}</h1><p>{mode==='login'?'Войди, чтобы продолжить свой путь.':'Твой прогресс будет сохраняться в аккаунте.'}</p>
    <label htmlFor="auth-email">EMAIL</label><input id="auth-email" type="email" autoComplete="email" required maxLength={254} value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com"/>
    <label htmlFor="auth-password">ПАРОЛЬ</label><input id="auth-password" type="password" autoComplete={mode==='login'?'current-password':'new-password'} required minLength={mode==='login'?1:10} maxLength={72} value={password} onChange={e=>setPassword(e.target.value)} placeholder={mode==='login'?'Твой пароль':'Минимум 10 символов'}/>
    {mode==='register'&&<small className="password-note">Нужны заглавная и строчная буквы и цифра.</small>}
    {error&&<div className="notice-error" role="alert">{error}</div>}
    <button className="primary auth-submit" disabled={busy}>{busy?<><LoaderCircle className="spin"/> Подключаем…</>:mode==='login'?'Войти':'Зарегистрироваться'}</button>
    <button type="button" className="auth-switch" onClick={()=>{setMode(mode==='login'?'register':'login');setError('')}}>{mode==='login'?'Нет аккаунта? Создать':'Уже есть аккаунт? Войти'}</button>
  </form></div>;
}

function Track({icon,name,detail,color}:{icon:ReactNode;name:string;detail:string;color:string}) {
  return <article className="track"><span className={'trackicon '+color}>{icon}</span><div><b>{name}</b><small>{detail}</small></div></article>;
}
