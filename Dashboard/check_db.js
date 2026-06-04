const { Pool } = require('pg');
const pgPool = new Pool({
    connectionString: 'postgresql://postgres.xbzjncyidoomhpyojnnc:Destrukjhon23.@aws-1-us-west-2.pooler.supabase.com:5432/postgres',
    ssl: { rejectUnauthorized: false }
});

async function run() {
    try {
        const res = await pgPool.query("SELECT COUNT(*) FROM historial_capacitaciones WHERE usuario = 'Jatocha' OR usuario = 'Jatocha '");
        console.log(`Jatocha history count: ${res.rows[0].count}`);

        const res2 = await pgPool.query("SELECT COUNT(*) FROM historial_capacitaciones WHERE usuario LIKE '%Jatocha%'");
        console.log(`Any Jatocha history count: ${res2.rows[0].count}`);
    } catch (e) {
        console.error(e);
    } finally {
        pgPool.end();
    }
}
run();
