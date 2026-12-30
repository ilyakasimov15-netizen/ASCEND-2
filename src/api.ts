/// <reference types="vite/client" />
export type User = { id:string; email:string; createdAt:string };
export type Mission = {id:string;title:string;description:string;target:number;reward:number;progress:number;claimed:boolean};
export type Achievement = {id:string;title:string;description:string;unlocked:boolean};
export type ServerProgress = { xp:number; streak:number; hearts:number; heartsNextAt?:string|null; level:number; completed:string[]; missions?:Mission[]; achievements?:Achievement[] };
export type ReviewRating = 'again'|'hard'|'good'|'easy';
export type LeagueMember = {rank:number;userId:string;displayName:string;xp:number;isCurrentUser:boolean};
export type LeagueBoard = {season:{startsAt:string;endsAt:string};division:{number:number;tier:number;change:number;name:string};leaderboard:LeagueMember[];currentUser:LeagueMember|null};
export type ReviewCard = {lessonId:string;dueAt:string;reviewCount:number;state:Record<string,unknown>|null};
export type AiraRecommendation = {kind:'rest'|'review'|'lesson'|'mastery';title:string;description:string;action:string|null;reason:string};
export type AuthResponse = { user:User; accessToken:string; tokenType:'Bearer'; expiresIn:number };
const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
const TOKEN_KEY = 'ascend2.access-token';

export function getToken(){ return sessionStorage.getItem(TOKEN_KEY); }
export function setToken(token:string){ sessionStorage.setItem(TOKEN_KEY, token); }
export function clearToken(){ sessionStorage.removeItem(TOKEN_KEY); }

async function request<T>(path:string, options:RequestInit = {}, authenticated = true):Promise<T>{
  const headers = new Headers(options.headers);
  if(options.body) headers.set('Content-Type','application/json');
  if(authenticated){ const token=getToken(); if(token) headers.set('Authorization', 'Bearer '+token); }
  let response:Response;
  try { response = await fetch(API_BASE + path, {...options, headers}); }
  catch { throw new Error('Не удалось связаться с сервером. Проверь подключение.'); }
  const body = await response.json().catch(()=>({}));
  if(!response.ok){
    if(response.status===401 && authenticated) clearToken();
    throw new Error(body?.error?.message || 'Ошибка сервера. Попробуй позже.');
  }
  return body as T;
}

export const api = {
  register: (email:string,password:string) => request<AuthResponse>('/api/auth/register',{method:'POST',body:JSON.stringify({email,password})},false),
  login: (email:string,password:string) => request<AuthResponse>('/api/auth/login',{method:'POST',body:JSON.stringify({email,password})},false),
  me: () => request<{user:User;progress:ServerProgress}>('/api/me'),
  incorrectAnswer: () => request<{progress:ServerProgress}>('/api/me/answers/incorrect',{method:'POST'}),
  completeLesson: (lessonId:string, answers:string[]) => request<{alreadyCompleted:boolean;awardedXp?:number;missionBonus?:number;progress:ServerProgress}>(`/api/me/lessons/${encodeURIComponent(lessonId)}/complete`,{method:'POST',body:JSON.stringify({answers})}),
  league: () => request<LeagueBoard>('/api/me/league'),
  reviewQueue: () => request<{reviews:ReviewCard[]}>('/api/me/reviews'),
  aira: () => request<{recommendation:AiraRecommendation}>('/api/me/aira'),
  submitReview: (lessonId:string,rating:ReviewRating) => request<{review:ReviewCard&{rating:ReviewRating}}>('/api/me/reviews/'+encodeURIComponent(lessonId),{method:'POST',body:JSON.stringify({rating})})
};
