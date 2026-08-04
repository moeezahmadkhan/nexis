
import { Client } from 'pg';
import * as bcrypt from 'bcryptjs';

async function bootstrap() {
  const connectionString = 'postgresql://nexis_user:nexis_password@localhost:5432/nexis_db_dev';
  const client = new Client({ connectionString });
  
  try {
    await client.connect();
    console.log('Connected to DB');

    const hashedPassword = await bcrypt.hash('password123', 10);
    const now = new Date();

    // 1. INVESTOR
    let investorEmail = 'test@investor.com';
    let investorRes = await client.query('SELECT * FROM users WHERE email = $1', [investorEmail]);
    
    if (investorRes.rows.length === 0) {
      console.log('Creating Investor');
      // roles = array [investor], role_types = {"investor": ["angel"]}
      // Need UUID
      await client.query(`
        INSERT INTO users (id, email, first_name, last_name, password, roles, role_types, is_email_verified, created_at, updated_at, auth_provider)
        VALUES (gen_random_uuid(), $1, 'Test', 'Investor', $2, '{"investor"}', '{"investor": ["angel"]}', true, $3, $3, 'email')
      `, [investorEmail, hashedPassword, now]);
    } else {
       console.log('Updating Investor');
       // Ensure role and password
       // if roles doesn't have investor, append it. But array append in SQL is easy.
       // array_append(roles, 'investor') if not present
       await client.query(`
         UPDATE users 
         SET password = $2, is_email_verified = true, 
             roles = (select array_agg(distinct e) from unnest(roles || '{investor}') e),
             updated_at = $3
         WHERE email = $1
       `, [investorEmail, hashedPassword, now]);
    }

    // 2. FOUNDER
    let founderEmail = 'test@founder.com';
    let founderRes = await client.query('SELECT * FROM users WHERE email = $1', [founderEmail]);
    let founderId = '';

    if (founderRes.rows.length === 0) {
      console.log('Creating Founder');
      const ins = await client.query(`
        INSERT INTO users (id, email, first_name, last_name, password, roles, role_types, is_email_verified, created_at, updated_at, auth_provider)
        VALUES (gen_random_uuid(), $1, 'Test', 'Founder', $2, '{"startup"}', '{"startup": ["founder"]}', true, $3, $3, 'email')
        RETURNING id
      `, [founderEmail, hashedPassword, now]);
      founderId = ins.rows[0].id;
    } else {
       console.log('Updating Founder');
       await client.query(`
         UPDATE users 
         SET password = $2, is_email_verified = true, 
             roles = (select array_agg(distinct e) from unnest(roles || '{startup}') e),
             updated_at = $3
         WHERE email = $1
       `, [founderEmail, hashedPassword, now]);
       founderId = founderRes.rows[0].id;
    }

    // 3. CO-FOUNDER (User to be invited)
    let cofounderEmail = 'test@cofounder.com';
    let cofounderRes = await client.query('SELECT * FROM users WHERE email = $1', [cofounderEmail]);
    
    if (cofounderRes.rows.length === 0) {
      console.log('Creating Co-founder');
      await client.query(`
        INSERT INTO users (id, email, first_name, last_name, password, roles, role_types, is_email_verified, created_at, updated_at, auth_provider)
        VALUES (gen_random_uuid(), $1, 'Test', 'CoFounder', $2, '{"startup"}', '{"startup": ["founder"]}', true, $3, $3, 'email')
      `, [cofounderEmail, hashedPassword, now]);
    } else {
       console.log('Updating Co-founder');
       await client.query(`
         UPDATE users 
         SET password = $2, is_email_verified = true, 
             updated_at = $3
         WHERE email = $1
       `, [cofounderEmail, hashedPassword, now]);
    }

    // 4. STARTUP for Founder
    // Check if founder has a startup
    const startupRes = await client.query('SELECT * FROM startups WHERE founder_user_id = $1', [founderId]);
    if (startupRes.rows.length === 0) {
      console.log('Creating Startup for Founder');
      // Need sector_id... let's pick first one
      const sectorRes = await client.query('SELECT id FROM sectors LIMIT 1');
      const sectorId = sectorRes.rows[0]?.id; // might be null if no sectors
      
      if (sectorId) {
          await client.query(`
            INSERT INTO startups (id, founder_user_id, name, one_liner, website, country, sector_id, created_at, updated_at)
            VALUES (gen_random_uuid(), $1, 'Test Startup', 'A test startup', 'https://test.com', 'US', $2, $3, $3)
          `, [founderId, sectorId, now]);
          console.log('Startup created');
      } else {
          console.log('WARNING: No sectors found, skipping startup creation');
      }
    } else {
       console.log('Founder already has startup');
    }

    console.log('Done.');

  } catch (err) {
    console.error('Error:', err);
  } finally {
    await client.end();
  }
}

bootstrap();
