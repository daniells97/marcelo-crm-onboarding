'use client';

import React, { useState } from 'react';
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from './App';
import { AccountBlocked } from './components/shared/AccountBlocked';
import { getLocationId } from './lib/location';

/** SPA del portal (diseño original) montada dentro de Next. Rutas: #/<loc>/<página>. */
export default function Portal() {
  const [qc] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: 1 } } }));
  const loc = getLocationId();
  if (!loc) {
    return <AccountBlocked estado="cuenta_no_encontrada" mensaje="Este enlace está incompleto. Ábrelo desde el botón de tu cuenta de Marcelo CRM." />;
  }
  return (
    <QueryClientProvider client={qc}>
      <HashRouter>
        <Routes>
          <Route path="/:locationId" element={<App />} />
          <Route path="/:locationId/:page" element={<App />} />
          {/* Antes redirigía a una subcuenta de demo (loc_HRZ2042). */}
          <Route path="*" element={<Navigate to={`/${loc}`} replace />} />
        </Routes>
      </HashRouter>
    </QueryClientProvider>
  );
}
