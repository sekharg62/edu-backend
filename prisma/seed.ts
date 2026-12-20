/**
 * Demo data for development: one complete school you can log in to.
 *
 *   npm run db:seed
 *
 * Creates "Green Valley Public School" (code DEMO-GVPS) with staff, classes, subjects,
 * bell timings, a clash-free timetable, ~400 students with guardians, a sample holiday calendar
 * and two exams (one published with results, one part-way through marks entry).
 * Safe to re-run: it deletes and rebuilds only the demo school. Other schools are never touched.
 *
 * This is a seed, not a migration, on purpose: migrations also run on production databases.
 */
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { PasswordHasher } from '@nestjs/authentication';
import { PrismaPg } from '@prisma/adapter-pg';
import { type Gender, type Prisma, PrismaClient, type Weekday } from '../src/generated/prisma/client.js';
import { toDateOnly, toTimeOfDay } from '../src/common/dates.js';
import { addSampleCalendar } from './sample-calendar.js';
import { addSampleExams } from './sample-exams.js';

const SCHOOL_CODE = 'DEMO-GVPS';
const PASSWORD = 'Demo@1234';

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DIRECT_URL ?? process.env.DATABASE_URL }) });

// Same data on every run: a small seeded random generator.
let seed = 20262027;
const rand = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = <T>(list: readonly T[]) => list[Math.floor(rand() * list.length)];
const between = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1));
const shuffle = <T>(list: T[]) => {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
};
const pad = (n: number, w = 2) => String(n).padStart(w, '0');
const usedMobiles = new Set<string>();
const mobile = () => {
  let m: string;
  do m = `${pick(['6', '7', '8', '9'])}${Array.from({ length: 9 }, () => between(0, 9)).join('')}`;
  while (usedMobiles.has(m));
  usedMobiles.add(m);
  return m;
};

// ── Names ────────────────────────────────────────────────────
const BOYS = ['Aarav', 'Vivaan', 'Aditya', 'Arjun', 'Reyansh', 'Krishna', 'Ishaan', 'Sai', 'Ayaan', 'Kabir', 'Rohan', 'Aniket', 'Dev', 'Rudra', 'Aryan', 'Soham', 'Riddhiman', 'Arnav', 'Pranav', 'Yash', 'Atharv', 'Shaurya', 'Om', 'Advik', 'Tanmay'];
const GIRLS = ['Aadhya', 'Ananya', 'Diya', 'Saanvi', 'Pari', 'Myra', 'Anika', 'Kiara', 'Ira', 'Riya', 'Sneha', 'Tanvi', 'Ishita', 'Aditi', 'Meera', 'Navya', 'Trisha', 'Shreya', 'Avni', 'Prisha', 'Kavya', 'Oishi', 'Rupsa', 'Sanjana', 'Tiya'];
const SURNAMES = ['Sharma', 'Banerjee', 'Das', 'Ghosh', 'Mukherjee', 'Chatterjee', 'Gupta', 'Singh', 'Roy', 'Sen', 'Bose', 'Verma', 'Yadav', 'Mehta', 'Nair', 'Iyer', 'Kumar', 'Agarwal', 'Saha', 'Paul', 'Dutta', 'Mondal', 'Patel', 'Jain', 'Khan'];
const FATHERS = ['Rajesh', 'Suresh', 'Amit', 'Sanjay', 'Debashis', 'Partha', 'Rakesh', 'Anil', 'Sourav', 'Manoj', 'Vikash', 'Arindam', 'Prakash', 'Sandeep', 'Abhijit'];
const MOTHERS = ['Sunita', 'Rina', 'Priya', 'Anjali', 'Moumita', 'Sushmita', 'Neha', 'Pooja', 'Kavita', 'Sudeshna', 'Rekha', 'Swati', 'Payel', 'Shalini', 'Mitali'];
const JOBS = ['Business', 'Service', 'Teacher', 'Engineer', 'Doctor', 'Bank employee', 'Shop owner', 'Govt. service', 'Homemaker', 'Accountant'];
const AREAS = ['Salt Lake, Kolkata', 'New Town, Kolkata', 'Behala, Kolkata', 'Dum Dum, Kolkata', 'Garia, Kolkata', 'Howrah', 'Barasat', 'Tollygunge, Kolkata'];
const BLOOD = ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'];

