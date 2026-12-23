/**
 * Beyond Financials - Primary Header Navigation
 *
 * Clean three-zone top navigation bar:
 * Brand Wordmark — Concise Single-Line Links (with Products dropdown) — Sign In / Primary CTA.
 */

import React, { useState, useRef, useEffect } from 'react';
import { BrandLogo } from '../ui/BrandLogo';
import { ThemeToggle } from '../ui/ThemeToggle';
import { Link, useRouter } from '../../router/Router';
import { useAuth } from '../../providers/AuthProvider';
import {
  Menu,
  X,
  ChevronDown,
  ArrowRight,
  Landmark,
  PiggyBank,
  HandCoins,
  ReceiptText,
  TrendingUp,
  Coins,
  LayoutDashboard,
} from 'lucide-react';

interface HeaderProps {
  onOpenWaitlist?: (interest?: string) => void;
}

const PRODUCT_LINKS = [
  {
    slug: 'banking',
    title: 'Digital Wallet & Payouts',
    desc: 'NGN wallet ledger, internal transfers & payout requests',
    status: 'Web Portal',
    icon: <Landmark className="w-4 h-4 text-[#0046AD] dark:text-blue-400" />,
  },
  {
    slug: 'savings',
    title: 'Savings Vaults',
    desc: 'Flexible and time-locked internal ledger goal vaults',
    status: 'Web Portal',
    icon: <PiggyBank className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />,
  },
  {
    slug: 'loans',
    title: 'Credit & Loans',
    desc: 'Structured loan quotes & manual underwriting review',
    status: 'Manual Review',
    icon: <HandCoins className="w-4 h-4 text-amber-600 dark:text-amber-400" />,
  },
  {
    slug: 'payments',
    title: 'Utility Bills & Payments',
    desc: 'Airtime, data, electricity & cable TV workspace',
    status: 'Web Portal',
    icon: <ReceiptText className="w-4 h-4 text-teal-600 dark:text-teal-400" />,
  },
  {
    slug: 'investments',
    title: 'Investments & Capital Markets',
    desc: 'Fixed-income tracking & upcoming brokerage access',
    status: 'Expanding',
    icon: <TrendingUp className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />,
  },
  {
    slug: 'crypto',
    title: 'Wealth & Digital Assets',
    desc: 'Suitability profiling, watchlist & planned multi-asset tools',
    status: 'Coming Soon',
    icon: <Coins className="w-4 h-4 text-amber-500 dark:text-amber-400" />,
  },
];

