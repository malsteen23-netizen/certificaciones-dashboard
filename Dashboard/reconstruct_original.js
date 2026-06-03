const fs = require('fs');

const file30 = fs.readFileSync('step_30_output.txt', 'utf8').split('\n');
const file32 = fs.readFileSync('step_32_output.txt', 'utf8').split('\n');

const originalLines = {};

// Parse step_30 (contains lines 1 to ~800)
file30.forEach(line => {
    const match = line.match(/^\d+: (\d+): (.*)$/);
    if (match) {
        const lineNum = parseInt(match[1], 10);
        originalLines[lineNum] = match[2];
    }
});

// Parse step_32 (contains lines 700 to 1021)
file32.forEach(line => {
    const match = line.match(/^\d+: (\d+): (.*)$/);
    if (match) {
        const lineNum = parseInt(match[1], 10);
        originalLines[lineNum] = match[2];
    }
});

// Build the original index.html content
const outputLines = [];
let missing = 0;
for (let i = 1; i <= 1021; i++) {
    if (originalLines[i] !== undefined) {
        outputLines.push(originalLines[i]);
    } else {
        console.error('Missing line:', i);
        missing++;
    }
}

if (missing === 0) {
    const originalContent = outputLines.join('\n');
    fs.writeFileSync('reconstructed_original_index.html', originalContent);
    console.log('SUCCESS! Saved reconstructed original index.html, total lines:', outputLines.length);
} else {
    console.log('FAIL! There are missing lines:', missing);
}
