/**
 * Centralized visibility engine for Dikki Institute Student Portal.
 * Single source of truth used across Tests, Worksheets, Study Hub,
 * and Performance / Missed Tests views.
 */

export function normalizeAudience(raw) {
  const val = String(raw || 'OFFLINE').trim().toUpperCase();
  if (val === 'ONLINE' || val === 'BOTH' || val === 'OFFLINE') return val;
  return 'OFFLINE';
}

export function normalizeStudyMode(student) {
  const raw = String(student?.studyMode || student?.study_mode || 'OFFLINE').trim().toUpperCase();
  return raw === 'ONLINE' ? 'ONLINE' : 'OFFLINE';
}

export function extractDateISO(item) {
  const cand = String(
    item?.availableFrom || item?.config?.availableFrom || item?.date || item?.testDate || item?.dateGenerated || item?.createdAt || ''
  ).trim();
  const m = cand.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  return m ? m[1] : '';
}

export function isSubscriptionExpired(student, todayIso = new Date().toISOString().slice(0, 10)) {
  if (!student) return false;
  if (normalizeStudyMode(student) !== 'ONLINE') return false;
  const status = String(student.accessStatus || student.access_status || 'ACTIVE').toUpperCase();
  if (status === 'EXPIRED') return true;
  const until = String(student.accessUntil || student.access_until || '').trim().slice(0, 10);
  return Boolean(until && todayIso > until);
}

/**
 * Returns true if `item` should be visible to `student`.
 *
 * Rule A — Direct Individual Override:
 *   If student.rollNo is listed in item.assignedRolls -> true (For You override).
 * Rule B — Offline Student (studyMode === 'OFFLINE'):
 *   Visible ONLY if item.audience is 'OFFLINE' or 'BOTH'.
 * Rule C — Online Student (studyMode === 'ONLINE'):
 *   Visible ONLY if item.audience is 'ONLINE' or 'BOTH'
 *   AND item.date >= (student.accessFromDate || student.doj)
 *   AND (if student.accessUntil is set) item.date <= student.accessUntil.
 */
export function isItemVisibleToStudent(item, student) {
  if (!item) return false;
  if (!student) {
    // Default unauthenticated preview behaves safely as OFFLINE
    return normalizeAudience(item.audience) !== 'ONLINE';
  }

  const studentRoll = String(student.rollNo || student.roll_no || '').trim().toUpperCase();
  const assignedRolls = Array.isArray(item.assignedRolls)
    ? item.assignedRolls.map((r) => String(r || '').trim().toUpperCase())
    : [];

  // Rule A: Direct individual override (strictly scoped to assignedRolls)
  if (assignedRolls.length > 0) {
    return Boolean(studentRoll && assignedRolls.includes(studentRoll));
  }

  const audience = normalizeAudience(item.audience);
  const mode = normalizeStudyMode(student);

  // Rule B: Offline student
  if (mode === 'OFFLINE') {
    return audience === 'OFFLINE' || audience === 'BOTH';
  }

  // Rule C: Online student
  if (audience !== 'ONLINE' && audience !== 'BOTH') {
    return false;
  }

  const itemDate = extractDateISO(item);
  const startCutoff = String(student.accessFromDate || student.access_from_date || student.doj || '').trim().slice(0, 10);
  if (startCutoff && (!itemDate || itemDate < startCutoff)) {
    return false;
  }

  const endCutoff = String(student.accessUntil || student.access_until || '').trim().slice(0, 10);
  if (endCutoff && itemDate && itemDate > endCutoff) {
    return false;
  }

  return true;
}

export function isDirectOverrideItem(item, student) {
  if (!item || !student) return false;
  const studentRoll = String(student.rollNo || student.roll_no || '').trim().toUpperCase();
  if (!studentRoll || !Array.isArray(item.assignedRolls)) return false;
  return item.assignedRolls.some((r) => String(r || '').trim().toUpperCase() === studentRoll);
}

export function filterItemsForStudent(items, student) {
  if (!Array.isArray(items)) return [];
  return items.filter((item) => isItemVisibleToStudent(item, student));
}
