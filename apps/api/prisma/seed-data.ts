/** Seed content from PRD §10 and §11. Values marked [placeholder] are to be confirmed with MEA (see DECISIONS.md). */

type MissionSeed = {
  code: string;
  name: string;
  type: 'EMBASSY' | 'HIGH_COMMISSION' | 'CONSULATE';
  city: string;
  address: string;
  timezone: string;
};

export const COUNTRIES: { name: string; iso2: string; missions: MissionSeed[] }[] = [
  {
    name: 'United States of America',
    iso2: 'US',
    missions: [
      { code: 'WAS', name: 'Embassy of India, Washington', type: 'EMBASSY', city: 'Washington', address: '2107 Massachusetts Ave NW, Washington, DC 20008', timezone: 'America/New_York' },
      { code: 'NYC', name: 'Consulate General of India, New York', type: 'CONSULATE', city: 'New York', address: '3 East 64th Street, New York, NY 10065', timezone: 'America/New_York' },
      { code: 'SFO', name: 'Consulate General of India, San Francisco', type: 'CONSULATE', city: 'San Francisco', address: '540 Arguello Blvd, San Francisco, CA 94118', timezone: 'America/Los_Angeles' },
      { code: 'CHI', name: 'Consulate General of India, Chicago', type: 'CONSULATE', city: 'Chicago', address: '455 N Cityfront Plaza Dr, Chicago, IL 60611', timezone: 'America/Chicago' },
      { code: 'HOU', name: 'Consulate General of India, Houston', type: 'CONSULATE', city: 'Houston', address: '4300 Scotland St, Houston, TX 77007', timezone: 'America/Chicago' },
      { code: 'ATL', name: 'Consulate General of India, Atlanta', type: 'CONSULATE', city: 'Atlanta', address: '5549 Glenridge Dr NE, Atlanta, GA 30342', timezone: 'America/New_York' },
      { code: 'SEA', name: 'Consulate General of India, Seattle', type: 'CONSULATE', city: 'Seattle', address: '1000 2nd Ave, Seattle, WA 98104', timezone: 'America/Los_Angeles' },
    ],
  },
  {
    name: 'United Kingdom',
    iso2: 'GB',
    missions: [
      { code: 'LON', name: 'High Commission of India, London', type: 'HIGH_COMMISSION', city: 'London', address: 'India House, Aldwych, London WC2B 4NA', timezone: 'Europe/London' },
      { code: 'BHM', name: 'Consulate General of India, Birmingham', type: 'CONSULATE', city: 'Birmingham', address: '20 Augustus Road, Birmingham B15 3PG', timezone: 'Europe/London' },
      { code: 'EDI', name: 'Consulate General of India, Edinburgh', type: 'CONSULATE', city: 'Edinburgh', address: '17 Rutland Square, Edinburgh EH1 2BB', timezone: 'Europe/London' },
      { code: 'MAN', name: 'Consulate General of India, Manchester', type: 'CONSULATE', city: 'Manchester', address: 'Manchester M1, United Kingdom', timezone: 'Europe/London' },
    ],
  },
  {
    name: 'Germany',
    iso2: 'DE',
    missions: [
      { code: 'BER', name: 'Embassy of India, Berlin', type: 'EMBASSY', city: 'Berlin', address: 'Tiergartenstrasse 17, 10785 Berlin', timezone: 'Europe/Berlin' },
      { code: 'HAM', name: 'Consulate General of India, Hamburg', type: 'CONSULATE', city: 'Hamburg', address: 'Graumannsweg 57, 22087 Hamburg', timezone: 'Europe/Berlin' },
      { code: 'FRA', name: 'Consulate General of India, Frankfurt', type: 'CONSULATE', city: 'Frankfurt', address: 'Friedrich-Ebert-Anlage 26, 60325 Frankfurt am Main', timezone: 'Europe/Berlin' },
    ],
  },
  {
    name: 'United Arab Emirates',
    iso2: 'AE',
    missions: [
      { code: 'AUH', name: 'Embassy of India, Abu Dhabi', type: 'EMBASSY', city: 'Abu Dhabi', address: 'Plot No. 10, Sector W-59/02, Diplomatic Area, Abu Dhabi', timezone: 'Asia/Dubai' },
      { code: 'DXB', name: 'Consulate General of India, Dubai', type: 'CONSULATE', city: 'Dubai', address: 'Al Hamriya, Bur Dubai, Dubai', timezone: 'Asia/Dubai' },
    ],
  },
  {
    name: 'Canada',
    iso2: 'CA',
    missions: [
      { code: 'OTT', name: 'High Commission of India, Ottawa', type: 'HIGH_COMMISSION', city: 'Ottawa', address: '10 Springfield Road, Ottawa, ON K1M 1C9', timezone: 'America/Toronto' },
      { code: 'TOR', name: 'Consulate General of India, Toronto', type: 'CONSULATE', city: 'Toronto', address: '365 Bloor Street East, Toronto, ON M4W 3L4', timezone: 'America/Toronto' },
    ],
  },
];

