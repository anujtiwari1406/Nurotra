/**
 * Script Executor Service
 * Equivalent of run_bash + create_file + str_replace from the reference architecture.
 * Allows the LLM pipeline to write generation scripts, execute them, and patch them.
 */
const { execSync, exec } = require("child_process");
const fs = require("fs");
const path = require("path");
const os = require("os");

// Workspace directory for temp scripts and generated files
const WORKSPACE_DIR = path.join(__dirname, "..", "workspace");

// Ensure workspace exists
if (!fs.existsSync(WORKSPACE_DIR)) {
    fs.mkdirSync(WORKSPACE_DIR, { recursive: true });
}

/**
 * Run a shell command synchronously. Equivalent of `run_bash`.
 * @param {string} command - The shell command to execute
 * @param {number} timeout - Timeout in ms (default 60s)
 * @returns {{ stdout: string, stderr: string, exitCode: number }}
 */
const runCommand = (command, timeout = 60000) => {
    try {
        console.log(`[ScriptExecutor] Running: ${command.substring(0, 100)}...`);
        const stdout = execSync(command, {
            cwd: WORKSPACE_DIR,
            timeout,
            encoding: "utf-8",
            maxBuffer: 10 * 1024 * 1024, // 10MB
            env: { ...process.env, NODE_PATH: path.join(__dirname, "..", "node_modules") }
        });
        console.log(`[ScriptExecutor] Success: ${(stdout || "").substring(0, 200)}`);
        return { stdout: stdout || "done", stderr: "", exitCode: 0 };
    } catch (err) {
        const stderr = err.stderr || err.message || "unknown error";
        const stdout = err.stdout || "";
        console.error(`[ScriptExecutor] Failed: ${stderr.substring(0, 300)}`);
        return { stdout, stderr, exitCode: err.status || 1 };
    }
};

/**
 * Create a temporary script file in the workspace.
 * @param {string} content - The script content
 * @param {string} ext - File extension ('.js' or '.py')
 * @param {string} [name] - Optional filename (without extension)
 * @returns {string} Absolute path to the created script
 */
const createScript = (content, ext = ".js", name = null) => {
    const fileName = name || `gen_${Date.now()}`;
    const filePath = path.join(WORKSPACE_DIR, `${fileName}${ext}`);

    // Ensure parent dirs exist
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, content, "utf-8");

    console.log(`[ScriptExecutor] Script created: ${filePath} (${content.length} chars)`);
    return filePath;
};

/**
 * Execute a Node.js generation script and return the generated file as a Buffer.
 * This is the primary method for script-based generation.
 * 
 * @param {string} scriptContent - The full JS script content
 * @param {string} outputFileName - Expected output filename (e.g. 'output.pptx')
 * @returns {{ buffer: Buffer|null, scriptPath: string, outputPath: string, logs: string }}
 */
const executeNodeScript = (scriptContent, outputFileName = "output.pptx") => {
    const scriptPath = createScript(scriptContent, ".js");
    const outputPath = path.join(WORKSPACE_DIR, outputFileName);

    // Clean up previous output if exists
    if (fs.existsSync(outputPath)) {
        fs.unlinkSync(outputPath);
    }

    // Execute the script
    const result = runCommand(`node "${scriptPath}"`, 90000);

    // Read the generated file
    let buffer = null;
    if (fs.existsSync(outputPath)) {
        buffer = fs.readFileSync(outputPath);
        console.log(`[ScriptExecutor] Output file read: ${outputPath} (${buffer.length} bytes)`);
    } else {
        console.warn(`[ScriptExecutor] Expected output not found: ${outputPath}`);
    }

    return {
        buffer,
        scriptPath,
        outputPath,
        logs: result.stdout + (result.stderr ? `\nSTDERR: ${result.stderr}` : "")
    };
};

/**
 * Execute a Python generation script and return the generated file as a Buffer.
 * 
 * @param {string} scriptContent - The full Python script content
 * @param {string} outputFileName - Expected output filename (e.g. 'output.xlsx')
 * @returns {{ buffer: Buffer|null, scriptPath: string, outputPath: string, logs: string }}
 */
