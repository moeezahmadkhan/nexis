const { GoogleSpreadsheet } = require('google-spreadsheet');

async function run() {
    const doc = new GoogleSpreadsheet(process.env.AI_SCORING_GOOGLE_SHEET_ID, require('/app/secrets/gcs-key.json'));
    await doc.loadInfo();
    const sheet = doc.sheetsByIndex[0];
    await sheet.loadHeaderRow();
    const rows = await sheet.getRows({ limit: 1000 });
    for (const row of rows) {
        if (row.get('Company') === 'Trissino AI') {
            console.log('Trissino AI row:');
            console.log('P1 D2 Team:', row.get('P1 D2 Team'));
            console.log('P1 Composite:', row.get('P1 Composite'));
        }
    }
}
run().catch(console.error);
