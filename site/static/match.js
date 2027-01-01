// Eligibility check. Runs in the browser only: date of birth and category never leave the device.
const addYears = (iso, n) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y + n, m - 1, d)).toISOString().slice(0, 10);
};

export function ageOn(dob, on) {
  const [by, bm, bd] = dob.split('-').map(Number);
  const [y, m, d] = on.split('-').map(Number);
  const months = (y - by) * 12 + (m - bm) - (d < bd ? 1 : 0);
  return { years: Math.floor(months / 12), months: months % 12 };
}

const RESERVED = ['OBC', 'SC', 'ST'];

/** status is 'yes', 'check' or 'no'. A rule we do not know is never counted as a yes. */
export function evaluate(exam, p) {
  const no = [], check = [];
  const age = exam.age || {};
  let limit = null;

  if (!age.cutoff || age.min == null || age.max == null) {
    check.push(['age_unknown']);
  } else {
    const relax = age.relax?.[p.category];
    limit = { min: age.min, max: age.max + (relax || 0), on: age.cutoff };
    if (p.dob > addYears(age.cutoff, -age.min)) no.push(['too_young', limit]);
    else if (p.dob < addYears(age.cutoff, -limit.max)) {
      if (relax == null && RESERVED.includes(p.category)) check.push(['relax_unknown']);
      else if (p.disability || p.exservice) check.push(['extra_relax']);
      else no.push(['too_old', limit]);
    }
  }

  const q = exam.qualification;
  if (!q) check.push(['qual_unknown']);
  else if (!q.accepts.includes(p.qual)) no.push(['qual_needed', { accepts: q.accepts }]);
  else if (p.finalYear && !q.final_year_ok) check.push(['final_year']);

  if (exam.min_marks != null) {
    if (p.marks == null) check.push(['add_marks', { min: exam.min_marks }]);
    else if (p.marks < exam.min_marks) no.push(['low_marks', { min: exam.min_marks }]);
  }

  return {
    status: no.length ? 'no' : check.length ? 'check' : 'yes',
    reasons: no.length ? no : check,
    limit,
    age: age.cutoff ? ageOn(p.dob, age.cutoff) : null,
  };
}

export const daysLeft = (lastDate, today) =>
  Math.round((Date.parse(lastDate) - Date.parse(today)) / 86400000);

export const todayInIndia = (now = new Date()) =>
  new Date(now.getTime() + 5.5 * 3600000).toISOString().slice(0, 10);
