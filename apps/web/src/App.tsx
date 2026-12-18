import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { AuthProvider, RequireAuth } from './auth/AuthContext';
import { Activate } from './pages/auth/Activate';
import { Login } from './pages/auth/Login';
import { ChangePassword, ForgotPassword, ResetPassword } from './pages/auth/Passwords';
import { Landing } from './pages/landing/Landing';
import { NotFound, StaticPage } from './pages/staticPages';
import { VerifyPage } from './pages/VerifyPage';

/**
 * Code splitting: the landing, login and public pages load first; each area below is fetched when first visited,
 * so a visitor does not download the officer tools, PDF viewer or phone-number data up front.
 */
const named = <T, K extends keyof T>(load: () => Promise<T>, name: K) =>
  lazy(() => load().then((m) => ({ default: m[name] as unknown as React.ComponentType })));
const Register = named(() => import('./pages/auth/Register'), 'Register');
const DevOutbox = named(() => import('./pages/DevOutbox'), 'DevOutbox');
const Styleguide = named(() => import('./pages/Styleguide'), 'Styleguide');
const ApplicationDetail = named(() => import('./applications/ApplicationDetail'), 'ApplicationDetail');
const MyApplications = named(() => import('./applications/MyApplications'), 'MyApplications');
const ApplyNew = named(() => import('./apply/ApplyPage'), 'ApplyNew');
const ApplyDraft = named(() => import('./apply/ApplyPage'), 'ApplyDraft');
const Respond = named(() => import('./apply/Respond'), 'Respond');
const AppointmentsPage = named(() => import('./booking/AppointmentsReceipts'), 'AppointmentsPage');
const ReceiptsPage = named(() => import('./booking/AppointmentsReceipts'), 'ReceiptsPage');
const BookPage = named(() => import('./booking/BookPage'), 'BookPage');
const Dashboard = named(() => import('./dashboard/Dashboard'), 'Dashboard');
const HelpFaqs = named(() => import('./dashboard/MorePages'), 'HelpFaqs');
const LoginHistory = named(() => import('./dashboard/MorePages'), 'LoginHistory');
const NoticesPage = named(() => import('./dashboard/MorePages'), 'NoticesPage');
const MyProfile = named(() => import('./profile/ProfilePages'), 'MyProfile');
const ProfileComplete = named(() => import('./profile/ProfilePages'), 'ProfileComplete');
const OfficerDashboard = named(() => import('./officer/OfficerDashboard'), 'OfficerDashboard');
const OfficerQueue = named(() => import('./officer/OfficerQueue'), 'OfficerQueue');
const OfficerAppointments = named(() => import('./officer/OfficerQueue'), 'OfficerAppointments');
const OfficerReview = named(() => import('./officer/OfficerReview'), 'OfficerReview');
const OfficerHelp = named(() => import('./officer/OfficerHelp'), 'OfficerHelp');

function Loading() {
  return (
    <p role="status" className="sr-only">
      Loading…
    </p>
  );
}

const applicant = (el: JSX.Element, allowIncompleteProfile = false) => (
  <RequireAuth role="APPLICANT" allowIncompleteProfile={allowIncompleteProfile}>
    {el}
  </RequireAuth>
);
const officer = (el: JSX.Element) => <RequireAuth role="OFFICER">{el}</RequireAuth>;

export function App() {
  return (
    <AuthProvider>
      <Suspense fallback={<Loading />}>
      <Routes>
        {/* Public */}
        <Route path="/" element={<Landing />} />
        <Route path="/register" element={<Register />} />
        <Route path="/activate" element={<Activate />} />
        <Route path="/login" element={<Login />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/change-password" element={<ChangePassword />} />
        <Route path="/styleguide" element={<Styleguide />} />
        <Route path="/dev/outbox" element={<DevOutbox />} />

        {/* Applicant portal */}
        <Route path="/dashboard" element={applicant(<Dashboard />)} />
        <Route path="/profile/complete" element={applicant(<ProfileComplete />, true)} />
        <Route path="/profile" element={applicant(<MyProfile />)} />
        <Route path="/login-history" element={applicant(<LoginHistory />, true)} />
        <Route path="/notices" element={applicant(<NoticesPage />)} />
        <Route path="/apply" element={applicant(<ApplyNew />)} />
        <Route path="/apply/:id" element={applicant(<ApplyDraft />)} />
        <Route path="/applications" element={applicant(<MyApplications />)} />
        <Route path="/appointments" element={applicant(<AppointmentsPage />)} />
        <Route path="/receipts" element={applicant(<ReceiptsPage />)} />
        <Route path="/help-faqs" element={applicant(<HelpFaqs />, true)} />
        <Route path="/applications/:id" element={applicant(<ApplicationDetail />)} />
        <Route path="/applications/:id/respond" element={applicant(<Respond />)} />
        <Route path="/applications/:id/book" element={applicant(<BookPage />)} />

        {/* Officer portal */}
        <Route path="/officer/dashboard" element={officer(<OfficerDashboard />)} />
        <Route path="/officer/applications" element={officer(<OfficerQueue />)} />
        <Route path="/officer/applications/:id" element={officer(<OfficerReview />)} />
        <Route path="/officer/appointments" element={officer(<OfficerAppointments />)} />
        <Route path="/officer/help" element={officer(<OfficerHelp />)} />

        {/* Footer policy pages */}
        <Route path="/verify/:token" element={<VerifyPage />} />
        <Route path="/:slug" element={<StaticPage />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
      </Suspense>
    </AuthProvider>
  );
}
