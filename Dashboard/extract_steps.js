const fs = require('fs');

const logPath = 'C:\\Users\\Jhon Atocha\\.gemini\\antigravity\\brain\\3a3f71cf-a451-4a5a-bc42-cbed5b137589\\.system_generated\\logs\\transcript.jsonl';

const lines = fs.readFileSync(logPath, 'utf8').split('\n');

lines.forEach((lineStr) => {
    if (!lineStr.trim()) return;
    try {
        const obj = JSON.parse(lineStr);
        if (obj.step_index === 30 && obj.type === 'VIEW_FILE') {
            fs.writeFileSync('step_30_output.txt', obj.content);
            console.log('Saved step 30 output');
        }
        if (obj.step_index === 32 && obj.type === 'VIEW_FILE') {
            fs.writeFileSync('step_32_output.txt', obj.content);
            console.log('Saved step 32 output');
        }
    } catch (e) {}
});
