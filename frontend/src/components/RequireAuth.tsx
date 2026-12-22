// src/components/RequireAuth.tsx
import { Navigate, useLocation } from 'react-router-dom';
import { PropsWithChildren } from 'react';
import { useAuth } from '@/contexts/AuthContext';

export const RequireAuth = ({ children }: PropsWithChildren) => {
  const { user, initializing } = useAuth();
  const loc = useLocation();

  if (initializing) return null; // already covered by provider's loader
  if (!user) return <Navigate to="/login" replace state={{ from: loc }} />;
  return <>{children}</>;
};
