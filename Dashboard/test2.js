const sql = "FROM historial_capacitaciones h FORCE INDEX (idx_hist_fecha_usuario_curso) INNER JOIN";
console.log(sql.replace(/FORCE INDEX \([a-zA-Z0-9_]+\)/g, ''));