export const Header: React.FC<HeaderProps> = () => {
  const { pathname } = useRouter();
  const { user, isAuthenticated } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [servicesDropdownOpen, setServicesDropdownOpen] = useState(false);
  const [mobileServicesOpen, setMobileServicesOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setServicesDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setServicesDropdownOpen(false);
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, []);

  const isServicesActive = pathname.startsWith('/services');

  return (
    <header className="sticky top-0 z-40 bg-white/95 dark:bg-[#091326]/95 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 transition-colors duration-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-[72px] sm:h-20 gap-6 lg:gap-8">
          {/* Zone 1: Brand Wordmark */}
          <Link
            to="/"
            className="focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0046AD] rounded-lg shrink-0"
          >
            <BrandLogo size="md" />
          </Link>

          {/* Zone 2: Clean Single-Line Navigation Links */}
          <nav
            className="hidden md:flex items-center gap-6 lg:gap-8 text-[14.5px] font-semibold text-[#001B40] dark:text-slate-200"
            aria-label="Main Navigation"
          >
            <div className="relative" ref={dropdownRef}>
              <button
                type="button"
                onClick={() => setServicesDropdownOpen((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 py-2 hover:text-[#0046AD] dark:hover:text-blue-400 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  isServicesActive ? 'text-[#0046AD] dark:text-blue-400 font-bold' : ''
                }`}
                aria-expanded={servicesDropdownOpen}
                aria-haspopup="menu"
              >
                <span>Products</span>
                <ChevronDown
                  className={`w-4 h-4 transition-transform duration-150 ${
                    servicesDropdownOpen ? 'rotate-180 text-[#0046AD] dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'
                  }`}
                />
              </button>

              {servicesDropdownOpen && (
                <div
                  role="menu"
                  className="absolute top-full left-0 mt-2 w-[360px] bg-white dark:bg-[#0C172B] rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800 p-3 z-50"
                >
                  <div className="flex items-center justify-between px-3 py-2 border-b border-slate-100 dark:border-slate-800 mb-1.5">
                    <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Financial Platform
                    </span>
                    <Link
                      to="/services"
                      onClick={() => setServicesDropdownOpen(false)}
                      className="text-xs font-semibold text-[#0046AD] dark:text-blue-400 hover:underline whitespace-nowrap"
                    >
                      All Products
                    </Link>
                  </div>

                  <div className="space-y-0.5">
                    {PRODUCT_LINKS.map((svc) => (
                      <Link
                        key={svc.slug}
                        to={`/services/${svc.slug}`}
                        onClick={() => setServicesDropdownOpen(false)}
                        className={`flex items-start gap-3 p-2.5 rounded-xl transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/70 ${
                          pathname === `/services/${svc.slug}` ? 'bg-blue-50/70 dark:bg-blue-950/40' : ''
                        }`}
                      >
                        <div className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800/90 mt-0.5 shrink-0">
                          {svc.icon}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-[#001B40] dark:text-slate-100 leading-snug truncate">
                              {svc.title}
                            </span>
                            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                              {svc.status}
                            </span>
                          </div>
                          <p className="text-[11.5px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                            {svc.desc}
                          </p>
                        </div>
                      </Link>
                    ))}
                  </div>

                  <div className="pt-2 mt-2 border-t border-slate-100 dark:border-slate-800 px-1">
                    <Link
                      to="/services"
                      onClick={() => setServicesDropdownOpen(false)}
                      className="w-full py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-[#0046AD] dark:text-blue-400 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <span>Explore Product Directory</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>
              )}
            </div>

            <Link
              to="/about"
              className={`hover:text-[#0046AD] dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0 ${
                pathname === '/about' ? 'text-[#0046AD] dark:text-blue-400 font-bold' : ''
              }`}
            >
              About
            </Link>

            <Link
              to="/security"
              className={`hover:text-[#0046AD] dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0 ${
                pathname === '/security' ? 'text-[#0046AD] dark:text-blue-400 font-bold' : ''
              }`}
            >
              Security
            </Link>

            <Link
              to="/faq"
              className={`hover:text-[#0046AD] dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0 ${
                pathname === '/faq' ? 'text-[#0046AD] dark:text-blue-400 font-bold' : ''
              }`}
            >
              FAQ
            </Link>

            <Link
              to="/contact"
              className={`hover:text-[#0046AD] dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0 ${
                pathname === '/contact' ? 'text-[#0046AD] dark:text-blue-400 font-bold' : ''
              }`}
            >
              Contact
            </Link>
          </nav>

          {/* Zone 3: Primary Action & Account Access */}
          <div className="hidden md:flex items-center gap-3 shrink-0">
            <ThemeToggle variant="surface" />

            {isAuthenticated && user ? (
              <Link
                to="/app"
                className="px-5 py-2.5 rounded-xl bg-[#001B40] dark:bg-[#0046AD] text-white hover:bg-[#002B66] dark:hover:bg-blue-600 text-[13.5px] font-semibold transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                <LayoutDashboard className="w-4 h-4 text-[#FBBF24]" />
                <span>Open Portal</span>
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="px-4 py-2 text-[13.5px] font-semibold text-[#001B40] dark:text-slate-200 hover:text-[#0046AD] dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0"
                >
                  Sign In
                </Link>
                <Link
                  to="/register"
                  className="px-5 py-2.5 rounded-xl bg-[#0046AD] hover:bg-[#00388A] text-white font-semibold text-[13.5px] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <span>Get Started</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </>
            )}
          </div>

          {/* Mobile Controls */}
          <div className="flex items-center gap-2 md:hidden shrink-0">
            <ThemeToggle variant="surface" className="w-9 h-9 rounded-xl" />
            {isAuthenticated ? (
              <Link
                to="/app"
                className="bg-[#001B40] dark:bg-[#0046AD] text-white px-3.5 py-2 rounded-xl font-semibold text-xs whitespace-nowrap"
              >
                Open Portal
              </Link>
            ) : (
              <Link
                to="/register"
                className="bg-[#0046AD] hover:bg-[#00388A] text-white px-3.5 py-2 rounded-xl font-semibold text-xs whitespace-nowrap transition-colors"
              >
                Get Started
              </Link>
            )}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="p-2 min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-[#001B40] dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0046AD] cursor-pointer"
              aria-label="Toggle Navigation Menu"
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#091326] px-4 pt-3 pb-6 space-y-2 shadow-xl max-h-[85vh] overflow-y-auto">
          <div className="space-y-1">
            <div className="flex items-center justify-between px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900">
              <Link
                to="/services"
                onClick={() => setMobileMenuOpen(false)}
                className="text-sm font-bold text-[#001B40] dark:text-slate-100"
              >
                All Products
              </Link>
              <button
                type="button"
                onClick={() => setMobileServicesOpen((prev) => !prev)}
                className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-[#0046AD] cursor-pointer"
                aria-label="Expand Products"
                aria-expanded={mobileServicesOpen}
              >
                <ChevronDown
                  className={`w-4 h-4 transition-transform ${mobileServicesOpen ? 'rotate-180' : ''}`}
                />
              </button>
            </div>

            {mobileServicesOpen && (
              <div className="pl-3 pr-1 py-1.5 space-y-1">
                {PRODUCT_LINKS.map((svc) => (
                  <Link
                    key={svc.slug}
                    to={`/services/${svc.slug}`}
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70 hover:text-[#0046AD] dark:hover:text-blue-400"
                  >
                    <span>{svc.title}</span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">{svc.status}</span>
                  </Link>
                ))}
              </div>
            )}
          </div>

          <Link
            to="/about"
            onClick={() => setMobileMenuOpen(false)}
            className="block px-3 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70 rounded-xl"
          >
            About
          </Link>

          <Link
            to="/security"
            onClick={() => setMobileMenuOpen(false)}
            className="block px-3 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70 rounded-xl"
          >
            Security
          </Link>

          <Link
            to="/faq"
            onClick={() => setMobileMenuOpen(false)}
            className="block px-3 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70 rounded-xl"
          >
            FAQ
          </Link>

          <Link
            to="/contact"
            onClick={() => setMobileMenuOpen(false)}
            className="block px-3 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70 rounded-xl"
          >
            Contact
          </Link>

          <div className="pt-3 mt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="space-y-1.5">
              <span className="block text-xs font-semibold text-slate-500 dark:text-slate-400 px-1">
                Appearance
              </span>
              <ThemeToggle variant="segmented" className="w-full" />
            </div>

            {isAuthenticated ? (
              <Link
                to="/app"
                onClick={() => setMobileMenuOpen(false)}
                className="w-full bg-[#0046AD] text-white py-3 rounded-xl font-semibold text-sm hover:bg-[#00388A] transition-colors flex items-center justify-center gap-2"
              >
                <span>Open Customer Portal</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                <Link
                  to="/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="py-3 rounded-xl border border-slate-200 dark:border-slate-700 text-[#001B40] dark:text-slate-100 font-semibold text-sm text-center hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  Sign In
                </Link>
                <Link
                  to="/register"
                  onClick={() => setMobileMenuOpen(false)}
                  className="py-3 rounded-xl bg-[#0046AD] text-white font-semibold text-sm text-center hover:bg-[#00388A] transition-colors"
                >
                  Create Account
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
};
