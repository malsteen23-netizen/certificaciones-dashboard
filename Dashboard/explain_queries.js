const mysql = require('mysql2');
const db = mysql.createPool({host:'localhost',port:3306,user:'root',password:'591318',database:'certificaciones',waitForConnections:true,connectionLimit:10,queueLimit:0});

// EXPLAIN the main queries to see current performance
const queries = [
  {
    name: 'HISTORIAL (main join)',
    sql: `EXPLAIN SELECT h.id_capacitacion, h.usuario, c.nombre_curso, c.tipo, h.estado, h.puntaje, h.tiempo_total, h.fecha_finalizacion
          FROM historial_capacitaciones h
          INNER JOIN cursos c ON h.codigo_curso = c.codigo_curso
          ORDER BY h.fecha_finalizacion DESC LIMIT 100`
  },
  {
    name: 'KPIS aggregation',
    sql: `EXPLAIN SELECT COUNT(DISTINCT usuario) AS total_tecnicos, COUNT(DISTINCT codigo_curso) AS total_cursos, COUNT(*) AS total_capacitaciones, ROUND(AVG(puntaje), 2) AS promedio_global FROM historial_capacitaciones`
  },
  {
    name: 'GRAFICO TECNICOS',
    sql: `EXPLAIN SELECT usuario, COUNT(*) AS cursos_completados FROM historial_capacitaciones WHERE estado = 'COMPLETADO' GROUP BY usuario`
  },
  {
    name: 'GRAFICO TIPOS',
    sql: `EXPLAIN SELECT IF(c.tipo IS NULL OR c.tipo = '', 'Sin Tipo', c.tipo) AS tipo, COUNT(*) AS count FROM historial_capacitaciones h INNER JOIN cursos c ON h.codigo_curso = c.codigo_curso GROUP BY c.tipo ORDER BY count DESC`
  },
  {
    name: 'PERFIL - historial tecnico',
    sql: `EXPLAIN SELECT h.id_capacitacion, h.codigo_curso, c.nombre_curso, c.tipo, h.estado, h.puntaje, h.tiempo_total, h.fecha_finalizacion FROM historial_capacitaciones h INNER JOIN cursos c ON h.codigo_curso = c.codigo_curso WHERE h.usuario = 'Artica' ORDER BY h.fecha_finalizacion DESC`
  },
  {
    name: 'TECNICOS list',
    sql: `EXPLAIN SELECT usuario, nombre_completo, email, especialidad, estado, foto_url FROM tecnicos ORDER BY nombre_completo ASC`
  },
  {
    name: 'CURSOS list',
    sql: `EXPLAIN SELECT codigo_curso, nombre_curso, tipo, modelo_asunto, creditos_ceu FROM cursos ORDER BY nombre_curso ASC`
  }
];

let i = 0;
function runNext() {
  if (i >= queries.length) { db.end(); return; }
  const q = queries[i++];
  db.query(q.sql, (err, rows) => {
    console.log('\n=== ' + q.name + ' ===');
    if (err) { console.log('ERROR:', err.message); } 
    else {
      rows.forEach(r => {
        console.log(`  id=${r.id} select_type=${r.select_type} table=${r.table} type=${r.type} possible_keys=${r.possible_keys} key=${r.key} rows=${r.rows} Extra=${r.Extra}`);
      });
    }
    runNext();
  });
}
runNext();
