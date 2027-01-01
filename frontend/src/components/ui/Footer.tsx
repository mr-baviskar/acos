import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowUp,
  ChevronDown,
  Cpu,
  ExternalLink,
  Github,
  Globe,
  Shield,
  Terminal,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { Logo } from '../Logo';
import type { LandingView } from './Navbar';
import { SUPPORTED_LANGS, type LangCode } from '../../i18n';

export interface FooterProps {
  onNavigate?: (view: LandingView) => void;
  onGoToLogin?: () => void;
  onGoToRegister?: () => void;
}

interface FooterLink {
  label: string;
  view: LandingView;
}

interface FooterSection {
  id: string;
  title: string;
  icon: LucideIcon;
  links: FooterLink[];
}

const footerSections: FooterSection[] = [
  {
    id: 'platform',
    title: 'Platform',
    icon: Cpu,
    links: [
      { label: 'Overview', view: 'features' },
      { label: 'Service catalog', view: 'services' },
      { label: 'Pricing', view: 'pricing' },
      { label: 'Documentation', view: 'documentation' },
    ],
  },
  {
    id: 'developers',
    title: 'Developers',
    icon: Terminal,
    links: [
      { label: 'CLI Guide', view: 'cli' },
      { label: 'Developer hub', view: 'developers' },
      { label: 'User manual', view: 'user-manual' },
      { label: 'Community', view: 'community' },
    ],
  },
  {
    id: 'company',
    title: 'Company',
    icon: Users,
    links: [
      { label: 'About', view: 'about' },
      { label: 'Contact', view: 'contact' },
      { label: 'Getting started', view: 'getting-started' },
      { label: 'Sitemap', view: 'sitemap' },
    ],
  },
  {
    id: 'legal',
    title: 'Legal',
    icon: Shield,
    links: [
      { label: 'Privacy policy', view: 'privacy' },
      { label: 'Terms of use', view: 'terms' },
      { label: 'Disclaimer', view: 'disclaimer' },
      { label: 'FAQ', view: 'faq' },
    ],
  },
];

