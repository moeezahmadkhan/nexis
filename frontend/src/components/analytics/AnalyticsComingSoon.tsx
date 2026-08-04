import React from 'react';
import { Mail } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { BRAND } from '@/config/brand';

export const AnalyticsComingSoon = () => {
  return (
    <div className="flex flex-col items-center justify-center py-12 px-4 text-center space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-700">
      <div className="bg-badge-bg text-badge-text px-4 py-1.5 rounded-full text-sm font-bold tracking-wide uppercase border border-badge-text/20">
        Coming Soon
      </div>
      
      <div className="space-y-4 max-w-2xl">
        <h1 className="text-4xl md:text-5xl font-extrabold text-foreground tracking-tight">
          Powerful Deal Analytics On Their Way
        </h1>
        <p className="text-muted-foreground text-lg leading-relaxed">
          We're building a smarter way to bring insights directly to your workspace, 
          connecting investor engagement and performance data in one unified view.
        </p>
      </div>

      <Card className="p-8 max-w-lg w-full bg-muted/50 border-border shadow-sm space-y-6">
        <div className="space-y-2">
          <h2 className="text-xl font-bold text-foreground">What would you like to see here?</h2>
          <p className="text-muted-foreground">
            We're designing the analytics experience for {BRAND.name} and would love your feedback or ideas.
          </p>
        </div>
        
        <Button 
          className="bg-primary hover:bg-primary/90 text-primary-foreground px-8 h-12 rounded-lg gap-2"
          onClick={() => window.location.href = `mailto:${BRAND.supportEmail}`}
        >
          <Mail className="h-5 w-5" />
          Email us your ideas
        </Button>
      </Card>
    </div>
  );
};
