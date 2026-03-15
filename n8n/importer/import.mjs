// n8n/importer/import.mjs
// N8N CLI tabanlı workflow importer.
// REST API / Basic Auth kullanmaz — doğrudan DB'ye yazar.
// Yeni N8N versiyonlarıyla (1.0+) uyumludur.

import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";

const N8N_BASE_URL = process.env.N8N_BASE_URL || "http://n8n:5678";
const WORKFLOW_DIR = process.env.WORKFLOW_DIR || "/import/workflows";

// Workflow JSON içindeki placeholder URL'leri gerçek değerlerle değiştir
const AGENT_API_INTERNAL_URL = "http://agent_api:8787";
const SLACK_WEBHOOK_URL = process.env.SLACK_WEBHOOK_URL || "";

// N8N ayağa kalkana kadar bekle (/healthz — auth gerektirmez)
async function waitForN8n() {
    console.log(`[importer] Waiting for n8n: ${N8N_BASE_URL}`);
    for (;;) {
        try {
            const res = await fetch(`${N8N_BASE_URL}/healthz`);
            if (res.ok) break;
        } catch {}
        await new Promise((r) => setTimeout(r, 1500));
    }
    console.log("[importer] n8n is up.");
}

function listWorkflowFiles() {
    if (!fs.existsSync(WORKFLOW_DIR)) return [];
    return fs
        .readdirSync(WORKFLOW_DIR)
        .filter((f) => f.endsWith(".json"))
        .map((f) => path.join(WORKFLOW_DIR, f));
}

function readJson(p) {
    return JSON.parse(fs.readFileSync(p, "utf8"));
}

function substituteVars(wfJson) {
    let str = JSON.stringify(wfJson);
    // AGENT_API_URL → Docker internal URL
    str = str.replaceAll('"AGENT_API_URL"', `"${AGENT_API_INTERNAL_URL}/ask"`);
    // SLACK_WEBHOOK_URL → gerçek webhook (boşsa placeholder kalır, kullanıcı N8N UI'dan girer)
    if (SLACK_WEBHOOK_URL) {
        str = str.replaceAll('"SLACK_WEBHOOK_URL"', `"${SLACK_WEBHOOK_URL}"`);
    }
    return JSON.parse(str);
}

function writeTempJson(obj, filenameHint) {
    const safe = filenameHint.replace(/[^\w.-]+/g, "_");
    const out = path.join("/tmp", `wf_${Date.now()}_${safe}`);
    fs.writeFileSync(out, JSON.stringify(obj, null, 2), "utf8");
    return out;
}

function importWorkflowJson(filePath) {
    execFileSync("n8n", ["import:workflow", `--input=${filePath}`], { stdio: "inherit" });
}

async function main() {
    await waitForN8n();

    const files = listWorkflowFiles();
    if (!files.length) {
        console.log("[importer] No workflow json files found to import.");
        return;
    }

    console.log(`[importer] Importing ${files.length} workflow(s)...`);
    for (const f of files) {
        const wf = readJson(f);
        const substituted = substituteVars(wf);
        const tmp = writeTempJson(substituted, path.basename(f));
        console.log(`[importer] Import: ${path.basename(f)}`);
        importWorkflowJson(tmp);
    }

    console.log("[importer] DONE");
}

main().catch((e) => {
    console.error(e?.message || e);
    process.exit(1);
});