export const Footer: React.FC<FooterProps> = ({
  onNavigate,
  onGoToLogin,
  onGoToRegister,
}) => {
  const { i18n } = useTranslation();
  const [langOpen, setLangOpen] = useState(false);
  const currentCode = (i18n.resolvedLanguage || 'en') as LangCode;
  const currentLang = SUPPORTED_LANGS.find((lang) => lang.code === currentCode) || SUPPORTED_LANGS[0];
  const year = new Date().getFullYear();
  const primaryAction = onGoToRegister ?? onGoToLogin;
  const primaryActionLabel = onGoToRegister ? 'Create account' : 'Sign in';

  const handleLanguageChange = (code: LangCode) => {
    i18n.changeLanguage(code);
    setLangOpen(false);
  };

  const scrollToTop = () => {
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: prefersReducedMotion ? 'instant' : 'smooth' });
  };

  return (
    <footer className="relative overflow-hidden border-t border-slate-200 bg-white text-slate-900 dark:border-brandObsidian-800 dark:bg-[#070B14] dark:text-slate-100">
      <div aria-hidden="true" className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brandGold-500/50 to-transparent" />
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid gap-10 py-12 md:grid-cols-[minmax(15rem,1fr)_2fr] md:py-16">
          <div className="space-y-5">
            <Logo size="md" subtitle="Cloud control plane" />
            <p className="max-w-sm text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              Explore Aravanta Cloud OS, its service areas, and developer documentation.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                className="inline-flex min-h-11 items-center justify-center rounded-xl bg-brandGold-500 px-4 text-sm font-bold text-brandObsidian-950 transition-colors hover:bg-brandGold-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brandGold-500 disabled:cursor-not-allowed disabled:opacity-50"
                disabled={!primaryAction}
                onClick={primaryAction}
                type="button"
              >
                {primaryActionLabel}
              </button>
              <button
                className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700 transition-colors hover:border-brandGold-500 hover:text-brandGold-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brandGold-500 dark:border-brandObsidian-700 dark:text-slate-200 dark:hover:text-brandGold-300"
                onClick={() => onNavigate?.('cli')}
                type="button"
              >
                CLI Guide
              </button>
            </div>
            <a
              className="inline-flex min-h-11 items-center gap-2 rounded-lg text-sm font-medium text-slate-600 hover:text-brandGold-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brandGold-500 dark:text-slate-300 dark:hover:text-brandGold-300"
              href="https://github.com/mr-baviskar/acos"
              rel="noreferrer noopener"
              target="_blank"
            >
              <Github aria-hidden="true" className="size-4" />
              Repository
              <ExternalLink aria-hidden="true" className="size-3.5" />
            </a>
          </div>

          <nav aria-label="Footer navigation" className="grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-4">
            {footerSections.map((section) => {
              const Icon = section.icon;
              return (
                <div key={section.id}>
                  <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-white">
                    <Icon aria-hidden="true" className="size-4 text-brandGold-600 dark:text-brandGold-400" />
                    {section.title}
                  </h2>
                  <ul className="mt-4 space-y-1">
                    {section.links.map((link) => (
                      <li key={link.view}>
                        <button
                          className="inline-flex min-h-11 items-center text-left text-sm text-slate-600 transition-colors hover:text-brandGold-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brandGold-500 dark:text-slate-400 dark:hover:text-brandGold-300"
                          onClick={() => {
                            onNavigate?.(link.view);
                            window.scrollTo({ top: 0, behavior: 'instant' });
                          }}
                          type="button"
                        >
                          {link.label}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </nav>
        </div>

        <div className="flex flex-col gap-4 border-t border-slate-200 py-5 text-xs text-slate-500 dark:border-brandObsidian-800 dark:text-slate-400 sm:flex-row sm:items-center sm:justify-between">
          <span className="font-medium">&copy; {year} Aravanta Cloud OS</span>
          <div className="flex items-center gap-3">
            <div className="relative">
              <button
                aria-expanded={langOpen}
                aria-haspopup="listbox"
                aria-label="Select display language"
                className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-200 px-3 text-slate-700 transition-colors hover:border-brandGold-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brandGold-500 dark:border-brandObsidian-700 dark:text-slate-200"
                onClick={() => setLangOpen((open) => !open)}
                type="button"
              >
                <Globe aria-hidden="true" className="size-4 text-brandGold-600 dark:text-brandGold-400" />
                {currentLang.label}
                <ChevronDown aria-hidden="true" className={`size-3.5 transition-transform motion-reduce:transition-none ${langOpen ? 'rotate-180' : ''}`} />
              </button>
              {langOpen && (
                <div
                  aria-label="Select display language"
                  className="absolute bottom-full right-0 z-20 mb-2 max-h-64 w-40 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-xl dark:border-brandObsidian-700 dark:bg-brandObsidian-900"
                  role="listbox"
                >
                  {SUPPORTED_LANGS.map((lang) => (
                    <button
                      aria-selected={currentCode === lang.code}
                      className="min-h-10 w-full rounded-lg px-3 text-left text-sm text-slate-700 hover:bg-brandGold-50 dark:text-slate-200 dark:hover:bg-brandObsidian-800"
                      key={lang.code}
                      onClick={() => handleLanguageChange(lang.code)}
                      role="option"
                      type="button"
                    >
                      {lang.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <button
              aria-label="Scroll back to top"
              className="inline-flex size-11 items-center justify-center rounded-lg border border-slate-200 text-slate-700 transition-colors hover:border-brandGold-500 hover:text-brandGold-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brandGold-500 dark:border-brandObsidian-700 dark:text-slate-200 dark:hover:text-brandGold-300"
              onClick={scrollToTop}
              title="Back to top"
              type="button"
            >
              <ArrowUp aria-hidden="true" className="size-4" />
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
};
