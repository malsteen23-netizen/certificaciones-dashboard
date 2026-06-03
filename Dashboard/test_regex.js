const app = require('./server.js');
const request = require('supertest'); // Wait, I might not have supertest. Let me just test the db proxy directly.

const db = {
    query: function(sql, params, callback) {
        if (typeof params === 'function') {
            callback = params;
            params = [];
        }

        let pgSql = sql;
        let pgParams = params;

        // 1. Eliminar FORCE INDEX
        pgSql = pgSql.replace(/FORCE INDEX \([a-zA-Z0-9_]+\)/g, '');
        console.log("pgSql after replacing FORCE INDEX:", pgSql);
    }
}

const query = `
        SELECT h.id_capacitacion, h.usuario, c.nombre_curso, c.tipo, h.estado, h.puntaje, h.tiempo_total, h.fecha_finalizacion
        FROM historial_capacitaciones h FORCE INDEX (idx_hist_fecha_usuario_curso)
        INNER JOIN cursos c ON h.codigo_curso = c.codigo_curso
        ORDER BY h.fecha_finalizacion DESC
        LIMIT 20
    `;

db.query(query, () => {});
