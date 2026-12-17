import { Route, Routes } from 'react-router-dom';
import { AuthProvider, RequireAuth } from './auth/AuthContext';
import { Activate } from './pages/auth/Activate';
import { Login } from './pages/auth/Login';
import { ChangePassword, ForgotPassword, ResetPassword } from './pages/auth/Passwords';
import { Register } from './pages/auth/Register';
import { DevOutbox } from './pages/DevOutbox';
import { Landing } from './pages/landing/Landing';
import { NotFound, StaticPage } from './pages/staticPages';
import { Styleguide } from './pages/Styleguide';
import { ApplicationDetail } from './applications/ApplicationDetail';
import { MyApplications } from './applications/MyApplications';
import { ApplyDraft, ApplyNew } from './apply/ApplyPage';
import { Dashboard } from './dashboard/Dashboard';
import { HelpFaqs, LoginHistory, NoticesPage } from './dashboard/MorePages';
import { MyProfile, ProfileComplete } from './profile/ProfilePages';
import { ApplicantPhasePage, OfficerHome, OfficerPhasePage } from './portal/Portals';

const applicant = (el: JSX.Element, allowIncompleteProfile = false) => (
  <RequireAuth role="APPLICANT" allowIncompleteProfile={allowIncompleteProfile}>
    {el}
  </RequireAuth>
);
const officer = (el: JSX.Element) => <RequireAuth role="OFFICER">{el}</RequireAuth>;

export function App() {
  return (
    <AuthProvider>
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
        <Route path="/appointments" element={applicant(<ApplicantPhasePage title="Appointments" phase={6} />)} />
        <Route path="/receipts" element={applicant(<ApplicantPhasePage title="Receipts & Downloads" phase={6} />)} />
        <Route path="/help-faqs" element={applicant(<HelpFaqs />, true)} />
        <Route path="/applications/:id" element={applicant(<ApplicationDetail />)} />
        <Route path="/applications/:id/respond" element={applicant(<ApplicantPhasePage title="Respond to objection" phase={5} />)} />
        <Route path="/applications/:id/book" element={applicant(<ApplicantPhasePage title="Book appointment" phase={6} />)} />

        {/* Officer portal */}
        <Route path="/officer/dashboard" element={officer(<OfficerHome />)} />
        <Route path="/officer/applications" element={officer(<OfficerPhasePage title="Applications" phase={4} />)} />
        <Route path="/officer/appointments" element={officer(<OfficerPhasePage title="Appointments" phase={4} />)} />
        <Route path="/officer/help" element={officer(<OfficerPhasePage title="Help" phase={4} />)} />

        {/* Footer policy pages */}
        <Route path="/:slug" element={<StaticPage />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </AuthProvider>
  );
}
