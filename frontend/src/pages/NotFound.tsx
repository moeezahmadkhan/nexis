import { useLocation } from "react-router-dom";
import { useEffect } from "react";

const NotFound = () => {
  const location = useLocation();

  useEffect(() => {
    console.error(
      "404 Error: User attempted to access non-existent route:",
      location.pathname
    );
  }, [location.pathname]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <div className="text-center">
        <p className="label-mono text-muted-foreground mb-3">Error 404</p>
        <h1 className="text-5xl mb-3">This page doesn't exist</h1>
        <p className="text-muted-foreground mb-6">
          Check the address, or head back to your deals.
        </p>
        <a href="/deals" className="text-accent underline underline-offset-4 hover:text-foreground transition-colors">
          Go to Deals
        </a>
      </div>
    </div>
  );
};

export default NotFound;
