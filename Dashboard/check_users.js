const { Pool } = require('pg');
const pgPool = new Pool({
    connectionString: 'postgresql://postgres.xbzjncyidoomhpyojnnc:Destrukjhon23.@aws-1-us-west-2.pooler.supabase.com:5432/postgres',
    ssl: { rejectUnauthorized: false }
});

async function run() {
    try {
        const res = await pgPool.query("SELECT count(DISTINCT h.usuario) AS total_tecnicos FROM historial_capacitaciones h");
        console.log(res.rows[0]);
    } catch (e) {
        console.error(e);
    } finally {
        pgPool.end();
    }
}
run();
