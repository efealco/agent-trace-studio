import { lazy, Suspense, useEffect } from 'react'
import { Hero } from './hero/Hero'
import { Features } from './sections/Features'
import { HowItWorks } from './sections/HowItWorks'
import { ClosingCta, Footer, Nav, TechStack } from './sections/Chrome'

const PreviewSection = lazy(() => import('./sections/PreviewSection'))

const TITLE = 'Agent Trace Studio · Replay and debug LLM agent runs'
const DESCRIPTION =
  'Replay, inspect and compare Claude agent runs step by step: every thought, tool call, subagent and result, with timing, tokens and cost. Open source, runs in your browser.'

/** Sets document title + description while the landing route is mounted. */
function useDocumentMeta() {
  useEffect(() => {
    const prevTitle = document.title
    document.title = TITLE
    const meta = document.querySelector<HTMLMetaElement>('meta[name="description"]')
    const prevDesc = meta?.content
    if (meta) meta.content = DESCRIPTION
    return () => {
      document.title = prevTitle
      if (meta && prevDesc !== undefined) meta.content = prevDesc
    }
  }, [])
}

export default function LandingPage() {
  useDocumentMeta()
  return (
    <div className="relative min-h-dvh overflow-x-clip">
      <a
        href="#main-content"
        className="sr-only z-50 rounded-lg bg-bg-elevated px-3 py-2 text-sm text-fg focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      <Nav />
      <main id="main-content">
        <Hero />
        <Features />
        <HowItWorks />
        <Suspense fallback={<div id="preview" className="min-h-[720px]" aria-hidden />}>
          <PreviewSection />
        </Suspense>
        <TechStack />
        <ClosingCta />
      </main>
      <Footer />
    </div>
  )
}
