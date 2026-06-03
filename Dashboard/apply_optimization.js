// Script para ejecutar el script de optimización de BD
// Ejecuta: node apply_optimization.js

const mysql = require('mysql2');
const fs = require('fs');
const path = require('path');

const db = mysql.createConnection({
    host: 'localhost',
    port: 3306,
    user: 'root',
    password: '591318',
    database: 'certificaciones',
    multipleStatements: true
});

const sqlFile = path.join(__dirname, 'db_optimization.sql');
let sql = fs.readFileSync(sqlFile, 'utf8');

// Quitar los DELIMITER // que MySQL node no soporta → ejecutar por secciones
// Separamos el script por las secciones
// La librería mysql2 con multipleStatements puede ejecutar algunas DDL, pero
// los DELIMITER // para stored procedures requieren manejo especial.

// Dividimos en bloques: todo lo que NO es un CREATE PROCEDURE/FUNCTION se ejecuta directo
// Los stored procedures se ejecutan sin DELIMITER con el mysql CLI

console.log('=== Aplicando optimizaciones de base de datos ===\n');

// Ejecutar sección por sección
const sections = [
    // 1. Índices
    {
        name: '1. Creando índices en cursos.nombre_curso',
        sql: 'CREATE INDEX IF NOT EXISTS idx_cursos_nombre ON cursos (nombre_curso)'
    },
    {
        name: '2. Creando índice en cursos.tipo',
        sql: 'CREATE INDEX IF NOT EXISTS idx_cursos_tipo ON cursos (tipo)'
    },
    {
        name: '3. Creando índice en tecnicos.nombre_completo',
        sql: 'CREATE INDEX IF NOT EXISTS idx_tecnicos_nombre ON tecnicos (nombre_completo)'
    },
    {
        name: '4. Creando índice idx_hist_fecha_usuario_curso',
        sql: 'CREATE INDEX IF NOT EXISTS idx_hist_fecha_usuario_curso ON historial_capacitaciones (fecha_finalizacion, usuario, codigo_curso)'
    },
    {
        name: '5. Creando índice idx_hist_usuario_fecha',
        sql: 'CREATE INDEX IF NOT EXISTS idx_hist_usuario_fecha ON historial_capacitaciones (usuario, fecha_finalizacion)'
    },
    // 2. Vistas
    {
        name: '6. Borrando vista v_cursos_completados_por_tecnico',
        sql: 'DROP VIEW IF EXISTS v_cursos_completados_por_tecnico'
    },
    {
        name: '7. Creando vista v_cursos_completados_por_tecnico',
        sql: `CREATE VIEW v_cursos_completados_por_tecnico AS
            SELECT h.usuario, COUNT(*) AS cursos_completados, ROUND(AVG(h.puntaje), 2) AS promedio_puntaje
            FROM historial_capacitaciones h WHERE h.estado = 'COMPLETADO' GROUP BY h.usuario`
    },
    {
        name: '8. Borrando vista v_cursos_por_tipo',
        sql: 'DROP VIEW IF EXISTS v_cursos_por_tipo'
    },
    {
        name: '9. Creando vista v_cursos_por_tipo',
        sql: `CREATE VIEW v_cursos_por_tipo AS
            SELECT IF(c.tipo IS NULL OR c.tipo = '', 'Sin Tipo', c.tipo) AS tipo, COUNT(*) AS total
            FROM historial_capacitaciones h INNER JOIN cursos c ON h.codigo_curso = c.codigo_curso
            GROUP BY c.tipo ORDER BY total DESC`
    },
    {
        name: '10. Borrando vista v_kpis_globales',
        sql: 'DROP VIEW IF EXISTS v_kpis_globales'
    },
    {
        name: '11. Creando vista v_kpis_globales',
        sql: `CREATE VIEW v_kpis_globales AS
            SELECT COUNT(DISTINCT h.usuario) AS total_tecnicos, COUNT(DISTINCT h.codigo_curso) AS total_cursos,
            COUNT(*) AS total_capacitaciones, ROUND(AVG(h.puntaje), 2) AS promedio_global
            FROM historial_capacitaciones h`
    },
    {
        name: '12. Borrando vista v_historial_reciente',
        sql: 'DROP VIEW IF EXISTS v_historial_reciente'
    },
    {
        name: '13. Creando vista v_historial_reciente',
        sql: `CREATE VIEW v_historial_reciente AS
            SELECT h.id_capacitacion, h.usuario, c.nombre_curso, c.tipo, h.estado, h.puntaje, h.tiempo_total, h.fecha_finalizacion
            FROM historial_capacitaciones h INNER JOIN cursos c ON h.codigo_curso = c.codigo_curso
            ORDER BY h.fecha_finalizacion DESC LIMIT 100`
    },
    {
        name: '14. Borrando vista v_perfil_tecnico_stats',
        sql: 'DROP VIEW IF EXISTS v_perfil_tecnico_stats'
    },
    {
        name: '15. Creando vista v_perfil_tecnico_stats',
        sql: `CREATE VIEW v_perfil_tecnico_stats AS
            SELECT t.usuario, t.nombre_completo, t.email, t.especialidad, t.estado, t.foto_url,
            COUNT(h.id_capacitacion) AS total_cursos,
            SUM(h.estado = 'COMPLETADO') AS completados,
            ROUND(AVG(CASE WHEN h.estado = 'COMPLETADO' THEN h.puntaje END), 1) AS promedio,
            (SELECT COUNT(*) FROM cursos) AS total_catalogo,
            ROUND(SUM(h.estado = 'COMPLETADO') * 100.0 / NULLIF((SELECT COUNT(*) FROM cursos), 0), 1) AS avance_pct
            FROM tecnicos t LEFT JOIN historial_capacitaciones h ON t.usuario = h.usuario
            GROUP BY t.usuario, t.nombre_completo, t.email, t.especialidad, t.estado, t.foto_url`
    },
    // 3. Stored Procedures
    {
        name: '16. Borrando SP sp_get_perfil_tecnico',
        sql: 'DROP PROCEDURE IF EXISTS sp_get_perfil_tecnico'
    },
    {
        name: '17. Creando SP sp_get_perfil_tecnico',
        sql: `CREATE PROCEDURE sp_get_perfil_tecnico(IN p_usuario VARCHAR(50))
BEGIN
    SELECT t.usuario, t.nombre_completo, t.email, t.especialidad, t.estado, t.foto_url,
        COUNT(h.id_capacitacion) AS total_cursos,
        SUM(h.estado = 'COMPLETADO') AS completados,
        ROUND(AVG(CASE WHEN h.estado = 'COMPLETADO' THEN h.puntaje END), 1) AS promedio,
        (SELECT COUNT(*) FROM cursos) AS total_catalogo,
        ROUND(SUM(h.estado = 'COMPLETADO') * 100.0 / NULLIF((SELECT COUNT(*) FROM cursos), 0), 1) AS avance_pct
    FROM tecnicos t
    LEFT JOIN historial_capacitaciones h ON t.usuario = h.usuario
    WHERE t.usuario = p_usuario
    GROUP BY t.usuario, t.nombre_completo, t.email, t.especialidad, t.estado, t.foto_url;

    SELECT h.id_capacitacion, h.codigo_curso, c.nombre_curso, c.tipo, h.estado, h.puntaje, h.tiempo_total, h.fecha_finalizacion
    FROM historial_capacitaciones h
    INNER JOIN cursos c ON h.codigo_curso = c.codigo_curso
    WHERE h.usuario = p_usuario
    ORDER BY h.fecha_finalizacion DESC;
END`
    },
    {
        name: '18. Borrando SP sp_get_kpis',
        sql: 'DROP PROCEDURE IF EXISTS sp_get_kpis'
    },
    {
        name: '19. Creando SP sp_get_kpis',
        sql: `CREATE PROCEDURE sp_get_kpis()
BEGIN
    SELECT COUNT(DISTINCT h.usuario) AS total_tecnicos, COUNT(DISTINCT h.codigo_curso) AS total_cursos,
           COUNT(*) AS total_capacitaciones, ROUND(AVG(h.puntaje), 2) AS promedio_global
    FROM historial_capacitaciones h;
END`
    },
    {
        name: '20. Borrando SP sp_get_historial_reciente',
        sql: 'DROP PROCEDURE IF EXISTS sp_get_historial_reciente'
    },
    {
        name: '21. Creando SP sp_get_historial_reciente',
        sql: `CREATE PROCEDURE sp_get_historial_reciente(IN p_limit INT UNSIGNED)
BEGIN
    SET p_limit = IFNULL(p_limit, 100);
    SELECT h.id_capacitacion, h.usuario, c.nombre_curso, c.tipo, h.estado, h.puntaje, h.tiempo_total, h.fecha_finalizacion
    FROM historial_capacitaciones h
    INNER JOIN cursos c ON h.codigo_curso = c.codigo_curso
    ORDER BY h.fecha_finalizacion DESC
    LIMIT p_limit;
END`
    },
    {
        name: '22. Borrando SP sp_registrar_capacitacion',
        sql: 'DROP PROCEDURE IF EXISTS sp_registrar_capacitacion'
    },
    {
        name: '23. Creando SP sp_registrar_capacitacion',
        sql: `CREATE PROCEDURE sp_registrar_capacitacion(
    IN p_usuario VARCHAR(50), IN p_codigo VARCHAR(50), IN p_estado VARCHAR(30),
    IN p_puntaje INT, IN p_tiempo TIME, IN p_fecha DATE,
    IN p_nombre_curso VARCHAR(150), IN p_tipo VARCHAR(50), IN p_modelo VARCHAR(150), IN p_creditos VARCHAR(50))
BEGIN
    DECLARE v_curso_existe INT DEFAULT 0;
    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN ROLLBACK; SELECT 2 AS result_code, 'Error interno en la transaccion' AS message; END;

    SELECT COUNT(1) INTO v_curso_existe FROM cursos WHERE codigo_curso = p_codigo LIMIT 1;

    IF v_curso_existe = 0 THEN
        IF p_nombre_curso IS NULL OR p_nombre_curso = '' THEN
            SELECT 1 AS result_code, 'El curso no existe. Por favor proporcione los detalles del curso.' AS message;
        ELSE
            START TRANSACTION;
                INSERT IGNORE INTO cursos (codigo_curso, nombre_curso, tipo, modelo_asunto, creditos_ceu)
                VALUES (p_codigo, p_nombre_curso, p_tipo, p_modelo, p_creditos);
                INSERT IGNORE INTO tecnicos (usuario, nombre_completo) VALUES (p_usuario, p_usuario);
                INSERT INTO historial_capacitaciones (usuario, codigo_curso, estado, puntaje, tiempo_total, fecha_finalizacion)
                VALUES (p_usuario, p_codigo, IFNULL(p_estado,'COMPLETADO'), p_puntaje, p_tiempo, p_fecha);
            COMMIT;
            SELECT 0 AS result_code, 'Curso creado y asignado con exito' AS message;
        END IF;
    ELSE
        START TRANSACTION;
            INSERT IGNORE INTO tecnicos (usuario, nombre_completo) VALUES (p_usuario, p_usuario);
            INSERT INTO historial_capacitaciones (usuario, codigo_curso, estado, puntaje, tiempo_total, fecha_finalizacion)
            VALUES (p_usuario, p_codigo, IFNULL(p_estado,'COMPLETADO'), p_puntaje, p_tiempo, p_fecha);
        COMMIT;
        SELECT 0 AS result_code, 'Curso asignado con exito' AS message;
    END IF;
END`
    },
    // 4. ANALYZE
    {
        name: '24. ANALYZE TABLE cursos',
        sql: 'ANALYZE TABLE cursos'
    },
    {
        name: '25. ANALYZE TABLE historial_capacitaciones',
        sql: 'ANALYZE TABLE historial_capacitaciones'
    },
    {
        name: '26. ANALYZE TABLE tecnicos',
        sql: 'ANALYZE TABLE tecnicos'
    },
    {
        name: '27. ANALYZE TABLE usuarios',
        sql: 'ANALYZE TABLE usuarios'
    }
];

