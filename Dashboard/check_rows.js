const mysql = require('mysql2');

const connection = mysql.createConnection({
    host: 'localhost',
    port: 3306,
    user: 'root',
    password: '591318',
    database: 'certificaciones'
});

connection.connect((err) => {
    if (err) {
        console.error('Error connecting to MySQL:', err);
        process.exit(1);
    }
    console.log('Connected to MySQL.');

    const tables = ['cursos', 'historial_capacitaciones', 'tecnicos', 'usuarios'];
    let index = 0;

    function countNext() {
        if (index >= tables.length) {
            // Let's also print 5 rows from each table to see if they have data
            index = 0;
            printRowsNext();
            return;
        }
        const table = tables[index];
        connection.query(`SELECT COUNT(*) as count FROM \`${table}\``, (err, results) => {
            if (err) {
                console.error(`Error counting rows in ${table}:`, err.message);
            } else {
                console.log(`Table ${table} has ${results[0].count} rows.`);
            }
            index++;
            countNext();
        });
    }

    function printRowsNext() {
        if (index >= tables.length) {
            connection.end();
            return;
        }
        const table = tables[index];
        connection.query(`SELECT * FROM \`${table}\` LIMIT 3`, (err, results) => {
            if (err) {
                console.error(`Error querying rows in ${table}:`, err.message);
            } else {
                console.log(`Rows in ${table}:`);
                console.table(results);
            }
            index++;
            printRowsNext();
        });
    }

    countNext();
});
