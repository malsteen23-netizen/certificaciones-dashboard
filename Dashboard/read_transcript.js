const fs = require('fs');
const path = require('path');

const logPath = 'C:\\Users\\Jhon Atocha\\.gemini\\antigravity\\brain\\3a3f71cf-a451-4a5a-bc42-cbed5b137589\\.system_generated\\logs\\transcript.jsonl';

if (!fs.existsSync(logPath)) {
    console.error('Log file does not exist at:', logPath);
    process.exit(1);
}

const lines = fs.readFileSync(logPath, 'utf8').split('\n');
console.log('Read lines:', lines.length);

// Let's search for "d:\\Proyectos\\certificaciones\\Dashboard\\public\\index.html" in tool calls or responses
let count = 0;
lines.forEach((lineStr, index) => {
    if (!lineStr.trim()) return;
    try {
        const obj = JSON.parse(lineStr);
        // We look for step content that contains index.html
        if (lineStr.includes('index.html') && obj.type === 'VIEW_FILE' && obj.status === 'DONE') {
            console.log(`Match ${count++} at step ${obj.step_index}`);
            // Let's print a small summary
            if (obj.content) {
                console.log('Content length:', obj.content.length);
                fs.writeFileSync(`backup_view_${obj.step_index}.txt`, obj.content);
            }
        }
    } catch (e) {
        // Ignore JSON parse errors
    }
});
