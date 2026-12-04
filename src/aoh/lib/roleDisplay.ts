/**
 * Single display mapping for the teaching role.
 * The stored Role value is exactly "Teacher-Instructor" (all permission checks,
 * filters and backend writes use it). Rows written before the rename still say
 * "Teacher", so both map to the same label here.
 *
 * In the Staff Directory (and everywhere else this label renders) the role
 * reads simply "Instructor" / "Instructors".
 */
export function displayRole(role: string | null | undefined): string {
  if (!role) return "";
  const trimmed = String(role).trim();
  if (/^(?:teacher-instructor|teacher|instructor)$/i.test(trimmed)) return "Instructor";
  if (/^(?:teacher-instructors|teachers|instructors)$/i.test(trimmed)) return "Instructors";
  return trimmed;
}

/** Sidebar group heading for a signed-in role. */
export function displayGroupForRole(role: string | null | undefined): string {
  if (role === "Student") return "Student Desk";
  if (role === "Teacher-Instructor" || role === "Teacher") return "Teacher-Instructors";
  return "Administration";
}
