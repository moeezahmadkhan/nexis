import { useState, useEffect } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Deal } from '@/services/mockDealService';
import { getAiScore, getMyInvestorScore } from '@/services/scoringService';
import { AiScore, MyInvestorScore } from '@/types/scoring';

interface DealCardProps {
  deal: Deal;
  stage: string;
  onStageChange: (dealId: string, newStage: string) => void;
}

export const DealCard = ({ deal, stage, onStageChange }: DealCardProps) => {
  const [aiScore, setAiScore] = useState<AiScore | null>(null);
  const [myScore, setMyScore] = useState<MyInvestorScore | null>(null);

  useEffect(() => {
    const loadScores = async () => {
      try {
        const [aiData, myData] = await Promise.all([
          getAiScore(deal.id),
          getMyInvestorScore(deal.id)
        ]);
        setAiScore(aiData);
        setMyScore(myData);
      } catch (error) {
        console.error('Failed to load scores:', error);
      }
    };

    loadScores();
  }, [deal.id]);

  const getQualityScoreColor = (score: number) => {
    if (score >= 80) return "default";
    if (score >= 60) return "secondary";
    return "outline";
  };

  return (
    <Card className="hover:shadow-md transition-shadow">
      <CardContent className="p-4">
        <div className="space-y-3">
          <div className="flex items-start justify-between">
            <div className="flex-1">
              <h3 className="font-semibold text-lg">{deal.companyName}</h3>
              <p className="text-sm text-muted-foreground mt-1">{deal.oneLiner}</p>
            </div>
            <div className="flex flex-col items-end space-y-1">
              <Badge variant={getQualityScoreColor(aiScore?.overall || 0)}>
                {aiScore?.overall || 0}
              </Badge>
              {myScore?.overall && (
                <Badge variant="outline" className="text-xs">
                  My: {myScore.overall}
                </Badge>
              )}
            </div>
          </div>
          
          <div className="flex items-center space-x-2 text-sm text-muted-foreground">
            <span>{deal.sector}</span>
            <span>•</span>
            <span>{deal.fundingStage}</span>
          </div>

          <Select value={stage} onValueChange={(newStage) => onStageChange(deal.id, newStage)}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="new-deal">New Deal</SelectItem>
              <SelectItem value="in-review">In Review</SelectItem>
              <SelectItem value="in-diligence">In Diligence</SelectItem>
              <SelectItem value="funding-investment">Funding/Investment</SelectItem>
              <SelectItem value="closed">Closed</SelectItem>
              <SelectItem value="dropped">Dropped</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </CardContent>
    </Card>
  );
};