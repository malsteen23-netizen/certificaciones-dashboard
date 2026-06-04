const { Pool } = require('pg');
const pgPool = new Pool({
    connectionString: 'postgresql://postgres.xbzjncyidoomhpyojnnc:Destrukjhon23.@aws-1-us-west-2.pooler.supabase.com:5432/postgres',
    ssl: { rejectUnauthorized: false }
});

async function run() {
    try {
        console.log('Deleting all courses...');
        await pgPool.query('DELETE FROM cursos;');
        console.log('Successfully deleted all courses. The ON DELETE CASCADE constraint automatically removed the related records from historial_capacitaciones.');
    } catch (e) {
        console.error('Error:', e);
    } finally {
        pgPool.end();
    }
}
run();
