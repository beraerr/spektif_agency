import { notFound } from 'next/navigation'
import { DesignShowcase } from '@/components/dev/design-showcase'

/** Internal reference for the design system. It does not exist in production builds. */
export default function DesignPage() {
  if (process.env.NODE_ENV === 'production') notFound()
  return <DesignShowcase />
}
