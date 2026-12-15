import { Link } from 'react-router-dom'

export default function NotFound() {
  return (
    <section className="mx-auto max-w-3xl px-5 pb-10 pt-40 text-center">
      <div className="eyebrow">404</div>
      <h1 className="h-display mt-4 text-5xl">This page drifted off.</h1>
      <p className="mt-4 text-dim">The page you asked for doesn't exist.</p>
      <Link to="/" className="btn-glow mt-8">Back to AIRPULSE</Link>
    </section>
  )
}
