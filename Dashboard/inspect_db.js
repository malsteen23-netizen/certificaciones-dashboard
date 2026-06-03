const mysql = require('mysql2');
const db = mysql.createPool({host:'localhost',port:3306,user:'root',password:'591318',database:'certificaciones',waitForConnections:true,connectionLimit:10,queueLimit:0});

db.query('SHOW TRIGGERS', (err, trg) => {
  console.log('=== TRIGGERS ===');
  if (err) console.log('ERROR:', err.message);
  else trg.forEach(t => console.log(t.Trigger, '->', t.Event, 'ON', t.Table));

  db.query("SHOW PROCEDURE STATUS WHERE Db = 'certificaciones'", (err2, procs) => {
    console.log('=== STORED PROCEDURES ===');
    if (err2) console.log('ERROR:', err2.message);
    else procs.forEach(p => console.log(p.Name));

    db.query("SHOW FULL TABLES WHERE Table_type = 'VIEW'", (err3, views) => {
      console.log('=== VIEWS ===');
      if (err3) console.log('ERROR:', err3.message);
      else views.forEach(v => console.log(JSON.stringify(v)));

      // check engine and row count
      db.query("SELECT TABLE_NAME, ENGINE, TABLE_ROWS, DATA_LENGTH, INDEX_LENGTH FROM information_schema.TABLES WHERE TABLE_SCHEMA = 'certificaciones'", (err4, inf) => {
        console.log('=== TABLE INFO ===');
        if (err4) console.log('ERROR:', err4.message);
        else inf.forEach(t => console.log(t.TABLE_NAME, 'engine=', t.ENGINE, 'rows~', t.TABLE_ROWS, 'data=', t.DATA_LENGTH, 'idx=', t.INDEX_LENGTH));
        db.end();
      });
    });
  });
});
