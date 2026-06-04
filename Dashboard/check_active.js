const { Pool } = require('pg');
const pgPool = new Pool({
    connectionString: 'postgresql://postgres.xbzjncyidoomhpyojnnc:Destrukjhon23.@aws-1-us-west-2.pooler.supabase.com:5432/postgres',
    ssl: { rejectUnauthorized: false }
});

async function run() {
    try {
        const res = await pgPool.query("SELECT estado, count(*) FROM tecnicos GROUP BY estado");
        console.log(res.rows);
    } catch (e) {
        console.error(e);
    } finally {
        pgPool.end();
    }
}
run();
