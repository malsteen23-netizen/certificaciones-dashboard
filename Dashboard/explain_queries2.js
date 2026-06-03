const mysql = require('mysql2');
const db = mysql.createPool({host:'localhost',port:3306,user:'root',password:'591318',database:'certificaciones',waitForConnections:true,connectionLimit:10,queueLimit:0});

const queries = [
  {
    name: 'HISTORIAL main join',
    sql: "SELECT h.id_capacitacion, h.usuario, c.nombre_curso, c.tipo, h.estado, h.puntaje, h.tiempo_total, h.fecha_finalizacion FROM historial_capacitaciones h INNER JOIN cursos c ON h.codigo_curso = c.codigo_curso ORDER BY h.fecha_finalizacion DESC LIMIT 100"
  },
  {
    name: 'KPIS aggregation',
    sql: "SELECT COUNT(DISTINCT usuario) AS total_tecnicos, COUNT(DISTINCT codigo_curso) AS total_cursos, COUNT(*) AS total_capacitaciones, ROUND(AVG(puntaje), 2) AS promedio_global FROM historial_capacitaciones"
  },
  {
    name: 'GRAFICO TECNICOS',
    sql: "SELECT usuario, COUNT(*) AS cursos_completados FROM historial_capacitaciones WHERE estado = 'COMPLETADO' GROUP BY usuario"
  },
  {
    name: 'GRAFICO TIPOS',
    sql: "SELECT IF(c.tipo IS NULL OR c.tipo = '', 'Sin Tipo', c.tipo) AS tipo, COUNT(*) AS count FROM historial_capacitaciones h INNER JOIN cursos c ON h.codigo_curso = c.codigo_curso GROUP BY c.tipo ORDER BY count DESC"
  },
  {
    name: 'PERFIL historial tecnico',
    sql: "SELECT h.id_capacitacion, h.codigo_curso, c.nombre_curso, c.tipo, h.estado, h.puntaje, h.tiempo_total, h.fecha_finalizacion FROM historial_capacitaciones h INNER JOIN cursos c ON h.codigo_curso = c.codigo_curso WHERE h.usuario = 'Artica' ORDER BY h.fecha_finalizacion DESC"
  },
  {
    name: 'TECNICOS list ORDER BY nombre',
    sql: "SELECT usuario, nombre_completo, email, especialidad, estado, foto_url FROM tecnicos ORDER BY nombre_completo ASC"
  },
  {
    name: 'CURSOS list ORDER BY nombre',
    sql: "SELECT codigo_curso, nombre_curso, tipo, modelo_asunto, creditos_ceu FROM cursos ORDER BY nombre_curso ASC"
  }
];

let i = 0;
function runNext() {
  if (i >= queries.length) { db.end(); return; }
  const q = queries[i++];
  db.query('EXPLAIN FORMAT=TRADITIONAL ' + q.sql, function(err, rows) {
    console.log('\n=== ' + q.name + ' ===');
    if (err) { console.log('ERROR:', err.message); runNext(); return; }
    rows.forEach(r => {
      console.log('  table=' + r.table + ' type=' + r.type + ' possible_keys=' + r.possible_keys + ' key=' + r.key + ' key_len=' + r.key_len + ' rows=' + r.rows + ' filtered=' + r.filtered + ' Extra=' + r.Extra);
    });
    runNext();
  });
}
runNext();
