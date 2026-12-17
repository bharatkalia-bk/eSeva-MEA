import { isValidPhoneNumber, type CountryCode } from 'libphonenumber-js/min';
import { z } from 'zod';
import { parseDate } from './auth';
import { PATTERNS, addressLine1Schema, nameSchema } from './validation';

/** Indian States and Union Territories for the permanent address (PRD §7.6). */
export const INDIAN_STATES = [
  'Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh',
  'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir',
  'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya',
  'Mizoram', 'Nagaland', 'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura',
  'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
] as const;

export const GENDERS = ['Male', 'Female', 'Transgender', 'Prefer not to say'] as const;
export const MARITAL_STATUSES = ['Single', 'Married', 'Divorced', 'Widowed', 'Separated'] as const;

const required = (label: string) => z.string().trim().min(1, `Enter ${label}`);
const text = (label: string, max = 60) => required(label).max(max, `Use ${max} characters or fewer`);
const choose = (label: string) => z.string().min(1, `Choose ${label}`);
const optionalText = (max = 100) => z.string().trim().max(max, `Use ${max} characters or fewer`).optional().or(z.literal(''));

/** Date typed as DD-MM-YYYY (or picked), validated to a real date. */
const dateField = (label: string) =>
  z
    .string()
    .min(1, `Enter the ${label}`)
    .refine((v) => !!parseDate(v), 'Enter a real date in the format DD-MM-YYYY');

const today = () => new Date().toISOString().slice(0, 10);

/** Step 1 – Passport details. Passport number is locked from registration. */
export const passportSectionSchema = z
  .object({
    passportIssueDate: dateField('issue date'),
    passportIssuePlace: text('the place of issue'),
    passportExpiryDate: dateField('expiry date'),
  })
  .superRefine((v, ctx) => {
    const issue = parseDate(v.passportIssueDate);
    const expiry = parseDate(v.passportExpiryDate);
    if (issue && issue > today()) ctx.addIssue({ code: 'custom', path: ['passportIssueDate'], message: 'Issue date cannot be in the future' });
    if (issue && expiry && expiry <= issue) ctx.addIssue({ code: 'custom', path: ['passportExpiryDate'], message: 'Expiry date must be after the issue date' });
  });
export type PassportSection = z.input<typeof passportSectionSchema>;

/** Step 2 – Personal details (name and date of birth are locked from registration). */
export const personalSectionSchema = z
  .object({
    gender: z.enum(GENDERS, { message: 'Choose your gender' }),
    placeOfBirth: text('your place of birth'),
    countryOfBirth: choose('your country of birth'),
    occupation: text('your occupation'),
    fatherName: nameSchema.pipe(z.string().max(100)),
    motherName: nameSchema.pipe(z.string().max(100)),
    maritalStatus: z.enum(MARITAL_STATUSES, { message: 'Choose your marital status' }),
    spouseName: z.string().trim().max(100).optional().or(z.literal('')),
  })
  .superRefine((v, ctx) => {
    if (v.maritalStatus === 'Married') {
      const r = nameSchema.safeParse(v.spouseName ?? '');
      if (!r.success) ctx.addIssue({ code: 'custom', path: ['spouseName'], message: v.spouseName ? r.error.issues[0].message : 'Enter your spouse’s full name' });
    }
  });
export type PersonalSection = z.input<typeof personalSectionSchema>;

/** Address abroad: structured, no more single free-text field (PRD §7.6). */
export const currentAddressSchema = z.object({
  line1: addressLine1Schema,
  line2: optionalText(),
  city: text('the city'),
  state: optionalText(60),
  postalCode: z.string().trim().min(2, 'Enter the postal code').max(12, 'Use 12 characters or fewer').regex(/^[A-Za-z0-9 -]+$/, 'Use letters, numbers, spaces or hyphens'),
  country: choose('the country'),
});

export const permanentAddressSchema = z.object({
  line1: addressLine1Schema,
  line2: optionalText(),
  city: text('the city or town'),
  district: text('the district'),
  state: z.enum(INDIAN_STATES, { message: 'Choose the State or Union Territory' }),
  pin: z.string().trim().regex(PATTERNS.pin, 'Enter a 6-digit PIN code'),
});

/** Step 3 – Contact & address. Email is locked; mobile is editable. */
export const contactSectionSchema = z
  .object({
    mobileCountry: z.string().length(2, 'Choose a country code'),
    mobile: z.string().trim().min(1, 'Enter your mobile number'),
    altMobile: z.string().trim().max(20).optional().or(z.literal('')),
    currentAddress: currentAddressSchema,
    permanentAddressIndia: permanentAddressSchema,
  })
  .superRefine((v, ctx) => {
    const valid = (n: string) => {
      try {
        return isValidPhoneNumber(n, v.mobileCountry as CountryCode);
      } catch {
        return false;
      }
    };
    if (!valid(v.mobile)) ctx.addIssue({ code: 'custom', path: ['mobile'], message: 'Enter a valid mobile number for the selected country' });
    if (v.altMobile && !valid(v.altMobile) && !isValidPhoneNumber(v.altMobile)) {
      ctx.addIssue({ code: 'custom', path: ['altMobile'], message: 'Enter a valid phone number, or leave this empty' });
    }
  });
export type ContactSection = z.input<typeof contactSectionSchema>;

/** Shape of GET /profile. Dates as DD-MM-YYYY for the forms; null until a section is saved. */
export type Profile = {
  email: string;
  firstName: string;
  surname: string | null;
  dob: string;
  passportNo: string;
  nationality: string;
  passport: { passportIssueDate: string; passportIssuePlace: string; passportExpiryDate: string } | null;
  personal: PersonalSection | null;
  contact: ContactSection;
  sections: { passport: boolean; personal: boolean; contact: boolean };
  completedAt: string | null;
  passportExpiresInDays: number | null;
};

/** Passport expiring within 6 months triggers the profile banner and a dashboard action [PRD §7.6]. */
export const PASSPORT_WARNING_DAYS = 183;
