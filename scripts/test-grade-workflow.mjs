// Full grade management, approval, three-signature, issuance, verification,
// privacy, and correction test. Runs against the real database inside one
// transaction and always rolls back. No test data is left in production.
import path from "node:path";
import { Client } from "pg";

for (const f of [".env", ".env.local"]) {
  try { process.loadEnvFile(path.resolve(f)); } catch {}
}

const client = new Client({
  connectionString: process.env.SUPABASE_DB_URL || process.env.SUPABASE_DB,
  ssl: { rejectUnauthorized: false },
});
await client.connect();

const one = async (sql, params = []) => (await client.query(sql, params)).rows[0];
const asUser = async (userId, sql, params = []) => {
  await client.query("set local role authenticated");
  await client.query("select set_config('request.jwt.claims', $1, true)", [
    JSON.stringify({ sub: userId, role: "authenticated" }),
  ]);
  return client.query(sql, params);
};
const resetRole = () => client.query("reset role");
const expectFail = async (fn, pattern, label) => {
  await client.query("savepoint expected_failure");
  let failed = false;
  let message = "";
  try {
    await fn();
  } catch (err) {
    failed = true;
    message = err instanceof Error ? err.message : String(err);
  }
  await client.query("rollback to savepoint expected_failure");
  if (!failed || (pattern && !pattern.test(message))) {
    throw new Error(`${label} was not blocked as expected: ${message || "no error"}`);
  }
  console.log(`PASS  blocked: ${label}`);
};