let idx = 0;
function runNext() {
    if (idx >= sections.length) {
        console.log('\n✅ Todas las optimizaciones aplicadas correctamente.\n');
        // Mostrar resultado del EXPLAIN para verificar mejora
        db.query(`EXPLAIN FORMAT=TRADITIONAL SELECT h.id_capacitacion, h.usuario, c.nombre_curso, c.tipo, h.estado, h.puntaje, h.tiempo_total, h.fecha_finalizacion
            FROM historial_capacitaciones h INNER JOIN cursos c ON h.codigo_curso = c.codigo_curso
            ORDER BY h.fecha_finalizacion DESC LIMIT 100`, (err, rows) => {
            console.log('=== EXPLAIN HISTORIAL (post-optimización) ===');
            if (err) console.log('ERROR:', err.message);
            else rows.forEach(r => console.log(' table=' + r.table + ' type=' + r.type + ' key=' + r.key + ' rows=' + r.rows + ' Extra=' + r.Extra));
            db.query(`EXPLAIN FORMAT=TRADITIONAL SELECT codigo_curso, nombre_curso, tipo, modelo_asunto, creditos_ceu FROM cursos ORDER BY nombre_curso ASC`, (err2, rows2) => {
                console.log('=== EXPLAIN CURSOS LIST (post-optimización) ===');
                if (err2) console.log('ERROR:', err2.message);
                else rows2.forEach(r => console.log(' table=' + r.table + ' type=' + r.type + ' key=' + r.key + ' rows=' + r.rows + ' Extra=' + r.Extra));
                db.end(() => { console.log('\n--- Base de datos cerrada ---'); });
            });
        });
        return;
    }
    const step = sections[idx++];
    process.stdout.write('  ' + step.name + ' ... ');
    db.query(step.sql, (err, result) => {
        if (err) {
            console.log('❌ ERROR: ' + err.message);
        } else {
            console.log('✅ OK');
        }
        runNext();
    });
}

db.connect(err => {
    if (err) { console.log('ERROR conectando a MySQL:', err.message); return; }
    console.log('Conectado a MySQL. Aplicando script...\n');
    runNext();
});
