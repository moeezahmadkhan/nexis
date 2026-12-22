
// const fetch = require('node-fetch'); // relying on global fetch

async function run() {
  const BASE_URL = 'http://localhost:8000';
  
  // 1. Login
  console.log('Logging in as Founder...');
  const loginRes = await fetch(`${BASE_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'test@founder.com', password: 'password123' })
  });
  
  if (!loginRes.ok) {
    console.error('Login failed:', await loginRes.text());
    return;
  }
  
  const loginData = await loginRes.json();
  const token = loginData.access_token; // adjust based on actual response structure
  console.log('Login successful. Token obtained.');
  
  // 2. Get Deal
  console.log('Fetching Deals...');
  const dealsRes = await fetch(`${BASE_URL}/deal`, {
    headers: { 'Authorization': `Bearer ${token}` }
  });
  
  if (!dealsRes.ok) {
     console.error('Get Deals failed:', await dealsRes.text());
     return;
  }
  
  const deals = await dealsRes.json();
  if (deals.length === 0) {
    console.error('No deals found for founder');
    return;
  }
  
  const dealId = deals[0].id;
  console.log(`Found Deal ID: ${dealId}`);
  
  // 3. Invite Co-Founder
  console.log('Sending Invite...');
  const invitePayload = {
    team: [
      {
        email: "test@cofounder.com",
        first_name: "Test",
        last_name: "CoFounder",
        role: "Co-Founder",
        founder: true,
        send_invite: true 
      }
    ]
  };
  
  const updateRes = await fetch(`${BASE_URL}/deal/${dealId}`, {
    method: 'PUT',
    headers: { 
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}` 
    },
    body: JSON.stringify(invitePayload)
  });
  
  if (!updateRes.ok) {
    console.error('Invite failed:', await updateRes.text());
    return;
  }
  
  console.log('Invite sent successfully (200 OK)');
  console.log('Response:', await updateRes.json());
}

// Polyfill for older node if needed, but standard node 18 has fetch
if (!globalThis.fetch) {
    console.error("This script requires Node 18+ with global fetch");
    process.exit(1);
}

run().catch(console.error);
