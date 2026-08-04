// src/pages/Onboarding.tsx
// THIS PAGE IS NOT BEING USED IN LATEST FLOW
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Loader2, CheckCircle2 } from "lucide-react";

import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { investorDealService } from "@/services/investorDealService";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import { BRAND } from "@/config/brand";

const STEPS = [
  "Analyzing your preferences...",
  "Searching our deal database...",
  "Ranking deals by relevance...",
  "Preparing your personalized feed...",
];

const STEP_DURATION_MS = 1100;

const Onboarding = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { user, roleTags } = useAuth(); 

  const [currentStep, setCurrentStep] = useState(0); // 0..STEPS.length
  const [progress, setProgress] = useState(0);       // 0..100
  const [message, setMessage] = useState(STEPS[0]);
  const [isDone, setIsDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recommendedCount, setRecommendedCount] = useState<number | null>(null);

  const runningRef = useRef(false);
  const pctPerStep = useMemo(() => 100 / STEPS.length, []);

  useEffect(() => {
    // Guard: This page is meant for investors. If someone else lands here, just send them to deals.
    if (!user) return;
    if (!(roleTags.isInvestor)) {
      navigate("/deals", { replace: true });
      return;
    }
    startFlow();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  async function startFlow() {
    if (runningRef.current || !user?.id) return;
    runningRef.current = true;

    setError(null);
    setIsDone(false);
    setCurrentStep(0);
    setProgress(0);
    setMessage(STEPS[0]);
    setRecommendedCount(null);

    try {
      // progress animation + API run in parallel
      const progressPromise = runProgressAnimation();
      const apiPromise = investorDealService
        .recommendForInvestor(user.id, { reset: true }) // pass {} if you don't want "reset"
        .then((rows) => setRecommendedCount(rows?.length ?? 0));

      await Promise.all([progressPromise, apiPromise]);

      setIsDone(true);
      toast({
        title: `Welcome to ${BRAND.name}!`,
        description: "Your personalized deal feed is ready.",
      });
    } catch (e: any) {
      setError(e?.message || "Something went wrong while preparing your feed.");
    } finally {
      runningRef.current = false;
    }
  }

  async function runProgressAnimation() {
    for (let i = 0; i < STEPS.length; i++) {
      setCurrentStep(i + 1);
      setMessage(STEPS[i]);
      setProgress(Math.min(100, Math.round((i + 1) * pctPerStep)));
      await new Promise((r) => setTimeout(r, STEP_DURATION_MS));
    }
  }

  const onViewDeals = () => navigate("/deals");

  return (
    <div className="min-h-screen bg-background p-4">
      <div className="max-w-3xl mx-auto">
        {/* Header */}
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold">Welcome to {BRAND.name}</h1>
          <p className="text-muted-foreground mt-2">
            We’re getting your personalized deal feed ready
          </p>
        </div>

        {/* Step indicators */}
        <div className="flex items-center justify-center space-x-2 mb-8">
          {STEPS.map((_, idx) => {
            const stepNum = idx + 1;
            const filled = stepNum <= currentStep || isDone;
            return (
              <div key={idx} className="flex items-center">
                <div
                  className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium ${
                    filled ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
                  }`}
                >
                  {stepNum}
                </div>
                {idx < STEPS.length - 1 && (
                  <div
                    className={`w-12 h-0.5 mx-2 ${stepNum < currentStep ? "bg-primary" : "bg-muted"}`}
                  />
                )}
              </div>
            );
          })}
        </div>

        {/* Error state */}
        {error && (
          <Card>
            <CardHeader>
              <CardTitle>We hit a snag</CardTitle>
              <CardDescription>{error}</CardDescription>
            </CardHeader>
            <CardContent className="flex items-center gap-3">
              <Button onClick={startFlow}>Try again</Button>
              <Button variant="outline" onClick={() => navigate("/deals")}>
                Go to deals
              </Button>
            </CardContent>
          </Card>
        )}

        {/* Processing state */}
        {!error && !isDone && (
          <Card>
            <CardContent className="p-8 text-center">
              <div className="space-y-6">
                <div className="flex items-center justify-center space-x-4">
                  <Loader2 className="h-10 w-10 animate-spin" />
                  <div className="text-left">
                    <h3 className="text-lg font-medium mb-2">
                      Pulling deals tailored to your interests...
                    </h3>
                    <p className="text-muted-foreground">{message}</p>
                  </div>
                </div>
                <Progress value={progress} className="w-full max-w-md mx-auto" />
                <p className="text-sm text-muted-foreground">{progress}% complete</p>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Done state */}
        {isDone && !error && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-green-500" />
                Your personalized feed is ready
              </CardTitle>
              <CardDescription>
                {typeof recommendedCount === "number"
                  ? `We found ${recommendedCount} recommended deal${recommendedCount === 1 ? "" : "s"} for you.`
                  : "Your recommendations have been prepared."}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex items-center gap-3">
              <Button onClick={onViewDeals} className="w-full">
                View my recommended deals
              </Button>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
};

export default Onboarding;
