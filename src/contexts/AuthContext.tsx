import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import { sqlApiClient } from "../services/sqlApiClient";
import { safeGetStorageItem, safeSetStorageItem, safeRemoveStorageItem, safeParseJson } from "../utils/safeStorage";
import { APP_ADMIN_ONLY, APP_ADMIN_ONLY_MESSAGE } from "../utils/appAccess";
export const ADMIN_EMAIL = "doanthanhsang26@gmail.com";
export const DEFAULT_ADMIN_EMAIL = "admin@readplus.vn";
export const SECONDARY_ADMIN_EMAIL = "admin2@readplus.vn";
export const SECONDARY_ADMIN_USERNAMES = ["admin2", "sang_admin", "admin2@readplus.vn", "sang_admin@readplus.vn"];
export const DEFAULT_READER_EMAIL = "reader@readplus.vn";

export type UserRole = "admin" | "reader" | "guest";

export interface AuthenticatedUserProfile {
  id: string;
  uid: string;
  name: string;
  displayName: string | null;
  email: string | null;
  role: UserRole;
  avatar: string | null;
  photoURL: string | null;
  readingStreak: number;
  dailyReadingGoalMinutes?: number;
  preferredTheme?: "light" | "dark" | "sepia";
  provider: "email" | "guest";
  lastLoginAt?: string;
  mustChangePassword?: boolean;
}

export type SocialProfile = AuthenticatedUserProfile;
export type StudentApprovalState = "admin" | "approved" | "pending" | "unregistered" | null;

export interface ReadingProgressRecord {
  currentPage: number;
  progressPercentage: number;
  lastReadAt: string;
}

export interface AuthContextType {
  user: AuthenticatedUserProfile | null;
  currentUser: AuthenticatedUserProfile | null;
  token: string | null;
  isAuthenticated: boolean;
  authProvider: "email" | "guest" | null;
  isAdmin: boolean;
  isLoading: boolean;
  isAuthProcessing: "email" | "guest" | null;
  authError: string | null;
  authNotice: string | null;
  authStatusBanner: string | null;
  studentApprovalState: StudentApprovalState;
  readingProgressMap: Record<string, ReadingProgressRecord>;
  isLoginModalOpen: boolean;
  openLoginModal: () => void;
  closeLoginModal: () => void;
  clearAuthMessages: () => void;
  dismissStatusBanner: () => void;
  // Server-authenticated email/password sessions
  login: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  register: (params: {
    name: string;
    email: string;
    password: string;
    avatar?: string;
    dailyReadingGoalMinutes?: number;
    preferredTheme?: "light" | "dark" | "sepia";
  }) => Promise<{ success: boolean; error?: string }>;
  loginAsGuest: () => Promise<boolean>;
  loginAsDemoReader: () => Promise<boolean>;
  loginAsDemoAdmin: () => Promise<boolean>;
  updateProfile: (params: {
    name?: string;
    dailyReadingGoalMinutes?: number;
    preferredTheme?: "light" | "dark" | "sepia";
    avatar?: string;
    readingStreak?: number;
  }) => Promise<{ success: boolean; error?: string }>;
  changePassword: (
    currentPassword: string,
    newPassword: string
  ) => Promise<{ success: boolean; message?: string; error?: string }>;
  changeRequiredPassword: (
    newPassword: string
  ) => Promise<{ success: boolean; message?: string; error?: string }>;
  sendPasswordReset: (
    email: string
  ) => Promise<{ success: boolean; message?: string; error?: string }>;
  syncBookReadingProgress: (
    bookId: string,
    currentPage: number,
    progressPercentage: number
  ) => Promise<void>;
  logout: () => Promise<void>;
  loginAsAdminDirectly: () => Promise<boolean>;
  signOut: () => Promise<void>;
  refreshAdminStatus: () => Promise<boolean>;
  getAdminAuthHeaders: () => Promise<Record<string, string>>;
}