// ───────────────────────── Services and form schemas ─────────────────────────

export const SERVICES = [
  {
    code: 'CRB',
    name: 'Certificate of Registration of Birth',
    description: 'Registration of the birth of a child born abroad to Indian parents, and issue of the certificate of registration.',
    eligibility: 'Children born abroad to parents who are Indian citizens. Apply after filling the application on the MHA website.',
  },
  {
    code: 'DRB',
    name: 'Certificate of Registration of Birth (Duplicate)',
    description: 'Duplicate of a certificate of registration of birth that was issued earlier by the Mission. [to be confirmed with MEA]',
    eligibility: 'The birth must already be registered at this Mission. [to be confirmed with MEA]',
  },
  {
    code: 'CRD',
    name: 'Certificate of Registration of Death',
    description: 'Registration of the death of an Indian citizen abroad. [to be confirmed with MEA]',
    eligibility: 'The deceased was an Indian citizen. The informant must be a family member or authorised person. [to be confirmed with MEA]',
  },
] as const;

const passportFields = (prefix: 'father' | 'mother', who: 'father' | 'mother') => [
  { id: `${prefix}Nationality`, label: `Nationality of ${who}`, type: 'select', options: 'nationality', required: true },
  { id: `${prefix}PassportNo`, label: 'Passport number', type: 'text', required: true, pattern: 'passport', maxLength: 9 },
  { id: `${prefix}PassportIssueDate`, label: 'Passport issue date', type: 'date', required: true, rules: ['past'] },
  { id: `${prefix}PassportIssuePlace`, label: 'Passport issue place', type: 'text', required: true, maxLength: 60 },
  { id: `${prefix}PassportExpiryDate`, label: 'Passport expiry date', type: 'date', required: true, rules: [{ after: `${prefix}PassportIssueDate` }] },
];

/** CRB form – exactly the fields of PRD §10.1. */
export const CRB_SCHEMA = {
  sections: [
    {
      id: 'child',
      title: 'Child details',
      fields: [
        { id: 'childFirstName', label: "Child's first name and middle name (if any)", type: 'text', required: true, maxLength: 60, pattern: 'name' },
        { id: 'childSurname', label: "Child's surname", type: 'text', required: false, maxLength: 40, pattern: 'name' },
        { id: 'childDob', label: 'Date of birth', type: 'date', required: true, rules: ['notFuture'] },
        { id: 'childPlaceOfBirth', label: 'Place of birth', type: 'text', required: true, maxLength: 60 },
        { id: 'childGender', label: 'Gender', type: 'select', options: ['Male', 'Female', 'Transgender'], required: true },
        { id: 'childCountryOfBirth', label: 'Country of birth', type: 'select', options: 'country', required: true },
        { id: 'childNationality', label: 'Nationality', type: 'select', options: 'nationality', required: true },
        { id: 'mhaRegistrationNo', label: 'MHA registration number', type: 'text', required: true, maxLength: 30, pattern: 'reference', hint: 'Number from the application filled on the MHA website' },
      ],
    },
    {
      id: 'father',
      title: "Father's details",
      prefillControl: true,
      fields: [
        { id: 'fatherName', label: "Father's full name", type: 'text', required: true, maxLength: 60, pattern: 'name' },
        { id: 'fatherRankProfession', label: 'Rank and profession of father', type: 'text', required: true, maxLength: 60 },
        ...passportFields('father', 'father'),
      ],
    },
    {
      id: 'mother',
      title: "Mother's details",
      fields: [
        { id: 'motherName', label: "Mother's full name", type: 'text', required: true, maxLength: 60, pattern: 'name' },
        ...passportFields('mother', 'mother'),
      ],
    },
    {
      id: 'address',
      title: 'Address details',
      fields: [
        { id: 'presentAddress', label: 'Present address', type: 'textarea', required: true, maxLength: 100 },
        { id: 'permanentAddressIndia', label: 'Permanent address in India', type: 'textarea', required: true, maxLength: 100 },
        { id: 'remarks', label: 'Remarks / reason', type: 'textarea', required: false, maxLength: 250 },
      ],
    },
  ],
};

