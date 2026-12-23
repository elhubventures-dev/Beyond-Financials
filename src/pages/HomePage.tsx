/**
 * Beyond Financials - Public Homepage (/)
 *
 * Product-led landing experience structured around:
 * 1. Hero Proposition & Realistic Dual-Device App Preview
 * 2. Interactive Customer Application Screen Walkthrough
 * 3. Complete 9-Product Financial Ecosystem Showcase
 * 4. Mobile Applications (Apple App Store & Google Play — Coming Soon)
 * 5. Verified Security & Governance Architecture
 * 6. Product-Led Frequently Asked Questions
 */

import React from 'react';
import { SEOHead } from '../components/seo/SEOHead';
import { HeroSection } from '../components/landing/HeroSection';
import { AppScreensShowcase } from '../components/landing/AppScreensShowcase';
import { PillarsSection } from '../components/landing/PillarsSection';
import { MobileAppsSection } from '../components/landing/MobileAppsSection';
import { SecuritySection } from '../components/landing/SecuritySection';
import { FAQSection } from '../components/landing/FAQSection';

interface HomePageProps {
  onOpenWaitlist?: (param?: string) => void;
}

export const HomePage: React.FC<HomePageProps> = () => {
  return (
    <>
      <SEOHead
        title="Beyond Financials | Digital Financial Platform for Nigeria"
        description="Manage digital wallets, goal savings vaults, structured loans, bill payments, and wealth tools in one secure financial platform for Nigeria."
        canonicalPath="/"
      />
      <HeroSection />
      <AppScreensShowcase />
      <PillarsSection />
      <MobileAppsSection />
      <SecuritySection />
      <FAQSection />
    </>
  );
};
