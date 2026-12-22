
import { Client } from 'pg';
import axios from 'axios';
import * as dotenv from 'dotenv';
import * as fs from 'fs';
import * as path from 'path';

// Load .env if exists
dotenv.config();

/**
 * Script to Batch Process Pitch Decks from Live/Dev Database
 * 
 * Usage:
 *   npx ts-node --transpile-only scripts/batch-extract-decks.ts --count
 *   npx ts-node --transpile-only scripts/batch-extract-decks.ts --trigger
 *   npx ts-node --transpile-only scripts/batch-extract-decks.ts --export
 */

// Production Configuration (Fallbacks from research)
const PROD_CONFIG = {
    // These should ideally be in .env but providing fallbacks for convenience
    BACKEND_URL: process.env.BACKEND_URL || "https://silmaril-backend-711505121487.us-central1.run.app",
    ML_API_URL: process.env.ML_API_URL || "https://silmaril-mlend-711505121487.us-central1.run.app",
    ML_CALLBACK_SECRET: process.env.ML_CALLBACK_SECRET || "",
};

console.log("--- Env Debug: batch-extract-decks ---");
console.log("BACKEND_URL (env):", process.env.BACKEND_URL ?? "(not set)");
console.log("ML_API_URL (env):", process.env.ML_API_URL ?? "(not set)");
console.log("ML_CALLBACK_SECRET (env):", process.env.ML_CALLBACK_SECRET ?? "(not set)");
console.log("BACKEND_URL (effective):", PROD_CONFIG.BACKEND_URL);
console.log("ML_API_URL (effective):", PROD_CONFIG.ML_API_URL);
console.log("ML_CALLBACK_SECRET (effective):", PROD_CONFIG.ML_CALLBACK_SECRET);

async function main() {
    const args = process.argv.slice(2);
    const dbUrl = process.env.DATABASE_URL;

    if (!dbUrl) {
        console.error("❌ DATABASE_URL is required in environment variables.");
        process.exit(1);
    }

    const client = new Client({ 
        connectionString: dbUrl,
        ssl: dbUrl.includes('sslmode=require') || dbUrl.includes('35.188.62.153') 
            ? { rejectUnauthorized: false } 
            : false
    });
    await client.connect();
    console.log("✅ Connected to database");

    if (args.includes('--count')) {
        await handleCount(client);
    } else if (args.includes('--trigger')) {
        await handleTrigger(client);
    } else if (args.includes('--export')) {
        await handleExport(client);
    } else if (args.includes('--debug')) {
        await handleDebug(client);
    } else {
        console.log("Usage: Use --count, --trigger, --export, or --debug");
    }

    await client.end();
}

async function handleCount(client: Client) {
    console.log("--- Pitch Deck Statistics ---");
    const res = await client.query(`
        SELECT status, COUNT(*) as count 
        FROM pitch_decks 
        GROUP BY status
    `);
    res.rows.forEach(r => console.log(` - ${r.status}: ${r.count}`));

    const totalRes = await client.query(`SELECT COUNT(*) FROM pitch_decks`);
    const parsedRes = await client.query(`SELECT COUNT(*) FROM pitch_decks WHERE parsed_data_json IS NOT NULL`);
    
    console.log(`Total decks: ${totalRes.rows[0].count}`);
    console.log(`Parsed decks: ${parsedRes.rows[0].count}`);
}

async function handleTrigger(client: Client) {
    console.log("--- Triggering ML Extraction for Missing Data ---");
    
    // Find decks with file_url but no parsed_data_json
    const res = await client.query(`
        SELECT id, file_url, file_name 
        FROM pitch_decks 
        WHERE parsed_data_json IS NULL 
        AND file_url IS NOT NULL
        AND status != 'failed'
    `);

    console.log(`Found ${res.rows.length} decks to trigger.`);

    for (const row of res.rows) {
        console.log(`[${row.id}] Triggering extraction for: ${row.file_name || row.file_url}`);
        
        const form = new URLSearchParams();
        form.append('file_url', row.file_url);
        form.append('deck_id', String(row.id));
        form.append('callback_url', `${PROD_CONFIG.BACKEND_URL}/pitch-deck/ml-callback/${row.id}`);
        form.append('callback_secret', PROD_CONFIG.ML_CALLBACK_SECRET);

        try {
            const mlRes = await axios.post(`${PROD_CONFIG.ML_API_URL}/process-pitch-deck`, form, {
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
            });
            console.log(`  ✅ ML Engine response: ${mlRes.status} ${JSON.stringify(mlRes.data)}`);
        } catch (err: any) {
            console.error(`  ❌ Failed to trigger deck ${row.id}: ${err.message}`);
        }
    }
}

async function handleExport(client: Client) {
    console.log("--- Exporting Parsed Pitch Deck Data ---");

    // Join with deals and startups to get more context
    const res = await client.query(`
        SELECT 
            pd.id as deck_id,
            pd.file_name,
            pd.status as deck_status,
            pd.parsed_data_json,
            d.id as deal_id,
            s.name as startup_name,
            s.website as startup_website,
            s.one_liner as startup_one_liner,
            s.company_summary as startup_summary
        FROM pitch_decks pd
        LEFT JOIN deals d ON d.pitch_deck_id = pd.id
        LEFT JOIN startups s ON d.startup_id = s.id
        WHERE pd.parsed_data_json IS NOT NULL
    `);

    const dataset = res.rows.map(row => ({
        ...row,
        // The parsed_data_json usually contains 'company_name', 'one_liner', 'problem', 'solution', etc.
    }));

    const outputPath = path.join(process.cwd(), 'pitch_deck_dataset.json');
    fs.writeFileSync(outputPath, JSON.stringify(dataset, null, 2));

    console.log(`✅ Exported ${dataset.length} records to ${outputPath}`);
}

async function handleDebug(client: Client) {
    console.log("--- Debugging Database ---");
    
    console.log("\n1. Listing Databases:");
    const dbRes = await client.query("SELECT datname FROM pg_database WHERE datistemplate = false;");
    dbRes.rows.forEach(r => console.log(` - ${r.datname}`));

    console.log("\n2. Listing Tables in current database:");
    const tableRes = await client.query(`
        SELECT table_name 
        FROM information_schema.tables 
        WHERE table_schema = 'public'
        ORDER BY table_name
    `);
    if (tableRes.rows.length === 0) {
        console.log(" ⚠️ No tables found in public schema!");
    }
    tableRes.rows.forEach(r => console.log(` - ${r.table_name}`));

    console.log("\n3. Checking row counts for core tables:");
    const tablesToCheck = ['pitch_decks', 'deals', 'startups'];
    for (const table of tablesToCheck) {
        try {
            const countRes = await client.query(`SELECT COUNT(*) FROM ${table}`);
            console.log(` - ${table}: ${countRes.rows[0].count} rows`);
        } catch (e) {
            console.log(` - ${table}: Table does not exist!`);
        }
    }
}

main().catch(err => {
    console.error("💥 Script failed:", err);
    process.exit(1);
});
