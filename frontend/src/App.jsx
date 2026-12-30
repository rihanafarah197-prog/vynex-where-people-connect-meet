import { Navigate, Route, Routes } from 'react-router-dom';
import SignIn from './pages/SignIn.jsx';
import ForgotPassword from './pages/ForgotPassword.jsx';
import SetNewPassword from './pages/SetNewPassword.jsx';
import PrivacyPolicy from './pages/PrivacyPolicy.jsx';
import Home from './pages/Home.jsx';
import MeetingPage from './pages/MeetingPage.jsx';
import AdminOverview from './pages/admin/AdminOverview.jsx';
import AdminEmployees from './pages/admin/AdminEmployees.jsx';
import AdminRoles from './pages/admin/AdminRoles.jsx';
import AdminTeams from './pages/admin/AdminTeams.jsx';
import AdminMeetings from './pages/admin/AdminMeetings.jsx';
import AdminAuditLog from './pages/admin/AdminAuditLog.jsx';
import AdminApprovals from './pages/admin/AdminApprovals.jsx';
import AdminSettings from './pages/admin/AdminSettings.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import Account from './pages/Account.jsx';
import './app.css';
import './dashboard.css';
import './features.css';
import './meeting.css';
import './admin.css';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/sign-in" replace />} />
      <Route path="/sign-in" element={<SignIn />} />
      <Route path="/privacy-policy" element={<PrivacyPolicy />} />
      <Route path="/generate-password" element={<ForgotPassword />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route
        path="/change-password"
        element={
          <ProtectedRoute allowWhenMustChangePassword>
            <SetNewPassword />
          </ProtectedRoute>
        }
      />
      <Route path="/home" element={<ProtectedRoute allowWhenMustChangePassword><Home /></ProtectedRoute>} />
      <Route path="/meetings/:slug" element={<ProtectedRoute><MeetingPage /></ProtectedRoute>} />
      <Route path="/admin" element={<ProtectedRoute adminOnly allowWhenMustChangePassword><AdminOverview /></ProtectedRoute>} />
      <Route path="/admin/employees" element={<ProtectedRoute adminOnly><AdminEmployees /></ProtectedRoute>} />
      <Route path="/admin/roles" element={<ProtectedRoute adminOnly><AdminRoles /></ProtectedRoute>} />
      <Route path="/admin/teams" element={<ProtectedRoute adminOnly><AdminTeams /></ProtectedRoute>} />
      <Route path="/admin/meetings" element={<ProtectedRoute adminOnly><AdminMeetings /></ProtectedRoute>} />
      <Route path="/admin/audit" element={<ProtectedRoute adminOnly><AdminAuditLog /></ProtectedRoute>} />
      <Route path="/admin/approvals" element={<ProtectedRoute adminOnly><AdminApprovals /></ProtectedRoute>} />
      <Route path="/admin/settings" element={<ProtectedRoute adminOnly><AdminSettings /></ProtectedRoute>} />
      <Route path="/admin/access" element={<Navigate to="/admin/approvals" replace />} />
      <Route path="/admin/users" element={<Navigate to="/admin/employees" replace />} />
      <Route path="/account" element={<ProtectedRoute><Account /></ProtectedRoute>} />
      <Route path="*" element={<Navigate to="/sign-in" replace />} />
    </Routes>
  );
}
