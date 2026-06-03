const fs = require('fs');
const path = require('path');

const logPath = 'C:\\Users\\Jhon Atocha\\.gemini\\antigravity\\brain\\3a3f71cf-a451-4a5a-bc42-cbed5b137589\\.system_generated\\logs\\transcript.jsonl';

if (!fs.existsSync(logPath)) {
    console.error('Log file does not exist at:', logPath);
    process.exit(1);
}

const lines = fs.readFileSync(logPath, 'utf8').split('\n');
console.log('Read lines:', lines.length);

lines.forEach((lineStr, index) => {
    if (!lineStr.trim()) return;
    try {
        const obj = JSON.parse(lineStr);
        if (obj.tool_calls) {
            obj.tool_calls.forEach(tc => {
                if (tc.name === 'write_to_file' || tc.name === 'replace_file_content' || tc.name === 'multi_replace_file_content') {
                    console.log(`Step ${obj.step_index}: ${tc.name} TargetFile=${tc.args ? tc.args.TargetFile : 'none'}`);
                }
            });
        }
    } catch (e) {
        // Ignore
    }
});
