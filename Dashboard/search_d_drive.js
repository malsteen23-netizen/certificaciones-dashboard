const fs = require('fs');
const path = require('path');

const rootPath = 'd:\\Proyectos';

function traverse(dir) {
    let files = [];
    try {
        files = fs.readdirSync(dir);
    } catch (e) {
        return; // Ignore permission errors
    }
    
    for (const file of files) {
        const fullPath = path.join(dir, file);
        let stat;
        try {
            stat = fs.statSync(fullPath);
        } catch (e) {
            continue;
        }
        
        if (stat.isDirectory()) {
            const lower = file.toLowerCase();
            if (lower === 'node_modules' || lower === '.git') {
                continue;
            }
            traverse(fullPath);
        } else if (file === 'index.html' && stat.size > 40000) {
            try {
                const content = fs.readFileSync(fullPath, 'utf8');
                if (content.includes('TechDash') || content.includes('Control de Capacitaciones')) {
                    console.log('FOUND BACKUP:', fullPath, 'Size:', stat.size, 'Modified:', stat.mtime);
                }
            } catch (e) {}
        }
    }
}

console.log('Starting search under:', rootPath);
traverse(rootPath);
console.log('Search finished.');
