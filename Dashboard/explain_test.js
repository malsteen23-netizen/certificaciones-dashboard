const mysql = require('mysql2');
const db = mysql.createPool({host:'localhost',port:3306,user:'root',password:'591318',database:'certificaciones',waitForConnections:true,connectionLimit:10,queueLimit:0});

const q1 = "SELECT h.id_capacitacion, h.usuario, c.nombre_curso, c.tipo, h.estado, h.puntaje, h.tiempo_total, h.fecha_finalizacion FROM historial_capacitaciones h INNER JOIN cursos c ON h.codigo_curso = c.codigo_curso ORDER BY h.fecha_finalizacion DESC LIMIT 100";

db.query('EXPLAIN ' + q1, function(err, rows, fields) {
  if (err) { console.log('EXPLAIN ERROR:', err.message); db.end(); return; }
  console.log('Fields:', fields ? fields.map(f => f.name) : 'none');
  console.log('Rows:', JSON.stringify(rows, null, 2));
  db.end();
});
