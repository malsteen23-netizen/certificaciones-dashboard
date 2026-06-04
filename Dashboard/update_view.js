const { Pool } = require('pg');
const pgPool = new Pool({
    connectionString: 'postgresql://postgres.xbzjncyidoomhpyojnnc:Destrukjhon23.@aws-1-us-west-2.pooler.supabase.com:5432/postgres',
    ssl: { rejectUnauthorized: false }
});

async function run() {
    try {
        await pgPool.query(`
            CREATE OR REPLACE VIEW public.v_kpis_globales AS
            SELECT 
                count(DISTINCT h.usuario) AS total_tecnicos, 
                count(DISTINCT h.codigo_curso) AS total_cursos, 
                count(*) AS total_capacitaciones, 
                round(avg(h.puntaje), 2) AS promedio_global,
                (SELECT count(*) FROM tecnicos WHERE estado = 'Activo') AS tecnicos_activos
            FROM historial_capacitaciones h;
        `);
        console.log("View v_kpis_globales updated successfully.");
    } catch (e) {
        console.error(e);
    } finally {
        pgPool.end();
    }
}
run();