/** DRB placeholder form – PRD §10.3 [to be confirmed with MEA]. */
export const DRB_SCHEMA = {
  sections: [
    {
      id: 'original',
      title: 'Original registration',
      fields: [
        { id: 'originalRegistrationNo', label: 'Original registration number', type: 'text', required: true, maxLength: 30, pattern: 'reference' },
        { id: 'childName', label: "Child's full name", type: 'text', required: true, maxLength: 100, pattern: 'name' },
        { id: 'childDob', label: 'Date of birth', type: 'date', required: true, rules: ['notFuture'] },
        { id: 'duplicateReason', label: 'Reason for duplicate', type: 'select', options: ['Lost', 'Damaged', 'Other'], required: true },
        { id: 'remarks', label: 'Remarks', type: 'textarea', required: false, maxLength: 250, rules: [{ requiredIf: { field: 'duplicateReason', equals: 'Other' } }] },
      ],
    },
  ],
};

/** CRD placeholder form – PRD §10.3 [to be confirmed with MEA]. */
export const CRD_SCHEMA = {
  sections: [
    {
      id: 'deceased',
      title: 'Details of the deceased',
      fields: [
        { id: 'deceasedName', label: "Deceased's full name", type: 'text', required: true, maxLength: 100, pattern: 'name' },
        { id: 'dateOfDeath', label: 'Date of death', type: 'date', required: true, rules: ['notFuture'] },
        { id: 'placeOfDeath', label: 'Place of death', type: 'text', required: true, maxLength: 60 },
        { id: 'causeOfDeath', label: 'Cause of death', type: 'text', required: false, maxLength: 100 },
        { id: 'deceasedPassportNo', label: "Deceased's passport number", type: 'text', required: true, pattern: 'passport', maxLength: 9 },
      ],
    },
    {
      id: 'informant',
      title: 'Informant',
      fields: [
        { id: 'informantRelationship', label: 'Relationship of informant to the deceased', type: 'text', required: true, maxLength: 60 },
        { id: 'addressIndia', label: 'Address in India', type: 'textarea', required: true, maxLength: 100 },
      ],
    },
  ],
};

// ───────────────────────── Document checklists ─────────────────────────

export type DocSeed = { code: string; name: string; instruction: string; mandatory: boolean };

/** CRB at Washington – PRD §10.2. Also used for CRB at other Missions in this phase. */
export const CRB_DOCUMENTS: DocSeed[] = [
  { code: 'CHILD_BIRTH_CERT_COPY', name: 'Birth certificate copy of child', instruction: 'For verification of date of birth', mandatory: true },
  { code: 'MOTHER_PASSPORT', name: "Mother's passport", instruction: 'Copy of the bio-data and last pages', mandatory: true },
  { code: 'FATHER_PASSPORT', name: "Father's passport", instruction: 'Copy of the bio-data and last pages', mandatory: true },
  { code: 'VISA_STATUS', name: 'Valid visa status', instruction: 'Current visa / residence permit of parents', mandatory: true },
  { code: 'MHA_FORM_COPY', name: 'Application form copy filled on MHA website', instruction: 'Printout of the online MHA form', mandatory: true },
  { code: 'OCCUPATION_RESIDENCE_PROOF', name: 'Proof of occupation / residence', instruction: 'e.g. employment letter, lease, utility bill', mandatory: true },
  { code: 'ORIGINAL_BIRTH_CERT', name: 'Original birth certificate', instruction: 'Scan of the original local birth certificate', mandatory: true },
  { code: 'MISC_FORM_WITH_PHOTO', name: 'Miscellaneous service form with one passport-size photograph', instruction: 'Signed form with photo pasted', mandatory: true },
  { code: 'MHA_FORM_1', name: 'MHA application form 1', instruction: 'Signed Form 1', mandatory: true },
  { code: 'MISC_FORM', name: 'Miscellaneous form', instruction: 'Signed miscellaneous form', mandatory: true },
  { code: 'OTHER_SUPPORTING', name: 'Other supporting documents', instruction: 'Merge into one PDF', mandatory: false },
];

