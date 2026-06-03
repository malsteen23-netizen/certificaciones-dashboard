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
                if (tc.args && tc.args.TargetFile) {
                    const targetFileLower = tc.args.TargetFile.toLowerCase();
                    if (targetFileLower.includes('index.html')) {
                        if (tc.name === 'write_to_file') {
                            const code = tc.args.CodeContent;
                            if (code) {
                                const outName = `dump_step_${obj.step_index}_write.html`;
                                fs.writeFileSync(outName, code);
                                console.log(`Saved step ${obj.step_index} write to ${outName}, length: ${code.length}`);
                            } else {
                                console.log(`Step ${obj.step_index} has write_to_file but no CodeContent?`);
                            }
                        } else if (tc.name === 'replace_file_content') {
                            const outName = `dump_step_${obj.step_index}_replace.json`;
                            fs.writeFileSync(outName, JSON.stringify(tc.args, null, 2));
                            console.log(`Saved step ${obj.step_index} replace details to ${outName}`);
                        } else if (tc.name === 'multi_replace_file_content') {
                            const outName = `dump_step_${obj.step_index}_multi.json`;
                            fs.writeFileSync(outName, JSON.stringify(tc.args, null, 2));
                            console.log(`Saved step ${obj.step_index} multi replace details to ${outName}`);
                        } else {
                            console.log(`Step ${obj.step_index} used tool ${tc.name} on index.html`);
                        }
                    }
                }
            });
        }
    } catch (e) {
        // Ignore
    }
});
