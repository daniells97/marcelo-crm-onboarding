'use client';

import dynamic from 'next/dynamic';

// El portal depende de window (hash router, ?loc=): solo se renderiza en el navegador.
const Portal = dynamic(() => import('@/portal/Portal'), {
  ssr: false,
  loading: () => (
    <div className="min-h-screen w-full bg-paper-50 flex items-center justify-center">
      <div className="flex flex-col items-center gap-3">
        <div className="skeleton w-10 h-10 rounded-full" />
        <div className="skeleton h-3 w-36" />
      </div>
    </div>
  ),
});

export default function PortalClient() {
  return <Portal />;
}
