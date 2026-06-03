const fs = require('fs');
const path = require('path');

const files = fs.readdirSync('.').filter(f => f.startsWith('backup_view_') && f.endsWith('.txt'));
files.sort((a, b) => a.localeCompare(b));

files.forEach(f => {
    const content = fs.readFileSync(f, 'utf8');
    console.log(`File: ${f}, Length: ${content.length}`);
    const lines = content.split('\n');
    let hasTruncated = content.includes('truncated');
    let lineCount = lines.length;
    console.log(`  Lines: ${lineCount}, Has truncated: ${hasTruncated}`);
    // Print first 5 and last 5 lines of the backup
    console.log('  --- First 5 lines ---');
    console.log(lines.slice(0, 5).join('\n'));
    console.log('  --- Last 5 lines ---');
    console.log(lines.slice(-5).join('\n'));
    console.log('---------------------\n');
});