export const STORAGE_KEY_CURRENT_USER = "currentUser";
export const STORAGE_KEY_AUTH_TOKEN = "readplus_auth_token";
const SESSION_KEYS = [STORAGE_KEY_CURRENT_USER,"readplus_auth_session_v2","socialUser"];
export function isEmailSystemAdmin(email: string | null | undefined): boolean {
  return [ADMIN_EMAIL,DEFAULT_ADMIN_EMAIL,SECONDARY_ADMIN_EMAIL,...SECONDARY_ADMIN_USERNAMES].includes(String(email || "").trim().toLowerCase());
}
function normalizeProfile(raw: any): AuthenticatedUserProfile {
  const id = String(raw.uid || raw.id);
  return { ...raw, id, uid:id, name:raw.name || raw.displayName || "Độc giả READ+", displayName:raw.name || raw.displayName,
    email:raw.email || null, avatar:raw.avatar || raw.photoURL || null, photoURL:raw.avatar || raw.photoURL || null,
    role:raw.role === "admin" ? "admin" : raw.role === "guest" ? "guest" : "reader",
    provider:raw.role === "guest" ? "guest" : "email", readingStreak:Number(raw.readingStreak)||0 };
}
function persist(profile: AuthenticatedUserProfile, token: string | null): void {
  for (const key of SESSION_KEYS) safeSetStorageItem(key,JSON.stringify(profile));
  if(token) safeSetStorageItem(STORAGE_KEY_AUTH_TOKEN,token); else safeRemoveStorageItem(STORAGE_KEY_AUTH_TOKEN);
  if(profile.role === "admin") safeSetStorageItem("readplus_IsAdmin","true"); else safeRemoveStorageItem("readplus_IsAdmin");
}
function clearSession(): void {
  for(const key of [...SESSION_KEYS,STORAGE_KEY_AUTH_TOKEN,"readplus_IsAdmin","readplus_owner_admin_session_v1"]) safeRemoveStorageItem(key);
}
async function authRequest(path: string, body?: unknown): Promise<any> {
  const token = safeGetStorageItem(STORAGE_KEY_AUTH_TOKEN);
  const response = await fetch(path,{ method:body === undefined ? "GET" : "POST", credentials:"include",
    headers:{ "Content-Type":"application/json",...(token ? {Authorization:`Bearer ${token}`} : {}) },
    ...(body === undefined ? {} : {body:JSON.stringify(body)}), signal:AbortSignal.timeout(20000) });
  const data = await response.json().catch(()=>({}));
  if(!response.ok) throw Object.assign(new Error(data.error || "Không thể kết nối tài khoản. Vui lòng thử lại."),{status:response.status});
  return data;
}
const AuthContext = createContext<AuthContextType | null>(null);
export const AuthProvider: React.FC<{children:React.ReactNode}> = ({children}) => {
  const [user,setUser] = useState<AuthenticatedUserProfile|null>(null);
  const [token,setToken] = useState<string|null>(null);
  const [isLoading,setIsLoading] = useState(true);
  const [isAuthProcessing,setIsAuthProcessing] = useState<"email"|"guest"|null>(null);
  const [authError,setAuthError] = useState<string|null>(null);
  const [authNotice,setAuthNotice] = useState<string|null>(null);
  const [authStatusBanner,setAuthStatusBanner] = useState<string|null>(null);
  const [isLoginModalOpen,setIsLoginModalOpen] = useState(false);
  const [readingProgressMap,setReadingProgressMap] = useState<Record<string,ReadingProgressRecord>>({});
  const openLoginModal = useCallback(()=>{setAuthError(null);setAuthNotice(null);setIsLoginModalOpen(true);},[]);
  const apply = useCallback(async (raw:any,newToken:string|null) => {
    const profile=normalizeProfile(raw);
    if (APP_ADMIN_ONLY && (profile.role !== "admin" || !newToken)) throw new Error(APP_ADMIN_ONLY_MESSAGE);
    persist(profile,newToken);setToken(newToken);setUser(profile);setAuthError(null);setIsLoginModalOpen(false);
    setReadingProgressMap({});
    if(profile.role !== "guest") {
      await sqlApiClient.upsertUser(profile.uid,{uid:profile.uid,name:profile.name,email:profile.email,avatar:profile.avatar}).catch(()=>{});
      const progress=await sqlApiClient.listReadingProgress(profile.uid).catch(()=>[]);
      setReadingProgressMap(Object.fromEntries(progress.map(item=>[String(item.bookId),item as unknown as ReadingProgressRecord])));
    }
  },[]);
  // Keep the account modal open until a flagged user replaces the shared password.
  useEffect(()=>{
    if(user?.mustChangePassword) setIsLoginModalOpen(true);
  },[user?.mustChangePassword]);
  useEffect(()=>{
    let cancelled=false;
    safeRemoveStorageItem("readplus_firebase_local_accounts_v1"); // Remove legacy plaintext password caches.
    const restore=async()=>{
      const saved=safeGetStorageItem(STORAGE_KEY_AUTH_TOKEN);
      if(!saved || saved.split(".").length !== 2) {
        clearSession();
        if (APP_ADMIN_ONLY) await authRequest("/api/auth/logout",{}).catch(()=>{});
        if(!cancelled)setIsLoading(false); return;
      }
      try {
        const data=await authRequest("/api/auth/me");
        if(cancelled)return;
        const profile=normalizeProfile(data.user);
        if (APP_ADMIN_ONLY && profile.role !== "admin") throw Object.assign(new Error(APP_ADMIN_ONLY_MESSAGE), {status:403});
        persist(profile,saved);setUser(profile);setToken(saved);
        const progress=await sqlApiClient.listReadingProgress(profile.uid).catch(()=>[]);
        if(!cancelled)setReadingProgressMap(Object.fromEntries(progress.map(item=>[String(item.bookId),item as unknown as ReadingProgressRecord])));
      } catch(error:any) {
        if(cancelled)return;
        if(error.status === 401 || error.status === 403 || APP_ADMIN_ONLY) {
          clearSession();
          if (APP_ADMIN_ONLY) {
            setAuthError(error.message);
            await authRequest("/api/auth/logout",{}).catch(()=>{});
          }
        }
        else {
          const cached=safeParseJson<any>(safeGetStorageItem(STORAGE_KEY_CURRENT_USER),null);
          if(cached?.provider === "email") {setUser(normalizeProfile(cached));setToken(saved);}
          setAuthNotice("Chưa kết nối được máy chủ. Dữ liệu chờ đồng bộ sẽ được gửi lại khi có mạng.");
        }
      } finally {if(!cancelled)setIsLoading(false);}
    };
    void restore();return()=>{cancelled=true;};
  },[]);
  const login = useCallback(async (email:string,password:string)=>{
    setIsAuthProcessing("email");setAuthError(null);
    try {
      const input=email.trim().toLowerCase();
      const data=await authRequest("/api/auth/login",{email:input.includes("@")?input:`${input}@readplus.vn`,password});
      await apply(data.user,data.token);return {success:true};
    }catch(error:any){setAuthError(error.message);return {success:false,error:error.message};}
    finally{setIsAuthProcessing(null);}
  },[apply]);
  const register = useCallback(async (params:Parameters<AuthContextType["register"]>[0])=>{
    setIsAuthProcessing("email");setAuthError(null);
    try {const data=await authRequest("/api/auth/register",params);await apply(data.user,data.token);return {success:true};}
    catch(error:any){setAuthError(error.message);return {success:false,error:error.message};}
    finally{setIsAuthProcessing(null);}
  },[apply]);
  const signOut = useCallback(async()=>{
    if (APP_ADMIN_ONLY) setIsLoading(true);
    clearSession();setUser(null);setToken(null);setReadingProgressMap({});setAuthNotice(null);setAuthError(null);setAuthStatusBanner(null);
    await authRequest("/api/auth/logout",{}).catch(()=>{});
    if (APP_ADMIN_ONLY) setIsLoading(false);
  },[]);
  const loginAsGuest = useCallback(async()=>{
    if (APP_ADMIN_ONLY) { setAuthError(APP_ADMIN_ONLY_MESSAGE); return false; }
    await apply({id:"guest",name:"Khách",role:"guest",provider:"guest"},null);return true;
  },[apply]);
  const requirePasswordLogin = useCallback(async()=>{openLoginModal();return false;},[openLoginModal]);
  const updateProfile = useCallback(async(params:Parameters<AuthContextType["updateProfile"]>[0])=>{
    if(!user)return {success:false,error:"Chưa đăng nhập."};
    try {
      const next=user.role === "guest" ? {...user,...params} : (await authRequest("/api/auth/profile",params)).user;
      const profile=normalizeProfile(next);persist(profile,token);setUser(profile);
      if(user.role !== "guest") await sqlApiClient.upsertUser(user.uid,{name:profile.name,avatar:profile.avatar,dailyReadingGoalMinutes:profile.dailyReadingGoalMinutes,preferredTheme:profile.preferredTheme});
      return {success:true};
    }catch(error:any){return {success:false,error:error.message};}
  },[user,token]);
  const changePassword = useCallback(async(currentPassword:string,newPassword:string)=>{
    setIsAuthProcessing("email");
    try{
      const data=await authRequest("/api/auth/change-password",{currentPassword,newPassword});
      const nextToken = data.token || token;
      if(data.user){const profile=normalizeProfile(data.user);persist(profile,nextToken);setUser(profile);}
      else if(data.token&&user){persist(user,data.token);}
      if(data.token)setToken(data.token);
      return {success:true,message:"Đã đổi mật khẩu thành công."};
    }
    catch(error:any){return {success:false,error:error.message};}finally{setIsAuthProcessing(null);}
  },[user,token]);
  const changeRequiredPassword = useCallback(async(newPassword:string)=>{
    setIsAuthProcessing("email");
    try{
      const data=await authRequest("/api/auth/change-password-required",{newPassword});
      if(data.user){const profile=normalizeProfile(data.user);persist(profile,data.token||token);setUser(profile);}
      if(data.token)setToken(data.token);
      return {success:true,message:"Đã đổi mật khẩu."};
    }catch(error:any){return {success:false,error:error.message};}finally{setIsAuthProcessing(null);}
  },[token]);
  const sendPasswordReset = useCallback(async(_email:string)=>({success:false,error:"Vui lòng liên hệ quản trị viên để khôi phục mật khẩu tài khoản."}),[]);
  const syncBookReadingProgress = useCallback(async(bookId:string,currentPage:number,progressPercentage:number)=>{
    if(!user)return;
    const record={currentPage,progressPercentage,lastReadAt:new Date().toISOString()};
    setReadingProgressMap(prev=>({...prev,[bookId]:record}));
    safeSetStorageItem(`readplus_reading_progress_${user.uid}`,JSON.stringify({...readingProgressMap,[bookId]:record}));
    if(user.role !== "guest") await sqlApiClient.saveReadingProgress(user.uid,bookId,record).catch(()=>{});
  },[user,readingProgressMap]);
  const getAdminAuthHeaders = useCallback(async()=>{
    const active=token || safeGetStorageItem(STORAGE_KEY_AUTH_TOKEN);
    return active ? {Authorization:`Bearer ${active}`} : {} as Record<string,string>;
  },[token]);
  const clearAuthMessages=useCallback(()=>{setAuthError(null);setAuthNotice(null);},[]);
  return <AuthContext.Provider value={{user,currentUser:user,token,isAuthenticated:Boolean(user),authProvider:user?.provider||null,
    isAdmin:user?.role === "admin",isLoading,isAuthProcessing,authError,authNotice,authStatusBanner,
    studentApprovalState:!user?null:user.role === "admin"?"admin":user.role === "guest"?"unregistered":"approved",
    readingProgressMap,isLoginModalOpen,openLoginModal,closeLoginModal:()=>setIsLoginModalOpen(false),clearAuthMessages,
    dismissStatusBanner:()=>setAuthStatusBanner(null),login,register,loginAsGuest,loginAsDemoReader:requirePasswordLogin,
    loginAsDemoAdmin:requirePasswordLogin,loginAsAdminDirectly:requirePasswordLogin,updateProfile,changePassword,changeRequiredPassword,sendPasswordReset,
    syncBookReadingProgress,logout:signOut,signOut,refreshAdminStatus:async()=>user?.role === "admin",getAdminAuthHeaders
  }}>{children}</AuthContext.Provider>;
};
export const useAuth=()=>{const context=useContext(AuthContext);if(!context)throw new Error("AuthProvider is required.");return context;};
