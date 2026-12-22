// scripts/seed-sectors.ts
import 'reflect-metadata';
import * as fs from 'fs';
import * as path from 'path';
import * as dotenv from 'dotenv';
import { parse } from 'csv-parse/sync';
import { DataSource } from 'typeorm';
import { AppDataSource } from '../src/data-source';
import { Sector } from '../src/sector/entities/sector.entity';
import { SubSector } from '../src/sector/entities/sub-sector.entity';
import { SubSectorKeyword } from '../src/sector/entities/sub-sector-keyword.entity';



dotenv.config();

type Row = {
  Sector: string;
  'Sub-Sector': string;
  Keywords: string;
};

function denorm(s: string): string {
  return s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
}

async function main() {
  const csvPath = process.argv[2] || path.resolve(process.cwd(), 'seed/sectors.csv');
  if (!fs.existsSync(csvPath)) {
    console.error(`CSV not found at: ${csvPath}`);
    process.exit(1);
  }

  const file = fs.readFileSync(csvPath, 'utf8');
  const rows = parse(file, { columns: true, skip_empty_lines: true }) as Row[];

  const ds: DataSource = await AppDataSource.initialize();
  try {
    await ds.transaction(async (trx) => {
      const sectorRepo = trx.getRepository(Sector);
      const subSectorRepo = trx.getRepository(SubSector);
      const keywordRepo = trx.getRepository(SubSectorKeyword);

      let createdSectors = 0;
      let createdSubSectors = 0;
      let createdKeywords = 0;

      for (const r of rows) {
        const sectorName = r.Sector?.trim();
        const subSectorName = r['Sub-Sector']?.trim();
        const keywordsRaw = r.Keywords || '';

        if (!sectorName || !subSectorName) continue;

        const sectorDenorm = denorm(sectorName);
        let sector = await sectorRepo.findOne({ where: { denormalized_name: sectorDenorm } });

        if (!sector) {
          sector = sectorRepo.create({
            name: sectorName,
            denormalized_name: sectorDenorm,
          });
          sector = await sectorRepo.save(sector);
          createdSectors++;
        } else {
          // keep the display name fresh (optional)
          if (sector.name !== sectorName) {
            sector.name = sectorName;
            await sectorRepo.save(sector);
          }
        }

        const subDenorm = denorm(subSectorName);
        let sub = await subSectorRepo.findOne({
          where: { denormalized_name: subDenorm, sector_id: sector.id },
        });

        if (!sub) {
          sub = subSectorRepo.create({
            name: subSectorName,
            denormalized_name: subDenorm,
            sector_id: sector.id,
          });
          sub = await subSectorRepo.save(sub);
          createdSubSectors++;
        } else {
          if (sub.name !== subSectorName) {
            sub.name = subSectorName;
            await subSectorRepo.save(sub);
          }
        }

        // Build existing keyword set (case-insensitive)
        const existing = await keywordRepo.find({ where: { sub_sector_id: sub.id } });
        const existingSet = new Set(existing.map(k => k.keyword.trim().toLowerCase()));

        // Normalize incoming keywords
        const incoming = keywordsRaw
          .split(',')
          .map(s => s.trim())
          .filter(Boolean);

        const toInsert: SubSectorKeyword[] = [];
        for (const kw of incoming) {
          const kLower = kw.toLowerCase();
          if (!existingSet.has(kLower)) {
            toInsert.push(
              keywordRepo.create({
                sub_sector_id: sub.id,
                keyword: kw, // preserve original casing
              })
            );
            existingSet.add(kLower);
          }
        }

        if (toInsert.length) {
          await keywordRepo.save(toInsert);
          createdKeywords += toInsert.length;
        }
      }

      console.log('✅ Seed complete');
      console.log(`  + Sectors created:      ${createdSectors}`);
      console.log(`  + Sub-sectors created:  ${createdSubSectors}`);
      console.log(`  + Keywords created:     ${createdKeywords}`);
    });
  } finally {
    await ds.destroy();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
