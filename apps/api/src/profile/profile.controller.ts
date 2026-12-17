import { Body, Controller, Get, Injectable, Module, Put, UseGuards } from '@nestjs/common';
import {
  contactSectionSchema,
  parseDate,
  passportSectionSchema,
  personalSectionSchema,
  type ContactSection,
  type PersonalSection,
  type Profile,
} from '@eseva/shared';
import { AuditService } from '../common/audit.service.js';
import { Client, notFound, ZodPipe, type ClientInfo } from '../common/http.js';
import { AuthModule } from '../auth/auth.controller.js';
import { AuthGuard, CurrentUser, Roles } from '../auth/auth.guard.js';
import type { AuthUser } from '../auth/session.service.js';
import { PrismaService } from '../prisma.service.js';

const toDmy = (d: Date | null | undefined) => (d ? `${String(d.getUTCDate()).padStart(2, '0')}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${d.getUTCFullYear()}` : '');
const toDate = (dmy: string) => new Date(`${parseDate(dmy)}T00:00:00Z`);
const daysUntil = (d: Date) => Math.ceil((d.getTime() - Date.now()) / 86_400_000);

type ProfileRow = NonNullable<Awaited<ReturnType<PrismaService['applicantProfile']['findUnique']>>>;

/** Complete profile / My Profile (PRD §7.6, BR-A2-01..05). */
@Injectable()
export class ProfileService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private async row(userId: string) {
    const p = await this.prisma.applicantProfile.findUnique({ where: { userId }, include: { user: true } });
    if (!p) throw notFound('Profile not found.');
    return p;
  }

  async get(userId: string): Promise<Profile> {
    const p = await this.row(userId);
    return this.shape(p, p.user.email);
  }

  shape(p: ProfileRow, email: string): Profile {
    const sections = this.sections(p);
    const blankAddr = { line1: '', line2: '', city: '', state: '', postalCode: '', country: '' };
    return {
      email,
      firstName: p.firstName,
      surname: p.surname,
      dob: toDmy(p.dob),
      passportNo: p.passportNo,
      nationality: p.nationality,
      passport: sections.passport
        ? { passportIssueDate: toDmy(p.passportIssueDate), passportIssuePlace: p.passportIssuePlace ?? '', passportExpiryDate: toDmy(p.passportExpiryDate) }
        : null,
      personal: sections.personal
        ? {
            gender: p.gender as PersonalSection['gender'],
            placeOfBirth: p.placeOfBirth ?? '',
            countryOfBirth: p.countryOfBirth ?? '',
            occupation: p.occupation ?? '',
            fatherName: p.fatherName ?? '',
            motherName: p.motherName ?? '',
            maritalStatus: p.maritalStatus as PersonalSection['maritalStatus'],
            spouseName: p.spouseName ?? '',
          }
        : null,
      contact: {
        mobileCountry: p.mobileCountryCode.length === 2 ? p.mobileCountryCode : 'IN',
        mobile: p.mobile,
        altMobile: p.altMobile ?? '',
        currentAddress: { ...blankAddr, ...((p.currentAddress as object) ?? {}) } as ContactSection['currentAddress'],
        permanentAddressIndia: { line1: '', line2: '', city: '', district: '', state: '', pin: '', ...((p.permanentAddressIndia as object) ?? {}) } as unknown as ContactSection['permanentAddressIndia'],
      },
      sections,
      completedAt: p.completedAt?.toISOString() ?? null,
      passportExpiresInDays: p.passportExpiryDate ? daysUntil(p.passportExpiryDate) : null,
    };
  }

  private sections(p: ProfileRow) {
    return {
      passport: !!(p.passportIssueDate && p.passportIssuePlace && p.passportExpiryDate),
      personal: !!(p.gender && p.placeOfBirth && p.countryOfBirth && p.occupation && p.fatherName && p.motherName && p.maritalStatus),
      contact: !!(p.currentAddress && p.permanentAddressIndia),
    };
  }

  /** Saves one section, logs every changed field [BR-A2-05], marks the profile complete when all sections are saved. */
  async save(userId: string, section: string, data: Record<string, unknown>, client: ClientInfo) {
    const before = await this.row(userId);
    const changes = Object.entries(data).filter(([k, v]) => JSON.stringify((before as Record<string, unknown>)[k] ?? null) !== JSON.stringify(v ?? null));
    const updated = await this.prisma.applicantProfile.update({ where: { userId }, data });
    if (changes.length) {
      await this.prisma.profileChangeLog.createMany({
        data: changes.map(([field, value]) => ({
          userId,
          field,
          oldValue: JSON.stringify((before as Record<string, unknown>)[field] ?? null),
          newValue: JSON.stringify(value ?? null),
        })),
      });
      await this.audit.record({ action: 'PROFILE_UPDATE', entity: 'ApplicantProfile', entityId: userId, userId, role: 'APPLICANT', newValue: { section, fields: changes.map(([k]) => k) }, client });
    }
    const s = this.sections(updated);
    let final = updated;
    if (!updated.completedAt && s.passport && s.personal && s.contact) {
      final = await this.prisma.applicantProfile.update({ where: { userId }, data: { completedAt: new Date() } });
    }
    return this.shape(final, before.user.email);
  }
}

@Controller('profile')
@UseGuards(AuthGuard)
@Roles('APPLICANT')
export class ProfileController {
  constructor(private readonly profile: ProfileService) {}

  @Get()
  get(@CurrentUser() user: AuthUser) {
    return this.profile.get(user.userId);
  }

  @Put('passport')
  passport(@CurrentUser() user: AuthUser, @Body(new ZodPipe(passportSectionSchema)) b: ReturnType<typeof passportSectionSchema.parse>, @Client() client: ClientInfo) {
    return this.profile.save(
      user.userId,
      'passport',
      { passportIssueDate: toDate(b.passportIssueDate), passportIssuePlace: b.passportIssuePlace, passportExpiryDate: toDate(b.passportExpiryDate) },
      client,
    );
  }

  @Put('personal')
  personal(@CurrentUser() user: AuthUser, @Body(new ZodPipe(personalSectionSchema)) b: ReturnType<typeof personalSectionSchema.parse>, @Client() client: ClientInfo) {
    return this.profile.save(user.userId, 'personal', { ...b, spouseName: b.maritalStatus === 'Married' ? b.spouseName || null : null }, client);
  }

  @Put('contact')
  contact(@CurrentUser() user: AuthUser, @Body(new ZodPipe(contactSectionSchema)) b: ReturnType<typeof contactSectionSchema.parse>, @Client() client: ClientInfo) {
    return this.profile.save(
      user.userId,
      'contact',
      {
        mobileCountryCode: b.mobileCountry,
        mobile: b.mobile.replace(/[^\d+]/g, ''),
        altMobile: b.altMobile ? b.altMobile.replace(/[^\d+]/g, '') : null,
        currentAddress: b.currentAddress,
        permanentAddressIndia: b.permanentAddressIndia,
      },
      client,
    );
  }
}

@Module({ imports: [AuthModule], controllers: [ProfileController], providers: [ProfileService], exports: [ProfileService] })
export class ProfileModule {}
