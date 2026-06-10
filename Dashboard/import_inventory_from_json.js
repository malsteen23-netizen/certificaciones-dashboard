const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

const pgPool = new Pool({
    connectionString: 'postgresql://postgres.xbzjncyidoomhpyojnnc:Destrukjhon23.@aws-1-us-west-2.pooler.supabase.com:5432/postgres',
    ssl: { rejectUnauthorized: false }
});

async function importData() {
    try {
        const dataPath = path.join(__dirname, 'inventory_data.json');
        if (!fs.existsSync(dataPath)) {
            console.log('No inventory_data.json found.');
            return;
        }

        const data = JSON.parse(fs.readFileSync(dataPath, 'utf-8'));

        for (const user of data.users) {
            await pgPool.query(`
                INSERT INTO inv_users (id, username, email, password_hash, role, created_at)
                VALUES ($1, $2, $3, $4, $5, $6)
                ON CONFLICT (id) DO NOTHING
            `, [user.id, user.username, user.email, user.password_hash, user.role, user.created_at]);
        }
        console.log('Usuarios importados.');

        for (const proj of data.projects) {
            await pgPool.query(`
                INSERT INTO inv_projects (id, name, client_name, description, start_date, end_date, is_active, created_at)
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
                ON CONFLICT (id) DO NOTHING
            `, [proj.id, proj.name, proj.client_name, proj.description, proj.start_date, proj.end_date, proj.is_active, proj.created_at]);
        }
        console.log('Proyectos importados.');

        for (const asset of data.assets) {
            await pgPool.query(`
                INSERT INTO inv_assets (id, serial_number, asset_tag, hostname, area, ip_address, brand, model, asset_type, processor, ram_gb, storage_gb, storage_type, operating_system, purchase_date, has_warranty, warranty_expiry, status, notes, created_at, updated_at)
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21)
                ON CONFLICT (id) DO NOTHING
            `, [
                asset.id, asset.serial_number, asset.asset_tag, asset.hostname, asset.area, asset.ip_address,
                asset.brand, asset.model, asset.asset_type, asset.processor, asset.ram_gb, asset.storage_gb,
                asset.storage_type, asset.operating_system, asset.purchase_date, asset.has_warranty,
                asset.warranty_expiry, asset.status, asset.notes, asset.created_at, asset.updated_at
            ]);
        }
        console.log('Activos importados.');

        for (const asgn of data.assignments) {
            await pgPool.query(`
                INSERT INTO inv_assignments (id, asset_id, project_id, assigned_user, assigned_email, assigned_department, rental_start, rental_end, return_date, monthly_rate, notes, is_active, created_by, created_at, updated_at)
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
                ON CONFLICT (id) DO NOTHING
            `, [
                asgn.id, asgn.asset_id, asgn.project_id, asgn.assigned_user, asgn.assigned_email,
                asgn.assigned_department, asgn.rental_start, asgn.rental_end, asgn.return_date,
                asgn.monthly_rate, asgn.notes, asgn.is_active, asgn.created_by, asgn.created_at, asgn.updated_at
            ]);
        }
        console.log('Asignaciones importadas.');

        for (const hist of data.asset_history) {
            await pgPool.query(`
                INSERT INTO inv_asset_history (id, asset_id, action, description, performed_by, created_at)
                VALUES ($1, $2, $3, $4, $5, $6)
                ON CONFLICT (id) DO NOTHING
            `, [hist.id, hist.asset_id, hist.action, hist.description, hist.performed_by, hist.created_at]);
        }
        console.log('Historial importado.');

        // Actualizar secuencias para Postgres
        await pgPool.query(`SELECT setval('inv_users_id_seq', COALESCE((SELECT MAX(id)+1 FROM inv_users), 1), false)`);
        await pgPool.query(`SELECT setval('inv_projects_id_seq', COALESCE((SELECT MAX(id)+1 FROM inv_projects), 1), false)`);
        await pgPool.query(`SELECT setval('inv_assets_id_seq', COALESCE((SELECT MAX(id)+1 FROM inv_assets), 1), false)`);
        await pgPool.query(`SELECT setval('inv_assignments_id_seq', COALESCE((SELECT MAX(id)+1 FROM inv_assignments), 1), false)`);
        await pgPool.query(`SELECT setval('inv_asset_history_id_seq', COALESCE((SELECT MAX(id)+1 FROM inv_asset_history), 1), false)`);

    } catch (error) {
        console.error('Error importando datos:', error);
    } finally {
        await pgPool.end();
    }
}

importData();