let step = "start";
try {
  await client.query("begin");

  const admin = await one(
    "select id from public.profiles where role = 'Super Admin' and status = 'Active' limit 1",
  );
  const teacherPersona = await one(
    "select id from public.profiles where role = 'Teacher-Instructor' and status = 'Active' limit 1",
  );
  const fixture = await one(`
    select co.id cohort_id, co.teacher_id, co.program_id
    from public.cohorts co
    where co.teacher_id is not null
      and exists (select 1 from public.profiles p where p.id = co.teacher_id and p.status = 'Active')
      and exists (
        select 1 from public.cohort_students cs
        join public.profiles sp on sp.id = cs.student_id and sp.status = 'Active' and sp.role = 'Student'
        where cs.cohort_id = co.id and cs.active = true
      )
    limit 1
  `);
  if (!admin || !teacherPersona || !fixture) {
    throw new Error("Missing real admin, instructor, or cohort fixture");
  }
  const teacher = fixture.teacher_id;

  step = "academic setup";
  const session = await one(`
    insert into public.academic_sessions(name, start_date, end_date, status)
    values ('__WORKFLOW_TEST_SESSION__', current_date, current_date + 120, 'active')
    returning id
  `);
  const period = await one(`
    insert into public.reporting_periods(session_id, name, sequence, start_date, end_date, status)
    values ($1, '__WORKFLOW_TEST_PERIOD__', 1, current_date, current_date + 30, 'open')
    returning id
  `, [session.id]);

  const policy = await one(
    "select id from public.grading_policies where status = 'draft' order by created_at limit 1",
  );
  if (!policy) throw new Error("No draft grading policy fixture");

  // Validate that an invalid policy total is rejected.
  await expectFail(
    () => asUser(admin.id, `
      select public.save_grading_policy(null, '__INVALID_TEST_POLICY__', '', 50,
        '[{"key":"only","name":"Only","max_points":90}]'::jsonb,
        '[{"grade":"A","min_percent":0,"max_percent":100,"remark":"All"}]'::jsonb)
    `),
    /total exactly 100/i,
    "policy with component total below 100",
  );

  await asUser(admin.id, "select public.set_grading_policy_status($1, 'submitted')", [policy.id]);
  await asUser(admin.id, "select public.set_grading_policy_status($1, 'approved')", [policy.id]);
  await asUser(admin.id, "select public.set_grading_policy_status($1, 'active')", [policy.id]);
  console.log("PASS  policy submitted, approved, and activated by admin");

  step = "open grade sheet";
  await resetRole();
  const sheet = (await asUser(teacher, "select public.ensure_grade_sheet($1, $2, $3, null) as s", [
    fixture.cohort_id, session.id, period.id,
  ])).rows[0].s;
  const bundle = (await asUser(teacher, "select public.get_grade_sheet_bundle($1) as b", [sheet.id])).rows[0].b;
  if (bundle.students.length < 2) throw new Error("Need at least two students for privacy checks");
  console.log(`PASS  grade sheet opened with ${bundle.students.length} real students and ${bundle.policy.components.length} components`);

  const fullRows = bundle.students.map((student) => ({
    student_id: student.student_id,
    scores: Object.fromEntries(bundle.policy.components.map((c) => [c.key, Math.round(c.max_points * 0.82 * 100) / 100])),
    remarks: {
      observations: "Consistent effort and participation.",
      strengths: "Strong understanding of core concepts.",
      improvement_areas: "More practice with practical tasks.",
      recommendations: "Continue independent reading and practice.",
    },
  }));
  const blankRows = fullRows.map((row) => ({
    student_id: row.student_id,
    scores: {},
    remarks: { observations: "Draft observations." },
  }));

  step = "incomplete validation";
  await asUser(teacher, "select public.save_grade_sheet_draft($1, $2::jsonb, $3, null)", [
    sheet.id, JSON.stringify(blankRows), "Draft class remarks.",
  ]);
  await expectFail(
    () => asUser(teacher, "select public.submit_grade_sheet($1, null)", [sheet.id]),
    /missing scores/i,
    "incomplete sheet submission",
  );
  await expectFail(
    () => asUser(teacher, "select public.save_grade_sheet_draft($1, $2::jsonb, null, 'Teacher tries exception')", [
      sheet.id, JSON.stringify(fullRows),
    ]),
    /administrator can record/i,
    "instructor recording an incomplete exception",
  );
  await resetRole();
  await asUser(admin.id, "select public.record_grade_sheet_exception($1, 'Approved test exception for missing component.')", [sheet.id]);
  console.log("PASS  admin exception recorded with reason");

  step = "save and submit";
  await resetRole();
  await asUser(teacher, "select public.save_grade_sheet_draft($1, $2::jsonb, $3, null)", [
    sheet.id, JSON.stringify(fullRows), "Class performed consistently well.",
  ]);
  const submitted = (await asUser(teacher, "select public.submit_grade_sheet($1, null) as s", [sheet.id])).rows[0].s;
  if (submitted.status !== "submitted") throw new Error(`Expected submitted, got ${submitted.status}`);
  console.log("PASS  instructor saved scores/remarks and submitted grade sheet");
  await expectFail(
    () => asUser(teacher, "select public.submit_grade_sheet($1, null)", [sheet.id]),
    /already been submitted/i,
    "duplicate grade sheet submission",
  );

  step = "return and resubmit";
  await resetRole();
  await expectFail(
    () => asUser(teacher, "select public.review_grade_sheet($1, 'approve', 'Self approval')", [sheet.id]),
    /not authorized/i,
    "instructor approving a grade sheet",
  );
  await resetRole();
  await asUser(admin.id, "select public.review_grade_sheet($1, 'start_review', null)", [sheet.id]);
  await asUser(admin.id, "select public.review_grade_sheet($1, 'return', 'Add more detail to the class remarks.')", [sheet.id]);
  console.log("PASS  admin started review and returned sheet with reason");
  await resetRole();
  await asUser(teacher, "select public.save_grade_sheet_draft($1, $2::jsonb, $3, null)", [
    sheet.id, JSON.stringify(fullRows), "Class performed well with detailed observations for each learner.",
  ]);
  const resubmitted = (await asUser(teacher, "select public.submit_grade_sheet($1, null) as s", [sheet.id])).rows[0].s;
  if (resubmitted.status !== "resubmitted") throw new Error(`Expected resubmitted, got ${resubmitted.status}`);
  console.log("PASS  instructor corrected and resubmitted grade sheet");

  step = "approval";
  await resetRole();
  const approved = (await asUser(admin.id, "select public.review_grade_sheet($1, 'approve', 'Approved for report cards.') as s", [sheet.id])).rows[0].s;
  if (approved.status !== "approved") throw new Error(`Expected approved, got ${approved.status}`);
  console.log("PASS  admin approved grade sheet");

  step = "generate report cards";
  await resetRole();
  const generated = (await asUser(admin.id, "select public.generate_report_cards_for_sheet($1) as g", [sheet.id])).rows[0].g;
  if (generated.created !== bundle.students.length) throw new Error("Not every student got a report card");
  console.log(`PASS  generated ${generated.created} report cards in pending_signatures`);
  await resetRole();
  const reports = (await client.query(
    "select id, report_id, verification_code, student_id from public.report_cards where sheet_id = $1 order by student_id",
    [sheet.id],
  )).rows;
  const report = reports[0];
  const otherReport = reports[1];
  const studentId = report.student_id;

  step = "privacy before issuance";
  await resetRole();
  const hidden = (await asUser(studentId, "select public.get_my_report_cards() as r")).rows[0].r;
  if (hidden.length !== 0) throw new Error("Student can see unsigned report card");
  console.log("PASS  pending report card is hidden from student");

  step = "signatures";
  const adminSign = async (reportId, role) =>
    (await asUser(admin.id, "select public.sign_report_card($1, $2, 'digital', '') as s", [reportId, role])).rows[0].s;

  // A staff user with only the Cohort Sponsor signing permission can read
  // pending cards, sign only that area, and cannot issue.
  await resetRole();
  await client.query(
    "insert into public.role_permissions(role, permission) values ('Teacher-Instructor', 'grades.sign_cohort_sponsor') on conflict do nothing",
  );
  const sponsorView = (await asUser(teacher, `
    select public.is_grade_signer() as signer, public.is_grade_admin() as admin,
           jsonb_array_length(public.list_report_cards()) as listed
  `)).rows[0];
  if (!sponsorView.signer || sponsorView.admin || Number(sponsorView.listed) < 1) {
    throw new Error("Cohort Sponsor signer could not open pending report cards");
  }
  const sponsor = (await asUser(teacher, "select public.sign_report_card($1, 'cohort_sponsor', 'digital', '') as s", [report.id])).rows[0].s;
  if (sponsor.status !== "signed") throw new Error("Cohort Sponsor signature failed for authorized signer");
  await expectFail(
    () => asUser(teacher, "select public.sign_report_card($1, 'registrar', 'digital', '')", [report.id]),
    /not authorized/i,
    "signer signing another role's area",
  );
  await expectFail(
    () => asUser(teacher, "select public.issue_report_card($1, '')", [report.id]),
    /not authorized/i,
    "signer issuing a report card",
  );
  console.log("PASS  Cohort Sponsor signer sees pending cards, signs only that area, cannot issue");

  await expectFail(
    () => adminSign(report.id, "cohort_sponsor"),
    /already signed/i,
    "duplicate signature in the same area",
  );
  await adminSign(report.id, "registrar");
  await expectFail(
    () => asUser(admin.id, "select public.issue_report_card($1, '')", [report.id]),
    /signatures/i,
    "issuance before all three signatures",
  );
  const roe = await adminSign(report.id, "doe_ceo");
  if (roe.status !== "signed") throw new Error("DOE/CEO signature failed");
  console.log("PASS  three signature areas signed; incomplete signature set blocked issuance");

  step = "issue";
  await resetRole();
  const issued = (await asUser(admin.id, "select public.issue_report_card($1, 'report-cards/test-report.pdf') as r", [report.id])).rows[0].r;
  if (issued.status !== "issued" || !issued.issue_date) throw new Error("Report card was not issued");
  console.log("PASS  admin authorized issuance; status issued and date recorded");
  await expectFail(
    () => asUser(admin.id, "select public.issue_report_card($1, '')", [report.id]),
    /not open for signatures|Only report cards pending/i,
    "issuing the same report card twice",
  );
  await resetRole();

  step = "student access and notification";
  const mine = (await asUser(studentId, "select public.get_my_report_cards() as r")).rows[0].r;
  if (mine.length !== 1 || mine[0].status !== "issued") throw new Error("Student cannot read own issued report card");
  if (mine[0].signatures.filter((s) => s.status === "signed").length !== 3) {
    throw new Error("Issued card did not preserve all three signatures");
  }
  console.log("PASS  student sees own issued report card with three signatures");
  await resetRole();
  const otherStudentCards = (await asUser(otherReport.student_id, "select public.get_my_report_cards() as r")).rows[0].r;
  if (otherStudentCards.length !== 0) throw new Error("Another student can see this report card");
  console.log("PASS  another student cannot see the issued report card");
  await asUser(studentId, "select count(*) from public.report_cards where student_id <> auth.uid()").then(
    (rows) => { if (Number(rows.rows[0].count) !== 0) throw new Error("RLS exposed another student's row"); },
  );
  console.log("PASS  report_cards RLS hides other students");
  await resetRole();

  const notifications = await one(
    "select count(*)::int as n from public.notifications where recipient_id = $1 and entity_type = 'report_card'",
    [studentId],
  );
  const email = await one(
    "select count(*)::int n from public.email_outbox where template = 'report_card' and related_user_id = $1",
    [studentId],
  );
  if (notifications.n !== 1 || email.n !== 1) throw new Error("Notification or report-card email was not created exactly once");
  console.log("PASS  student notification and report_card email queued once");

  const verified = await one("select public.verify_public_report_card($1, $2) as v", [report.report_id, report.verification_code]);
  if (!verified.v.valid || verified.v.status !== "issued") throw new Error("Public verification failed");
  if ("scores_snapshot" in verified.v || "remarks_snapshot" in verified.v || "student_snapshot" in verified.v) {
    throw new Error("Public verification leaked private academic data");
  }
  console.log("PASS  public verification confirms authenticity without private academic data");

  step = "correction and supersede";
  await resetRole();
  const revised = (await asUser(admin.id, "select public.supersede_report_card($1, 'Corrected attendance component after review.', $2::jsonb, null) as r", [
    report.id, JSON.stringify({ attendance: 4.5 }),
  ])).rows[0].r;
  if (revised.version !== 2 || revised.status !== "pending_signatures") throw new Error("Superseding report card failed");
  const old = await one("select status, superseded_by_id from public.report_cards where id = $1", [report.id]);
  if (old.status !== "superseded" || old.superseded_by_id !== revised.id) throw new Error("Old report card was not preserved as superseded");
  console.log("PASS  issued report card preserved; corrected version created pending new signatures");
  const oldVerify = await one("select public.verify_public_report_card($1, $2) as v", [report.report_id, report.verification_code]);
  if (oldVerify.v.status !== "superseded" || oldVerify.v.valid) throw new Error("Superseded report verification status is wrong");
  console.log("PASS  superseded report verifies as superseded, not current");

  await expectFail(
    () => asUser(studentId, "delete from public.report_cards where id = $1", [report.id]),
    /permission|row-level/i,
    "student deleting a report card",
  );

  await client.query("rollback");
  console.log("\nAll workflow tests passed. Transaction rolled back; no test data persisted.");
} catch (err) {
  await client.query("rollback").catch(() => {});
  console.error(`\nWorkflow test failed at step: ${step}`);
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await client.end();
}
