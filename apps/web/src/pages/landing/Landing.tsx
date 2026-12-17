import { useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { STATUS_TONE, type ApplicationStatus } from '@eseva/shared';
import { ApiError, get, post } from '../../api/client';
import { Captcha, fieldId, type CaptchaHandle } from '../../forms/FormKit';
import { PublicLayout } from '../../layout/Layouts';
import { Button, ButtonLink } from '../../ui/Button';
import { Combobox } from '../../ui/Combobox';
import { FormField, Input } from '../../ui/FormField';
import { Icon, type IconName } from '../../ui/Icon';
import { NoticeItem } from '../../ui/Patterns';
import { StatusChip } from '../../ui/StatusChip';
import styles from './Landing.module.css';

type Country = { id: string; name: string; missionCount: number };
type MissionRow = { id: string; code: string; name: string; type: string; city: string };
type MissionDetail = MissionRow & {
  country: string;
  address: string;
  timezone: string;
  workingHours: string;
  services: { missionServiceId: string; code: string; name: string; description: string; feeAmount: number; feeCurrency: string }[];
};
type Service = { id: string; code: string; name: string; description: string; missionCount: number };
type Notice = { id: string; title: string; body: string; important: boolean; date: string };

const NAV = [
  ['#top', 'Home'],
  ['#about', 'About eSeva'],
  ['#services', 'Services'],
  ['#how', 'How to Apply'],
  ['#missions', 'Missions'],
  ['#faqs', 'FAQs'],
  ['#contact', 'Contact Us'],
] as const;

const STEPS: { icon: IconName; title: string; text: string }[] = [
  { icon: 'user', title: 'Register', text: 'Create an account with your email, mobile and passport number.' },
  { icon: 'check', title: 'Activate & log in', text: 'Enter the 6-digit code we email you, then log in.' },
  { icon: 'file', title: 'Apply & upload documents', text: 'Choose your Mission and service, fill the form, upload each document.' },
  { icon: 'search', title: 'Verification by the Mission', text: 'A consular officer checks your application and may ask for corrections.' },
  { icon: 'calendar', title: 'Book an appointment', text: 'After approval, pick a date and time that suits you.' },
  { icon: 'grid', title: 'Visit the Mission', text: 'Bring your original documents and pay the fee at the counter.' },
];

const FAQS = [
  ['Which services are on eSeva?', 'eSeva covers miscellaneous consular services at Indian Missions abroad, such as registration of birth, duplicate birth certificates and registration of death. The services offered differ by Mission – use “Find your Mission” to see them. Passport, visa and OCI services are not on eSeva.'],
  ['What documents do I need?', 'Each service lists its documents before you start, marked Mandatory or Optional. Upload each document in its own slot as PDF, JPG or PNG, up to 2 MB each. Carry the originals to your appointment.'],
  ['How do I pay the fee?', 'Fees are paid at the consulate during your visit, after your application is approved. eSeva does not take online payments.'],
  ['What if my application gets an objection?', 'The consular officer explains what needs correcting. You will get an email; open the application, make the changes or replace the documents, and resubmit. There is no limit on the number of rounds.'],
  ['How do I book or change an appointment?', 'When your application is approved, choose “Book appointment” and pick an available slot. You can reschedule or cancel up to 24 hours before the slot, at most twice.'],
  ['I didn’t get the activation email.', 'Check your spam or junk folder. If it is not there, go to Activate account and ask for a new code. Codes are valid for 24 hours.'],
] as const;

export function Landing() {
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <PublicLayout
      subNav={
        <nav aria-label="Site" className={styles.mainNav}>
          <button type="button" className={styles.navToggle} aria-expanded={menuOpen} aria-controls="site-nav" onClick={() => setMenuOpen((o) => !o)}>
            <Icon name={menuOpen ? 'close' : 'menu'} size={18} /> Menu
          </button>
          <ul id="site-nav" className={`${styles.navList} ${menuOpen ? styles.navOpen : ''}`}>
            {NAV.map(([href, label], i) => (
              <li key={href}>
                <a href={href} aria-current={i === 0 ? 'page' : undefined} className={i === 0 ? styles.navCurrent : undefined} onClick={() => setMenuOpen(false)}>
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      }
    >
      <Hero />
      <About />
      <HowItWorks />
      <FindMission />
      <Services />
      <Notices />
      <Faqs />
      <Contact />
    </PublicLayout>
  );
}

function Hero() {
  return (
    <section id="top" className={styles.hero} aria-labelledby="hero-title">
      <div className={styles.heroInner}>
        <div className={styles.heroText}>
          <h1 id="hero-title" className={styles.heroTitle}>
            Consular services at Indian Missions abroad, online
          </h1>
          <p className={styles.heroLead}>
            Apply for miscellaneous consular services at Indian Embassies, High Commissions and Consulates, upload your documents, track your
            application and book your visit.
          </p>
          <div className={styles.heroButtons}>
            <ButtonLink to="/register" variant="onDark">
              Register as a new user
            </ButtonLink>
            <ButtonLink to="/login" variant="onDarkOutline">
              Login
            </ButtonLink>
          </div>
          <p className={styles.heroNote}>
            eSeva does not cover passport, visa or OCI services. For those, use{' '}
            <a href="https://www.passportindia.gov.in" target="_blank" rel="noopener noreferrer">
              Passport Seva<span className="sr-only"> (opens in new tab)</span>
            </a>
            ,{' '}
            <a href="https://indianvisaonline.gov.in" target="_blank" rel="noopener noreferrer">
              Indian Visa Online<span className="sr-only"> (opens in new tab)</span>
            </a>{' '}
            and the{' '}
            <a href="https://ociservices.gov.in" target="_blank" rel="noopener noreferrer">
              OCI Services portal<span className="sr-only"> (opens in new tab)</span>
            </a>
            .
          </p>
        </div>
        <TrackCard />
      </div>
    </section>
  );
}

/** Public tracker [F13]: shows only status and Mission. */
function TrackCard() {
  const [appNo, setAppNo] = useState('');
  const [dob, setDob] = useState('');
  const [captcha, setCaptcha] = useState({ id: '', answer: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [result, setResult] = useState<{ applicationNo: string; status: ApplicationStatus; mission: string } | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const capRef = useRef<CaptchaHandle>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setMessage('');
    setResult(null);
    try {
      setResult(await post('/public/track', { applicationNo: appNo, dob, captchaId: captcha.id, captchaAnswer: captcha.answer }));
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fieldErrors ?? {});
        setMessage(err.fieldErrors ? '' : err.message);
      }
      capRef.current?.refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={styles.trackCard} aria-labelledby="track-title">
      <h2 id="track-title" className={styles.trackTitle}>
        Track application
      </h2>
      <form method="post" onSubmit={submit} noValidate className={styles.trackForm}>
        <FormField label="Application number" required hint="For example WAS/CRB/2026/000125" error={errors.applicationNo}>
          <Input id={fieldId('applicationNo')} value={appNo} onChange={(e) => setAppNo(e.target.value)} autoComplete="off" />
        </FormField>
        <FormField label="Applicant date of birth" required hint="DD-MM-YYYY" error={errors.dob}>
          <Input id={fieldId('dob')} value={dob} onChange={(e) => setDob(e.target.value)} inputMode="numeric" autoComplete="off" placeholder="DD-MM-YYYY" />
        </FormField>
        <Captcha ref={capRef} value={captcha.answer} error={errors.captchaAnswer} onChange={(answer, id) => setCaptcha({ id, answer })} />
        <Button type="submit" disabled={busy}>
          {busy ? 'Checking…' : 'Track'}
        </Button>
      </form>
      <div role="status" aria-live="polite" className={styles.trackResult}>
        {result && (
          <div className={`${styles.resultBox} ${styles[`result_${STATUS_TONE[result.status]}`] ?? ''}`}>
            <div>
              <strong>{result.applicationNo}</strong>
            </div>
            <div>
              Status: <StatusChip status={result.status} />
            </div>
            <div>Mission: {result.mission}</div>
          </div>
        )}
        {message && <p className={styles.trackError}>{message}</p>}
      </div>
    </section>
  );
}

function About() {
  return (
    <section id="about" className={styles.section} aria-labelledby="about-title">
      <div className={styles.inner}>
        <h2 id="about-title" className={styles.h2}>
          About eSeva
        </h2>
        <p className={styles.lead}>
          eSeva (SEWA – Indian Consular Services System) is the Ministry of External Affairs’ online platform for miscellaneous consular services
          at Indian Missions abroad. Apply from anywhere, follow every step of your application, respond to the Mission online and visit only once,
          at a time you choose.
        </p>
      </div>
    </section>
  );
}

function HowItWorks() {
  return (
    <section id="how" className={`${styles.section} ${styles.tinted}`} aria-labelledby="how-title">
      <div className={styles.inner}>
        <h2 id="how-title" className={styles.h2}>
          How it works
        </h2>
        <ol className={styles.steps}>
          {STEPS.map((s, i) => (
            <li key={s.title} className={styles.step}>
              <span aria-hidden="true" className={styles.stepIcon}>
                <Icon name={s.icon} size={22} />
              </span>
              <span className={styles.stepNo} aria-hidden="true">
                {i + 1}
              </span>
              <h3 className={styles.stepTitle}>
                <span className="sr-only">Step {i + 1}: </span>
                {s.title}
              </h3>
              <p className={styles.stepText}>{s.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function FindMission() {
  const navigate = useNavigate();
  const [countryId, setCountryId] = useState<string | null>(null);
  const [missionId, setMissionId] = useState<string | null>(null);
  const countries = useQuery({ queryKey: ['countries'], queryFn: () => get<Country[]>('/countries') });
  const missions = useQuery({ queryKey: ['missions', countryId], queryFn: () => get<MissionRow[]>(`/countries/${countryId}/missions`), enabled: !!countryId });
  const mission = useQuery({ queryKey: ['mission', missionId], queryFn: () => get<MissionDetail>(`/missions/${missionId}`), enabled: !!missionId });

  const typeLabel = (t: string) => ({ EMBASSY: 'Embassy', HIGH_COMMISSION: 'High Commission', CONSULATE: 'Consulate General' })[t] ?? t;
  const m = mission.data;

  return (
    <section id="missions" className={styles.section} aria-labelledby="missions-title">
      <div className={styles.inner}>
        <h2 id="missions-title" className={styles.h2}>
          Find your Mission
        </h2>
        <p className={styles.sub}>Choose the country you live in, then your Embassy, High Commission or Consulate, to see its services.</p>
        <div className={styles.missionPickers}>
          <Combobox
            label="Country"
            placeholder={countries.isLoading ? 'Loading…' : 'Type or choose a country'}
            options={(countries.data ?? []).map((c) => ({ value: c.id, label: c.name, hint: `${c.missionCount} Mission${c.missionCount === 1 ? '' : 's'}` }))}
            value={countryId}
            onChange={(v) => {
              setCountryId(v);
              setMissionId(null);
            }}
          />
          <Combobox
            label="City / Mission"
            placeholder={countryId ? 'Type or choose a city' : 'Choose a country first'}
            disabled={!countryId}
            options={(missions.data ?? []).map((mi) => ({ value: mi.id, label: mi.name, hint: mi.city }))}
            value={missionId}
            onChange={setMissionId}
          />
        </div>
        {countries.isError && <p className={styles.trackError}>Missions could not be loaded. Please try again later.</p>}
        <div aria-live="polite">
          {m && (
            <article className={styles.missionCard} aria-labelledby="mission-name">
              <div className={styles.missionHead}>
                <h3 id="mission-name" className={styles.h3}>
                  {m.name}
                </h3>
                <span className={styles.badge}>{typeLabel(m.type)}</span>
              </div>
              <dl className={styles.missionFacts}>
                <div>
                  <dt>Address</dt>
                  <dd>{m.address}</dd>
                </div>
                <div>
                  <dt>Working hours</dt>
                  <dd>{m.workingHours}</dd>
                </div>
                <div>
                  <dt>Time zone</dt>
                  <dd>{m.timezone.replace('_', ' ')}</dd>
                </div>
              </dl>
              <h4 className={styles.h4}>Services offered ({m.services.length})</h4>
              <ul className={styles.serviceList}>
                {m.services.map((s) => (
                  <li key={s.missionServiceId} className={styles.serviceRow}>
                    <div>
                      <div className={styles.serviceName}>{s.name}</div>
                      <div className={styles.serviceMeta}>
                        Fee {s.feeCurrency} {s.feeAmount}, payable at the Mission after approval
                      </div>
                    </div>
                    <Button size="sm" onClick={() => navigate(`/login?next=${encodeURIComponent(`/apply?missionService=${s.missionServiceId}`)}`)}>
                      Apply for this service
                      <span className="sr-only">
                        : {s.name} at {m.name}
                      </span>
                    </Button>
                  </li>
                ))}
              </ul>
            </article>
          )}
        </div>
      </div>
    </section>
  );
}

function Services() {
  const services = useQuery({ queryKey: ['services'], queryFn: () => get<Service[]>('/services') });
  return (
    <section id="services" className={`${styles.section} ${styles.tinted}`} aria-labelledby="services-title">
      <div className={styles.inner}>
        <h2 id="services-title" className={styles.h2}>
          Services
        </h2>
        <ul className={styles.serviceGrid}>
          {(services.data ?? []).map((s) => (
            <li key={s.id} className={styles.serviceCard}>
              <span aria-hidden="true" className={styles.serviceIcon}>
                <Icon name="file" size={22} />
              </span>
              <h3 className={styles.h3}>{s.name}</h3>
              <p className={styles.serviceDesc}>{s.description.replace(/\s*\[to be confirmed with MEA\]/g, '')}</p>
              <p className={styles.serviceCount}>
                Available at {s.missionCount} Mission{s.missionCount === 1 ? '' : 's'}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Notices() {
  const notices = useQuery({ queryKey: ['notices', 'portal'], queryFn: () => get<Notice[]>('/notices?limit=3') });
  if (!notices.data?.length) return null;
  return (
    <section className={styles.section} aria-labelledby="notices-title">
      <div className={styles.inner}>
        <h2 id="notices-title" className={styles.h2}>
          Notices
        </h2>
        <ul className={styles.noticeList}>
          {notices.data.map((n) => (
            <NoticeItem key={n.id} date={n.date} title={n.title} body={n.body} important={n.important} />
          ))}
        </ul>
      </div>
    </section>
  );
}

function Faqs() {
  return (
    <section id="faqs" className={`${styles.section} ${styles.tinted}`} aria-labelledby="faqs-title">
      <div className={styles.inner}>
        <h2 id="faqs-title" className={styles.h2}>
          Frequently asked questions
        </h2>
        <div className={styles.faqs}>
          {FAQS.map(([q, a]) => (
            <details key={q} className={styles.faq}>
              <summary className={styles.faqQ}>{q}</summary>
              <p className={styles.faqA}>
                {a}
                {q.startsWith('I didn') && (
                  <>
                    {' '}
                    <Link to="/activate">Activate account</Link>
                  </>
                )}
              </p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

function Contact() {
  return (
    <section id="contact" className={styles.section} aria-labelledby="contact-title">
      <div className={styles.inner}>
        <h2 id="contact-title" className={styles.h2}>
          Contact & help
        </h2>
        <div className={styles.contactGrid}>
          <div className={styles.contactCard}>
            <h3 className={styles.h3}>Technical support</h3>
            <p>
              For problems with the website, your account or uploads, write to{' '}
              <a href="mailto:support-eccss@nic.in">support-eccss[at]nic[dot]in</a>.
            </p>
          </div>
          <div className={styles.contactCard}>
            <h3 className={styles.h3}>Questions about a service</h3>
            <p>
              For eligibility, documents or fees, contact your Mission. <a href="#missions">Find your Mission</a>
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