const executePythonScript = (scriptContent, outputFileName = "output.xlsx") => {
    const scriptPath = createScript(scriptContent, ".py");
    const outputPath = path.join(WORKSPACE_DIR, outputFileName);

    // Clean up previous output
    if (fs.existsSync(outputPath)) {
        fs.unlinkSync(outputPath);
    }

    // Determine python command (python3 on Linux, python on Windows)
    const pythonCmd = os.platform() === "win32" ? "python" : "python3";
    const result = runCommand(`${pythonCmd} "${scriptPath}"`, 90000);

    let buffer = null;
    if (fs.existsSync(outputPath)) {
        buffer = fs.readFileSync(outputPath);
        console.log(`[ScriptExecutor] Output file read: ${outputPath} (${buffer.length} bytes)`);
    }

    return {
        buffer,
        scriptPath,
        outputPath,
        logs: result.stdout + (result.stderr ? `\nSTDERR: ${result.stderr}` : "")
    };
};

/**
 * Replace a unique string in a script file. Equivalent of `str_replace`.
 * Used for self-correction: LLM patches its own script without rewriting.
 * 
 * @param {string} filePath - Path to the script file
 * @param {string} oldStr - The exact string to find (must appear exactly once)
 * @param {string} newStr - The replacement string
 * @returns {{ success: boolean, message: string }}
 */
const strReplace = (filePath, oldStr, newStr) => {
    try {
        if (!fs.existsSync(filePath)) {
            return { success: false, message: `File not found: ${filePath}` };
        }

        const content = fs.readFileSync(filePath, "utf-8");
        const count = content.split(oldStr).length - 1;

        if (count === 0) {
            return { success: false, message: "old_str not found in file" };
        }
        if (count > 1) {
            return { success: false, message: `old_str appears ${count} times — must be unique` };
        }

        const newContent = content.replace(oldStr, newStr);
        fs.writeFileSync(filePath, newContent, "utf-8");
        console.log(`[ScriptExecutor] str_replace successful in ${filePath}`);
        return { success: true, message: "replacement successful" };
    } catch (err) {
        return { success: false, message: err.message };
    }
};

/**
 * Read a file from the workspace.
 * @param {string} fileName - File name within workspace
 * @returns {Buffer|null}
 */
const readWorkspaceFile = (fileName) => {
    const filePath = path.join(WORKSPACE_DIR, fileName);
    if (!fs.existsSync(filePath)) return null;
    return fs.readFileSync(filePath);
};

/**
 * List all files in the workspace directory.
 * @returns {string[]}
 */
const listWorkspace = () => {
    try {
        if (!fs.existsSync(WORKSPACE_DIR)) return [];
        return fs.readdirSync(WORKSPACE_DIR);
    } catch (err) {
        console.error("[ScriptExecutor] Failed to list workspace:", err.message);
        return [];
    }
};

/**
 * Clean up workspace — remove old generated files and scripts.
 * Keeps files less than 1 hour old.
 */
const cleanWorkspace = () => {
    try {
        if (!fs.existsSync(WORKSPACE_DIR)) return;
        const files = fs.readdirSync(WORKSPACE_DIR);
        const oneHourAgo = Date.now() - (60 * 60 * 1000);

        let cleaned = 0;
        for (const file of files) {
            const filePath = path.join(WORKSPACE_DIR, file);
            const stat = fs.statSync(filePath);
            if (stat.mtimeMs < oneHourAgo) {
                fs.unlinkSync(filePath);
                cleaned++;
            }
        }
        if (cleaned > 0) {
            console.log(`[ScriptExecutor] Cleaned ${cleaned} old workspace files`);
        }
    } catch (err) {
        console.warn("[ScriptExecutor] Workspace cleanup error:", err.message);
    }
};

/**
 * Get the workspace directory path.
 * @returns {string}
 */
const getWorkspacePath = () => WORKSPACE_DIR;

module.exports = {
    runCommand,
    createScript,
    executeNodeScript,
    executePythonScript,
    strReplace,
    readWorkspaceFile,
    listWorkspace,
    cleanWorkspace,
    getWorkspacePath
};