export const DRB_DOCUMENTS: DocSeed[] = [
  { code: 'ORIGINAL_CERT_COPY', name: 'Copy of original certificate', instruction: 'If available', mandatory: false },
  { code: 'APPLICANT_PASSPORT', name: "Applicant's passport", instruction: 'Copy of the bio-data and last pages', mandatory: true },
  { code: 'POLICE_REPORT', name: 'Police report', instruction: 'Only if the certificate was lost', mandatory: false },
];

export const CRD_DOCUMENTS: DocSeed[] = [
  { code: 'LOCAL_DEATH_CERT', name: 'Local death certificate', instruction: 'Issued by the local authority', mandatory: true },
  { code: 'DECEASED_PASSPORT', name: "Deceased's passport", instruction: 'Copy of the bio-data and last pages', mandatory: true },
  { code: 'INFORMANT_PASSPORT', name: "Informant's passport", instruction: 'Copy of the bio-data and last pages', mandatory: true },
  { code: 'MISC_FORM', name: 'Miscellaneous service form', instruction: 'Signed form', mandatory: true },
];

// ───────────────────────── People ─────────────────────────

export const OFFICERS = [
  { email: 'officer.was1@mea.test', fullName: 'Rahul Sharma', designation: 'Consular Officer', mission: 'WAS' },
  { email: 'officer.was2@mea.test', fullName: 'Anita Verma', designation: 'Consular Officer', mission: 'WAS' },
  { email: 'officer.lon1@mea.test', fullName: 'Vikram Rao', designation: 'Consular Officer', mission: 'LON' },
];

// ───────────────────────── Content ─────────────────────────

export const WASHINGTON_NOTICES = [
  { date: '2026-12-12', title: 'Holiday closure', important: true, body: 'Consular wing closed on 25 Dec 2026. Appointments resume on 26 Dec.', expires: '2026-12-27' },
  { date: '2026-12-02', title: 'Original documents required', important: false, body: 'Carry originals of all uploaded documents to your appointment.' },
  { date: '2026-11-24', title: 'Revised visiting hours', important: false, body: 'Consular counters now open 09:30–12:30, Monday to Friday.' },
  { date: '2026-11-10', title: 'Fee payment at counter', important: false, body: 'Service fees are paid at the consulate during your visit, after approval.' },
];

export const PORTAL_NOTICE = {
  date: '2026-12-01',
  title: 'New eSeva portal',
  important: false,
  body: 'eSeva has a new look. Upload limits are now 2 MB per document and you can reset your password from the login page.',
};

export const STANDARD_REMARKS = [
  'Passport copy not clear',
  'Document not signed',
  'Photograph not as per specification',
  'Address proof missing',
  'MHA registration number does not match',
  'Visa status document expired',
  'Wrong document uploaded in this slot',
];

export const REJECTION_REASONS = [
  { code: 'INELIGIBLE', text: 'Ineligible for the service' },
  { code: 'NOT_GENUINE', text: 'Documents found not genuine' },
  { code: 'DUPLICATE', text: 'Duplicate application' },
  { code: 'APPLICANT_REQUEST', text: 'Applicant request' },
  { code: 'OTHER', text: 'Other (specify in remarks)' },
];

const footer = 'This is an automated message from eSeva. Do not reply.';

