import {
  useEffect,
  useRef,
  useState,
  type FC,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import {
  AnimatePresence,
  motion,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
  type MotionValue,
} from 'motion/react';
import {
  ArrowRight,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Database,
  HardDrive,
  Layers,
  LayoutDashboard,
  Network,
  Server,
  Terminal,
  type LucideIcon,
} from 'lucide-react';

import { Footer } from '../components/ui/Footer';
import { Navbar, type LandingView } from '../components/ui/Navbar';
import { Button } from '../components/ui/Button';
import HeroMinimal from '../components/smoothui/header-6';
import MagneticButton from '../components/smoothui/magnetic-button';
import { getCliInstallCommand } from '../utils/cliInstall';

interface LandingPageProps {
  onGoToLogin: () => void;
  onGoToRegister: () => void;
  onOpenCommandPalette?: () => void;
  onNavigate?: (view: LandingView) => void;
  onGoToConsole?: () => void;
}

const previewViews = [
  {
    id: 'workspace',
    label: 'Workspace',
    icon: LayoutDashboard,
    title: 'Your workspace',
    description: 'Account-specific resource details belong in the signed-in console.',
    action: 'Sign in to view your workspace',
  },
  {
    id: 'services',
    label: 'Services',
    icon: Layers,
    title: 'Service areas',
    description: 'Browse the service catalog without implying a resource is provisioned.',
    action: 'Explore service areas',
  },
  {
    id: 'cli',
    label: 'CLI',
    icon: Terminal,
    title: 'Developer tools',
    description: 'Use the CLI Guide for platform-specific instructions.',
    action: 'Open the CLI Guide',
  },
] as const;

const featureCards = [
  {
    id: 'navigation',
    icon: Layers,
    title: 'Find the right area',
    description: 'Explore the existing product routes and service catalog.',
    detail: 'These links are navigation, not a live resource inventory.',
    route: 'features' as LandingView,
  },
  {
    id: 'availability',
    icon: Network,
    title: 'Provider-aware setup',
    description: 'Resource availability depends on provider configuration.',
    detail: 'Use the signed-in console to review account-specific setup and resource state.',
    route: 'services' as LandingView,
  },
  {
    id: 'developers',
    icon: Terminal,
    title: 'Developer entry points',
    description: 'Open the CLI and documentation routes from one place.',
    detail: 'The install command above is selected for this platform when supported.',
    route: 'developers' as LandingView,
  },
] as const;

const serviceAreas = [
  { label: 'Compute', icon: Server },
  { label: 'Containers', icon: Layers },
  { label: 'Storage', icon: HardDrive },
  { label: 'Databases', icon: Database },
  { label: 'Networking', icon: Network },
  { label: 'Developer tools', icon: Terminal },
] as const;

const faqs = [
  {
    id: 'live-data',
    question: 'Does this page show live resource status?',
    answer:
      'No. The landing page does not represent provider state or account-specific telemetry. Check the signed-in console for your current setup.',
  },
  {
    id: 'cli',
    question: 'Where can I find the CLI instructions?',
    answer:
      'Use the CLI Guide link in the navigation. The install command in the hero is selected for the current platform when supported.',
  },
  {
    id: 'pricing',
    question: 'Where can I review pricing?',
    answer:
      'Open the Pricing page from the navigation. This landing page does not publish unverified rates or savings.',
  },
] as const;

const stackLayers: { label: string; icon: LucideIcon }[] = [
  { label: 'Compute', icon: Server },
  { label: 'Kubernetes', icon: Layers },
  { label: 'Storage', icon: HardDrive },
  { label: 'Database', icon: Database },
  { label: 'Network', icon: Network },
];

const sectionNavItems = [
  { id: 'stack', label: 'Stack' },
  { id: 'how-it-works', label: 'How it works' },
  { id: 'platform', label: 'Platform' },
  { id: 'services', label: 'Services' },
  { id: 'developers', label: 'Developers' },
  { id: 'pricing', label: 'Pricing' },
  { id: 'faq', label: 'FAQ' },
  { id: 'get-started', label: 'Get started' },
] as const;

const terminalDemoTabs = [
  {
    id: 'auth',
    label: 'Sign in',
    command: 'aravanta auth login --email <email>',
    note: 'Interactive login; enter the password when prompted.',
  },
  {
    id: 'status',
    label: 'API status',
    command: 'aravanta status',
    note: 'Checks the control-plane API health endpoint.',
  },
  {
    id: 'compute',
    label: 'Compute list',
    command: 'aravanta compute list',
    note: 'Lists compute records returned by the API.',
  },
] as const;

function StackLayer({
  index,
  separation,
  rotation,
}: {
  index: number;
  separation: MotionValue<number>;
  rotation: MotionValue<number>;
}) {
  const layer = stackLayers[index];
  const Icon = layer.icon;
  const baseOffset = (index - 2) * 5;
  const openOffset = (index - 2) * 42;
  const y = useTransform(separation, [0, 1], [baseOffset, openOffset]);
  const z = useTransform(separation, [0, 1], [index * 2, (index - 2) * 12]);
  const rotateY = useTransform(rotation, (value) => value + (index - 2) * 1.5);

  return (
    <motion.div
      className="absolute inset-x-0 mx-auto flex h-14 max-w-[19rem] items-center gap-3 rounded-xl border border-brandGold-400/30 bg-[#111827] px-4 text-white shadow-xl shadow-black/25 sm:h-16"
      style={{ y, z, rotateY, transformStyle: 'preserve-3d' }}
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-brandGold-400/25 bg-brandGold-500/10 text-brandGold-300">
        <Icon aria-hidden="true" className="size-4" />
      </span>
      <span className="text-sm font-semibold tracking-wide">{layer.label}</span>
      <span aria-hidden="true" className="ml-auto size-1.5 rounded-full bg-brandGold-300/70" />
    </motion.div>
  );
}

function StackScene() {
  const sectionRef = useRef<HTMLElement>(null);
  const reduceMotion = useReducedMotion();
  const [simplified, setSimplified] = useState(() => {
    if (typeof window === 'undefined') return true;
    const lowPower = typeof navigator !== 'undefined' && (navigator.hardwareConcurrency ?? 8) <= 4;
    return lowPower || window.matchMedia('(max-width: 767px), (pointer: coarse)').matches;
  });
  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ['start start', 'end end'],
  });
  const separation = useTransform(scrollYProgress, [0, 0.35, 0.65, 1], [0, 1, 1, 0]);
  const rotation = useTransform(scrollYProgress, [0, 0.5, 1], [8, -12, 8]);

  useEffect(() => {
    const query = window.matchMedia('(max-width: 767px), (pointer: coarse)');
    const updateSimplified = () => {
      const lowPower = (navigator.hardwareConcurrency ?? 8) <= 4;
      setSimplified(lowPower || query.matches);
    };
    updateSimplified();
    query.addEventListener('change', updateSimplified);
    return () => query.removeEventListener('change', updateSimplified);
  }, []);

  const useStaticScene = Boolean(reduceMotion) || simplified;

  return (
    <section
      aria-labelledby="stack-heading"
      className={`scroll-mt-24 relative border-t border-slate-200/80 bg-[#0B0F17] text-white dark:border-white/10 ${useStaticScene ? 'py-16 sm:py-20' : 'min-h-[180svh]'}`}
      id="stack"
      ref={sectionRef}
    >
      <div className={useStaticScene ? '' : 'sticky top-16 flex min-h-[calc(100svh-4rem)] items-center py-10'}>
        <div className="mx-auto grid w-full max-w-7xl items-center gap-8 px-4 sm:px-6 lg:grid-cols-[0.85fr_1.15fr] lg:gap-12 lg:px-8">
          <div className="max-w-xl">
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-brandGold-300">
              Conceptual architecture
            </p>
            <h2 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl" id="stack-heading">
              One view of the cloud stack.
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-slate-300 sm:text-base">
              Explore the layers without implying that a provider or resource is currently connected.
            </p>
            <p className="mt-5 text-xs text-slate-400">
              Illustrative layers only. This is not live account or provider state.
            </p>
          </div>

          {useStaticScene ? (
            <div aria-label="Illustrative cloud stack layers" className="space-y-2" role="img">
              {stackLayers.map((layer) => {
                const Icon = layer.icon;
                return (
                  <div
                    className="flex min-h-12 items-center gap-3 rounded-xl border border-brandGold-400/25 bg-[#111827] px-4 text-white"
                    key={layer.label}
                  >
                    <Icon aria-hidden="true" className="size-4 text-brandGold-300" />
                    <span className="text-sm font-semibold">{layer.label}</span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div
              aria-label="Scroll-driven illustrative cloud stack: compute, Kubernetes, storage, database, and network"
              className="relative mx-auto flex h-[23rem] w-full max-w-[31rem] items-center justify-center [perspective:1000px]"
              role="img"
            >
              <div aria-hidden="true" className="absolute inset-x-6 top-1/2 h-40 -translate-y-1/2 rounded-full bg-brandGold-500/10 blur-3xl" />
              <motion.div className="relative h-14 w-full sm:h-16" style={{ transformStyle: 'preserve-3d' }}>
                {stackLayers.map((layer, index) => (
                  <StackLayer index={index} key={layer.label} rotation={rotation} separation={separation} />
                ))}
              </motion.div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function SectionNavigation({ reduceMotion }: { reduceMotion: boolean }) {
  const [activeSection, setActiveSection] = useState<string>('stack');

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (visible) setActiveSection(visible.target.id);
      },
      { rootMargin: '-80px 0px -62% 0px', threshold: [0, 0.1] },
    );
    sectionNavItems.forEach(({ id }) => {
      const section = document.getElementById(id);
      if (section) observer.observe(section);
    });
    return () => observer.disconnect();
  }, []);

  return (
    <nav
      aria-label="Landing page sections"
      className="sticky top-16 z-40 border-y border-slate-200/80 bg-white/90 backdrop-blur-xl dark:border-white/10 dark:bg-brandObsidian-950/90"
    >
      <div className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-3 py-2 [scrollbar-width:none] sm:justify-center sm:px-6">
        {sectionNavItems.map((section) => (
          <button
            aria-current={activeSection === section.id ? 'location' : undefined}
            className={`min-h-11 shrink-0 rounded-full px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brandGold-500 ${
              activeSection === section.id
                ? 'bg-brandGold-500 text-brandObsidian-950'
                : 'text-slate-600 hover:bg-brandGold-500/10 hover:text-brandGold-800 dark:text-slate-300 dark:hover:text-brandGold-300'
            }`}
            key={section.id}
            onClick={() => {
              document.getElementById(section.id)?.scrollIntoView({
                behavior: reduceMotion ? 'instant' : 'smooth',
                block: 'start',
              });
            }}
            type="button"
          >
            {section.label}
          </button>
        ))}
      </div>
    </nav>
  );
}

function HowItWorksTimeline() {
  const timelineRef = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: timelineRef,
    offset: ['start 75%', 'end 35%'],
  });
  const lineScale = useTransform(scrollYProgress, [0, 1], [0, 1]);

  const steps = [
    {
      title: 'Sign in',
      description: 'Authenticate with the CLI using the supported interactive login flow.',
      command: 'aravanta auth login --email <email>',
    },
    {
      title: 'Check API connectivity',
      description: 'Ask the CLI to check the control-plane API health endpoint.',
      command: 'aravanta status',
    },
    {
      title: 'Inspect compute records',
      description: 'Query compute records returned by the API; this does not prove provider state.',
      command: 'aravanta compute list',
    },
  ];

  return (
    <section
      aria-labelledby="how-it-works-heading"
      className="scroll-mt-24 border-t border-slate-200/80 py-16 dark:border-white/10 sm:py-20"
      id="how-it-works"
    >
      <div className="mx-auto grid max-w-7xl gap-10 px-4 sm:px-6 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16 lg:px-8">
        <Reveal className="max-w-xl">
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-brandGold-700 dark:text-brandGold-300">
            A practical starting point
          </p>
          <h2 className="mt-3 text-3xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-4xl" id="how-it-works-heading">
            How it works
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300 sm:text-base">
            These are real CLI actions from this repository. They do not imply that a cloud provider is configured or a resource is provisioned.
          </p>
        </Reveal>

        <div className="relative" ref={timelineRef}>
          <div aria-hidden="true" className="absolute bottom-8 left-[1.125rem] top-8 w-px bg-slate-200 dark:bg-white/10" />
          <motion.div
            aria-hidden="true"
            className="absolute left-[1.125rem] top-8 h-[calc(100%-4rem)] w-px origin-top bg-brandGold-500"
            style={{ scaleY: reduceMotion ? 1 : lineScale }}
          />
          <ol className="space-y-5">
            {steps.map((step, index) => (
              <li className="relative flex gap-4" key={step.title}>
                <span className="relative z-10 mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full border border-brandGold-500/30 bg-white font-mono text-xs font-bold text-brandGold-700 dark:bg-brandObsidian-950 dark:text-brandGold-300">
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1 rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-brandObsidian-900 sm:p-5">
                  <h3 className="text-sm font-semibold text-slate-950 dark:text-white">{step.title}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{step.description}</p>
                  <code className="mt-3 block overflow-x-auto rounded-lg bg-slate-100 px-3 py-2 font-mono text-[11px] text-slate-800 dark:bg-black/30 dark:text-slate-200">
                    {step.command}
                  </code>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

function TerminalDemo() {
  const [activeTab, setActiveTab] = useState<(typeof terminalDemoTabs)[number]['id']>('status');
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'error'>('idle');
  const active = terminalDemoTabs.find((tab) => tab.id === activeTab) ?? terminalDemoTabs[0];

  const handleTabKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const currentIndex = terminalDemoTabs.findIndex((tab) => tab.id === activeTab);
    let nextIndex = currentIndex;
    if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % terminalDemoTabs.length;
    else if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + terminalDemoTabs.length) % terminalDemoTabs.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = terminalDemoTabs.length - 1;
    else return;
    event.preventDefault();
    const nextTab = terminalDemoTabs[nextIndex];
    setActiveTab(nextTab.id);
    setCopyState('idle');
    document.getElementById(`cli-demo-tab-${nextTab.id}`)?.focus();
  };

  const copyCommand = async () => {
    if (!navigator.clipboard?.writeText) {
      setCopyState('error');
      return;
    }
    try {
      await navigator.clipboard.writeText(active.command);
      setCopyState('copied');
      window.setTimeout(() => setCopyState('idle'), 1800);
    } catch {
      setCopyState('error');
    }
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-brandGold-500/25 bg-[#090D15] shadow-2xl shadow-black/20">
      <div className="flex flex-col gap-3 border-b border-white/10 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div>
          <p className="text-sm font-semibold text-white">CLI command demo</p>
          <p className="mt-1 text-xs text-slate-400">Commands are shown only; this demo does not execute them or display live output.</p>
        </div>
        <span className="inline-flex min-h-7 w-fit items-center rounded-full border border-brandGold-400/30 bg-brandGold-500/10 px-2.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-brandGold-300">
          Demo · not connected
        </span>
      </div>
      <div
        aria-label="CLI command examples"
        className="flex gap-1 overflow-x-auto border-b border-white/10 px-3 pt-2"
        onKeyDown={handleTabKeyDown}
        role="tablist"
      >
        {terminalDemoTabs.map((tab) => (
          <button
            aria-controls="cli-demo-panel"
            aria-selected={activeTab === tab.id}
            tabIndex={activeTab === tab.id ? 0 : -1}
            className={`min-h-11 shrink-0 rounded-t-lg px-3 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brandGold-400 ${
              activeTab === tab.id ? 'bg-white/10 text-white' : 'text-slate-400 hover:text-white'
            }`}
            id={`cli-demo-tab-${tab.id}`}
            key={tab.id}
            onClick={() => {
              setActiveTab(tab.id);
              setCopyState('idle');
            }}
            role="tab"
            type="button"
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div
        aria-labelledby={`cli-demo-tab-${active.id}`}
        className="p-4 sm:p-5"
        id="cli-demo-panel"
        role="tabpanel"
      >
        <p className="mb-3 text-xs text-slate-400">{active.note}</p>
        <div className="flex min-w-0 items-center gap-3 rounded-xl border border-white/10 bg-black/30 p-2">
          <span aria-hidden="true" className="pl-2 font-mono text-xs text-brandGold-300">$</span>
          <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap py-2 font-mono text-xs text-slate-100">
            {active.command}
          </code>
          <button
            aria-live="polite"
            className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg border border-white/10 px-3 text-xs font-semibold text-slate-200 transition-colors hover:border-brandGold-400/50 hover:text-brandGold-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brandGold-400"
            onClick={copyCommand}
            type="button"
          >
            {copyState === 'copied' ? <Check aria-hidden="true" className="size-4" /> : <Copy aria-hidden="true" className="size-4" />}
            {copyState === 'copied' ? 'Copied' : copyState === 'error' ? 'Copy unavailable' : 'Copy'}
          </button>
        </div>
      </div>
    </div>
  );
}

function BackToTopButton({
  progress,
  reduceMotion,
}: {
  progress: MotionValue<number>;
  reduceMotion: boolean;
}) {
  const strokeOffset = useTransform(progress, [0, 1], [100, 0]);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const updateVisibility = () => {
      const shouldShow = window.scrollY > 400;
      setVisible((current) => (current === shouldShow ? current : shouldShow));
    };
    updateVisibility();
    window.addEventListener('scroll', updateVisibility, { passive: true });
    return () => window.removeEventListener('scroll', updateVisibility);
  }, []);

  if (!visible) return null;

  return (
    <button
      aria-label="Back to top"
      className="fixed bottom-6 left-5 z-40 inline-flex size-12 items-center justify-center rounded-full border border-slate-300 bg-white/95 text-slate-800 shadow-lg backdrop-blur transition-colors hover:border-brandGold-500 hover:text-brandGold-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brandGold-500 dark:border-white/15 dark:bg-brandObsidian-900/95 dark:text-white dark:hover:text-brandGold-300"
      onClick={() => window.scrollTo({ top: 0, behavior: reduceMotion ? 'instant' : 'smooth' })}
      type="button"
    >
      <svg aria-hidden="true" className="absolute inset-0 size-full -rotate-90" viewBox="0 0 48 48">
        <circle className="stroke-slate-300 dark:stroke-white/15" cx="24" cy="24" fill="none" pathLength="100" r="21" strokeWidth="2" />
        <motion.circle
          className="stroke-brandGold-500"
          cx="24"
          cy="24"
          fill="none"
          pathLength="100"
          r="21"
          strokeDasharray="100"
          strokeWidth="2"
          style={{ strokeDashoffset: strokeOffset }}
        />
      </svg>
      <ArrowUp aria-hidden="true" className="relative size-4" />
    </button>
  );
}

function ProductVisual({
  onGoToLogin,
  onNavigate,
}: {
  onGoToLogin: () => void;
  onNavigate: (view: LandingView) => void;
}) {
  const reduceMotion = useReducedMotion();
  const [activeView, setActiveView] = useState<(typeof previewViews)[number]['id']>('workspace');
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const dragActive = useRef(false);
  const active = previewViews.find((view) => view.id === activeView) ?? previewViews[0];
  const ActiveIcon = active.icon;
  const openActiveView = () => {
    if (activeView === 'workspace') {
      onGoToLogin();
      return;
    }
    onNavigate(activeView === 'services' ? 'services' : 'cli');
  };

  const updateTilt = (event: PointerEvent<HTMLDivElement>) => {
    if (reduceMotion || (event.pointerType !== 'mouse' && !dragActive.current)) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - bounds.left) / bounds.width - 0.5;
    const y = (event.clientY - bounds.top) / bounds.height - 0.5;
    setTilt({ x: -y * 5, y: x * 6 });
  };

  const startDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    dragActive.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const stopDrag = (event: PointerEvent<HTMLDivElement>) => {
    dragActive.current = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setTilt({ x: 0, y: 0 });
  };

  return (
    <div className="relative mx-auto w-full max-w-[38rem]">
      <div
        aria-describedby="product-visual-description"
        aria-label="Interactive product preview illustration"
        className="relative cursor-grab touch-pan-y rounded-[1.75rem] border border-brandGold-500/30 bg-[#0B0F17] p-3 shadow-[0_30px_90px_-40px_rgba(11,15,23,0.8)] transition-transform duration-200 active:cursor-grabbing motion-reduce:transition-none sm:p-4"
        onPointerCancel={stopDrag}
        onPointerDown={startDrag}
        onPointerLeave={() => {
          if (!dragActive.current) setTilt({ x: 0, y: 0 });
        }}
        onPointerMove={updateTilt}
        onPointerUp={stopDrag}
        style={{
          transform: `perspective(1100px) rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)`,
        }}
        role="region"
      >
        <p className="sr-only" id="product-visual-description">
          Illustrative interface only. It does not display live provider or account data.
        </p>
        <div className="overflow-hidden rounded-[1.25rem] border border-white/10 bg-[#111827]">
          <div className="flex min-w-0 items-center gap-2 border-b border-white/10 px-3 py-3 sm:px-4">
            <span aria-hidden="true" className="size-2 rounded-full bg-brandGold-400/80" />
            <span aria-hidden="true" className="size-2 rounded-full bg-white/25" />
            <span aria-hidden="true" className="size-2 rounded-full bg-white/25" />
            <span className="ml-1 min-w-0 flex-1 truncate font-mono text-[10px] tracking-wide text-slate-400 sm:ml-2 sm:text-xs">
              ARAVANTA / CONTROL PLANE
            </span>
            <span className="shrink-0 rounded-full border border-brandGold-400/25 bg-brandGold-400/10 px-2 py-1 font-mono text-[9px] font-medium text-brandGold-200 sm:text-[10px]">
              Illustration · not live
            </span>
          </div>

          <div aria-label="Preview views" className="flex gap-1 border-b border-white/10 p-2" role="group">
            {previewViews.map((view) => (
              <button
                aria-pressed={activeView === view.id}
                className={`inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg px-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brandGold-400 ${
                  activeView === view.id
                    ? 'bg-brandGold-500 text-brandObsidian-950'
                    : 'text-slate-400 hover:bg-white/5 hover:text-white'
                }`}
                key={view.id}
                onClick={() => setActiveView(view.id)}
                type="button"
              >
                <view.icon aria-hidden="true" className="size-4" />
                <span>{view.label}</span>
              </button>
            ))}
          </div>

          <div className="grid min-h-64 grid-cols-[3.5rem_1fr] sm:grid-cols-[4.5rem_1fr]">
            <div aria-hidden="true" className="flex flex-col items-center gap-4 border-r border-white/10 py-5 text-slate-600">
              <LayoutDashboard className="size-4 text-brandGold-400" />
              <Server className="size-4" />
              <HardDrive className="size-4" />
              <Network className="size-4" />
            </div>
            <div className="relative flex min-w-0 flex-col justify-between overflow-hidden p-4 sm:p-6">
              <div aria-hidden="true" className="absolute -right-12 -top-20 size-56 rounded-full bg-brandGold-500/10 blur-3xl" />
              <div className="relative">
                <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-brandGold-400">
                  Control plane
                </p>
                <div className="mt-4 flex items-start gap-3">
                  <div className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-brandGold-500/30 bg-brandGold-500/10 text-brandGold-300">
                    <ActiveIcon aria-hidden="true" className="size-5" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-lg font-semibold tracking-tight text-white sm:text-xl">
                      {active.title}
                    </h2>
                    <p className="mt-2 max-w-sm text-xs leading-relaxed text-slate-400 sm:text-sm">
                      {active.description}
                    </p>
                  </div>
                </div>
              </div>
              <div className="relative mt-8 rounded-xl border border-white/10 bg-black/20 p-3 sm:p-4">
                <p className="text-xs leading-relaxed text-slate-300">
                  {active.description}
                </p>
                <button
                  className="mt-3 inline-flex min-h-11 w-full items-center justify-between gap-3 rounded-lg bg-brandGold-500 px-3 text-left text-xs font-semibold text-brandObsidian-950 transition-colors hover:bg-brandGold-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                  onClick={openActiveView}
                  type="button"
                >
                  <span>{active.action}</span>
                  <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div aria-hidden="true" className="pointer-events-none absolute -inset-5 -z-10 rounded-[2rem] bg-brandGold-500/10 blur-3xl" />
    </div>
  );
}

function Reveal({
  children,
  className = '',
  tiltOnEnter = false,
}: {
  children: ReactNode;
  className?: string;
  tiltOnEnter?: boolean;
}) {
  const reduceMotion = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduceMotion ? false : { opacity: 0, y: 18, ...(tiltOnEnter ? { rotateX: 5, transformPerspective: 900 } : {}) }}
      transition={reduceMotion ? { duration: 0 } : { duration: 0.45, ease: [0.23, 1, 0.32, 1] }}
      viewport={{ once: true, margin: '-50px' }}
      whileInView={reduceMotion ? { opacity: 1 } : { opacity: 1, y: 0, ...(tiltOnEnter ? { rotateX: 0 } : {}) }}
    >
      {children}
    </motion.div>
  );
}

export const LandingPage: FC<LandingPageProps> = ({
  onGoToLogin,
  onGoToRegister,
  onOpenCommandPalette,
  onNavigate,
  onGoToConsole,
}) => {
  const reduceMotion = useReducedMotion();
  const serviceRailRef = useRef<HTMLDivElement>(null);
  const [expandedFeature, setExpandedFeature] = useState<string | null>(null);
  const [openFaq, setOpenFaq] = useState<string | null>(null);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'error'>('idle');
  const cliInstall = getCliInstallCommand();
  const { scrollYProgress } = useScroll();
  const progress = useSpring(scrollYProgress, {
    stiffness: 100,
    damping: 30,
    restDelta: 0.001,
  });

  const scrollServices = (direction: -1 | 1) => {
    const rail = serviceRailRef.current;
    if (!rail) return;
    rail.scrollBy({
      left: direction * Math.max(260, rail.clientWidth * 0.8),
      behavior: reduceMotion ? 'instant' : 'smooth',
    });
  };

  const handleServiceKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    scrollServices(event.key === 'ArrowRight' ? 1 : -1);
  };

  const copyInstallCommand = async () => {
    if (!cliInstall || !navigator.clipboard?.writeText) {
      setCopyState('error');
      return;
    }
    try {
      await navigator.clipboard.writeText(cliInstall.command);
      setCopyState('copied');
      window.setTimeout(() => setCopyState('idle'), 1800);
    } catch {
      setCopyState('error');
    }
  };

  const navigate = (view: LandingView) => onNavigate?.(view);

  return (
    <div className="min-h-screen overflow-x-clip bg-slate-50 font-sans text-slate-900 dark:bg-brandObsidian-950 dark:text-slate-100">
      {!reduceMotion && (
        <motion.div
          aria-hidden="true"
          className="fixed inset-x-0 top-0 z-[60] h-0.5 origin-left bg-gradient-to-r from-brandGold-600 via-brandGold-400 to-brandGold-300"
          style={{ scaleX: progress }}
        />
      )}

      <Navbar
        currentView="home"
        onGoToConsole={onGoToConsole}
        onGoToLogin={onGoToLogin}
        onGoToRegister={onGoToRegister}
        onNavigate={onNavigate}
        onOpenCommandPalette={onOpenCommandPalette}
      />

      <main id="main-content">
        <HeroMinimal
          actions={
            <div className="space-y-4">
              <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center lg:justify-start">
                <MagneticButton
                  className="min-h-11 w-full rounded-xl bg-brandGold-500 px-6 text-sm font-bold text-brandObsidian-950 shadow-lg shadow-brandGold-500/20 hover:bg-brandGold-400 sm:w-auto"
                  onClick={onGoToRegister}
                  radius={48}
                  size="lg"
                  variant="default"
                >
                  <span>Deploy Free</span>
                  <ArrowRight aria-hidden="true" className="size-4" />
                </MagneticButton>
                <Button
                  className="min-h-11 w-full border-slate-300 bg-white/80 text-slate-800 dark:border-brandObsidian-700 dark:bg-brandObsidian-900 dark:text-slate-100 sm:w-auto"
                  leftIcon={<Terminal className="size-4 text-brandGold-500" />}
                  onClick={() => navigate('cli')}
                  size="lg"
                  variant="outline"
                >
                  CLI Guide
                </Button>
              </div>

              <div className="flex min-h-12 max-w-xl items-center gap-2 rounded-xl border border-slate-200 bg-white/80 p-1.5 shadow-sm dark:border-white/10 dark:bg-brandObsidian-900/80">
                <code className="min-w-0 flex-1 truncate px-2 font-mono text-[11px] text-slate-700 dark:text-slate-300 sm:text-xs">
                  {cliInstall?.command ?? 'Select a platform in the CLI Guide'}
                </code>
                <button
                  aria-label={copyState === 'copied' ? 'Install command copied' : 'Copy install command'}
                  className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg border border-transparent px-3 text-xs font-semibold text-slate-700 transition-colors hover:border-brandGold-500/30 hover:bg-brandGold-500/10 hover:text-brandGold-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brandGold-500 dark:text-slate-200 dark:hover:text-brandGold-300"
                  disabled={!cliInstall}
                  onClick={copyInstallCommand}
                  type="button"
                >
                  {copyState === 'copied' ? (
                    <>
                      <Check aria-hidden="true" className="size-4 text-emerald-500" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy aria-hidden="true" className="size-4" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
              {copyState === 'error' && (
                <p aria-live="polite" className="text-xs text-rose-700 dark:text-rose-300">
                  Copy is unavailable here. Open the CLI Guide to view install instructions.
                </p>
              )}
            </div>
          }
          description="Explore Aravanta Cloud OS, find a service area, and use the signed-in console for account-specific resource state."
          heading={
            <>
              One cloud control plane.
              <span className="block bg-gradient-to-r from-brandGold-600 to-brandGold-400 bg-clip-text text-transparent">
                Clear by design.
              </span>
            </>
          }
          visual={<ProductVisual onGoToLogin={onGoToLogin} onNavigate={navigate} />}
        />

        <SectionNavigation reduceMotion={Boolean(reduceMotion)} />
        <StackScene />
        <HowItWorksTimeline />

        <section className="scroll-mt-24 border-t border-slate-200/80 bg-white/70 py-16 dark:border-white/10 dark:bg-brandObsidian-950/60 sm:py-20" id="platform">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <Reveal className="mx-auto max-w-2xl text-center">
              <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-brandGold-700 dark:text-brandGold-300">
                Start here
              </p>
              <h2 className="mt-3 text-3xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-4xl">
                A clearer path through the platform
              </h2>
              <p className="mt-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300 sm:text-base">
                Explore the product routes without treating a preview as live provider or resource data.
              </p>
            </Reveal>

            <div className="mt-10 grid gap-4 md:grid-cols-3">
              {featureCards.map((feature) => {
                const Icon = feature.icon;
                const isExpanded = expandedFeature === feature.id;
                return (
                  <Reveal className="h-full" key={feature.id} tiltOnEnter>
                    <article
                      className="group relative h-full overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-[transform,border-color,box-shadow] duration-200 hover:border-brandGold-500/50 hover:shadow-[0_20px_45px_-30px_rgba(158,116,46,0.45)] motion-reduce:transform-none motion-reduce:transition-none dark:border-white/10 dark:bg-brandObsidian-900"
                      onPointerMove={(event) => {
                        if (reduceMotion || event.pointerType !== 'mouse') return;
                        const bounds = event.currentTarget.getBoundingClientRect();
                        const x = event.clientX - bounds.left;
                        const y = event.clientY - bounds.top;
                        event.currentTarget.style.setProperty('--spot-x', `${x}px`);
                        event.currentTarget.style.setProperty('--spot-y', `${y}px`);
                        event.currentTarget.style.transform =
                          `perspective(900px) rotateX(${(0.5 - y / bounds.height) * 4}deg) rotateY(${(x / bounds.width - 0.5) * 5}deg) translateY(-3px)`;
                      }}
                      onPointerLeave={(event) => {
                        event.currentTarget.style.transform = '';
                      }}
                    >
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-200 group-hover:opacity-100 motion-reduce:transition-none"
                        style={{
                          background:
                            'radial-gradient(240px circle at var(--spot-x, 50%) var(--spot-y, 50%), rgb(198 146 59 / 0.12), transparent 70%)',
                        }}
                      />
                      <div className="relative">
                        <div className="flex items-start justify-between gap-4">
                          <span className="flex size-11 items-center justify-center rounded-xl border border-brandGold-500/20 bg-brandGold-500/10 text-brandGold-700 dark:text-brandGold-300">
                            <Icon aria-hidden="true" className="size-5" />
                          </span>
                          <button
                            aria-controls={`feature-detail-${feature.id}`}
                            aria-expanded={isExpanded}
                            aria-label={`${isExpanded ? 'Hide' : 'Show'} details for ${feature.title}`}
                            className="inline-flex size-11 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brandGold-500 dark:hover:bg-white/5"
                            onClick={() => setExpandedFeature(isExpanded ? null : feature.id)}
                            type="button"
                          >
                            <ChevronDown
                              aria-hidden="true"
                              className={`size-4 transition-transform motion-reduce:transition-none ${isExpanded ? 'rotate-180' : ''}`}
                            />
                          </button>
                        </div>
                        <h3 className="mt-5 text-lg font-semibold tracking-tight text-slate-950 dark:text-white">
                          {feature.title}
                        </h3>
                        <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                          {feature.description}
                        </p>
                        <AnimatePresence initial={false}>
                          {isExpanded && (
                            <motion.p
                              animate={{ height: 'auto', opacity: 1, marginTop: 12 }}
                              className="overflow-hidden text-sm leading-relaxed text-slate-600 dark:text-slate-300"
                              exit={{ height: 0, opacity: 0, marginTop: 0 }}
                              id={`feature-detail-${feature.id}`}
                              initial={{ height: 0, opacity: 0, marginTop: 0 }}
                              transition={reduceMotion ? { duration: 0 } : { duration: 0.2 }}
                            >
                              {feature.detail}
                            </motion.p>
                          )}
                        </AnimatePresence>
                        <button
                          className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-lg text-sm font-semibold text-brandGold-700 transition-colors hover:text-brandGold-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brandGold-500 dark:text-brandGold-300 dark:hover:text-brandGold-200"
                          onClick={() => navigate(feature.route)}
                          type="button"
                        >
                          Explore this area
                          <ArrowRight aria-hidden="true" className="size-4" />
                        </button>
                      </div>
                    </article>
                  </Reveal>
                );
              })}
            </div>
          </div>
        </section>

        <section className="scroll-mt-24 border-t border-slate-200/80 py-16 dark:border-white/10 sm:py-20" id="services">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <Reveal className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
              <div className="max-w-2xl">
                <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-brandGold-700 dark:text-brandGold-300">
                  Service catalog
                </p>
                <h2 className="mt-3 text-3xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-4xl">
                  Explore service areas
                </h2>
                <p className="mt-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300 sm:text-base">
                  These are navigation categories, not a live inventory or a claim that resources are provisioned.
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  aria-label="Scroll service areas left"
                  className="inline-flex size-11 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-800 transition-colors hover:border-brandGold-500 hover:text-brandGold-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brandGold-500 dark:border-white/10 dark:bg-brandObsidian-900 dark:text-white"
                  onClick={() => scrollServices(-1)}
                  type="button"
                >
                  <ChevronLeft aria-hidden="true" className="size-5" />
                </button>
                <button
                  aria-label="Scroll service areas right"
                  className="inline-flex size-11 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-800 transition-colors hover:border-brandGold-500 hover:text-brandGold-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brandGold-500 dark:border-white/10 dark:bg-brandObsidian-900 dark:text-white"
                  onClick={() => scrollServices(1)}
                  type="button"
                >
                  <ChevronRight aria-hidden="true" className="size-5" />
                </button>
              </div>
            </Reveal>

            <div
              aria-label="Service area carousel. Use left and right arrow keys to scroll."
              className="mt-8 flex gap-4 overflow-x-auto overscroll-x-contain pb-4 [scrollbar-width:thin] [scroll-snap-type:x_mandatory]"
              onKeyDown={handleServiceKeyDown}
              ref={serviceRailRef}
              role="region"
              tabIndex={0}
            >
              {serviceAreas.map((service) => {
                const Icon = service.icon;
                return (
                  <article
                    className="min-w-[min(82vw,19rem)] snap-start rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-[border-color,transform,box-shadow] duration-200 hover:-translate-y-1 hover:border-brandGold-500/50 hover:shadow-lg motion-reduce:transform-none motion-reduce:transition-none dark:border-white/10 dark:bg-brandObsidian-900 sm:min-w-[19rem]"
                    key={service.label}
                  >
                    <div className="flex size-11 items-center justify-center rounded-xl bg-brandGold-500/10 text-brandGold-700 dark:text-brandGold-300">
                      <Icon aria-hidden="true" className="size-5" />
                    </div>
                    <h3 className="mt-5 text-lg font-semibold text-slate-950 dark:text-white">
                      {service.label}
                    </h3>
                    <button
                      className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-lg text-sm font-semibold text-brandGold-700 hover:text-brandGold-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brandGold-500 dark:text-brandGold-300 dark:hover:text-brandGold-200"
                      onClick={() => navigate('services')}
                      type="button"
                    >
                      Open service catalog
                      <ArrowRight aria-hidden="true" className="size-4" />
                    </button>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        <section className="scroll-mt-24 border-t border-slate-200/80 bg-[#0B0F17] py-16 text-white dark:border-white/10 sm:py-20" id="developers">
          <div className="mx-auto grid max-w-7xl gap-10 px-4 sm:px-6 lg:grid-cols-[1fr_auto] lg:items-center lg:px-8">
            <Reveal className="max-w-2xl">
              <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-brandGold-300">
                Developer tools
              </p>
              <h2 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">
                Bring your own workflow.
              </h2>
              <p className="mt-4 text-sm leading-relaxed text-slate-300 sm:text-base">
                Visit the CLI Guide and documentation for platform-specific instructions. No sample credentials or synthetic deployment output are shown here.
              </p>
              <Button
                className="mt-6 min-h-11 border-white/20 bg-white/5 text-white hover:border-brandGold-400 hover:bg-white/10"
                leftIcon={<Terminal className="size-4 text-brandGold-300" />}
                onClick={() => navigate('cli')}
                size="lg"
                variant="outline"
              >
                Open CLI Guide
              </Button>
            </Reveal>
            <Reveal className="relative overflow-hidden rounded-2xl border border-brandGold-500/25 bg-white/[0.04] p-6 sm:min-w-72">
              <div aria-hidden="true" className="absolute -right-12 -top-12 size-40 rounded-full bg-brandGold-500/10 blur-3xl" />
              <div className="relative flex items-center gap-3">
                <span className="flex size-10 items-center justify-center rounded-xl border border-brandGold-500/30 bg-brandGold-500/10 text-brandGold-300">
                  <Terminal aria-hidden="true" className="size-5" />
                </span>
                <div>
                  <p className="font-semibold">CLI and documentation</p>
                  <p className="mt-1 text-xs text-slate-400">Open the existing developer routes</p>
                </div>
              </div>
            </Reveal>
          </div>
          <Reveal className="mx-auto mt-10 max-w-4xl px-4 sm:px-6 lg:px-8">
            <TerminalDemo />
          </Reveal>
        </section>

        <section className="scroll-mt-24 border-t border-slate-200/80 py-16 dark:border-white/10 sm:py-20" id="pricing">
          <Reveal className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col gap-6 rounded-3xl border border-brandGold-500/25 bg-gradient-to-br from-brandGold-50 to-white p-6 dark:from-brandObsidian-900 dark:to-brandObsidian-950 sm:p-10 lg:flex-row lg:items-center lg:justify-between">
              <div className="max-w-2xl">
                <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-brandGold-700 dark:text-brandGold-300">
                  Pricing
                </p>
                <h2 className="mt-3 text-3xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-4xl">
                  Review pricing details
                </h2>
                <p className="mt-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300 sm:text-base">
                  Open the pricing page for the current information. No unverified rates, discounts, or credits are displayed here.
                </p>
              </div>
              <Button
                className="min-h-11 shrink-0"
                onClick={() => navigate('pricing')}
                rightIcon={<ArrowRight className="size-4" />}
                size="lg"
                variant="primary"
              >
                Go to Pricing
              </Button>
            </div>
          </Reveal>
        </section>

        <section className="scroll-mt-24 border-t border-slate-200/80 bg-white/70 py-16 dark:border-white/10 dark:bg-brandObsidian-950/60 sm:py-20" id="faq">
          <div className="mx-auto max-w-3xl px-4 sm:px-6">
            <Reveal className="text-center">
              <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-brandGold-700 dark:text-brandGold-300">
                FAQ
              </p>
              <h2 className="mt-3 text-3xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-4xl">
                A few useful details
              </h2>
            </Reveal>
            <div className="mt-8 space-y-3">
              {faqs.map((faq) => {
                const isOpen = openFaq === faq.id;
                return (
                  <div
                    className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-white/10 dark:bg-brandObsidian-900"
                    key={faq.id}
                  >
                    <button
                      aria-controls={`faq-answer-${faq.id}`}
                      aria-expanded={isOpen}
                      className="flex min-h-14 w-full items-center justify-between gap-4 p-4 text-left text-sm font-semibold text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brandGold-500 dark:text-white sm:p-5 sm:text-base"
                      onClick={() => setOpenFaq(isOpen ? null : faq.id)}
                      type="button"
                    >
                      {faq.question}
                      <ChevronDown
                        aria-hidden="true"
                        className={`size-5 shrink-0 text-brandGold-600 transition-transform motion-reduce:transition-none ${isOpen ? 'rotate-180' : ''}`}
                      />
                    </button>
                    <AnimatePresence initial={false}>
                      {isOpen && (
                        <motion.div
                          animate={{ height: 'auto', opacity: 1 }}
                          className="overflow-hidden"
                          exit={{ height: 0, opacity: 0 }}
                          id={`faq-answer-${faq.id}`}
                          initial={{ height: 0, opacity: 0 }}
                          transition={reduceMotion ? { duration: 0 } : { duration: 0.2 }}
                        >
                          <p className="border-t border-slate-100 px-4 py-4 text-sm leading-relaxed text-slate-600 dark:border-white/10 dark:text-slate-300 sm:px-5">
                            {faq.answer}
                          </p>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        <section className="scroll-mt-24 border-t border-slate-200/80 py-16 dark:border-white/10 sm:py-20" id="get-started">
          <Reveal className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="relative overflow-hidden rounded-3xl bg-[#0B0F17] px-6 py-10 text-center text-white shadow-xl sm:px-10 sm:py-14">
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(70%_90%_at_50%_0%,rgba(198,146,59,0.2),transparent_70%)]" />
              <div className="relative mx-auto max-w-2xl">
                <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-brandGold-300">
                  Aravanta Cloud OS
                </p>
                <h2 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">
                  Ready to explore?
                </h2>
                <p className="mt-4 text-sm leading-relaxed text-slate-300 sm:text-base">
                  Create an account or start with the CLI Guide. Provider and resource availability is account-specific.
                </p>
                <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
                  <Button
                    className="min-h-11 bg-brandGold-500 text-brandObsidian-950 hover:bg-brandGold-400"
                    onClick={onGoToRegister}
                    rightIcon={<ArrowRight className="size-4" />}
                    size="lg"
                    variant="primary"
                  >
                    Deploy Free
                  </Button>
                  <Button
                    className="min-h-11 border-white/20 bg-white/5 text-white hover:bg-white/10"
                    onClick={() => navigate('cli')}
                    size="lg"
                    variant="outline"
                  >
                    CLI Guide
                  </Button>
                  <Button
                    className="min-h-11 border-white/20 bg-transparent text-white hover:bg-white/10"
                    onClick={onGoToLogin}
                    size="lg"
                    variant="ghost"
                  >
                    Sign in
                  </Button>
                </div>
              </div>
            </div>
          </Reveal>
        </section>
      </main>

      <Reveal>
        <Footer
          onGoToLogin={onGoToLogin}
          onGoToRegister={onGoToRegister}
          onNavigate={onNavigate}
        />
      </Reveal>
      <BackToTopButton progress={progress} reduceMotion={Boolean(reduceMotion)} />
    </div>
  );
};
