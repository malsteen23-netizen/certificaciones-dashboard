const fs = require('fs');
const path = require('path');

const files = fs.readdirSync('.').filter(f => f.startsWith('backup_view_') && f.endsWith('.txt'));

files.forEach(f => {
    const content = fs.readFileSync(f, 'utf8');
    const lines = content.split('\n');
    let minLine = 99999;
    let maxLine = -1;
    
    lines.forEach(line => {
        const match = line.match(/^(\d+):/);
        if (match) {
            const num = parseInt(match[1], 10);
            if (num < minLine) minLine = num;
            if (num > maxLine) maxLine = num;
        }
    });
    
    if (maxLine !== -1) {
        console.log(`File: ${f} covers lines ${minLine} to ${maxLine}`);
    }
});
