const { Pool } = require('pg');

const pool = new Pool({
    connectionString: 'postgresql://postgres.xbzjncyidoomhpyojnnc:Destrukjhon23.@aws-1-us-west-2.pooler.supabase.com:5432/postgres',
    ssl: { rejectUnauthorized: false }
});

async function test() {
    try {
        console.log("=== Testing /api/grafico-anos ===");
        const q1 = "SELECT EXTRACT(YEAR FROM fecha_finalizacion) AS anio, COUNT(*) AS total FROM historial_capacitaciones WHERE estado = 'COMPLETADO' AND fecha_finalizacion IS NOT NULL GROUP BY EXTRACT(YEAR FROM fecha_finalizacion) ORDER BY anio ASC";
        const r1 = await pool.query(q1);
        console.log(r1.rows);

        console.log("=== Testing /api/historial ===");
        const q2 = `
        SELECT h.id_capacitacion, h.usuario, c.nombre_curso, c.tipo, h.estado, h.puntaje, h.tiempo_total, h.fecha_finalizacion
        FROM historial_capacitaciones h 
        INNER JOIN cursos c ON h.codigo_curso = c.codigo_curso
        ORDER BY h.fecha_finalizacion DESC
        LIMIT 20
        `;
        const r2 = await pool.query(q2);
        console.log(`Rows: ${r2.rows.length}`);
    } catch(e) {
        console.error("ERROR:", e);
    }
    pool.end();
}

test();
