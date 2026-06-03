// Script para crear índices correctamente (MySQL 9.x no soporta CREATE INDEX IF NOT EXISTS)
// En MySQL 9.x hay que verificar primero con SHOW INDEX y luego crear si no existe

const mysql = require('mysql2');
const db = mysql.createConnection({
    host: 'localhost',
    port: 3306,
    user: 'root',
    password: '591318',
    database: 'certificaciones',
    multipleStatements: false
});

const indexes = [
    {
        name: 'idx_cursos_nombre',
        table: 'cursos',
        sql: 'CREATE INDEX idx_cursos_nombre ON cursos (nombre_curso)'
    },
    {
        name: 'idx_cursos_tipo',
        table: 'cursos',
        sql: 'CREATE INDEX idx_cursos_tipo ON cursos (tipo)'
    },
    {
        name: 'idx_tecnicos_nombre',
        table: 'tecnicos',
        sql: 'CREATE INDEX idx_tecnicos_nombre ON tecnicos (nombre_completo)'
    },
    {
        name: 'idx_hist_fecha_usuario_curso',
        table: 'historial_capacitaciones',
        sql: 'CREATE INDEX idx_hist_fecha_usuario_curso ON historial_capacitaciones (fecha_finalizacion, usuario, codigo_curso)'
    },
    {
        name: 'idx_hist_usuario_fecha',
        table: 'historial_capacitaciones',
        sql: 'CREATE INDEX idx_hist_usuario_fecha ON historial_capacitaciones (usuario, fecha_finalizacion)'
    }
];

db.connect(err => {
    if (err) { console.log('ERROR conectando:', err.message); return; }
    console.log('Conectado a MySQL', '\n');
    createNext(0);
});

function createNext(i) {
    if (i >= indexes.length) {
        verifyAll();
        return;
    }
    const idx = indexes[i];
    // Verificar si ya existe
    db.query(
        `SELECT COUNT(*) AS cnt FROM information_schema.STATISTICS WHERE TABLE_SCHEMA='certificaciones' AND TABLE_NAME=? AND INDEX_NAME=?`,
        [idx.table, idx.name],
        (err, rows) => {
            if (err) { console.log('Error checking index:', err.message); createNext(i + 1); return; }
            const exists = rows[0].cnt > 0;
            if (exists) {
                console.log(`  ✅ ${idx.name} (ya existe, se omite)`);
                createNext(i + 1);
            } else {
                process.stdout.write(`  Creando ${idx.name} ... `);
                db.query(idx.sql, (err2) => {
                    if (err2) {
                        console.log(`❌ ERROR: ${err2.message}`);
                    } else {
                        console.log('✅ OK');
                    }
                    createNext(i + 1);
                });
            }
        }
    );
}

function verifyAll() {
    console.log('\n=== VERIFICACIÓN FINAL: Índices en historial_capacitaciones ===');
    db.query("SHOW INDEX FROM historial_capacitaciones", (err, rows) => {
        if (err) console.log('ERROR:', err.message);
        else rows.forEach(r => console.log('  Key:', r.Key_name, '| Column:', r.Column_name, '| Non_unique:', r.Non_unique));

        console.log('\n=== VERIFICACIÓN: Índices en cursos ===');
        db.query("SHOW INDEX FROM cursos", (err2, rows2) => {
            if (err2) console.log('ERROR:', err2.message);
            else rows2.forEach(r => console.log('  Key:', r.Key_name, '| Column:', r.Column_name));

            console.log('\n=== VERIFICACIÓN: Índices en tecnicos ===');
            db.query("SHOW INDEX FROM tecnicos", (err3, rows3) => {
                if (err3) console.log('ERROR:', err3.message);
                else rows3.forEach(r => console.log('  Key:', r.Key_name, '| Column:', r.Column_name));

                explainAfter();
            });
        });
    });
}

function explainAfter() {
    console.log('\n=== EXPLAIN HISTORIAL (post-índices) ===');
    db.query("EXPLAIN FORMAT=TRADITIONAL SELECT h.id_capacitacion, h.usuario, c.nombre_curso, c.tipo, h.estado, h.puntaje, h.tiempo_total, h.fecha_finalizacion FROM historial_capacitaciones h INNER JOIN cursos c ON h.codigo_curso = c.codigo_curso ORDER BY h.fecha_finalizacion DESC LIMIT 100",
        (err, rows) => {
            if (err) console.log('ERROR:', err.message);
            else rows.forEach(r => console.log(' table=' + r.table + ' type=' + r.type + ' key=' + r.key + ' rows=' + r.rows + ' Extra=' + r.Extra));

            console.log('\n=== EXPLAIN CURSOS list (post-índices) ===');
            db.query("EXPLAIN FORMAT=TRADITIONAL SELECT codigo_curso, nombre_curso, tipo, modelo_asunto, creditos_ceu FROM cursos ORDER BY nombre_curso ASC",
                (err2, rows2) => {
                    if (err2) console.log('ERROR:', err2.message);
                    else rows2.forEach(r => console.log(' table=' + r.table + ' type=' + r.type + ' key=' + r.key + ' rows=' + r.rows + ' Extra=' + r.Extra));

                    console.log('\n=== EXPLAIN PERFIL TECNICO (post-índices) ===');
                    db.query("EXPLAIN FORMAT=TRADITIONAL SELECT h.id_capacitacion, h.codigo_curso, c.nombre_curso, c.tipo, h.estado, h.puntaje, h.tiempo_total, h.fecha_finalizacion FROM historial_capacitaciones h INNER JOIN cursos c ON h.codigo_curso = c.codigo_curso WHERE h.usuario = 'Artica' ORDER BY h.fecha_finalizacion DESC",
                        (err3, rows3) => {
                            if (err3) console.log('ERROR:', err3.message);
                            else rows3.forEach(r => console.log(' table=' + r.table + ' type=' + r.type + ' key=' + r.key + ' rows=' + r.rows + ' Extra=' + r.Extra));
                            db.end();
                        }
                    );
                }
            );
        }
    );
}
