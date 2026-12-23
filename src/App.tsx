/**
 * Beyond Financials - Primary Application Shell & Dynamic Router Switch
 * Domain: beyondfinancials.ng
 *
 * Provides client-side SPA routing across the public product website,
 * customer authentication & web portal (/app/*), and staff administration desks (/admin/*).
 */

import React from 'react';
import { useRouter } from './router/Router';
import { Header } from './components/layout/Header';
import { Footer } from './components/layout/Footer';
import { OfflineIndicator } from './components/pwa/OfflineIndicator';
import { AppLockOverlay } from './components/app/AppLockOverlay';

// Public Pages
import { HomePage } from './pages/HomePage';
import { ServicesHubPage } from './pages/ServicesHubPage';
import { BankingPage } from './pages/BankingPage';
import { SavingsPage } from './pages/SavingsPage';
import { LoansPage } from './pages/LoansPage';
import { PaymentsPage } from './pages/PaymentsPage';
import { InvestmentsPage } from './pages/InvestmentsPage';
import { CryptoPage } from './pages/CryptoPage';
import { AboutPage } from './pages/AboutPage';
import { SecurityPage } from './pages/SecurityPage';
import { FAQPage } from './pages/FAQPage';
import { ContactPage } from './pages/ContactPage';
import { PrivacyPolicyPage } from './pages/PrivacyPolicyPage';
import { TermsOfServicePage } from './pages/TermsOfServicePage';
import { NotFoundPage } from './pages/NotFoundPage';

// Admin Pages
import { AdminOverviewPage } from './pages/admin/AdminOverviewPage';
import { AdminLeadsPage } from './pages/admin/AdminLeadsPage';
import { AdminKycPage } from './pages/admin/AdminKycPage';
import { AdminLedgerPage } from './pages/admin/AdminLedgerPage';
import { AdminLoansPage } from './pages/admin/AdminLoansPage';
import { AdminStaffPage } from './pages/admin/AdminStaffPage';

// Auth Pages
import { LoginPage } from './pages/auth/LoginPage';
import { RegisterPage } from './pages/auth/RegisterPage';
import { ForgotPasswordPage } from './pages/auth/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/auth/ResetPasswordPage';
import { VerifyEmailPage } from './pages/auth/VerifyEmailPage';
import { AdminSetupPage } from './pages/auth/AdminSetupPage';
import { StaffInviteAcceptPage } from './pages/auth/StaffInviteAcceptPage';
import { UnsubscribePage } from './pages/UnsubscribePage';

// Authenticated Customer App Pages
import { AppDashboardPage } from './pages/app/AppDashboardPage';
import { ProfilePage } from './pages/app/ProfilePage';
import { SecurityPage as AppSecurityPage } from './pages/app/SecurityPage';
import { KycOnboardingPage } from './pages/app/KycOnboardingPage';
import { WalletPage } from './pages/app/WalletPage';
import { SavingsVaultsPage } from './pages/app/SavingsVaultsPage';
import { PayoutsPage } from './pages/app/PayoutsPage';
import { LoansPortalPage } from './pages/app/LoansPortalPage';
import { UtilityBillsPage } from './pages/app/UtilityBillsPage';
import { InvestmentsPortalPage } from './pages/app/InvestmentsPortalPage';
import { WealthFoundationPage } from './pages/app/WealthFoundationPage';
import { StatementsPage } from './pages/app/StatementsPage';

