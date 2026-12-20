import { Link } from 'react-router'
import { ArrowRight, Moon, Sun } from 'lucide-react'
import { Logo } from '@/app/shell/Logo'
import { GitHubIcon } from '@/app/shell/GitHubIcon'
import { useUiStore } from '@/app/store'
import { REPO_URL } from '@/app/config'
import { Reveal } from './Reveal'

export const AUTHOR_URL = 'https://efealco.tech'

export function Nav() {
  const theme = useUiStore((s) => s.theme)
  const toggleTheme = useUiStore((s) => s.toggleTheme)
  return (
    <header className="fixed inset-x-0 top-0 z-40 border-b border-line bg-bg/55 backdrop-blur-xl">
      <nav aria-label="Primary" className="mx-auto flex h-14 max-w-6xl items-center gap-2 px-5">
        <Link to="/" className="mr-auto rounded-lg focus-ring" aria-label="Agent Trace Studio home">
          <Logo />
        </Link>
        <div className="hidden items-center gap-1 text-sm text-muted md:flex">
          {[
            ['Features', '#features'],
            ['How it works', '#how-it-works'],
            ['Preview', '#preview'],
          ].map(([label, href]) => (
            <a
              key={href}
              href={href}
              className="rounded-md px-3 py-1.5 focus-ring transition-colors hover:text-fg"
            >
              {label}
            </a>
          ))}
        </div>
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          className="flex size-9 cursor-pointer items-center justify-center rounded-lg text-muted focus-ring transition-colors hover:bg-surface-hover hover:text-fg"
        >
          {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
        </button>
        <a
          href={REPO_URL}
          aria-label="Agent Trace Studio on GitHub"
          className="flex size-9 items-center justify-center rounded-lg text-muted focus-ring transition-colors hover:bg-surface-hover hover:text-fg"
        >
          <GitHubIcon className="size-4" />
        </a>
        <Link
          to="/studio"
          className="ml-1 hidden h-8.5 items-center gap-1.5 rounded-lg bg-accent-gradient px-3.5 text-sm font-medium text-white focus-ring transition hover:brightness-110 sm:inline-flex"
        >
          Studio <ArrowRight className="size-3.5" aria-hidden />
        </Link>
      </nav>
    </header>
  )
}

const STACK = [
  'React 19',
  'TypeScript',
  'Vite',
  'Tailwind CSS v4',
  'three.js · R3F',
  'Motion',
  'Zustand',
  'zod',
  'Vitest',
  'Playwright',
]

export function TechStack() {
  return (
    <section aria-labelledby="stack-title" className="px-5 pb-20">
      <Reveal className="mx-auto max-w-5xl text-center">
        <h2
          id="stack-title"
          className="text-xs font-medium tracking-[0.18em] text-subtle uppercase"
        >
          Built with
        </h2>
        <ul className="mt-5 flex flex-wrap items-center justify-center gap-2">
          {STACK.map((t) => (
            <li
              key={t}
              className="rounded-full border border-line bg-surface-2/50 px-3.5 py-1.5 font-mono text-xs text-muted"
            >
              {t}
            </li>
          ))}
        </ul>
      </Reveal>
    </section>
  )
}

export function ClosingCta() {
  return (
    <section aria-labelledby="cta-title" className="px-5 pb-24">
      <Reveal className="relative mx-auto max-w-5xl overflow-hidden rounded-3xl border border-line-strong bg-bg-elevated/70 px-6 py-14 text-center shadow-elevated sm:px-12">
        <div className="bg-grid pointer-events-none absolute inset-0 opacity-70" aria-hidden />
        <div
          className="pointer-events-none absolute -top-24 left-1/2 h-48 w-[36rem] max-w-full -translate-x-1/2 rounded-full bg-accent/20 blur-3xl"
          aria-hidden
        />
        <h2
          id="cta-title"
          className="relative text-3xl font-semibold tracking-tight text-balance text-fg sm:text-4xl"
        >
          Stop reading logs. <span className="text-accent-gradient">Replay the run.</span>
        </h2>
        <p className="relative mx-auto mt-4 max-w-xl text-pretty text-muted">
          Five sample traces are bundled, so you can explore the studio right now. No sign-up, no
          backend, no data leaves your browser.
        </p>
        <div className="relative mt-8 flex flex-wrap items-center justify-center gap-3">
          <PrimaryCta label="Explore the samples" />
          <GitHubCta />
        </div>
      </Reveal>
    </section>
  )
}

export function PrimaryCta({ label = 'Open the studio' }: { label?: string }) {
  return (
    <Link
      to="/studio"
      className="inline-flex h-11 items-center gap-2 rounded-xl bg-accent-gradient px-5 text-[15px] font-medium text-white shadow-[0_0_0_1px_rgb(255_255_255/0.12)_inset,0_10px_30px_-10px_rgb(176_82_245/0.7)] focus-ring transition hover:brightness-110 active:scale-[0.98]"
    >
      {label} <ArrowRight className="size-4" aria-hidden />
    </Link>
  )
}

export function GitHubCta() {
  return (
    <a
      href={REPO_URL}
      className="inline-flex h-11 items-center gap-2 rounded-xl border border-line-strong bg-surface-2/70 px-5 text-[15px] font-medium text-fg focus-ring backdrop-blur transition hover:bg-surface-hover active:scale-[0.98]"
    >
      <GitHubIcon className="size-4" /> View on GitHub
    </a>
  )
}

export function Footer() {
  return (
    <footer className="border-t border-line px-5 py-10">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-5 text-sm text-muted sm:flex-row">
        <div className="flex flex-col items-center gap-2 sm:items-start">
          <Logo />
          <p className="text-xs text-subtle">
            Designed and built by{' '}
            <a
              href={AUTHOR_URL}
              className="rounded font-medium text-muted underline-offset-4 focus-ring hover:text-fg hover:underline"
            >
              Efe Alço
            </a>
            .
          </p>
        </div>
        <ul className="flex items-center gap-5">
          <li>
            <Link to="/studio" className="rounded focus-ring hover:text-fg">
              Studio
            </Link>
          </li>
          <li>
            <a href={AUTHOR_URL} className="rounded focus-ring hover:text-fg">
              efealco.tech
            </a>
          </li>
          <li>
            <a
              href={REPO_URL}
              className="inline-flex items-center gap-1.5 rounded focus-ring hover:text-fg"
            >
              <GitHubIcon className="size-3.5" /> GitHub
            </a>
          </li>
        </ul>
      </div>
    </footer>
  )
}
