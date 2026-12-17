/**
 * `npm run seed` – loads masters, officers, slots, notices and templates (PRD §11).
 * Set SEED_DEMO=true to also create the demo applicant with an application in each status,
 * and to skip the forced password change for seeded officers.
 * Safe to run more than once (upserts).
 */
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, type ApplicationStatus } from '../src/generated/prisma/client.js';
import {
  COUNTRIES,
  CRB_DOCUMENTS,
  CRB_SCHEMA,
  CRD_DOCUMENTS,
  CRD_SCHEMA,
  DRB_DOCUMENTS,
  DRB_SCHEMA,
  EMAIL_TEMPLATES,
  OFFICERS,
  PORTAL_NOTICE,
  REJECTION_REASONS,
  SERVICES,
  STANDARD_REMARKS,
  WASHINGTON_NOTICES,
  type DocSeed,
} from './seed-data.js';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set. Copy .env.example to apps/api/.env and fill it in.');

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }, { schema: process.env.DB_SCHEMA || 'eseva' }) });
const DEMO = process.env.SEED_DEMO === 'true';
const day = (iso: string) => new Date(`${iso}T00:00:00Z`);

async function main() {
  // Countries & Missions
  const missionIds: Record<string, string> = {};
  for (const c of COUNTRIES) {
    const country = await prisma.country.upsert({
      where: { iso2: c.iso2 },
      update: { name: c.name },
      create: { name: c.name, iso2: c.iso2 },
    });
    for (const m of c.missions) {
      const data = {
        countryId: country.id,
        name: m.name,
        type: m.type,
        city: m.city,
        address: m.address,
        timezone: m.timezone,
        workingDays: [1, 2, 3, 4, 5],
        workingHours: 'Mon–Fri 09:30–12:30',
      };
      const mission = await prisma.mission.upsert({ where: { code: m.code }, update: data, create: { code: m.code, ...data } });
      missionIds[m.code] = mission.id;
    }
  }

  // Services + form schemas
  const schemas = { CRB: CRB_SCHEMA, DRB: DRB_SCHEMA, CRD: CRD_SCHEMA } as const;
  const docs: Record<string, DocSeed[]> = { CRB: CRB_DOCUMENTS, DRB: DRB_DOCUMENTS, CRD: CRD_DOCUMENTS };
  const serviceIds: Record<string, string> = {};
  const schemaIds: Record<string, string> = {};
  for (const s of SERVICES) {
    const service = await prisma.service.upsert({ where: { code: s.code }, update: { ...s }, create: { ...s } });
    serviceIds[s.code] = service.id;
    const schema = await prisma.serviceFormSchema.upsert({
      where: { serviceId_version: { serviceId: service.id, version: 1 } },
      update: { schema: schemas[s.code] },
      create: { serviceId: service.id, version: 1, schema: schemas[s.code] },
    });
    schemaIds[s.code] = schema.id;
  }

  // Mission–service mapping: all three at Washington, CRB everywhere else (PRD §11)
  const missionServiceIds: Record<string, string> = {};
  for (const [code, missionId] of Object.entries(missionIds)) {
    const serviceCodes = code === 'WAS' ? ['CRB', 'DRB', 'CRD'] : ['CRB'];
    for (const sc of serviceCodes) {
      const data = {
        feeAmount: 20, // [CONFIG / placeholder] USD 20
        feeCurrency: 'USD',
        formSchemaId: schemaIds[sc],
        instructions:
          sc === 'CRB'
            ? 'Fill in the application on the MHA website first and keep its registration number ready. Upload each document in its own slot.'
            : 'Upload each document in its own slot. [to be confirmed with MEA]',
      };
      const ms = await prisma.missionService.upsert({
        where: { missionId_serviceId: { missionId, serviceId: serviceIds[sc] } },
        update: data,
        create: { missionId, serviceId: serviceIds[sc], ...data },
      });
      missionServiceIds[`${code}:${sc}`] = ms.id;
      for (const [i, d] of docs[sc].entries()) {
        await prisma.documentRequirement.upsert({
          where: { missionServiceId_code: { missionServiceId: ms.id, code: d.code } },
          update: { ...d, sortOrder: i + 1 },
          create: { missionServiceId: ms.id, ...d, sortOrder: i + 1, maxSizeMb: 2 },
        });
      }
    }
  }

  // Washington slots: Mon–Fri 09:30–12:30, 30-minute slots, 5 seats; holidays blocked
  const was = missionIds.WAS;
  await prisma.slotTemplate.deleteMany({ where: { missionId: was } });
  await prisma.slotTemplate.createMany({
    data: [1, 2, 3, 4, 5].map((weekday) => ({ missionId: was, weekday, startTime: '09:30', endTime: '12:30', slotMinutes: 30, capacity: 5 })),
  });
  await prisma.slotBlock.deleteMany({ where: { missionId: was } });
  await prisma.slotBlock.createMany({
    data: [
      { missionId: was, date: day('2026-12-25'), reason: 'Christmas' },
      { missionId: was, date: day('2027-01-01'), reason: "New Year's Day" },
    ],
  });

  // Officers
  const officerHash = await bcrypt.hash('Officer@123', 12);
  const officerIds: Record<string, string> = {};
  for (const o of OFFICERS) {
    const user = await prisma.user.upsert({
      where: { email: o.email },
      update: {},
      create: { email: o.email, passwordHash: officerHash, role: 'OFFICER', status: 'ACTIVE', mustChangePassword: !DEMO },
    });
    if (DEMO) await prisma.user.update({ where: { id: user.id }, data: { mustChangePassword: false } });
    await prisma.officerProfile.upsert({
      where: { userId: user.id },
      update: { fullName: o.fullName, designation: o.designation, missionId: missionIds[o.mission] },
      create: { userId: user.id, fullName: o.fullName, designation: o.designation, missionId: missionIds[o.mission] },
    });
    officerIds[o.email] = user.id;
  }

  // Notices (replace seeded ones)
  await prisma.notice.deleteMany({});
  await prisma.notice.createMany({
    data: [
      ...WASHINGTON_NOTICES.map((n) => ({
        missionId: was,
        title: n.title,
        body: n.body,
        important: n.important,
        startsAt: day(n.date),
        expiresAt: n.expires ? day(n.expires) : null,
      })),
      { missionId: null, title: PORTAL_NOTICE.title, body: PORTAL_NOTICE.body, important: false, startsAt: day(PORTAL_NOTICE.date) },
    ],
  });

  // Standard remarks, rejection reasons, email templates
  await prisma.standardRemark.deleteMany({});
  await prisma.standardRemark.createMany({ data: STANDARD_REMARKS.map((text) => ({ category: 'General', text })) });
  for (const r of REJECTION_REASONS) {
    await prisma.rejectionReason.upsert({ where: { code: r.code }, update: { text: r.text }, create: r });
  }
  for (const t of EMAIL_TEMPLATES) {
    const html = `<p>${t.text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n\n/g, '</p><p>').replace(/\n/g, '<br>')}</p>`;
    await prisma.emailTemplate.upsert({ where: { event: t.event }, update: { subject: t.subject, text: t.text, html }, create: { ...t, html } });
  }

  if (DEMO) await seedDemoApplicant(missionIds, serviceIds, missionServiceIds, officerIds['officer.was1@mea.test']);

  console.log(`Seed complete${DEMO ? ' (with demo applicant)' : ''}.`);
}

