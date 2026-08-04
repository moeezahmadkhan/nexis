// src/App.tsx
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Navigate } from "react-router-dom";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "next-themes";
import { BrowserRouter, Routes, Route, useLocation, useNavigate } from "react-router-dom";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/AppSidebar";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import ProtectedRoute from "@/components/ProtectedRoute";

import Landing from "./pages/Landing";
import Signup from "./pages/Signup";
import Login from "./pages/Login";
import Deals from "./pages/Deals";
import NewDeal from "./pages/NewDeal";
import DealDetail from "./pages/DealDetail";
import Profile from "./pages/Profile";
import UserManagement from "./pages/UserManagement";
import AdminDashboard from "./pages/AdminDashboard";
import UnverifiedDecks from "./pages/UnverifiedDecks";
import UploadPitchDeck from "./pages/UploadPitchDeck";
import Onboarding from "./pages/Onboarding";
import NotFound from "./pages/NotFound";
import MyDeals from "./pages/MyDeals";
import Explore from "./pages/Explore";
import StatsPage from "./pages/Stats";
import AdminSectorSuggestions from "./pages/AdminSectorSuggestions";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";
import ConnectionsPage from "./pages/ConnectionsPage";
import PublicProfile from "./pages/PublicProfile";
import AnalyticsPage from "./pages/founder/AnalyticsPage";

const queryClient = new QueryClient();

const AppContent = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, initializing, logout, getRedirectPath } = useAuth();

  if (initializing) return null;

  // Public/auth surfaces only
  const isAuthPage = [
    "/",
    "/founders",
    "/connectors",
    "/investors",
    "/signup",
    "/login",
    "/forgot-password",
    "/reset-password",
    "/upload-pitch-deck",
    "/onboarding",
  ].includes(location.pathname);

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  if (isAuthPage) {
    return (
      <Routes>
        {/* If logged in, bounce from Landing to role-aware home */}
        <Route
          path="/"
          element={user ? <Navigate to={getRedirectPath()} replace /> : <Landing />}
        />
        <Route path="/signup" element={<Signup />} />
        <Route path="/login" element={<Login />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/upload-pitch-deck" element={<UploadPitchDeck />} />
        <Route path="/onboarding" element={<Onboarding />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    );
  }

  return (
    <SidebarProvider>
      <div className="h-screen flex w-full overflow-hidden">
        <AppSidebar />
        <main className="flex-1 flex flex-col overflow-hidden">
          <header className="h-14 sm:h-16 border-b border-border bg-background flex items-center px-4 sm:px-6 justify-between shadow-sm">
            <div className="flex items-center">
              <SidebarTrigger />
            </div>
            <div className="flex items-center space-x-3 sm:space-x-6">
              <span className="text-xs sm:text-sm text-muted-foreground font-medium truncate max-w-[120px] sm:max-w-none">
                Welcome, {user?.first_name}
              </span>
              <button
                onClick={handleLogout}
                className="text-xs sm:text-sm text-muted-foreground hover:text-foreground transition-colors font-medium whitespace-nowrap"
              >
                Logout
              </button>
            </div>
          </header>

          <div className="flex-1 overflow-auto bg-background">
            <Routes>
              {/* ---------- User pages (admins forbidden) ---------- */}
              <Route
                path="/deals"
                element={
                  <ProtectedRoute forbidAdmin>
                    <Deals />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/my-deals"
                element={
                  <ProtectedRoute forbidAdmin>
                    <MyDeals />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/deals/new"
                element={
                  <ProtectedRoute forbidAdmin>
                    <NewDeal />
                  </ProtectedRoute>
                }
              />
              {/* Support both singular and plural deal detail URLs */}
              <Route
                path="/deal/:id"
                element={
                  <DealDetail />
                }
              />
              <Route
                path="/deals/:id"
                element={
                  <DealDetail />
                }
              />
              <Route
                path="/explore"
                element={
                  <ProtectedRoute forbidAdmin>
                    <Explore />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/unverified-decks"
                element={
                  <ProtectedRoute forbidAdmin>
                    <UnverifiedDecks />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/profile"
                element={
                  <ProtectedRoute forbidAdmin>
                    <Profile />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/profile/:id"
                element={
                  <ProtectedRoute forbidAdmin>
                    <PublicProfile />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/connections/:id?"
                element={
                  <ProtectedRoute forbidAdmin>
                    <ConnectionsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/founder/analytics"
                element={
                  <ProtectedRoute forbidAdmin>
                    <AnalyticsPage />
                  </ProtectedRoute>
                }
              />

              {/* ---------- Admin-only pages ---------- */}
              <Route
                path="/analytics"
                element={
                  <ProtectedRoute requireAdmin>
                    <AdminDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/stats"
                element={
                  <ProtectedRoute requireAdmin>
                    <StatsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/sector-suggestions"
                element={
                  <ProtectedRoute requireAdmin>
                    <AdminSectorSuggestions />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/users"
                element={
                  <ProtectedRoute requireAdmin>
                    <UserManagement />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/users/invite"
                element={
                  <ProtectedRoute requireAdmin>
                    <UserManagement />
                  </ProtectedRoute>
                }
              />

              {/* Optional: role-aware default when someone hits an empty path inside app shell */}
              <Route path="" element={<Navigate to={getRedirectPath()} replace />} />

              {/* 404 */}
              <Route path="*" element={<NotFound />} />
            </Routes>
          </div>
        </main>
      </div>
    </SidebarProvider>
  );
};

const App = () => (
  // next-themes was a dependency but no provider was ever mounted, which left
  // useTheme() in ui/sonner.tsx inert and made a theme toggle impossible.
  // attribute="class" pairs with darkMode: "class" in tailwind.config.ts.
  <ThemeProvider attribute="class" defaultTheme="light" enableSystem disableTransitionOnChange>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <TooltipProvider>
          <Toaster />
          <Sonner />
          <BrowserRouter>
            <AppContent />
          </BrowserRouter>
        </TooltipProvider>
      </AuthProvider>
    </QueryClientProvider>
  </ThemeProvider>
);

export default App;
