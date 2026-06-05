const { Pool } = require('pg');
const pool = new Pool({
    connectionString: 'postgresql://postgres.xbzjncyidoomhpyojnnc:Destrukjhon23.@aws-1-us-west-2.pooler.supabase.com:5432/postgres',
    ssl: { rejectUnauthorized: false }
});

async function run() {
    try {
        console.log("Checking historial_capacitaciones table:");
        const resCap = await pool.query("SELECT * FROM historial_capacitaciones WHERE EXTRACT(YEAR FROM fecha_finalizacion) = 1975 OR EXTRACT(YEAR FROM CAST(fecha_finalizacion AS TIMESTAMP)) = 1975");
        console.log("Rows found:", resCap.rows.length);
        
        if (resCap.rows.length > 0) {
            console.log("Found in historial_capacitaciones! Updating...");
            for (const row of resCap.rows) {
                const newDate = new Date(row.fecha_finalizacion);
                newDate.setFullYear(2014);
                
                // Format to YYYY-MM-DD
                const formattedDate = newDate.toISOString().split('T')[0];
                
                await pool.query("UPDATE historial_capacitaciones SET fecha_finalizacion = $1 WHERE id_capacitacion = $2", [formattedDate, row.id_capacitacion]);
                console.log(`Updated row ${row.id_capacitacion} to ${formattedDate}`);
            }
        }
        
    } catch (e) {
        console.error(e);
    } finally {
        pool.end();
    }
}
run();