/** Demo applicant whose dashboard matches /design/eseva-applicant-dashboard.html. */
async function seedDemoApplicant(
  missionIds: Record<string, string>,
  serviceIds: Record<string, string>,
  msIds: Record<string, string>,
  officerId: string,
) {
  const email = 'applicant.demo@mea.test';
  const user = await prisma.user.upsert({
    where: { email },
    update: {},
    create: { email, passwordHash: await bcrypt.hash('Applicant@123', 12), role: 'APPLICANT', status: 'ACTIVE', lastLoginAt: new Date('2026-12-15T13:10:00Z') },
  });
  const profile = {
    firstName: 'Bharat',
    surname: 'Kalia',
    dob: day('1990-04-12'),
    passportNo: 'Z1234567',
    nationality: 'INDIA',
    mobileCountryCode: '+1',
    mobile: '2025550143',
    gender: 'Male',
    placeOfBirth: 'Shimla',
    countryOfBirth: 'India',
    occupation: 'Software engineer',
    fatherName: 'Rakesh Kalia',
    motherName: 'Sunita Kalia',
    maritalStatus: 'Married',
    spouseName: 'Priya Kalia',
    passportIssueDate: day('2017-03-11'),
    passportIssuePlace: 'Shimla',
    passportExpiryDate: day('2027-03-10'),
    currentAddress: { line1: '1600 K Street NW, Apt 502', city: 'Washington', state: 'DC', postalCode: '20006', country: 'United States of America' },
    permanentAddressIndia: { line1: '12 Mall Road', city: 'Shimla', district: 'Shimla', state: 'Himachal Pradesh', pin: '171001' },
    completedAt: new Date('2026-11-01T10:00:00Z'),
  };
  await prisma.applicantProfile.upsert({ where: { userId: user.id }, update: profile, create: { userId: user.id, ...profile } });

  // Remove earlier demo applications so re-seeding gives the same picture
  await prisma.application.deleteMany({ where: { applicantId: user.id } });

  type Demo = { no: number; svc: 'CRB' | 'DRB' | 'CRD'; status: ApplicationStatus; submitted: string | null; updated: string; trail: ApplicationStatus[] };
  const demo: Demo[] = [
    { no: 124, svc: 'CRB', status: 'OBJECTION_RAISED', submitted: '2026-12-02', updated: '2026-12-08', trail: ['SUBMITTED', 'ASSIGNED', 'UNDER_SCRUTINY', 'OBJECTION_RAISED'] },
    { no: 98, svc: 'CRD', status: 'APPROVED', submitted: '2026-11-28', updated: '2026-12-06', trail: ['SUBMITTED', 'ASSIGNED', 'UNDER_SCRUTINY', 'APPROVED'] },
    { no: 87, svc: 'DRB', status: 'UNDER_SCRUTINY', submitted: '2026-12-01', updated: '2026-12-04', trail: ['SUBMITTED', 'ASSIGNED', 'UNDER_SCRUTINY'] },
    { no: 61, svc: 'CRB', status: 'SAVED', submitted: null, updated: '2026-11-21', trail: [] },
    { no: 110, svc: 'CRB', status: 'ASSIGNED', submitted: '2026-11-25', updated: '2026-11-25', trail: ['SUBMITTED', 'ASSIGNED'] },
    { no: 45, svc: 'CRB', status: 'APPOINTMENT_BOOKED', submitted: '2026-10-20', updated: '2026-11-15', trail: ['SUBMITTED', 'ASSIGNED', 'UNDER_SCRUTINY', 'APPROVED', 'APPOINTMENT_BOOKED'] },
    { no: 33, svc: 'CRB', status: 'REJECTED', submitted: '2026-10-02', updated: '2026-10-18', trail: ['SUBMITTED', 'ASSIGNED', 'UNDER_SCRUTINY', 'REJECTED'] },
  ];

  const trailDates: Record<number, string[]> = { 124: ['2026-12-02', '2026-12-03', '2026-12-05', '2026-12-08'] };

  for (const d of demo) {
    const applicationNo = `WAS/${d.svc}/2026/${String(d.no).padStart(6, '0')}`;
    const app = await prisma.application.create({
      data: {
        applicationNo,
        applicantId: user.id,
        missionId: missionIds.WAS,
        serviceId: serviceIds[d.svc],
        missionServiceId: msIds[`WAS:${d.svc}`],
        status: d.status,
        assignedOfficerId: d.trail.includes('ASSIGNED') ? officerId : null,
        feeAmountAtSubmission: d.submitted ? 20 : null,
        feeCurrency: d.submitted ? 'USD' : null,
        submittedAt: d.submitted ? day(d.submitted) : null,
        createdAt: day(d.submitted ?? d.updated),
        updatedAt: day(d.updated),
        versions: { create: { versionNo: 1, submittedAt: d.submitted ? day(d.submitted) : null } },
      },
    });
    let from: ApplicationStatus = 'SAVED';
    for (const [i, to] of d.trail.entries()) {
      const at = trailDates[d.no]?.[i] ?? (i === d.trail.length - 1 ? d.updated : (d.submitted as string));
      await prisma.statusHistory.create({
        data: {
          applicationId: app.id,
          fromStatus: from,
          toStatus: to,
          actorUserId: ['SUBMITTED', 'RESUBMITTED', 'APPOINTMENT_BOOKED'].includes(to) ? user.id : to === 'ASSIGNED' ? null : officerId,
          actorRole: ['SUBMITTED', 'RESUBMITTED', 'APPOINTMENT_BOOKED'].includes(to) ? 'APPLICANT' : to === 'ASSIGNED' ? 'SYSTEM' : 'OFFICER',
          publicRemarks: to === 'OBJECTION_RAISED' ? "Mother's passport copy is not clear" : null,
          at: day(at),
        },
      });
      from = to;
    }
    if (d.status === 'APPOINTMENT_BOOKED') {
      // A past visit (20 Nov 2026, 10:00–10:30 EST) so the demo "Appointment booked" application has its appointment
      await prisma.appointment.create({
        data: { applicationId: app.id, missionId: missionIds.WAS, slotStart: new Date('2026-11-20T15:00:00Z'), slotEnd: new Date('2026-11-20T15:30:00Z') },
      });
    }
    if (d.status === 'OBJECTION_RAISED') {
      await prisma.objection.create({
        data: {
          applicationId: app.id,
          round: 1,
          officerId,
          remarks: "Mother's passport copy is not clear",
          flaggedDocuments: ['MOTHER_PASSPORT'],
          raisedAt: day('2026-12-08'),
        },
      });
    }
  }

  // Keep running numbers ahead of the demo applications – never move a counter back (the seed re-runs on every
  // preview build, and real applications may already have used higher numbers)
  for (const svc of ['CRB', 'DRB', 'CRD']) {
    const max = Math.max(...demo.filter((d) => d.svc === svc).map((d) => d.no));
    const key = { missionCode: 'WAS', serviceCode: svc, year: 2026 };
    const used = await prisma.application.findMany({ where: { applicationNo: { startsWith: `WAS/${svc}/2026/` } }, select: { applicationNo: true } });
    const highest = Math.max(max, ...used.map((u) => Number(u.applicationNo.split('/').pop())));
    const existing = await prisma.applicationCounter.findUnique({ where: { missionCode_serviceCode_year: key } });
    if (!existing) await prisma.applicationCounter.create({ data: { ...key, lastNumber: highest } });
    else if (existing.lastNumber < highest) await prisma.applicationCounter.update({ where: { missionCode_serviceCode_year: key }, data: { lastNumber: highest } });
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
