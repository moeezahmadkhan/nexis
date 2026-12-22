const fs = require('fs');
let content = fs.readFileSync('backend/src/stats/stats.service.ts', 'utf8');
content = content.replace(
    /existingAiScore\.updated_at = new Date\(\);\s*await this\.db\.getRepository\(DealScore\)\.save\(existingAiScore\);\s*updatedCount\+\+;/m,
    `existingAiScore.updated_at = new Date();
                        await this.db.getRepository(DealScore).save(existingAiScore);
                        if (updatedItems.length > 0) {
                            await this.db.getRepository(DealScoreItem).save(updatedItems);
                        }
                        updatedCount++;`
);
fs.writeFileSync('backend/src/stats/stats.service.ts', content);
