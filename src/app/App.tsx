import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { MotionConfig } from 'motion/react'
import { LandingPage } from '@/features/landing'

const Studio = lazy(() => import('./Studio'))

/** Router base follows Vite's `base` so the app works under /agent-trace-studio/ on GitHub Pages. */
const basename = import.meta.env.BASE_URL.replace(/\/$/, '') || '/'

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <div className="app-backdrop" aria-hidden />
      <BrowserRouter basename={basename}>
        <Suspense fallback={null}>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/studio" element={<Studio />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </MotionConfig>
  )
}
