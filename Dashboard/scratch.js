const { Pool } = require('pg');

const regions = [
    'us-east-1', 'us-east-2', 'us-west-1', 'us-west-2',
    'eu-central-1', 'eu-west-1', 'eu-west-2', 'eu-west-3',
    'ap-southeast-1', 'ap-southeast-2', 'ap-northeast-1', 'ap-northeast-2',
    'ap-south-1', 'sa-east-1', 'ca-central-1'
];

async function findRegion() {
    for (const region of regions) {
        const host = `aws-0-${region}.pooler.supabase.com`;
        const connectionString = `postgresql://postgres.xbzjncyidoomhpyojnnc:591318@${host}:6543/postgres`;
        
        console.log(`Trying ${host}...`);
        const pool = new Pool({
            connectionString,
            connectionTimeoutMillis: 5000,
            ssl: { rejectUnauthorized: false }
        });
        
        try {
            const client = await pool.connect();
            console.log(`SUCCESS! Connected to ${host}`);
            client.release();
            await pool.end();
            return host;
        } catch (e) {
            console.log(`Failed on ${host}: ${e.message}`);
            await pool.end();
        }
    }
    console.log('Could not find correct region.');
}

findRegion();