/** One template per event in PRD §9.5. Placeholders: {{name}} {{applicationNo}} {{service}} {{mission}} {{status}} {{remarks}} {{link}} {{code}} */
export const EMAIL_TEMPLATES: { event: string; subject: string; text: string }[] = [
  { event: 'ACTIVATION_CODE', subject: 'Activate your eSeva account', text: 'Dear {{name}},\n\nYour activation code is {{code}}. It is valid for 24 hours.\nYou can also activate your account here: {{link}}' },
  { event: 'PASSWORD_RESET', subject: 'Reset your eSeva password', text: 'Dear {{name}},\n\nUse this link to reset your password. It is valid for 30 minutes and can be used once:\n{{link}}' },
  { event: 'PASSWORD_CHANGED', subject: 'Your eSeva password was changed', text: 'Dear {{name}},\n\nYour password was changed and you have been logged out everywhere. If this was not you, contact support-eccss[at]nic[dot]in.' },
  { event: 'ACCOUNT_LOCKED', subject: 'Your eSeva account is locked', text: 'Dear {{name}},\n\nYour account was locked for 30 minutes after 5 wrong password attempts. If this was not you, reset your password: {{link}}' },
  { event: 'SUBMITTED_APPLICANT', subject: 'Application {{applicationNo}} submitted', text: 'Dear {{name}},\n\nYour application {{applicationNo}} for {{service}} has been submitted to {{mission}}.\nTrack it here: {{link}}' },
  { event: 'ASSIGNED_OFFICER', subject: 'New application assigned: {{applicationNo}}', text: 'Dear {{name}},\n\nApplication {{applicationNo}} for {{service}} has been assigned to you.\nOpen it here: {{link}}' },
  { event: 'OBJECTION_APPLICANT', subject: 'Action needed on application {{applicationNo}}', text: 'Dear {{name}},\n\nThe consular officer has raised an objection on your application {{applicationNo}}:\n\n"{{remarks}}"\n\nPlease respond here: {{link}}' },
  { event: 'OBJECTION_OFFICER', subject: 'Objection sent: {{applicationNo}}', text: 'Dear {{name}},\n\nYour objection on {{applicationNo}} has been sent to the applicant.\nRemarks: "{{remarks}}"' },
  { event: 'RESUBMITTED_APPLICANT', subject: 'Application {{applicationNo}} resubmitted', text: 'Dear {{name}},\n\nYour corrected application {{applicationNo}} has been resubmitted to {{mission}}.' },
  { event: 'RESUBMITTED_OFFICER', subject: 'Application resubmitted: {{applicationNo}}', text: 'Dear {{name}},\n\nThe applicant has resubmitted {{applicationNo}}. Open it here: {{link}}' },
  { event: 'APPROVED_APPLICANT', subject: 'Application {{applicationNo}} approved', text: 'Dear {{name}},\n\nYour application {{applicationNo}} has been approved. The acknowledgement receipt is attached.\nBook your appointment here: {{link}}\n\nCheck the receipt online: {{verifyUrl}}' },
  { event: 'APPROVED_OFFICER', subject: 'Approved: {{applicationNo}}', text: 'Dear {{name}},\n\nYou approved application {{applicationNo}}.' },
  { event: 'REJECTED_APPLICANT', subject: 'Application {{applicationNo}} rejected', text: 'Dear {{name}},\n\nYour application {{applicationNo}} has been rejected.\nReason: {{remarks}}\n\nYou can submit a fresh application if you wish.' },
  { event: 'REJECTED_OFFICER', subject: 'Rejected: {{applicationNo}}', text: 'Dear {{name}},\n\nYou rejected application {{applicationNo}}.' },
  { event: 'APPOINTMENT_BOOKED_APPLICANT', subject: 'Appointment booked: {{applicationNo}}', text: 'Dear {{name}},\n\nYour appointment for {{applicationNo}} at {{mission}} is booked for {{when}} (Mission time). The appointment receipt is attached.\nBring the receipt, your passport, the originals of all uploaded documents and the fee.\n\nCheck the receipt online: {{verifyUrl}}' },
  { event: 'APPOINTMENT_BOOKED_OFFICER', subject: 'Appointment booked: {{applicationNo}}', text: 'Dear {{name}},\n\nAn appointment has been booked for {{applicationNo}}.' },
  { event: 'APPOINTMENT_CHANGED_APPLICANT', subject: 'Appointment {{status}}: {{applicationNo}}', text: 'Dear {{name}},\n\nYour appointment for {{applicationNo}} has been {{status}}. Your earlier receipt is no longer valid.\n{{when}}{{verifyUrl}}' },
  { event: 'APPOINTMENT_CHANGED_OFFICER', subject: 'Appointment {{status}}: {{applicationNo}}', text: 'Dear {{name}},\n\nThe appointment for {{applicationNo}} has been {{status}}.' },
  { event: 'DRAFT_EXPIRY_REMINDER', subject: 'Your draft {{applicationNo}} will be deleted in 7 days', text: 'Dear {{name}},\n\nYour draft application {{applicationNo}} has not been submitted. It will be deleted automatically in 7 days.\nContinue here: {{link}}' },
].map((t) => ({ ...t, text: `${t.text}\n\n${footer}` }));
