// src/components/RequireRole.tsx
import { Navigate } from 'react-router-dom';
import { PropsWithChildren } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import type { UserRole } from '../types/user';

export const RequireRole = ({
  anyOf,
  to = '/not-authorized',
  children,
}: PropsWithChildren<{ anyOf: UserRole[]; to?: string }>) => {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  const ok = (user.roles || []).some((r) => anyOf.includes(r));
  return ok ? <>{children}</> : <Navigate to={to} replace />;
};
