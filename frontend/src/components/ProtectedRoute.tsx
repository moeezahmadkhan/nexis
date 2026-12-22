// src/components/ProtectedRoute.tsx
import React from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";

type AllowedRole = "admin" | "startup" | "founder" | "investor" | "connector";

interface ProtectedRouteProps {
  children: React.ReactNode;
  /** Only admins allowed */
  requireAdmin?: boolean;
  /** Admins forbidden (e.g., user pages like /deals, /explore) */
  forbidAdmin?: boolean;
  /** Optional fine-grain allow-list */
  allow?: AllowedRole[];
  /** Optional explicit redirect override */
  redirectTo?: string;
}

const ProtectedRoute = ({
  children,
  requireAdmin,
  forbidAdmin,
  allow,
  redirectTo,
}: ProtectedRouteProps) => {
  const { user, initializing, roleTags, getRedirectPath } = useAuth();
  const location = useLocation();

  // Wait for auth init to avoid flicker/false redirects
  if (initializing) return null;

  // Not logged in -> send to login with "next"
  if (!user) {
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?next=${next}`} replace />;
  }

  // Admin-only pages
  if (requireAdmin) {
    if (!roleTags.isAdmin) {
      return <Navigate to={redirectTo || getRedirectPath()} replace />;
    }
    return <>{children}</>;
  }

  // Pages where admins are not allowed (e.g., /deals, /explore, etc.)
  if (forbidAdmin && roleTags.isAdmin) {
    return <Navigate to={redirectTo || "/analytics"} replace />;
  }

  // Optional fine-grain allow-list
  if (allow) {
    const ok =
      (allow.includes("admin") && roleTags.isAdmin) ||
      (allow.includes("startup") && roleTags.isStartup) ||
      (allow.includes("founder") && roleTags.isFounder) ||
      (allow.includes("investor") && roleTags.isInvestor) ||
      (allow.includes("connector") && roleTags.isConnector);

    if (!ok) {
      return <Navigate to={redirectTo || getRedirectPath()} replace />;
    }
  }

  return <>{children}</>;
};

export default ProtectedRoute;
