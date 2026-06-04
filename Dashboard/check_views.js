const { Pool } = require('pg');
const pgPool = new Pool({
    connectionString: 'postgresql://postgres.xbzjncyidoomhpyojnnc:Destrukjhon23.@aws-1-us-west-2.pooler.supabase.com:5432/postgres',
    ssl: { rejectUnauthorized: false }
});

async function run() {
    try {
        const res = await pgPool.query("SELECT * FROM v_cursos_completados_por_tecnico WHERE usuario = 'Jatocha'");
        console.log(`View v_cursos_completados_por_tecnico for Jatocha:`, res.rows);

        const res2 = await pgPool.query("SELECT total_capacitaciones FROM v_kpis_globales");
        console.log(`View v_kpis_globales:`, res2.rows);

        const res3 = await pgPool.query("SELECT count(*) FROM cursos");
        console.log(`Total cursos in catalog:`, res3.rows);

    } catch (e) {
        console.error(e);
    } finally {
        pgPool.end();
    }
}
run();
