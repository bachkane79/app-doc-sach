import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createSessionToken, loadUsers, isUsingDefaultPassword, SHARED_DEFAULT_PASSWORD } from "../server/auth/authService.ts";
import { APP_ADMIN_ONLY } from "../src/utils/appAccess.ts";
import { pool } from "../src/db/index.ts";

const base = process.env.READPLUS_TEST_URL || "http://localhost:3000";
const email = `readplus-smoke-${randomUUID()}@example.invalid`;
let uid = "";
const password = randomUUID();
let draftId = "";

async function request(path: string, body?: unknown, token?: string) {
  const response = await fetch(base + path, {
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: response.status, data: await response.json() };
}

if (APP_ADMIN_ONLY) {
  try {
    const users = await loadUsers();
    const admin = users.find(user => user.role === "admin" && !user.isBanned)!;
    const reader = users.find(user => user.role === "reader" && !user.isBanned)!;
    const adminToken = createSessionToken(admin);
    const readerToken = createSessionToken(reader);
    assert.equal((await request("/api/health")).status, 200);
    assert.equal((await request("/api/auth/register", { name: "Smoke Test", email, password })).status, 403);
    const defaultReader = users.find(user => user.role === "reader" && !user.isBanned && isUsingDefaultPassword(user));
    if (defaultReader) {
      const login = await request("/api/auth/login", { email: defaultReader.email, password: SHARED_DEFAULT_PASSWORD });
      assert.equal(login.status, 403);
      assert.equal(login.data.token, undefined);
    }
    for (const path of ["/api/auth/me", "/api/books/uploaded", "/api/db/reading-sessions", "/books/so-do.pdf", "/sample_vietnamese_doc.pdf"]) {
      assert.equal((await fetch(base + path)).status, 401, path);
      assert.equal((await fetch(base + path, { headers: { Authorization: `Bearer ${readerToken}` } })).status, 403, path);
    }
    const me = await fetch(base + "/api/auth/me", { headers: { Authorization: `Bearer ${adminToken}` } });
    assert.equal(me.status, 200);
    assert.equal((await me.json()).user.role, "admin");
    const cookie = me.headers.get("set-cookie") || "";
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Strict/i);
    const cookieHeader = cookie.split(";")[0];
    assert.equal((await fetch(base + "/api/books/uploaded", { headers: { Cookie: cookieHeader } })).status, 200);
    const pdf = await fetch(base + "/books/so-do.pdf", { headers: { Cookie: cookieHeader, Range: "bytes=0-4" } });
    assert.equal(pdf.status, 206);
    assert.equal(await pdf.text(), "%PDF-");
    const logout = await fetch(base + "/api/auth/logout", { method: "POST", headers: { Cookie: cookieHeader } });
    assert.match(logout.headers.get("set-cookie") || "", /Expires=Thu, 01 Jan 1970/i);
    console.log("PASS: admin-only access, existing reader sessions, registration, admin cookie and protected PDFs.");
  } finally {
    await pool.end();
  }
} else try {
  const registered = await request("/api/auth/register", { name: "Readplus Smoke Test", email, password });
  assert.equal(registered.status, 201);
  uid = registered.data.user.id;
  const token = registered.data.token;
  assert.equal((await request("/api/auth/me", undefined, token)).status, 200);
  assert.equal((await request("/api/health")).data.database, "not_checked");
  assert.equal((await request("/api/books/uploaded")).status, 200);
  assert.equal((await request("/api/books/search?q=")).status, 400);
  const session = await request("/api/db/reading-sessions", {
    id: `${uid}-smoke`, uid, dateIso: "2026-11-27", minutes: 3, pagesRead: 2,
  }, token);
  assert.equal(session.status, 200);
  assert.equal((await request("/api/db/reading-sessions?all=true", undefined, token)).status, 403);
  const scoped = await request("/api/db/reading-sessions?uid=unrelated-account&email=%25", undefined, token);
  assert.equal(scoped.status, 200);
  assert.ok(scoped.data.sessions.length > 0);
  assert.ok(scoped.data.sessions.every((row: { uid: string }) => row.uid === uid));
  assert.equal((await request("/api/db/reading-sessions", {
    id: uid + "-foreign", uid: "unrelated-account", dateIso: "2026-11-27", minutes: 3,
  }, token)).status, 403);
  assert.equal((await request(`/api/db/users/${uid}`, undefined, token)).data.user.totalMinutes, 3);
  await request("/api/db/reading-sessions", {
    id: `${uid}-smoke`, uid, dateIso: "2026-11-27", minutes: 3, pagesRead: 2,
  }, token);
  assert.equal((await request(`/api/db/users/${uid}`, undefined, token)).data.user.totalMinutes, 3);
  const paper = await request("/api/db/paper-sessions", {
    id: `${uid}-paper`, uid, readingDate: "2026-11-27", durationSeconds: 119,
    durationMinutes: 99, verificationPassed: true, pagesReadCount: 2,
  }, token);
  assert.equal(paper.status, 200);
  assert.equal(paper.data.session.durationMinutes, 1);
  assert.equal((await request(`/api/db/users/${uid}`, undefined, token)).data.user.totalMinutes, 4);
  const login = await request("/api/auth/login",{email,password}); assert.equal(login.status,200);
  assert.equal((await request("/api/auth/login",{email,password:"wrong-password"})).status,401);
  assert.equal((await request("/api/auth/login",{email:"doanthanhsang26@gmail.com",password:randomUUID()})).status,401);
  assert.equal((await request("/api/auth/profile",{userId:uid,name:"Unauthorized overwrite"})).status,401);
  assert.equal((await request("/api/auth/change-password",{currentPassword:"wrong",newPassword:"new-password-test"},token)).status,403);
  assert.equal((await request("/api/auth/change-password",{currentPassword:password,newPassword:"new-password-test"},token)).status,200);
  assert.equal((await request("/api/auth/login",{email,password})).status,401);
  assert.equal((await request("/api/auth/login",{email,password:"new-password-test"})).status,200);
  const owner=(await loadUsers()).find(user=>user.email === "doanthanhsang26@gmail.com")!;
  const adminToken=createSessionToken(owner);
  const snapshot = await request("/api/db/admin/snapshot",undefined,adminToken);
  assert.equal(snapshot.status,200);
  assert.equal(snapshot.data.users.find((user:any)=>user.uid === uid).totalMinutes,4);
  assert.equal(snapshot.data.readingSessions.filter((session:any)=>session.uid === uid).reduce((sum:number,session:any)=>sum+session.minutes,0),4);
  assert.match((await fetch(base+"/api/does-not-exist")).headers.get("content-type") || "",/json/);
  const pdf=await readFile("public/sample_vietnamese_doc.pdf");
  const uploaded=await fetch(base+`/api/books/pdf-file/${uid}`,{method:"POST",headers:{Authorization:`Bearer ${adminToken}`,"Content-Type":"application/pdf"},body:pdf});
  assert.equal(uploaded.status,200);
  const ranged=await fetch(base+`/api/books/pdf-file/${uid}`,{headers:{Range:"bytes=0-4"}});
  assert.equal(ranged.status,206);assert.equal(await ranged.text(),"%PDF-");
  assert.equal((await fetch(base+`/api/books/pdf-file/${uid}`,{method:"DELETE"})).status,403);
  draftId=`${uid}-draft`;
  assert.equal((await request("/api/admin/books/create-draft",{title:"Deployment verification",customId:draftId},adminToken)).status,200);
  const draftUpload=await fetch(base+`/api/admin/books/${draftId}/upload-pdf`,{method:"POST",headers:{Authorization:`Bearer ${adminToken}`,"Content-Type":"application/pdf"},body:pdf});
  assert.equal(draftUpload.status,200);
  const conversion=await request(`/api/admin/books/${draftId}/start-conversion`,{},adminToken);
  assert.equal(conversion.status,200);
  let finalStatus="";
  for(let attempt=0;attempt<90;attempt++) {
    const result=await request(`/api/admin/jobs/${conversion.data.jobId}`,undefined,adminToken);
    finalStatus=result.data.job?.status;
    if(["ready","needs_review","failed"].includes(finalStatus))break;
    await new Promise(resolve=>setTimeout(resolve,300));
  }
  assert.ok(["ready","needs_review"].includes(finalStatus),`PDF conversion status: ${finalStatus}`);
  console.log("PASS: password login/change, blocked admin bypass, admin/student totals, persistent PDF upload/ranges and real PDF conversion.");
  assert.equal((await request("/api/auth/register", { name: "Duplicate", email, password: randomUUID() })).status, 409);
  console.log("PASS: production registration/auth, Neon health, specific book routes, SQL session write, duplicate account rejection.");
} finally {
  await pool.query(`update app_documents set payload=(select coalesce(jsonb_agg(u),'[]'::jsonb)
    from jsonb_array_elements(payload) u where u->>'email' <> $1) where key='auth_users'`, [email]);
  if (uid) {
    await pool.query("delete from reading_sessions where uid=$1", [uid]);
    await pool.query("delete from paper_reading_sessions where uid=$1", [uid]);
    await pool.query("delete from users where uid=$1", [uid]);
    await pool.query("delete from app_files where key=$1 or starts_with(key,$2)",[`pdf-files/${uid}.pdf`,`pdf-originals/${draftId}_v`]);
    await pool.query("delete from conversion_jobs where book_id=$1",[draftId]);
    await pool.query("delete from book_chapters where book_id=$1",[draftId]);
    await pool.query("delete from admin_book_drafts where id=$1",[draftId]);
  }
  await pool.end();
}
