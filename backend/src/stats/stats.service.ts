// imports used here:
// google-spreadsheet is ESM-only (via ky); load it only when exporting to avoid startup crash
import type { GoogleSpreadsheetWorksheet } from 'google-spreadsheet';
import { DataSource } from 'typeorm';
import { Startup } from '@/src/startup/entities/startup.entity';
import { Deal } from '@/src/deal/entities/deal.entity';
import { FundingRound } from '@/src/deal/entities/funding-round.entity';
import { DealScore } from '@/src/deal/entities/deal-score.entity';
import { DealScoreItem } from '@/src/deal/entities/deal-score-item.entity';
import { InjectDataSource } from '@nestjs/typeorm';
import { DealReferrer } from '@/src/deal/entities/deal-referrer.entity';
import { GoogleAuth, Impersonated, JWT } from 'google-auth-library';
import { StartupContact } from '@/src/startup/entities/startup-contact.entity';
import { User } from '../user/entities/user.entity';
import { Logger, Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { UserRole } from '@/src/common/enum';
import {
    RoundType,
    FundingInstrument,
    ConvertibleInstrumentType,
    ValuationBasis,
} from '@/src/common/enum';
import { StartupService } from '../startup/startup.service';
import { COUNTRY_CODE_TO_NAME } from '@/src/common/country-names';

@Injectable()
export class StatsService {
    private static readonly SCOPES: string[] = [
        'https://www.googleapis.com/auth/spreadsheets',
        'https://www.googleapis.com/auth/drive.file',
        'https://www.googleapis.com/auth/drive',
    ];
    private readonly log = new Logger(StatsService.name);

    constructor(@InjectDataSource() private readonly db: DataSource) { }

    // ---------------- helpers ----------------
    private money(v?: number | string | null): string {
        if (v === null || v === undefined || v === '') return '';
        const num = typeof v === 'string' ? Number(v) : v;
        if (!isFinite(num as number)) return '';
        return `$${Number(num).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
    }

    private pct(v?: number | null): string {
        if (v === null || v === undefined) return '';
        return `${v}%`;
    }

    private link(text?: string | null): string {
        if (!text) return '';
        return text;
    }

    private first<T>(arr?: T[] | null, pred?: (x: T) => boolean): T | undefined {
        if (!arr?.length) return undefined;
        return pred ? arr.find(pred) : arr[0];
    }

    private normalizeUrl(u?: string | null): string {
        if (!u) return '';
        const s = u.trim();
        if (!s) return '';
        return /^(https?:)?\/\//i.test(s) ? s : `https://${s}`;
    }

    private getInvestorTypeLabel(u?: Partial<User> | null): string {
        const raw = (u as any)?.role_types?.investor?.[0] as string | undefined;
        if (!raw) return '';
        const map: Record<string, string> = {
            'angel': 'Angel',
            'syndicate': 'Syndicate',
            'hnwi_or_family_office': 'HNWI / Family Office',
            'vc_fund': 'VC fund',
        };
        return map[raw] ?? raw;
    }

    private getPitchDeckUrl(deal?: Deal, refs?: DealReferrer[]): string {
        // Prefer the Deal’s pitch deck URL; otherwise fall back to any referrer’s deck URL.
        const fromDeal = (deal as any)?.pitch_deck?.file_url as string | undefined;
        if (fromDeal) return this.normalizeUrl(fromDeal);

        const fromRef = (refs ?? [])
            .map(r => (r as any)?.pitch_deck?.file_url as string | undefined)
            .find(Boolean);
        return this.normalizeUrl(fromRef);
    }

    // map your desired Funding History blocks to RoundType
    private static FUNDING_BLOCKS: Array<{ key: string; type: RoundType }> = [
        { key: 'Pre-Seed', type: RoundType.PRE_SEED },
        { key: 'Seed', type: RoundType.SEED },
        { key: 'Series A', type: RoundType.SERIES_A },
        { key: 'Series B', type: RoundType.SERIES_B },
        { key: 'Series C', type: RoundType.SERIES_C },
        { key: 'Series D', type: RoundType.SERIES_D },
        { key: 'Series E', type: RoundType.SERIES_E },
    ];

    // ---------------- header spec ----------------
    private DEALFLOW_HEADERS = [
        // Basic
        'Startup', 'Country', 'Region', 'One Liner', 'Sector', 'AI Score', 'Investor Score', 'Sub-Sector', 'Keywords',
        'Startup Stage (Actual)', 'Annual Revenue Range (ARR or Annualised Revenue in USD)',
        'Startup Website', 'Startup LinkedIn', 'Pitch deck', 'Startup Dataroom', 'Our Dataroom',
        'Pre-product / Pre-Revenue', 'Founder Tags',

        // Current Fundraising Round
        'Startup Stage (Actual) (Current Round)',
        'Fundraising Amount (USD) (Current Round)',
        'Instrument (Current Round)', 'Instrument Type (Current Round)',
        'Valuation (or Valuation Cap) (Current Round)', 'Discount (Current Round)',

        // Funding History by stage (one set per stage)
        // For each of Pre-Seed..Series E:
        // 'Fundraising Amount (USD) (<stage>)','Instrument (<stage>)','Instrument Type (<stage>)',
        // 'Valuation (or Valuation Cap) (<stage>)','Discount (<stage>)'
        ...StatsService.FUNDING_BLOCKS.flatMap(b => [
            `Fundraising Amount (USD) (${b.key})`,
            `Instrument (${b.key})`,
            `Instrument Type (${b.key})`,
            `Valuation (or Valuation Cap) (${b.key})`,
            `Discount (${b.key})`,
        ]),

        // Deal Source
        'Deal Referrer First Name', 'Deal Referrer Last Name', 'Deal Referrer email',
        'Deal Referrer LinkedIn', 'Deal Referrer', 'Investor Type (Investors only)',

        // Startup Contact Info
        'Startup Contact First Name', 'Startup Contact Last Name', 'Startup Contact email',
        'Startup Founder First Name', 'Startup Founder Last Name',
        'Startup Founder email', 'Startup Founder LinkedIn',

        // Deal Progression
        'Pipeline Stage', 'Verified by Founder', 'Last Updated', 'Notes',
    ];

    // ---------------- AngelSchool layout ----------------
    // The AngelSchool "New Deal Tracker" tab has the same column groups as our DealFlow
    // export, plus extra AngelSchool-only columns interleaved and appended. We never
    // write to those extra columns — we only fill the ones we have data for, leaving
    // the rest untouched so their manual entries (AI Score phases, AI Report, Associate
    // Responsible, Deal Team, AS Notes, Slack channel, etc.) are preserved.
    private ANGELSCHOOL_HEADERS = [
        // Basic (indices 0..15, identical to DEALFLOW_HEADERS 0..15)
        'Startup', 'Country', 'Region', 'One Liner', 'Sector', 'AI Score', 'Investor Score', 'Sub-Sector', 'Keywords',
        'Startup Stage (Actual)', 'Annual Revenue Range (ARR or Annualised Revenue in USD)',
        'Startup Website', 'Startup LinkedIn', 'Pitch deck', 'Startup Dataroom', 'Our Dataroom',

        // AngelSchool-only (indices 16..18) — left blank, no data source
        'AI Score - phase 1 (deck only)',
        'AI Score - phase 2 (deck + dataroom)',
        'AI Report',

        // Resume parity with DealFlow (indices 19..20)
        'Pre-product / Pre-Revenue', 'Founder Tags',

        // Current Round (21..26) — note: 'Stage' instead of our longer label
        'Stage',
        'Fundraising Amount (USD)', 'Instrument', 'Instrument Type',
        'Valuation (or Valuation Cap)', 'Discount',

        // Funding History by stage (27..61) — same 35 cols as DealFlow
        ...StatsService.FUNDING_BLOCKS.flatMap(b => [
            `Fundraising Amount (USD) (${b.key})`,
            `Instrument (${b.key})`,
            `Instrument Type (${b.key})`,
            `Valuation (or Valuation Cap) (${b.key})`,
            `Discount (${b.key})`,
        ]),

        // Deal Source (62..67)
        'Deal Referrer First Name', 'Deal Referrer Last Name', 'Deal Referrer email',
        'Deal Referrer LinkedIn', 'Deal Referrer', 'Investor Type (Investors only)',

        // Startup Contact Info (68..74)
        'Startup Contact First Name', 'Startup Contact Last Name', 'Startup Contact email',
        'Startup Founder First Name', 'Startup Founder Last Name',
        'Startup Founder email', 'Startup Founder LinkedIn',

        // Deal Progression (75..78)
        'Pipeline Stage', 'Verified by Founder', 'Last Updated', 'Notes',

        // AngelSchool-only trailing cols (79..87) — left blank, no data source
        '', '',
        'Associate Responsible', 'Deal Team',
        'Pipeline Stage', 'Last Updated',
        'AS Notes', 'Slack channel ID', 'AI Score Queue',

        // Currency (88) — ISO 4217 code of the startup's deal. Blank when no deal.
        'Currency',
        // Label (89) — editing status label (New, Modified, Done).
        'Label',
    ];

    // 0-based column indices we have data for. Everything else is preserved.
    private static readonly ANGELSCHOOL_OWNED_INDICES: ReadonlySet<number> = new Set<number>([
        ...Array.from({ length: 16 }, (_, i) => i),       // 0..15
        ...Array.from({ length: 60 }, (_, i) => i + 19),  // 19..78
        88,                                                // Currency
        89,                                                // Label
    ]);

    // Convert a DEALFLOW_HEADERS-ordered row (length 76) into an AngelSchool-ordered
    // row (length 89), with `null` placeholders in every column we don't own.
    // The Startup is passed in so we can read fields (e.g. Deal.currency) that the
    // DealFlow row doesn't carry.
    private toAngelSchoolRow(dealFlowRow: any[], s: Startup): any[] {
        const out = new Array<any>(this.ANGELSCHOOL_HEADERS.length).fill(null);
        // Basic 0..15 → 0..15
        for (let i = 0; i <= 15; i++) out[i] = dealFlowRow[i];
        // AngelSchool uses full English country names ('United Kingdom') rather
        // than ISO codes ('GB'). Translate just for this exporter so we don't
        // disturb the existing main/backup export history.
        out[1] = this.resolveCountryName(dealFlowRow[1]);
        // Pre-product / Founder Tags 16..17 → 19..20
        out[19] = dealFlowRow[16];
        out[20] = dealFlowRow[17];
        // Current Round 18..23 → 21..26
        for (let i = 0; i < 6; i++) out[21 + i] = dealFlowRow[18 + i];
        // Funding History 24..58 → 27..61
        for (let i = 0; i < 35; i++) out[27 + i] = dealFlowRow[24 + i];
        // Deal Referrer 59..64 → 62..67
        for (let i = 0; i < 6; i++) out[62 + i] = dealFlowRow[59 + i];
        // Contact + Founder 65..71 → 68..74
        for (let i = 0; i < 7; i++) out[68 + i] = dealFlowRow[65 + i];
        // Deal Progression 72..75 → 75..78
        for (let i = 0; i < 4; i++) out[75 + i] = dealFlowRow[72 + i];
        const deal = this.first<Deal>(s.deals);
        let exportLabel = deal?.label ?? 'New';
        if (deal) {
            const stage = String(deal.diligence_stage ?? '').toLowerCase();
            const isDoneStage = ['closed', 'dropped', 'investment'].includes(stage);
            if (isDoneStage && exportLabel !== 'Modified') {
                exportLabel = 'Done';
            }
        }
        out[88] = deal?.currency ?? null;
        out[89] = exportLabel;
        return out;
    }

    private normalizeStartupName(name?: string | null): string {
        return (name ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
    }

    // Resolves an ISO alpha-2 country code (e.g. 'GB') to the same full English
    // name the Silmaril UI displays (e.g. 'United Kingdom'). Source of truth is
    // frontend/src/lib/country_codes.ts, mirrored at @/src/common/country-names.
    // Returns '' for null/empty inputs so the exporter's "skip empty" rule leaves
    // manual entries untouched. If a code isn't in the map (very rare — would mean
    // we have data the UI couldn't display either), pass the original through.
    private resolveCountryName(code?: string | null): string {
        const raw = (code ?? '').trim();
        if (!raw) return '';
        // Already a full name (>3 chars or contains a space) — pass through so we
        // don't double-translate or break manual entries.
        if (raw.length > 3 || /\s/.test(raw)) return raw;
        return COUNTRY_CODE_TO_NAME[raw.toUpperCase()] ?? raw;
    }

    async getPlatformStats() {
        const userRepo = this.db.getRepository(User);
        const dealRepo = this.db.getRepository(Deal);
        const startupRepo = this.db.getRepository(Startup);

        // users
        const totalUsers = await userRepo.count();

        const founders = await userRepo
            .createQueryBuilder('u')
            .where(':role = ANY(u.roles)', { role: UserRole.STARTUP })
            .getCount();

        const investors = await userRepo
            .createQueryBuilder('u')
            .where(':role = ANY(u.roles)', { role: UserRole.INVESTOR })
            .getCount();

        const connectors = await userRepo
            .createQueryBuilder('u')
            .where(':role = ANY(u.roles)', { role: UserRole.CONNECTOR })
            .getCount();

        // investor type distribution (role_types->'investor' is a jsonb array)
        const investorRoleTypeRows = await this.db.query(`
    SELECT
      COALESCE(it.investor_type, 'unknown') AS investor_type,
      COUNT(*) AS count
    FROM users u
    LEFT JOIN LATERAL (
      SELECT jsonb_array_elements_text(
        CASE
          WHEN jsonb_typeof(u.role_types -> 'investor') = 'array'
          THEN u.role_types -> 'investor'
          ELSE '[]'::jsonb
        END
      ) AS investor_type
    ) it ON TRUE
    WHERE $1 = ANY(u.roles)
    GROUP BY COALESCE(it.investor_type, 'unknown')
    ORDER BY count DESC;
  `, [UserRole.INVESTOR]);

        // deals
        const totalDeals = await dealRepo.count();
        const openToRecommendations = await dealRepo.count({
            where: { open_to_recommendations: true },
        });

        const dealStageRows = await dealRepo
            .createQueryBuilder('d')
            .select(`COALESCE(d.diligence_stage, 'unspecified')`, 'stage')
            .addSelect('COUNT(*)', 'count')
            .groupBy(`COALESCE(d.diligence_stage, 'unspecified')`)
            .getRawMany();

        // startups
        const totalStartups = await startupRepo.count();
        const startupsByRegion = await startupRepo
            .createQueryBuilder('s')
            .select(`COALESCE(s.region, 'unspecified')`, 'region')
            .addSelect('COUNT(*)', 'count')
            .groupBy(`COALESCE(s.region, 'unspecified')`)
            .getRawMany();

        return {
            timestamp: new Date().toISOString(),
            users: {
                total: totalUsers,
                founders,
                investors,
                connectors,
                investorTypeDistribution: investorRoleTypeRows,
            },
            startups: {
                total: totalStartups,
                byRegion: startupsByRegion,
            },
            deals: {
                total: totalDeals,
                openToRecommendations,
                byStage: dealStageRows,
            },
        };
    }


    private async getSheetsAuthClient() {
        const keyFilePath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
        const targetSA = process.env.GOOGLE_SA_CLIENT_EMAIL;

        // Prefer key file with Sheets/Drive scopes (no impersonation) so the same SA used for
        // GCS/dataroom can write to Sheets after the sheets are shared with that SA.
        // Use JWT explicitly so the token is requested with these scopes (avoids ADC fallback with limited scopes).
        if (keyFilePath) {
            const jwt = new JWT({
                keyFile: keyFilePath,
                scopes: StatsService.SCOPES,
            });
            await jwt.authorize();
            return jwt;
        }

        // Fallback: impersonation (requires iam.serviceAccounts.getAccessToken on the VM's identity).
        if (targetSA) {
            const baseAuth = new GoogleAuth({
                scopes: ['https://www.googleapis.com/auth/cloud-platform'],
            });
            const sourceClient = await baseAuth.getClient();
            return new Impersonated({
                sourceClient,
                targetPrincipal: targetSA,
                lifetime: 3600,
                delegates: [],
                targetScopes: StatsService.SCOPES,
            });
        }

        // Default: application default credentials with Sheets/Drive scopes
        const auth = new GoogleAuth({ scopes: StatsService.SCOPES });
        return auth.getClient();
    }

    private formatStage(rt?: RoundType | string | null): string {
        if (!rt) return '';
        const key = String(rt).toLowerCase();

        const map: Record<string, string> = {
            'idea_mvp': 'Idea/MVP',
            'pre_seed': 'Pre-seed',
            'seed': 'Seed',
            'series_a': 'Series A',
            'series_b': 'Series B',
            'series_c': 'Series C',
            'series_d': 'Series D',
            'series_e': 'Series E',
        };

        // fallback: "series_f" -> "Series F"
        return map[key] ?? key.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
    }

    // ---------------- main exporter ----------------
    public async exportDealFlowToSheets() {
        const mainSheetId = process.env.PROD_MAIN_GOOGLE_SHEET_ID;
        const backupSheetId = process.env.PROD_BACKUP_GOOGLE_SHEET_ID;
        if (!mainSheetId || !backupSheetId) {
            return { ok: false, message: 'Missing sheet IDs in environment' };
        }

        // 1) Load all data we need
        const startups = await this.db.getRepository(Startup).find({
            relations: {
                sector: true,
                sub_sector: true,
                deals: {
                    current_round: true,
                    funding_rounds: true,
                    deal_referrers: {
                        investor_user: true,
                    },
                    founder_tags: true,        // will be optional; ignore if empty
                    pitch_deck: true,
                    deal_scores: true,
                },
                startup_contacts: true,
            },
            order: { name: 'ASC' },
        });

        // 2) Build rows
        const rows = startups.map((s) => this.buildDealFlowRow(s));

        // 3) Write to both sheets
        try {
            const authClient = await this.getSheetsAuthClient();

            const write = async (sheetId: string) => {
                const { GoogleSpreadsheet } = await import('google-spreadsheet');
                const authClient = await this.getSheetsAuthClient();

                const doc = new GoogleSpreadsheet(sheetId, authClient as any);
                await doc.loadInfo();

                const desiredTitle = 'DealFlow';
                const norm = (s: string) => s.trim().toLowerCase();

                let sheet: GoogleSpreadsheetWorksheet | null =
                    doc.sheetsByTitle[desiredTitle] ??
                    doc.sheetsByIndex.find(ws => norm(ws.title) === norm(desiredTitle)) ??
                    null;

                if (!sheet) {
                    await doc.addSheet({ title: desiredTitle });
                    await doc.loadInfo();
                    sheet = doc.sheetsByTitle[desiredTitle] ??
                        doc.sheetsByIndex.find(ws => norm(ws.title) === norm(desiredTitle)) ??
                        null;
                    if (!sheet) throw new Error(`Tab "${desiredTitle}" could not be created or found.`);
                }

                // Keep your header on row 3
                await sheet.setHeaderRow(this.DEALFLOW_HEADERS, 3);

                // DO NOT shrink sheet; that would nuke BX+ data.
                // Instead, clear only the A:BW block from row 4 downwards.

                // Compute indices for the range we want to clear:
                // Row 4 is zero-based index 3; BW is column number 75 (A=1) => zero-based 74; endColumnIndex is exclusive => 75.
                const startRowIndex = 3;                // row 4
                const endRowIndex = sheet.rowCount;     // clear down to the current last row
                const startColumnIndex = 0;             // column A (0-based)
                const endColumnIndex = 75;              // exclusive; clears A..BW

                // Load and clear only A4:BW[lastRow]
                await sheet.loadCells({
                    startRowIndex,
                    endRowIndex,
                    startColumnIndex,
                    endColumnIndex,
                });

                for (let r = startRowIndex; r < endRowIndex; r++) {
                    for (let c = startColumnIndex; c < endColumnIndex; c++) {
                        const cell = sheet.getCell(r, c);
                        // Avoid unnecessary updates: only blank out non-empty cells
                        if (cell.value !== null && cell.value !== '') cell.value = null;
                    }
                }
                await sheet.saveUpdatedCells();

                // Now write the fresh rows starting at row 4.
                // Only provide A..BW fields (you already do this) so BX+ is untouched.
                const records = rows.map(r => {
                    const obj: Record<string, any> = {};
                    this.DEALFLOW_HEADERS.forEach((h, i) => (obj[h] = r[i] ?? ''));
                    return obj;
                });

                const chunkSize = 300;
                for (let i = 0; i < records.length; i += chunkSize) {
                    await sheet.addRows(records.slice(i, i + chunkSize));
                }

                this.log.log(`✅ DealFlow overwritten in ${sheetId} (A:BW only, ${rows.length} rows)`);
            };


            await Promise.all([write(mainSheetId), write(backupSheetId)]);
            return { ok: true, message: 'DealFlow exported successfully', count: rows.length };
        } catch (err: any) {
            this.log.error(`❌ Failed to export DealFlow: ${err.message}`);
            return { ok: false, message: `Export failed: ${err.message}` };
        }
    }

    // ---------------- AngelSchool exporter (preserve-mode) ----------------
    //
    // Writes our DealFlow data into the AngelSchool "New Deal Tracker" tab WITHOUT
    // touching:
    //   - The AngelSchool-only columns (AI Score phase 1/2, AI Report, Associate
    //     Responsible, Deal Team, AS Notes, Slack channel ID, AI Score Queue, plus
    //     the duplicated Pipeline Stage / Last Updated and the two unlabeled cols).
    //   - The row 1 / row 2 group headers, or the row 3 column headers.
    //   - Any cell whose computed value would be empty (so we never wipe a manual
    //     entry by writing blank over it).
    //
    @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
    async handleAutoExport() {
        this.log.log('⏰ Triggering automated daily AngelSchool export...');
        try {
            const result = await this.exportDealFlowToAngelSchool();
            if (result.ok) {
                this.log.log(`⏰ Automated daily AngelSchool export completed successfully: ${result.message}`);
            } else {
                this.log.warn(`⚠️ Automated daily AngelSchool export warning: ${result.message}`);
            }
        } catch (err: any) {
            this.log.error(`❌ Automated daily AngelSchool export failed: ${err.message}`);
        }
    }

    @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
    async handleAutoImport() {
        this.log.log('⏰ Triggering automated daily AI Scores import...');
        try {
            const result = await this.importScoresFromAIScoring();
            if (result.ok) {
                this.log.log(`⏰ Automated daily AI Scores import completed successfully: ${result.message}`);
            } else {
                this.log.warn(`⚠️ Automated daily AI Scores import warning: ${result.message}`);
            }
        } catch (err: any) {
            this.log.error(`❌ Automated daily AI Scores import failed: ${err.message}`);
        }
    }

    public async exportDealFlowToAngelSchool() {
        const sheetId = process.env.ANGELSCHOOL_GOOGLE_SHEET_ID;
        if (!sheetId) {
            return { ok: false, message: 'Missing ANGELSCHOOL_GOOGLE_SHEET_ID in environment' };
        }
        const tabTitle = process.env.ANGELSCHOOL_GOOGLE_SHEET_TAB || 'New Deal Tracker';

        // 1) Load DB data (same shape as exportDealFlowToSheets)
        const startups = await this.db.getRepository(Startup).find({
            relations: {
                sector: true,
                sub_sector: true,
                deals: {
                    current_round: true,
                    funding_rounds: true,
                    deal_referrers: { investor_user: true },
                    founder_tags: true,
                    pitch_deck: true,
                    deal_scores: true,
                },
                startup_contacts: true,
            },
            order: { name: 'ASC' },
        });

        // 2) Build AngelSchool-shaped rows keyed by normalized startup name
        const startupMap = new Map<string, Startup>();
        const byName = new Map<string, any[]>();
        for (const s of startups) {
            const normName = this.normalizeStartupName(s.name);
            startupMap.set(normName, s);
            const baseRow = this.buildDealFlowRow(s);
            byName.set(normName, this.toAngelSchoolRow(baseRow, s));
        }

        try {
            const { GoogleSpreadsheet } = await import('google-spreadsheet');
            const authClient = await this.getSheetsAuthClient();
            const doc = new GoogleSpreadsheet(sheetId, authClient as any);
            await doc.loadInfo();

            // 2.1) Maintain the 'Silmaril Dump' tab atomically to prevent VLOOKUP flickering
            let dumpSheet = doc.sheetsByTitle['Silmaril Dump'];
            if (!dumpSheet) {
                dumpSheet = await doc.addSheet({ title: 'Silmaril Dump' });
            }

            // deduplicate headers to prevent duplicate header errors in google-spreadsheet
            const seenHeaders = new Set<string>();
            const uniqueDumpHeaders = this.ANGELSCHOOL_HEADERS.map((h, i) => {
                const trimmed = (h ?? '').trim();
                if (!trimmed) return `Unlabeled_${i}`;
                if (seenHeaders.has(trimmed)) {
                    return `${trimmed}_${i}`;
                }
                seenHeaders.add(trimmed);
                return trimmed;
            });

            const dumpRows = Array.from(byName.values());
            const neededRows = dumpRows.length + 1; // 1 header row + data rows
            
            // Resize sheet to exactly the size we need. This deletes any extra trailing rows instantly.
            await dumpSheet.resize({
                rowCount: neededRows,
                columnCount: uniqueDumpHeaders.length,
            });

            // Load all cells in the sheet (now precisely limited to only the rows we need)
            await dumpSheet.loadCells({
                startRowIndex: 0,
                endRowIndex: neededRows,
                startColumnIndex: 0,
                endColumnIndex: uniqueDumpHeaders.length,
            });

            // Update headers (row 0)
            for (let c = 0; c < uniqueDumpHeaders.length; c++) {
                const cell = dumpSheet.getCell(0, c);
                if (cell.value !== uniqueDumpHeaders[c]) {
                    cell.value = uniqueDumpHeaders[c];
                }
            }

            // Update data rows (row 1 onwards)
            for (let r = 0; r < dumpRows.length; r++) {
                const rowData = dumpRows[r];
                // Resolve the startup object so we can check the DB label for column 89
                const dumpStartupName = this.normalizeStartupName(String(rowData[0] ?? ''));
                const dumpStartup = startupMap.get(dumpStartupName);
                const dumpDeal = dumpStartup ? this.first<Deal>(dumpStartup.deals) : null;

                for (let c = 0; c < uniqueDumpHeaders.length; c++) {
                    const cell = dumpSheet.getCell(r + 1, c);
                    const newVal = rowData[c] ?? '';
                    const currentVal = cell.value ?? '';

                    // Column 89 (Label): preserve existing 'Done' in the Dump unless the DB
                    // deal has been explicitly modified — that is what "New Deal Tracker"
                    // VLOOKUPs from, so overwriting it here is what caused the reversion.
                    if (c === 89) {
                        const currentIsDone = String(currentVal).trim().toLowerCase() === 'done';
                        if (currentIsDone && dumpDeal?.label !== 'Modified') {
                            // Keep 'Done' — do not overwrite
                            continue;
                        }
                    }

                    if (String(currentVal) !== String(newVal)) {
                        cell.value = newVal;
                    }
                }
            }

            await dumpSheet.saveUpdatedCells();

            // Silmaril data is maintained ONLY in the 'Silmaril Dump' tab. Writing it
            // into the main tracker tab (row updates + new-deal appends) is opt-in via
            // env, so AngelSchool's front page stays clean unless they explicitly want
            // the auto-populated tracker. Set ANGELSCHOOL_WRITE_MAIN_TAB=true to enable.
            const writeMainTab = process.env.ANGELSCHOOL_WRITE_MAIN_TAB === 'true';
            if (!writeMainTab) {
                this.log.log(
                    `✅ AngelSchool: Silmaril Dump updated with ${dumpRows.length} row(s); main tab "${tabTitle}" left untouched (set ANGELSCHOOL_WRITE_MAIN_TAB=true to populate it)`,
                );
                return {
                    ok: true,
                    message: `Silmaril Dump updated: ${dumpRows.length} rows. Main tab "${tabTitle}" untouched.`,
                    updated: 0,
                    appended: 0,
                    count: byName.size,
                };
            }

            const norm = (s: string) => s.trim().toLowerCase();
            const sheet =
                doc.sheetsByTitle[tabTitle] ??
                doc.sheetsByIndex.find(ws => norm(ws.title) === norm(tabTitle));

            if (!sheet) {
                return {
                    ok: false,
                    message: `Tab "${tabTitle}" not found in AngelSchool sheet. ` +
                        `Set ANGELSCHOOL_GOOGLE_SHEET_TAB to override.`,
                };
            }

            const HEADER_ROW_INDEX = 2;       // row 3 (0-based) — AngelSchool's column headers
            const FIRST_DATA_ROW = 3;         // row 4 (0-based) — first data row
            const OWNED_COL_COUNT = this.ANGELSCHOOL_HEADERS.length; // 88 — we load this wide to find appendable cells but only write owned cells

            // 3) Find last used row by scanning column A only (cheap even with large rowCount)
            await sheet.loadCells({
                startRowIndex: FIRST_DATA_ROW,
                endRowIndex: sheet.rowCount,
                startColumnIndex: 0,
                endColumnIndex: 1,
            });

            let lastUsedRow = FIRST_DATA_ROW - 1; // -1 means no rows yet
            const nameToRow = new Map<string, number>();
            for (let r = FIRST_DATA_ROW; r < sheet.rowCount; r++) {
                const cell = sheet.getCell(r, 0);
                const v = cell.value;
                if (v !== null && v !== '' && v !== undefined) {
                    lastUsedRow = r;
                    nameToRow.set(this.normalizeStartupName(String(v)), r);
                }
            }

            // 4) Partition: updates (existing rows) vs appends (new rows)
            const updates: Array<{ rowIndex: number; row: any[] }> = [];
            const appends: any[][] = [];
            for (const [name, row] of byName) {
                const existing = nameToRow.get(name);
                if (existing !== undefined) {
                    updates.push({ rowIndex: existing, row });
                } else {
                    appends.push(row);
                }
            }

            // 5) Load the full data range we'll touch, then write owned, non-empty cells only
            const appendStart = lastUsedRow + 1 < FIRST_DATA_ROW ? FIRST_DATA_ROW : lastUsedRow + 1;
            const neededEndRow = appendStart + appends.length;

            if (sheet.rowCount < neededEndRow || sheet.columnCount < OWNED_COL_COUNT) {
                await sheet.resize({
                    rowCount: Math.max(sheet.rowCount, neededEndRow),
                    columnCount: Math.max(sheet.columnCount, OWNED_COL_COUNT),
                });
            }

            await sheet.loadCells({
                startRowIndex: FIRST_DATA_ROW,
                endRowIndex: neededEndRow,
                startColumnIndex: 0,
                endColumnIndex: OWNED_COL_COUNT,
            });

            // Idempotently write the 'Currency' header label into row 3, column CK
            // (88). Every other header cell is left untouched so AngelSchool's
            // group/section headers in row 1 + their custom column labels in row 3
            // remain exactly as they had them. We only own this one new column.
            const CURRENCY_COL = 88;
            const CURRENCY_HEADER_LABEL = 'Currency';
            await sheet.loadCells({
                startRowIndex: HEADER_ROW_INDEX,
                endRowIndex: HEADER_ROW_INDEX + 1,
                startColumnIndex: CURRENCY_COL,
                endColumnIndex: CURRENCY_COL + 1,
            });
            const headerCell = sheet.getCell(HEADER_ROW_INDEX, CURRENCY_COL);
            if (headerCell.value !== CURRENCY_HEADER_LABEL) {
                headerCell.value = CURRENCY_HEADER_LABEL;
            }

            let actualUpdatedRowsCount = 0;

            const writeRow = (rowIndex: number, row: any[], isAppend: boolean) => {
                let rowModified = false;
                
                // Column A (index 0) must be the actual Startup Name value (not a formula)
                const nameCell = sheet.getCell(rowIndex, 0);
                if (nameCell.value !== row[0]) {
                    nameCell.value = row[0];
                    rowModified = true;
                }

                const normFormula = (f: string | null | undefined) => (f ?? '').replace(/\s+/g, '').toUpperCase();

                for (const c of StatsService.ANGELSCHOOL_OWNED_INDICES) {
                    if (c === 0) continue;
                    
                    const cell = sheet.getCell(rowIndex, c);
                    const expectedFormula = this.getVLookupFormula(rowIndex, c);
                    
                    // Preserve manual edits: if the cell has a value but no formula, skip overwriting
                    let isManualEdit = cell.value !== null && cell.value !== '' && !cell.formula;
                    
                    // If the sheet cell is marked 'Done', we don't touch it, unless values are changed (DB label is 'Modified')
                    const isDoneVal = String(cell.value ?? '').trim().toLowerCase() === 'done';
                    if (c === 89 && isDoneVal) {
                        const startupName = this.normalizeStartupName(row[0]);
                        const startupObj = startupMap.get(startupName);
                        const deal = startupObj ? this.first<Deal>(startupObj.deals) : null;
                        if (deal?.label === 'Modified') {
                            isManualEdit = false; // Force overwrite to 'Modified'
                        } else {
                            isManualEdit = true; // Force preserve the 'Done' state
                        }
                    }
                    
                    if (c === 89) {
                        this.log.log(`[DEBUG_LABEL] Row ${rowIndex} (${row[0]}): value="${cell.value}", formula="${cell.formula}", isDoneVal=${isDoneVal}, isManualEdit=${isManualEdit}`);
                    }
                    
                    if (!isManualEdit && normFormula(cell.formula) !== normFormula(expectedFormula)) {
                        cell.formula = expectedFormula;
                        rowModified = true;
                    }
                }

                if (rowModified && !isAppend) {
                    actualUpdatedRowsCount++;
                }
            };

            for (const { rowIndex, row } of updates) writeRow(rowIndex, row, false);
            for (let i = 0; i < appends.length; i++) writeRow(appendStart + i, appends[i], true);

            await sheet.saveUpdatedCells();

            this.log.log(
                `✅ AngelSchool: updated ${actualUpdatedRowsCount} row(s), appended ${appends.length} row(s) in ${sheetId} ("${tabTitle}")`,
            );
            return {
                ok: true,
                message: `AngelSchool export complete: ${actualUpdatedRowsCount} updated, ${appends.length} appended`,
                updated: actualUpdatedRowsCount,
                appended: appends.length,
                count: byName.size,
            };
        } catch (err: any) {
            this.log.error(`❌ Failed AngelSchool export: ${err.message}`);
            return { ok: false, message: `Export failed: ${err.message}` };
        }
    }

    private getVLookupFormula(rowIndex: number, colIndex: number): string {
        const sheetsRow = rowIndex + 1; // 1-based row number
        const sheetsCol = colIndex + 1; // 1-based column index in Silmaril Dump
        return `=IFERROR(VLOOKUP($A${sheetsRow}, 'Silmaril Dump'!$A:$ZZ, ${sheetsCol}, FALSE), "")`;
    }

    private getEffectiveAnnualRevenueRange(s: Startup): string {
        const metrics = s.metrics as any;
        const rows = metrics?.rows ?? [];
        
        let currentYearRevenue: number | null = null;
        
        if (rows.length > 0) {
            const nowYear = new Date().getFullYear();
            const toNum = (v: any): number | null => {
                if (v == null) return null;
                if (typeof v === 'object') {
                    return v.value_usd ?? v.value ?? null;
                }
                const n = typeof v === 'number' ? v : Number(v);
                return Number.isFinite(n) ? n : null;
            };

            const current = rows.find((r: any) => r.year === nowYear && r.cells?.Revenue != null);
            const currentVal = current ? toNum(current.cells.Revenue) : null;
            if (currentVal != null) {
                currentYearRevenue = currentVal;
            } else {
                const latestActual = [...rows]
                    .filter((r: any) => r.is_projection === false && r.cells?.Revenue != null)
                    .sort((a: any, b: any) => (b.year ?? -Infinity) - (a.year ?? -Infinity))[0];
                if (latestActual) {
                    currentYearRevenue = toNum(latestActual.cells.Revenue);
                }
            }
        }

        if (currentYearRevenue != null && currentYearRevenue > 0) {
            return this.mapARRRange(currentYearRevenue);
        } else if (currentYearRevenue === 0 && s.is_pre_product !== true) {
            return '0 - $100k';
        } else if (currentYearRevenue === 0) {
            return 'Pre-revenue';
        }

        return s.annual_revenue_usd ?? 'Pre-revenue';
    }

    private mapARRRange(v?: number | string | null): string {
        if (!v) return 'Pre-revenue';

        const num = typeof v === 'string'
            ? Number(v.replace(/[^0-9.]/g, ''))
            : v;

        if (!isFinite(num)) return 'Pre-revenue';
        if (num < 100_000) return '0 - $100k';
        if (num < 300_000) return '$100k - $300k';
        if (num < 1_000_000) return '$300k - $1M';
        if (num < 3_000_000) return '$1M - $3M';
        if (num < 10_000_000) return '$3M - $10M';
        if (num < 25_000_000) return '$10M - $25M';
        if (num < 50_000_000) return '$25M - $50M';
        if (num < 100_000_000) return '$50M - $100M';
        return '$100M+';
    }


    private formatPipelineStage(stage?: string | null): string {
        if (!stage) return '';
        const map: Record<string, string> = {
            'new': 'New',
            'in_review': 'In Review',
            'in_diligence': 'In Diligence',
            'funding': 'Funding',
            'investment': 'Investment',
            'closed': 'Closed',
            'dropped': 'Dropped',
        };
        return map[String(stage).toLowerCase()] ?? stage;
    }


    // ---------------- row builder ----------------
    private buildDealFlowRow(s: Startup): any[] {
        const deal = this.first<Deal>(s.deals); // if multiple deals per startup, pick the first; adjust if needed
        const sectorName = s.sector?.name ?? '';
        const subSectorName = s.sub_sector?.name ?? '';

        const latestScore = (origin: 'ai' | 'investor') => {
            return (deal?.deal_scores ?? [])
                .filter(ds => ds.origin === origin && ds.overall_score != null)
                .sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0]
                ?.overall_score ?? '';
        };
        const aiScore = latestScore('ai');
        const investorScore = latestScore('investor');

        // Keywords: from sub-sector keywords or startup.tags
        const keywords = (s.sub_sector as any)?.keywords?.join(', ') ??
            (s.tags?.join(', ') ?? '');

        // founder tags (Deal founder_tags may be entity with .name or .label)
        const founderTags = (deal?.founder_tags ?? [])
            .map((t: any) => t?.label ?? t?.name)
            .filter(Boolean)
            .join(', ');

        // current round (from deal.current_round)
        const cr = deal?.current_round;
        const currentRoundStage = this.formatStage(cr?.round_type);

        const currentRoundAmount = this.money(cr?.fundraising_amount_usd);
        const currentInstrument = cr?.instrument ? String(cr.instrument).replace(/_/g, ' ') : '';
        const currentInstrType = cr?.instrument_type ? String(cr.instrument_type).replace(/_/g, ' ') : '';
        const currentValOrCap =
            cr?.instrument === FundingInstrument.CONVERTIBLE_FINANCING
                ? this.money(cr?.valuation_cap_usd)
                : this.money(cr?.valuation_amount_usd);
        const currentDiscount =
            cr?.instrument === FundingInstrument.CONVERTIBLE_FINANCING
                ? this.pct(cr?.discount_percent as number)
                : '';

        // funding history map by stage (most recent for each stage)
        const stageMap = new Map<RoundType, FundingRound>();
        (deal?.funding_rounds ?? [])
            .filter(fr => !!fr.round_type)
            .sort((a, b) => (new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()))
            .forEach(fr => { if (!stageMap.has(fr.round_type!)) stageMap.set(fr.round_type!, fr); });

        const fundingHistoryCells: string[] = [];
        for (const block of StatsService.FUNDING_BLOCKS) {
            const fr = stageMap.get(block.type);
            const amount = this.money(fr?.fundraising_amount_usd);
            const instr = fr?.instrument ? String(fr.instrument).replace(/_/g, ' ') : '';
            const instrType = fr?.instrument_type ? String(fr.instrument_type).replace(/_/g, ' ') : '';
            const valOrCap =
                fr?.instrument === FundingInstrument.CONVERTIBLE_FINANCING
                    ? this.money(fr?.valuation_cap_usd)
                    : this.money(fr?.valuation_amount_usd);
            const disc =
                fr?.instrument === FundingInstrument.CONVERTIBLE_FINANCING
                    ? this.pct(fr?.discount_percent as number)
                    : '';
            fundingHistoryCells.push(amount, instr, instrType, valOrCap, disc);
        }

        // Choose most relevant referrer (current-deck first, else most recent)
        const ref = (deal?.deal_referrers ?? [])
            .slice()
            .sort((a, b) =>
                new Date(b.invited_at ?? b.updated_at ?? 0).getTime()
                - new Date(a.invited_at ?? a.updated_at ?? 0).getTime()
            )[0];

        const inv = ref?.investor_user; // ✅ now populated from users table

        // Deal Referrer First/Last/Email/LinkedIn → the INVESTOR who invited
        const refFirst = inv?.first_name ?? '';
        const refLast = inv?.last_name ?? '';
        const refEmail = inv?.email ?? '';
        const refLinkedIn = this.normalizeUrl(inv?.user_linkedin ?? inv?.organization_linkedin ?? '');

        // “Deal Referrer” (single text col) → the invited founder’s email ONLY
        const refDisplay = ref?.founder_email ?? '';

        // Investor Type from user.role_types.investor
        const investorType = this.getInvestorTypeLabel(inv);


        // Pitch deck + dataroom links
        const pitchDeckLink = this.getPitchDeckUrl(deal, deal?.deal_referrers);
        const startupDR = s.startup_dataroom_url;
        const ourDR = s.our_dataroom_url;

        // Startup contact info — choose a “main” non-founder, and a founder (if any)
        const founderContact = (s.startup_contacts ?? []).find(c => c.founder === true) as StartupContact | undefined;
        const nonFounderContact = (s.startup_contacts ?? []).find(c => !c.founder) as StartupContact | undefined;

        // pipeline and verification
        const pipelineStage = this.formatPipelineStage(deal?.diligence_stage);
        const verifiedByFounder = s.founder_user_id ? 'Yes' : 'No';

        // last updated — max of startup/deal/current round/funding rounds/contact changes
        const dates: Date[] = [
            s.updated_at,
            deal?.updated_at as any,
            deal?.current_round?.updated_at as any,
            ...(deal?.funding_rounds ?? []).map(fr => fr.updated_at),
            ...(s.startup_contacts ?? []).map(c => c.updated_at),
        ].filter(Boolean) as Date[];
        const lastUpdated = dates.length ? new Date(Math.max(...dates.map(d => +d))) : null;

        // notes — you can fill from wherever you store notes; leaving blank here
        const notes = '';

        const startupStage = this.formatStage(deal?.current_round?.round_type);
        // Assemble row (must follow this.DEALFLOW_HEADERS order)
        return [
            // Basic
            s.name ?? '',
            s.country ?? '',
            s.region ?? '',
            s.one_liner ?? '',
            sectorName,
            aiScore,
            investorScore,
            subSectorName,
            keywords,
            startupStage,
            this.getEffectiveAnnualRevenueRange(s),
            this.normalizeUrl(s.website),
            this.normalizeUrl(s.linkedin_url),
            this.link(pitchDeckLink) || '[Pitch deck link within Dataroom]',
            startupDR,
            ourDR,
            s.is_pre_product === true ? 'Yes' : (s.is_pre_product === false ? 'No' : ''),
            founderTags,

            // Current Round
            currentRoundStage,
            currentRoundAmount,
            currentInstrument,
            currentInstrType,
            currentValOrCap,
            currentDiscount,

            // Funding History blocks
            ...fundingHistoryCells,

            // Deal Source
            refFirst,
            refLast,
            refEmail,
            refLinkedIn,
            refDisplay,
            investorType,

            // Startup Contact Info (non-founder first, then founder)
            nonFounderContact?.first_name ?? '',
            nonFounderContact?.last_name ?? '',
            nonFounderContact?.email ?? '',
            founderContact?.first_name ?? '',
            founderContact?.last_name ?? '',
            founderContact?.email ?? '',
            founderContact?.linkedin_url ?? '',

            pipelineStage,
            verifiedByFounder,
            lastUpdated ? lastUpdated.toISOString().slice(0, 10) : '',
            notes,
        ];
    }

    private cleanName(n: string): string {
        return (n ?? '').trim().toLowerCase()
            .replace(/\s+/g, ' ')
            .replace(/\b(ai|inc|llc|ltd|co|corp|corporation|group|tech|technologies)\b/gi, '')
            .replace(/[^a-z0-9]/gi, '')
            .trim();
    }

    private calculateCompleteness(deal: Deal): number {
        const metrics = deal.startup?.metrics;
        const currentRound = deal.current_round;
        const NOW_YEAR = new Date().getFullYear();

        const isFilled = (val: any) => !!(val?.toString()?.trim()?.length > 0);

        const getMetricCompleteness = (labels: string[]): number => {
            if (!metrics?.rows) return 0;
            let maxWeight = 0;
            metrics.rows.forEach((r: any) => {
                const hasValue = labels.some(label => {
                    const val = r.cells && r.cells[label];
                    return (typeof val === 'number' && !isNaN(val)) || (isFilled(val) && val !== "-");
                });

                if (hasValue) {
                    const year = Number(r.year);
                    if (year === NOW_YEAR) maxWeight = Math.max(maxWeight, 1.0);
                    else if (year === NOW_YEAR - 1) maxWeight = Math.max(maxWeight, 0.8);
                    else if (year < NOW_YEAR - 1) maxWeight = Math.max(maxWeight, 0.4);
                }
            });
            return maxWeight;
        };

        // Traction fields (Total Weight: 60)
        const tractionFields = [
            { labels: ['ARR'], weight: 1 },
            { labels: ['Growth %', 'Revenue Growth'], weight: 1 },
            { labels: ['Gross Margin %', 'Gross Margin'], weight: 1 },
            { labels: ['LTV', 'LTV (USD $)'], weight: 1 },
            { labels: ['CAC', 'CAC (USD $)'], weight: 1 },
            { labels: ['NRR %', 'NRR'], weight: 1 },
        ];

        let tractionScore = 0;
        tractionFields.forEach(f => {
            tractionScore += getMetricCompleteness(f.labels);
        });
        const tractionPercent = (tractionScore / tractionFields.length) * 60;

        // Terms fields (Total Weight: 40)
        const termsFields = [
            { isComplete: !!currentRound?.fundraising_amount_usd },
            { isComplete: isFilled(currentRound?.instrument) || isFilled(currentRound?.instrument_type) },
            { isComplete: !!currentRound?.valuation_amount_usd || !!currentRound?.valuation_cap_usd },
        ];

        let termsScore = 0;
        termsFields.forEach(f => {
            if (f.isComplete) termsScore += 1;
        });
        const termsPercent = (termsScore / termsFields.length) * 40;

        return Math.round(tractionPercent + termsPercent);
    }

    public async importScoresFromAIScoring() {
        const sheetId = process.env.AI_SCORING_GOOGLE_SHEET_ID;
        if (!sheetId) {
            return { ok: false, message: 'Missing AI_SCORING_GOOGLE_SHEET_ID in environment' };
        }

        try {
            const { GoogleSpreadsheet } = await import('google-spreadsheet');
            const authClient = await this.getSheetsAuthClient();
            const doc = new GoogleSpreadsheet(sheetId, authClient as any);
            await doc.loadInfo();

            const sheet = doc.sheetsByIndex[0];
            await sheet.loadHeaderRow();
            const rows = await sheet.getRows({ limit: 1000 });
            this.log.log(`[ImportScores] Sheet headers: ${sheet.headerValues.join(' | ')}`);

            // Fetch all deals with startup, deal_scores AND their nested items loaded.
            // Without `deal_scores: { items: true }`, existingAiScore.items is always undefined,
            // causing new items to be created on every import run and overwriting existing rationale.
            const deals = await this.db.getRepository(Deal).find({
                relations: {
                    startup: true,
                    deal_scores: { items: true },
                    current_round: true,
                }
            });

            let matchedCount = 0;
            let updatedCount = 0;
            let createdCount = 0;
            let skippedCount = 0;
            let nilledCount = 0;
            const details: string[] = [];

            // Deals that received a valid composite score from the sheet on this run.
            // Any deck NOT in this set with an existing AI score is nil-ed out below,
            // because the sheet is the sole source of truth for AI scores.
            const scoredDealIds = new Set<string>();

            // Map deals by clean company name
            const cleanNameToDeal = new Map<string, Deal>();
            for (const d of deals) {
                if (d.startup?.name) {
                    cleanNameToDeal.set(this.cleanName(d.startup.name), d);
                }
            }

            for (const row of rows) {
                const companyName = row.get('Company');
                if (!companyName) continue;

                const cleanCompany = this.cleanName(companyName);
                const deal = cleanNameToDeal.get(cleanCompany);

                if (!deal) {
                    skippedCount++;
                    details.push(`Skipped "${companyName}": No matching startup found in database`);
                    continue;
                }

                matchedCount++;

                // Prefer P2 Composite, fall back to P1 Composite
                const p2Raw = row.get('P2 Composite');
                const p1Raw = row.get('P1 Composite');
                const scoreRaw = (p2Raw !== undefined && p2Raw !== null && p2Raw !== '') ? p2Raw : p1Raw;

                if (scoreRaw === undefined || scoreRaw === null || scoreRaw === '') {
                    skippedCount++;
                    details.push(`Skipped "${companyName}": No composite score found in sheet`);
                    continue;
                }

                const scoreVal = parseFloat(String(scoreRaw));
                if (isNaN(scoreVal)) {
                    skippedCount++;
                    details.push(`Skipped "${companyName}": Invalid composite score "${scoreRaw}"`);
                    continue;
                }

                // Scale score from 0-10 float to 0-100 integer
                const finalScore = Math.max(0, Math.min(100, Math.round(scoreVal * 10)));

                // Calculate completeness and completeness boost to determine base_score
                const completeness = this.calculateCompleteness(deal);
                const boost = Math.round(completeness * 0.1);
                const baseScore = Math.max(0, finalScore - boost);

                // This deck has a valid score in the sheet — keep its AI score.
                scoredDealIds.add(deal.id);

                const existingAiScore = (deal.deal_scores ?? [])
                    .filter(ds => ds.origin === 'ai' && ds.status === 'completed')
                    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0];

                const categories = [
    { key: 'traction',       label: 'Traction',          colSuffix: 'D1 Traction',      rationaleSuffix: 'D1 Traction Rationale' },
    { key: 'team',           label: 'Team',               colSuffix: 'D2 Team',           rationaleSuffix: 'D2 Team Rationale' },
    { key: 'business',       label: 'Business Model',     colSuffix: 'D3 Business',       rationaleSuffix: 'D3 Business Rationale' },
    { key: 'market',         label: 'Market',             colSuffix: 'D4 Market',         rationaleSuffix: 'D4 Market Rationale' },
    { key: 'unit_economics', label: 'Unit Economics',     colSuffix: 'D5 Unit Econ',      rationaleSuffix: 'D5 Unit Econ Rationale' },
    { key: 'valuation',      label: 'Exit / Valuation',  colSuffix: 'D6 Exit',           rationaleSuffix: 'D6 Exit Rationale' },
    { key: 'defensibility',  label: 'Defensibility',      colSuffix: 'D7 Defensibility',  rationaleSuffix: 'D7 Defensibility Rationale' },
    { key: 'signals',        label: 'Signals',            colSuffix: 'D8 Signals',        rationaleSuffix: 'D8 Signals Rationale' },
    { key: 'governance',     label: 'Governance',         colSuffix: 'D9 Governance',     rationaleSuffix: 'D9 Governance Rationale' },
];

                // Helper: try multiple column name patterns to find rationale text.
                // This handles variation in sheet column naming (with/without prefix, spaces, etc.)
                const getRationale = (row: any, prefix: string, cat: typeof categories[0]): string | null => {
                    const candidates = [
                        `${prefix} ${cat.rationaleSuffix}`,          // e.g. "P1 D1 Traction Rationale"
                        `${prefix} ${cat.colSuffix} Rationale`,       // e.g. "P1 D1 Traction Rationale"
                        `${cat.rationaleSuffix}`,                     // e.g. "D1 Traction Rationale"
                        `${cat.colSuffix} Rationale`,                 // e.g. "D1 Traction Rationale"
                        `${prefix} ${cat.colSuffix} rationale`,       // lowercase variant
                        `${cat.label} Rationale`,                     // e.g. "Traction Rationale"
                        `${cat.label} rationale`,                     // e.g. "traction rationale"
                    ];
                    for (const col of candidates) {
                        const val = row.get(col);
                        if (val != null && String(val).trim() !== '') {
                            return String(val).trim();
                        }
                    }
                    return null;
                };



                const prefix = (p2Raw !== undefined && p2Raw !== null && p2Raw !== '') ? 'P2' : 'P1';

                if (existingAiScore) {
                    let needsUpdate = existingAiScore.overall_score !== finalScore || existingAiScore.base_score !== baseScore;
                    const prevScore = existingAiScore.overall_score;

                    existingAiScore.overall_score = finalScore;
                    existingAiScore.base_score = baseScore;
                    existingAiScore.completeness_score = completeness;

                    const updatedItems: DealScoreItem[] = [];
                    for (const cat of categories) {
                        const colName = `${prefix} ${cat.colSuffix}`;
                        const catRaw = row.get(colName);
                        let catScore = 0;
                        if (catRaw !== undefined && catRaw !== null && catRaw !== '') {
                            const val = parseFloat(String(catRaw));
                            if (!isNaN(val)) {
                                catScore = Math.max(0, Math.min(100, Math.round(val * 10)));
                            }
                        }

                        // Pull LLM rationale — tries multiple column name patterns
                        // so we find it regardless of exact sheet column naming.
                        const sheetRationale = getRationale(row, prefix, cat);

                        let item = (existingAiScore.items || []).find(it => it.category_key === cat.key);
                        if (!item) {
                            item = this.db.getRepository(DealScoreItem).create({
                                deal_score_id: existingAiScore.id,
                                category_key: cat.key,
                                category_label: cat.label,
                                score: catScore,
                                reason: sheetRationale ?? '',
                            });
                            needsUpdate = true;
                        } else {
                            if (item.score !== catScore) {
                                item.score = catScore;
                                needsUpdate = true;
                            }
                            // Only update reason if the sheet provides new content
                            if (sheetRationale !== null && item.reason !== sheetRationale) {
                                item.reason = sheetRationale;
                                needsUpdate = true;
                            }
                            item.category_label = cat.label;
                        }
                        updatedItems.push(item);
                    }

                    if (needsUpdate) {
                        existingAiScore.items = updatedItems;
                        existingAiScore.updated_at = new Date();
                        await this.db.getRepository(DealScore).save(existingAiScore);
                        if (updatedItems.length > 0) {
                            await this.db.getRepository(DealScoreItem).save(updatedItems);
                        }
                        updatedCount++;
                        details.push(`Updated "${companyName}" overall score to ${finalScore} (was ${prevScore}, completeness: ${completeness}%) and category scores`);
                    } else {
                        skippedCount++;
                        details.push(`Skipped "${companyName}": Score already matches (${finalScore})`);
                    }
                } else {
                    const newScore = this.db.getRepository(DealScore).create({
                        deal_id: deal.id,
                        origin: 'ai',
                        status: 'completed',
                        overall_score: finalScore,
                        base_score: baseScore,
                        completeness_score: completeness,
                    });

                    const newItems: DealScoreItem[] = [];
                    for (const cat of categories) {
                        const colName = `${prefix} ${cat.colSuffix}`;
                        const catRaw = row.get(colName);
                        let catScore = 0;
                        if (catRaw !== undefined && catRaw !== null && catRaw !== '') {
                            const val = parseFloat(String(catRaw));
                            if (!isNaN(val)) {
                                catScore = Math.max(0, Math.min(100, Math.round(val * 10)));
                            }
                        }
                        // Pull LLM rationale — tries multiple column name patterns
                        const sheetRationale = getRationale(row, prefix, cat) ?? '';


                        const item = this.db.getRepository(DealScoreItem).create({
                            category_key: cat.key,
                            category_label: cat.label,
                            score: catScore,
                            reason: sheetRationale,
                        });
                        newItems.push(item);
                    }

                    newScore.items = newItems;
                    await this.db.getRepository(DealScore).save(newScore);
                    createdCount++;
                    details.push(`Created new AI score of ${finalScore} for "${companyName}" (completeness: ${completeness}%) and category scores`);
                }
            }

            // Nil out AI scores for any deck that did NOT receive a valid composite
            // score from the sheet on this run. This covers both decks absent from the
            // sheet entirely and decks present with a blank/invalid score cell. The
            // sheet is the sole source of truth, so anything not backed by it is removed.
            const scoresToDelete: DealScore[] = [];
            for (const d of deals) {
                if (scoredDealIds.has(d.id)) continue;
                const aiScores = (d.deal_scores ?? []).filter(ds => ds.origin === 'ai');
                if (aiScores.length === 0) continue;
                scoresToDelete.push(...aiScores);
                nilledCount++;
                details.push(`Nilled "${d.startup?.name ?? d.id}": no score in sheet — removed AI score`);
            }
            if (scoresToDelete.length > 0) {
                // deal_score_items are removed automatically via onDelete: CASCADE.
                await this.db.getRepository(DealScore).remove(scoresToDelete);
            }

            this.log.log(`✅ Import complete. Matched: ${matchedCount}, Updated: ${updatedCount}, Created: ${createdCount}, Skipped: ${skippedCount}, Nilled: ${nilledCount}`);

            return {
                ok: true,
                message: `Import complete: ${updatedCount} updated, ${createdCount} created, ${skippedCount} skipped, ${nilledCount} nilled`,
                matchedCount,
                updatedCount,
                createdCount,
                skippedCount,
                nilledCount,
                details,
            };
        } catch (err: any) {
            this.log.error(`❌ Failed to import AI scores: ${err.message}`);
            return {
                ok: false,
                message: `Import failed: ${err.message}`,
            };
        }
    }
}
