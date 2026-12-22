import { Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import { SectorService } from './sector.service';
import { SectorOptionDto } from './dto/sector-options.dto';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SuggestSectorDto } from './dto/suggest-sector.dto';
import { ListSuggestionsQueryDto } from './dto/list-suggestions.query';
import { ApproveSectorSuggestionDto } from './dto/approve-sector-suggestion.dto';
import { RejectSectorSuggestionDto } from './dto/reject-sector-suggestion.dto';

@ApiTags('Sectors')
@Controller('sector')
export class SectorController {
  constructor(private readonly sectorService: SectorService) { }

  @Get('llm-context')
  @ApiOperation({
    summary: 'Get LLM-friendly sector taxonomy',
    description:
      'Returns a single text block listing all sectors, sub-sectors, and keywords including their denormalized_name values.',
  })
  @ApiOkResponse({ description: 'Text block', schema: { type: 'string' } })
  async getLlmContext(): Promise<string> {
    return this.sectorService.buildLlmContext();
  }

  @Get('options')
  @ApiOperation({
    summary: 'Get sectors with sub-sectors for UI dropdowns',
    description:
      'Returns an array of sectors where each item includes its sub-sectors (ids, names, denormalized_names).',
  })
  @ApiOkResponse({ type: [SectorOptionDto] })
  async getSectorOptions(): Promise<SectorOptionDto[]> {
    return this.sectorService.getSectorOptions();
  }

  @Post('suggest')
  @ApiOperation({
    summary: 'Suggest a new sector (user flow)',
    description:
      'Runs ML validation/matching. If it maps to an existing sector, returns that. Otherwise creates/joins a pending suggestion and associates the startup.',
  })
  async suggest(@Body() dto: SuggestSectorDto, @Req() req: any) {
    const userId = req?.user?.id || req?.user?.sub || undefined;
    return this.sectorService.suggestSector(dto, userId);
  }

  // ---------- Suggestions (admin) ----------
  @Get('suggestions')
  @ApiOperation({ summary: 'List sector suggestions (admin)' })
  @ApiOkResponse({ description: 'Array of suggestions' })
  async listSuggestions(@Query() q: ListSuggestionsQueryDto) {
    return this.sectorService.listSuggestions(q);
  }

  @Post('suggestions/:id/approve')
  @ApiOperation({
    summary: 'Approve a sector suggestion (admin)',
    description:
      'Map to an existing sector by ID (preferred) or set create_new=true to create a new Sector. Applies to all attached startups.',
  })
  async approveSuggestion(
    @Param('id') id: string,
    @Body() dto: ApproveSectorSuggestionDto,
    @Req() req: any,
  ) {
    const reviewerId = req?.user?.id || req?.user?.sub || undefined;
    return this.sectorService.approveSuggestion(id, dto, reviewerId);
  }

  @Post('suggestions/:id/reject')
  @ApiOperation({ summary: 'Reject a sector suggestion (admin)' })
  async rejectSuggestion(
    @Param('id') id: string,
    @Body() dto: RejectSectorSuggestionDto,
    @Req() req: any,
  ) {
    const reviewerId = req?.user?.id || req?.user?.sub || undefined;
    return this.sectorService.rejectSuggestion(id, dto, reviewerId);
  }

}
