// dto/investment-thesis.dto.ts
export class InvestmentThesisDto {
  stages?: string[];
  sectors?: string[];
  regions?: string[];
  countries?: string[];
  minimum_revenue?: string | null;    // one of ARR_RANGE_ORDER or null
  pre_product?: boolean | null;
  pre_revenue?: boolean | null;
  additional_criteria?: string | null;
}

export class ApplyThesisDto implements InvestmentThesisDto {
  stages?: string[];
  sectors?: string[];
  regions?: string[];
  countries?: string[];
  minimum_revenue?: string | null;
  pre_product?: boolean | null;
  pre_revenue?: boolean | null;
  additional_criteria?: string | null;
}