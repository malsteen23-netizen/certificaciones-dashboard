const { Pool } = require('pg');
const pgPool = new Pool({
    connectionString: 'postgresql://postgres.xbzjncyidoomhpyojnnc:Destrukjhon23.@aws-1-us-west-2.pooler.supabase.com:5432/postgres',
    ssl: { rejectUnauthorized: false }
});

async function run() {
    try {
        await pgPool.query(`
            CREATE OR REPLACE VIEW public.v_cursos_completados_por_tecnico AS
            SELECT h.usuario, count(*) AS cursos_completados, round(avg(h.puntaje), 2) AS promedio_puntaje
            FROM historial_capacitaciones h
            JOIN tecnicos t ON h.usuario = t.usuario
            WHERE h.estado = 'COMPLETADO' AND t.estado = 'Activo'
            GROUP BY h.usuario;

            CREATE OR REPLACE VIEW public.v_cursos_por_tipo AS
            SELECT COALESCE(NULLIF(c.tipo, ''), 'Sin Tipo') AS tipo, count(*) AS total
            FROM historial_capacitaciones h
            JOIN cursos c ON h.codigo_curso = c.codigo_curso
            JOIN tecnicos t ON h.usuario = t.usuario
            WHERE t.estado = 'Activo'
            GROUP BY COALESCE(NULLIF(c.tipo, ''), 'Sin Tipo')
            ORDER BY total DESC;

            CREATE OR REPLACE VIEW public.v_historial_reciente AS
            SELECT h.id_capacitacion, h.usuario, c.nombre_curso, c.tipo, h.estado, h.puntaje, h.tiempo_total, h.fecha_finalizacion
            FROM historial_capacitaciones h
            JOIN cursos c ON h.codigo_curso = c.codigo_curso
            JOIN tecnicos t ON h.usuario = t.usuario
            WHERE t.estado = 'Activo'
            ORDER BY h.fecha_finalizacion DESC
            LIMIT 100;

            CREATE OR REPLACE VIEW public.v_kpis_globales AS
            SELECT 
                count(DISTINCT h.usuario) AS total_tecnicos, 
                count(DISTINCT h.codigo_curso) AS total_cursos, 
                count(*) AS total_capacitaciones, 
                round(avg(h.puntaje), 2) AS promedio_global,
                (SELECT count(*) FROM tecnicos WHERE estado = 'Activo') AS tecnicos_activos
            FROM historial_capacitaciones h
            JOIN tecnicos t ON h.usuario = t.usuario
            WHERE t.estado = 'Activo';
        `);
        console.log("Views updated successfully.");
    } catch (e) {
        console.error(e);
    } finally {
        pgPool.end();
    }
}
run();
