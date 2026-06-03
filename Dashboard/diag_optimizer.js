// Diagnostic: forzar uso de índices con FORCE INDEX para detectar si el optimizador los usa
const mysql = require('mysql2');
const db = mysql.createConnection({
    host: 'localhost',
    port: 3306,
    user: 'root',
    password: '591318',
    database: 'certificaciones'
});

db.connect(err => {
    if (err) { console.log('Error:', err.message); return; }

    // Actualizamos las estadísticas primero
    db.query('ANALYZE TABLE historial_capacitaciones', (e, r) => {
        console.log('ANALYZE historial:', JSON.stringify(r));

        db.query('ANALYZE TABLE cursos', (e2, r2) => {
            console.log('ANALYZE cursos:', JSON.stringify(r2));

            // EXPLAIN con FORCE INDEX
            const q1 = `EXPLAIN FORMAT=TRADITIONAL
                SELECT h.id_capacitacion, h.usuario, c.nombre_curso, c.tipo, h.estado, h.puntaje, h.tiempo_total, h.fecha_finalizacion
                FROM historial_capacitaciones h FORCE INDEX (idx_hist_fecha_usuario_curso)
                INNER JOIN cursos c ON h.codigo_curso = c.codigo_curso
                ORDER BY h.fecha_finalizacion DESC LIMIT 100`;

            db.query(q1, (err3, rows3) => {
                console.log('\n=== HISTORIAL FORCE INDEX ===');
                if (err3) console.log('ERROR:', err3.message);
                else rows3.forEach(r => console.log(' table=' + r.table + ' type=' + r.type + ' key=' + r.key + ' rows=' + r.rows + ' Extra=' + r.Extra));

                const q2 = `EXPLAIN FORMAT=TRADITIONAL
                    SELECT codigo_curso, nombre_curso, tipo, modelo_asunto, creditos_ceu
                    FROM cursos FORCE INDEX (idx_cursos_nombre)
                    ORDER BY nombre_curso ASC`;

                db.query(q2, (err4, rows4) => {
                    console.log('\n=== CURSOS FORCE INDEX idx_cursos_nombre ===');
                    if (err4) console.log('ERROR:', err4.message);
                    else rows4.forEach(r => console.log(' table=' + r.table + ' type=' + r.type + ' key=' + r.key + ' rows=' + r.rows + ' Extra=' + r.Extra));

                    // Check variable settings that affect optimizer
                    db.query("SHOW VARIABLES LIKE 'optimizer_switch'", (e5, r5) => {
                        if (r5 && r5[0]) console.log('\noptimizer_switch:', r5[0].Value.split(',').filter(s => s.includes('index')).join(', '));
                        db.end();
                    });
                });
            });
        });
    });
});
