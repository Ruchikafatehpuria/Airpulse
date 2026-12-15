import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import Layout from './components/Layout'
import { Skeleton } from './components/ui'

const Home = lazy(() => import('./pages/Home'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const MapPage = lazy(() => import('./pages/MapPage'))
const Forecast = lazy(() => import('./pages/Forecast'))
const Analytics = lazy(() => import('./pages/Analytics'))
const Model = lazy(() => import('./pages/Model'))
const Health = lazy(() => import('./pages/Health'))
const About = lazy(() => import('./pages/About'))
const Alerts = lazy(() => import('./pages/Alerts'))
const NotFound = lazy(() => import('./pages/NotFound'))

function Loading() {
  return (
    <div className="mx-auto max-w-7xl px-5 pt-32 sm:px-8" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-4 w-40" />
      <Skeleton className="mt-5 h-14 w-2/3" />
      <div className="mt-10 grid gap-5 md:grid-cols-3"><Skeleton className="h-48" /><Skeleton className="h-48" /><Skeleton className="h-48" /></div>
    </div>
  )
}

export default function App() {
  return (
    <Layout>
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/map" element={<MapPage />} />
          <Route path="/forecast" element={<Forecast />} />
          <Route path="/analytics" element={<Analytics />} />
          <Route path="/model" element={<Model />} />
          <Route path="/health" element={<Health />} />
          <Route path="/about" element={<About />} />
          <Route path="/alerts" element={<Alerts />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </Layout>
  )
}