export default function App() {
  const { pathname } = useRouter();

  const cleanPath = pathname === '/' ? '/' : pathname.replace(/\/$/, '');
  const isAdminRoute =
    cleanPath === '/admin' ||
    cleanPath === '/admin/setup' ||
    cleanPath === '/admin/leads' ||
    cleanPath === '/admin/kyc' ||
    cleanPath === '/admin/wealth' ||
    cleanPath === '/admin/ledger' ||
    cleanPath === '/admin/loans' ||
    cleanPath === '/admin/staff';
  const isAppRoute = cleanPath.startsWith('/app');

  if (cleanPath === '/staff-invite') {
    return <StaffInviteAcceptPage />;
  }

  // If on admin route, render admin view without public header/footer
  if (isAdminRoute) {
    if (cleanPath === '/admin/setup') {
      return <AdminSetupPage />;
    }
    const renderAdminRoute = () => {
      if (cleanPath === '/admin/kyc') {
        return <AdminKycPage />;
      }
      if (cleanPath === '/admin/wealth') {
        return <AdminKycPage initialTab="wealth" />;
      }
      if (cleanPath === '/admin/ledger') {
        return <AdminLedgerPage />;
      }
      if (cleanPath === '/admin/loans') {
        return <AdminLoansPage />;
      }
      if (cleanPath === '/admin/leads') {
        return <AdminLeadsPage />;
      }
      if (cleanPath === '/admin/staff') {
        return <AdminStaffPage />;
      }
      return <AdminOverviewPage />;
    };
    return (
      <>
        {renderAdminRoute()}
        <AppLockOverlay />
      </>
    );
  }

  // If on authenticated app route, render AppShell view without public header/footer
  if (isAppRoute) {
    const renderAppRoute = () => {
      switch (cleanPath) {
        case '/app':
          return <AppDashboardPage />;
        case '/app/wallet':
          return <WalletPage />;
        case '/app/savings':
          return <SavingsVaultsPage />;
        case '/app/loans':
          return <LoansPortalPage />;
        case '/app/bills':
          return <UtilityBillsPage />;
        case '/app/capital-markets':
        case '/app/investments':
          return <InvestmentsPortalPage />;
        case '/app/wealth':
          return <WealthFoundationPage />;
        case '/app/payouts':
          return <PayoutsPage />;
        case '/app/statements':
          return <StatementsPage />;
        case '/app/kyc':
          return <KycOnboardingPage />;
        case '/app/profile':
          return <ProfilePage />;
        case '/app/security':
          return <AppSecurityPage />;
        default:
          return <AppDashboardPage />;
      }
    };
    return (
      <>
        {renderAppRoute()}
        <AppLockOverlay />
        <OfflineIndicator />
      </>
    );
  }

  // Route Resolver for Public Pages
  const renderCurrentRoute = () => {
    switch (cleanPath) {
      case '/':
      case '/home':
        return <HomePage />;

      case '/login':
        return <LoginPage />;

      case '/register':
        return <RegisterPage />;

      case '/forgot-password':
        return <ForgotPasswordPage />;

      case '/reset-password':
        return <ResetPasswordPage />;

      case '/verify-email':
        return <VerifyEmailPage />;

      case '/unsubscribe':
        return <UnsubscribePage />;

      case '/about':
        return <AboutPage />;

      case '/security':
        return <SecurityPage />;

      case '/faq':
        return <FAQPage />;

      case '/contact':
        return <ContactPage />;

      case '/privacy':
        return <PrivacyPolicyPage />;

      case '/terms':
        return <TermsOfServicePage />;

      case '/services':
        return <ServicesHubPage />;

      case '/services/banking':
        return <BankingPage />;

      case '/services/savings':
        return <SavingsPage />;

      case '/services/loans':
        return <LoansPage />;

      case '/services/payments':
      case '/services/bills':
        return <PaymentsPage />;

      case '/services/investments':
        return <InvestmentsPage />;

      case '/services/crypto':
        return <CryptoPage />;

      default:
        return <NotFoundPage />;
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-[#060D1B] text-slate-900 dark:text-slate-100 font-sans selection:bg-[#FBBF24] selection:text-[#001B40] transition-colors duration-200">
      {/* Main Brand Navigation */}
      <Header />

      {/* Dynamic Viewport Content */}
      <main className="flex-1">
        {renderCurrentRoute()}
      </main>

      {/* Brand Footer & Disclaimers */}
      <Footer />

      <OfflineIndicator />
    </div>
  );
}