// ── School structure ─────────────────────────────────────────
const GRADES = ['Nursery', 'LKG', 'UKG', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10'];
const PRE_PRIMARY = ['Nursery', 'LKG', 'UKG'];
const SECTIONS: Record<string, string[]> = Object.fromEntries(
  GRADES.map((g) => [g, PRE_PRIMARY.includes(g) ? ['A'] : Number(g) <= 5 ? ['A', 'B'] : ['A']]),
);

const SUBJECTS = [
  { name: 'English', code: 'ENG' },
  { name: 'Hindi', code: 'HIN' },
  { name: 'Mathematics', code: 'MATH' },
  { name: 'EVS', code: 'EVS' },
  { name: 'Science', code: 'SCI' },
  { name: 'Social Studies', code: 'SST' },
  { name: 'Computer', code: 'COMP' },
  { name: 'Art & Craft', code: 'ART' },
  { name: 'Physical Education', code: 'PE' },
  { name: 'Rhymes & Stories', code: 'RHY' },
] as const;
type SubjectName = (typeof SUBJECTS)[number]['name'];

/** Weekly periods per subject, by stage. Unfilled slots stay free (library, games, study). */
const WEEKLY: Record<'pre' | 'junior' | 'senior', Partial<Record<SubjectName, number>>> = {
  pre: { English: 5, Mathematics: 5, 'Rhymes & Stories': 5, 'Art & Craft': 4, EVS: 3, 'Physical Education': 3 },
  junior: { English: 6, Hindi: 4, Mathematics: 7, EVS: 6, Computer: 2, 'Art & Craft': 2, 'Physical Education': 2 },
  senior: { English: 6, Hindi: 5, Mathematics: 7, Science: 6, 'Social Studies': 5, Computer: 2, 'Art & Craft': 1, 'Physical Education': 2 },
};
const stageOf = (grade: string) => (PRE_PRIMARY.includes(grade) ? 'pre' : Number(grade) <= 5 ? 'junior' : 'senior');

/**
 * Staff. `teaches` lists subjects taught in every section of `stage`;
 * a class teacher of a junior / pre-primary section also teaches its core subjects.
 */
const STAFF: { name: string; gender: Gender; designation: string; roles: ('SCHOOL_ADMIN' | 'TEACHER')[]; teaches?: { stage: 'pre' | 'junior' | 'senior' | 'all'; subjects: SubjectName[] } }[] = [
  { name: 'Rajesh Gupta', gender: 'MALE', designation: 'Principal', roles: ['SCHOOL_ADMIN'] },
  { name: 'Sunita Banerjee', gender: 'FEMALE', designation: 'Vice Principal', roles: ['SCHOOL_ADMIN', 'TEACHER'], teaches: { stage: 'senior', subjects: ['English'] } },
  { name: 'Ananya Ghosh', gender: 'FEMALE', designation: 'PGT Mathematics', roles: ['TEACHER'], teaches: { stage: 'senior', subjects: ['Mathematics'] } },
  { name: 'Meera Iyer', gender: 'FEMALE', designation: 'TGT Science', roles: ['TEACHER'], teaches: { stage: 'senior', subjects: ['Science'] } },
  { name: 'Arjun Mehta', gender: 'MALE', designation: 'TGT Social Studies', roles: ['TEACHER'], teaches: { stage: 'senior', subjects: ['Social Studies'] } },
  { name: 'Ramesh Yadav', gender: 'MALE', designation: 'TGT Hindi', roles: ['TEACHER'], teaches: { stage: 'senior', subjects: ['Hindi'] } },
  { name: 'Geeta Mishra', gender: 'FEMALE', designation: 'PRT Hindi', roles: ['TEACHER'], teaches: { stage: 'junior', subjects: ['Hindi'] } },
  { name: 'Farhan Ali', gender: 'MALE', designation: 'Computer Teacher', roles: ['TEACHER'], teaches: { stage: 'all', subjects: ['Computer'] } },
  { name: 'Pooja Chatterjee', gender: 'FEMALE', designation: 'Art Teacher', roles: ['TEACHER'], teaches: { stage: 'all', subjects: ['Art & Craft'] } },
  { name: 'Sanjay Kumar', gender: 'MALE', designation: 'PE Teacher', roles: ['TEACHER'], teaches: { stage: 'all', subjects: ['Physical Education'] } },
  // Class teachers of pre-primary and junior sections (in section order)
  { name: 'Neha Verma', gender: 'FEMALE', designation: 'NTT', roles: ['TEACHER'] },
  { name: 'Ritu Saha', gender: 'FEMALE', designation: 'NTT', roles: ['TEACHER'] },
  { name: 'Moumita Dutta', gender: 'FEMALE', designation: 'NTT', roles: ['TEACHER'] },
  { name: 'Priya Das', gender: 'FEMALE', designation: 'PRT', roles: ['TEACHER'] },
  { name: 'Kavita Nair', gender: 'FEMALE', designation: 'PRT', roles: ['TEACHER'] },
  { name: 'Vikram Singh', gender: 'MALE', designation: 'PRT', roles: ['TEACHER'] },
  { name: 'Shalini Roy', gender: 'FEMALE', designation: 'PRT', roles: ['TEACHER'] },
  { name: 'Abhijit Sen', gender: 'MALE', designation: 'PRT', roles: ['TEACHER'] },
  { name: 'Tanushree Bose', gender: 'FEMALE', designation: 'PRT', roles: ['TEACHER'] },
  { name: 'Manoj Paul', gender: 'MALE', designation: 'PRT', roles: ['TEACHER'] },
  { name: 'Swati Jain', gender: 'FEMALE', designation: 'PRT', roles: ['TEACHER'] },
  { name: 'Debashis Mondal', gender: 'MALE', designation: 'PRT', roles: ['TEACHER'] },
  { name: 'Payel Mukherjee', gender: 'FEMALE', designation: 'PRT', roles: ['TEACHER'] },
];
const CLASS_TEACHER_CORE: Record<'pre' | 'junior', SubjectName[]> = {
  pre: ['English', 'Mathematics', 'Rhymes & Stories', 'EVS'],
  junior: ['English', 'Mathematics', 'EVS'],
};
/** Senior sections get a specialist as class teacher. */
const SENIOR_CLASS_TEACHERS = ['Ananya Ghosh', 'Meera Iyer', 'Arjun Mehta', 'Ramesh Yadav', 'Sunita Banerjee'];

const PERIODS = [
  { name: 'Period 1', start: '08:00', end: '08:40' },
  { name: 'Period 2', start: '08:40', end: '09:20' },
  { name: 'Period 3', start: '09:20', end: '10:00' },
  { name: 'Short break', start: '10:00', end: '10:15', isBreak: true },
  { name: 'Period 4', start: '10:15', end: '10:55' },
  { name: 'Period 5', start: '10:55', end: '11:35' },
  { name: 'Lunch', start: '11:35', end: '12:05', isBreak: true },
  { name: 'Period 6', start: '12:05', end: '12:45' },
  { name: 'Period 7', start: '12:45', end: '13:25' },
  { name: 'Period 8', start: '13:25', end: '14:05' },
];
const DAYS: Weekday[] = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

async function main() {
  const started = Date.now();
  const old = await prisma.school.findUnique({ where: { code: SCHOOL_CODE }, select: { id: true } });
  if (old) {
    // Fee records point at students with RESTRICT (money history is never lost by accident), so clear them first
    const where = { schoolId: old.id };
    await prisma.$transaction([
      prisma.feeReceiptLine.deleteMany({ where }),
      prisma.feeReceipt.deleteMany({ where }),
      prisma.feeDue.deleteMany({ where }),
      prisma.studentFeeHead.deleteMany({ where }),
      prisma.feeStructure.deleteMany({ where }),
      prisma.feeHead.deleteMany({ where }),
      prisma.school.delete({ where: { id: old.id } }), // cascades to everything else in the school
    ]);
    console.log(`Removed the previous ${SCHOOL_CODE} data`);
  }

  const passwordHash = await new PasswordHasher().hash(PASSWORD);
  const school = await prisma.school.create({
    data: { code: SCHOOL_CODE, name: 'Green Valley Public School', email: 'office@greenvalley.example', phone: '9830012345', address: '12 Lake View Road, Salt Lake, Kolkata 700091' },
  });
  const schoolId = school.id;

  // Staff
  const staff = STAFF.map((s, i) => ({
    id: randomUUID(),
    schoolId,
    name: s.name,
    mobile: `90000000${pad(i + 1)}`,
    email: `${s.name.toLowerCase().replace(/\s+/g, '.')}@greenvalley.example`,
    passwordHash,
    roles: s.roles,
    employeeCode: `GV-T${pad(i + 1, 3)}`,
    designation: s.designation,
    gender: s.gender,
    joiningDate: toDateOnly(`${between(2012, 2024)}-${pad(between(4, 7))}-01`),
  }));
  usedMobiles.clear();
  staff.forEach((s) => usedMobiles.add(s.mobile));
  await prisma.user.createMany({ data: staff });
  const staffId = (name: string) => staff.find((s) => s.name === name)!.id;

  // Years
  const yearId = randomUUID();
  await prisma.academicYear.createMany({
    data: [
      { id: randomUUID(), schoolId, name: '2025-26', startDate: toDateOnly('2025-04-01'), endDate: toDateOnly('2026-03-31') },
      { id: yearId, schoolId, name: '2026-27', startDate: toDateOnly('2026-04-01'), endDate: toDateOnly('2027-03-31'), isCurrent: true },
    ],
  });

  // Classes offered, subjects, bell timings
  const grades = GRADES.map((name, i) => ({ id: randomUUID(), schoolId, name, displayOrder: i + 1 }));
  await prisma.grade.createMany({ data: grades });
  const subjects = SUBJECTS.map((s) => ({ id: randomUUID(), schoolId, name: s.name, code: s.code }));
  await prisma.subject.createMany({ data: subjects });
  const subjectId = (name: SubjectName) => subjects.find((s) => s.name === name)!.id;
  const periods = PERIODS.map((p, i) => ({
    id: randomUUID(),
    schoolId,
    name: p.name,
    startTime: toTimeOfDay(p.start),
    endTime: toTimeOfDay(p.end),
    isBreak: p.isBreak ?? false,
    displayOrder: i + 1,
  }));
  await prisma.period.createMany({ data: periods });

  // Sections, with class teachers
  const classTeacherPool = STAFF.filter((s) => s.designation === 'NTT' || s.designation === 'PRT').map((s) => s.name);
  const sections: { id: string; grade: string; section: string; stage: 'pre' | 'junior' | 'senior'; classTeacher: string }[] = [];
  let seniorIndex = 0;
  for (const g of GRADES) {
    for (const section of SECTIONS[g]) {
      const stage = stageOf(g);
      const classTeacher = stage === 'senior' ? SENIOR_CLASS_TEACHERS[seniorIndex++] : classTeacherPool.shift()!;
      sections.push({ id: randomUUID(), grade: g, section, stage, classTeacher });
    }
  }
  await prisma.class.createMany({
    data: sections.map((s, i) => ({
      id: s.id,
      schoolId,
      academicYearId: yearId,
      gradeId: grades.find((g) => g.name === s.grade)!.id,
      section: s.section,
      classTeacherId: staffId(s.classTeacher),
      room: `${s.stage === 'senior' ? 2 : 1}${pad(i + 1)}`,
    })),
  });

  // Subjects per section, with their teacher
  const teacherFor = (sec: (typeof sections)[number], subject: SubjectName) => {
    if (sec.stage !== 'senior' && CLASS_TEACHER_CORE[sec.stage].includes(subject)) return sec.classTeacher;
    const specialist = STAFF.find((s) => s.teaches && (s.teaches.stage === sec.stage || s.teaches.stage === 'all') && s.teaches.subjects.includes(subject));
    return specialist?.name ?? sec.classTeacher;
  };
  const classSubjects = sections.flatMap((sec) =>
    (Object.keys(WEEKLY[sec.stage]) as SubjectName[]).map((subject) => ({
      id: randomUUID(),
      schoolId,
      classId: sec.id,
      subjectId: subjectId(subject),
      teacherId: staffId(teacherFor(sec, subject)),
      subject,
      perWeek: WEEKLY[sec.stage][subject]!,
    })),
  );
  await prisma.classSubject.createMany({ data: classSubjects.map(({ subject: _s, perWeek: _p, ...row }) => row) });

  // Timetable: place each subject's weekly periods in free slots; a teacher is never in two places.
  // Pre-primary goes home after lunch, so only the morning periods are used for it.
  const teaching = periods.filter((p) => !p.isBreak);
  const morning = teaching.slice(0, 5);
  const busy = new Set<string>(); // teacherId|day|periodId
  const entries: { id: string; schoolId: string; academicYearId: string; classId: string; day: Weekday; periodId: string; subjectId: string; teacherId: string }[] = [];
  let unplaced = 0;
  for (const sec of sections) {
    const slots = shuffle(DAYS.flatMap((day) => (sec.stage === 'pre' ? morning : teaching).map((p) => ({ day, periodId: p.id }))));
    const taken = new Set<string>();
    const perDay = new Map<string, number>(); // subject|day → count, to spread a subject across the week
    for (const cs of classSubjects.filter((c) => c.classId === sec.id)) {
      for (let n = 0; n < cs.perWeek; n++) {
        const slot =
          slots.find((s) => !taken.has(`${s.day}|${s.periodId}`) && !busy.has(`${cs.teacherId}|${s.day}|${s.periodId}`) && (perDay.get(`${cs.subjectId}|${s.day}`) ?? 0) < 2) ??
          slots.find((s) => !taken.has(`${s.day}|${s.periodId}`) && !busy.has(`${cs.teacherId}|${s.day}|${s.periodId}`));
        if (!slot) {
          unplaced++;
          continue;
        }
        taken.add(`${slot.day}|${slot.periodId}`);
        busy.add(`${cs.teacherId}|${slot.day}|${slot.periodId}`);
        perDay.set(`${cs.subjectId}|${slot.day}`, (perDay.get(`${cs.subjectId}|${slot.day}`) ?? 0) + 1);
        entries.push({ id: randomUUID(), schoolId, academicYearId: yearId, classId: sec.id, day: slot.day, periodId: slot.periodId, subjectId: cs.subjectId, teacherId: cs.teacherId });
      }
    }
  }
  await prisma.timetableEntry.createMany({ data: entries });

  // Students and guardians
  const students: Prisma.StudentCreateManyInput[] = [];
  const guardians: Prisma.GuardianCreateManyInput[] = [];
  let admission = 0;
  for (const sec of sections) {
    const size = sec.stage === 'pre' ? between(14, 18) : between(22, 28);
    const gradeNo = PRE_PRIMARY.includes(sec.grade) ? PRE_PRIMARY.indexOf(sec.grade) - 3 : Number(sec.grade); // Nursery=-3 … 10
    const kids = Array.from({ length: size }, () => {
      const gender: Gender = rand() < 0.5 ? 'MALE' : 'FEMALE';
      const surname = pick(SURNAMES);
      return { gender, surname, name: `${pick(gender === 'MALE' ? BOYS : GIRLS)} ${surname}` };
    }).sort((a, b) => a.name.localeCompare(b.name));
    kids.forEach((kid, i) => {
      const id = randomUUID();
      const birthYear = 2026 - (gradeNo + 6);
      const joinedYear = Math.max(2015, 2026 - between(0, Math.max(0, gradeNo + 3)));
      const address = `${between(1, 199)}, ${pick(AREAS)}`;
      students.push({
        id,
        schoolId,
        admissionNo: `GV${joinedYear}-${pad(++admission, 4)}`,
        name: kid.name,
        gender: kid.gender,
        dob: toDateOnly(`${birthYear}-${pad(between(1, 12))}-${pad(between(1, 28))}`),
        bloodGroup: rand() < 0.8 ? pick(BLOOD) : null,
        classId: sec.id,
        rollNo: i + 1,
        address,
        previousSchool: joinedYear === 2026 && gradeNo > 1 ? pick(['St. Mary’s School', 'Sunrise Academy', 'Little Flowers School']) : null,
        admissionDate: toDateOnly(`${joinedYear}-04-${pad(between(1, 15))}`),
      });
      const father = `${pick(FATHERS)} ${kid.surname}`;
      const mother = `${pick(MOTHERS)} ${kid.surname}`;
      const fatherPrimary = rand() < 0.7;
      guardians.push(
        { id: randomUUID(), schoolId, studentId: id, relation: 'FATHER', name: father, mobile: mobile(), occupation: pick(JOBS), isPrimary: fatherPrimary },
        { id: randomUUID(), schoolId, studentId: id, relation: 'MOTHER', name: mother, mobile: mobile(), occupation: pick(JOBS), isPrimary: !fatherPrimary, ...(rand() < 0.4 && { email: `${mother.split(' ')[0].toLowerCase()}${between(10, 99)}@mail.example` }) },
      );
    });
  }
  await prisma.student.createMany({ data: students });
  await prisma.guardian.createMany({ data: guardians });
  const calendar = await addSampleCalendar(prisma, schoolId, { id: yearId, startDate: '2026-04-01', endDate: '2027-03-31' }, null);
  const exams = await addSampleExams(prisma, {
    schoolId,
    yearId,
    adminId: staffId('Rajesh Gupta'),
    sections: sections.map((sec) => ({ id: sec.id, gradeId: grades.find((g) => g.name === sec.grade)!.id, classTeacherId: staffId(sec.classTeacher) })),
    classSubjects,
    students: students.map((st) => ({ id: st.id!, classId: st.classId! })),
    subjectName: (id) => subjects.find((x) => x.id === id)!.name,
    rand,
  });

  console.log(`\nSeeded ${school.name} (${SCHOOL_CODE}) in ${((Date.now() - started) / 1000).toFixed(1)}s`);
  console.table({
    Staff: staff.length,
    'Academic years': 2,
    Classes: grades.length,
    Sections: sections.length,
    Subjects: subjects.length,
    'Bell timings': `${teaching.length} periods + ${periods.length - teaching.length} breaks`,
    'Timetable slots': entries.length + (unplaced ? ` (${unplaced} left free: teacher busy)` : ''),
    Students: students.length,
    Guardians: guardians.length,
    Calendar: `${calendar.entries} holidays and events, ${calendar.rules} weekly-off rule(s)`,
    Exams: `${exams.exams} (published half-yearly + open unit test), ${exams.sheets} mark sheets, ${exams.marks} marks`,
  });
  console.log(`\nLog in at /login with school code ${SCHOOL_CODE} and password ${PASSWORD}:`);
  console.table(
    staff.slice(0, 4).map((s) => ({ Name: s.name, Mobile: s.mobile, Roles: s.roles.join(' + ') })),
  );
  console.log('Every other teacher uses the same password; their mobiles run 9000000005 – 90000000' + pad(staff.length) + '.');
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
