const fs = require('fs');

const backupFiles = fs.readdirSync('.').filter(f => f.startsWith('backup_view_') && f.endsWith('.txt'));

// Sort files chronologically by step index
backupFiles.sort((a, b) => {
    const stepA = parseInt(a.match(/backup_view_(\d+)\.txt/)[1], 10);
    const stepB = parseInt(b.match(/backup_view_(\d+)\.txt/)[1], 10);
    return stepA - stepB;
});

console.log('Sorting backup files to process chronologically:');
console.log(backupFiles);

const fileLines = {};

backupFiles.forEach(f => {
    const content = fs.readFileSync(f, 'utf8');
    const lines = content.split('\n');
    
    lines.forEach(line => {
        const match = line.match(/^(\d+): (.*)$/);
        if (match) {
            const lineNum = parseInt(match[1], 10);
            fileLines[lineNum] = match[2];
        }
    });
});

// Let's see what is the maximum line number we have
const allLineNums = Object.keys(fileLines).map(n => parseInt(n, 10));
const maxLineNum = Math.max(...allLineNums);
console.log('Max line number found:', maxLineNum);

// Find if there are any gaps from line 1 to maxLineNum
const missingLines = [];
const reconstructedContentLines = [];

for (let i = 1; i <= maxLineNum; i++) {
    if (fileLines[i] !== undefined) {
        reconstructedContentLines.push(fileLines[i]);
    } else {
        missingLines.push(i);
    }
}

if (missingLines.length === 0) {
    const finalContent = reconstructedContentLines.join('\n');
    fs.writeFileSync('../public/index.html', finalContent);
    console.log('SUCCESS! Reconstructed and saved public/index.html, total lines:', maxLineNum);
} else {
    console.error('FAIL! Missing lines:', missingLines);
}
