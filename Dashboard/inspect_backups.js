const fs = require('fs');
const path = require('path');

const files = fs.readdirSync('.').filter(f => f.startsWith('backup_view_') && f.endsWith('.txt'));

files.forEach(f => {
    const content = fs.readFileSync(f, 'utf8');
    const firstLines = content.split('\n').slice(0, 10).join('\n');
    console.log(`File: ${f}, Size: ${content.length} characters`);
    console.log('--- Start of file ---');
    console.log(firstLines);
    console.log('---------------------\n');
});
