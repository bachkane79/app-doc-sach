import { pool } from "../src/db/index.ts";
try {
  const result = await pool.query(`select
    (select count(*) from users)::int as users,
    (select count(*) from reading_sessions)::int as reading_sessions,
    (select count(*) from paper_reading_sessions)::int as paper_sessions,
    (select count(*) from reading_sessions where minutes < 0 or minutes > 90)::int as unusual_reading_durations,
    (select count(*) from paper_reading_sessions where duration_seconds > 0 and duration_minutes <> least(90,floor(duration_seconds/60.0)))::int as paper_duration_mismatches,
    (select count(*) from reading_sessions r left join users u on u.uid=r.uid where u.uid is null)::int as orphan_sessions,
    (select count(*) from users u where total_minutes < (select coalesce(sum(minutes),0) from reading_sessions r where r.uid=u.uid))::int as profiles_below_session_sum,
    (select count(*) from app_documents where key in ('reading_sessions_legacy','paper_sessions_legacy'))::int as legacy_session_stores`);
  console.log(JSON.stringify(result.rows[0], null, 2));
} finally { await pool.end(); }
