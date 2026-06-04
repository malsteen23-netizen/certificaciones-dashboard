const { Pool } = require('pg');
const pgPool = new Pool({
    connectionString: 'postgresql://postgres.xbzjncyidoomhpyojnnc:Destrukjhon23.@aws-1-us-west-2.pooler.supabase.com:5432/postgres',
    ssl: { rejectUnauthorized: false }
});

async function run() {
    try {
        await pgPool.query("UPDATE historial_capacitaciones SET estado = UPPER(estado)");
        console.log("Updated states to uppercase.");
    } catch (e) {
        console.error(e);
    } finally {
        pgPool.end();
    }
}
run();
