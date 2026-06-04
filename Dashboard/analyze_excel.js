const { Pool } = require('pg');
const pgPool = new Pool({
    connectionString: 'postgresql://postgres.xbzjncyidoomhpyojnnc:Destrukjhon23.@aws-1-us-west-2.pooler.supabase.com:5432/postgres',
    ssl: { rejectUnauthorized: false }
});

async function analyzeDb() {
    try {
        const res1 = await pgPool.query('SELECT COUNT(*) FROM cursos');
        console.log(`Cursos in DB: ${res1.rows[0].count}`);

        const res2 = await pgPool.query('SELECT COUNT(*) FROM historial_capacitaciones');
        console.log(`Historial in DB: ${res2.rows[0].count}`);
    } catch (e) {
        console.error(e);
    } finally {
        pgPool.end();
    }
}
analyzeDb();
