// n8n/importer/import.mjs
import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";

const N8N_BASE_URL = process.env.N8N_BASE_URL || "http://n8n:5678";
const WORKFLOW_DIR = process.env.WORKFLOW_DIR || "/import/workflows";
const TAG_NAME = process.env.WORKFLOW_TAG || "agent-stack";
const NAME_PREFIX = process.env.WORKFLOW_NAME_PREFIX || "[agent-stack]";

const USER = process.env.N8N_BASIC_AUTH_USER || "";
const PASS = process.env.N8N_BASIC_AUTH_PASSWORD || "";

if (!USER || !PASS) {
    console.error("[importer] Missing N8N_BASIC_AUTH_USER / N8N_BASIC_AUTH_PASSWORD");
    process.exit(1);
}

const authHeader = "Basic " + Buffer.from(`${USER}:${PASS}`).toString("base64");

async function httpJson(url, options = {}) {
    const res = await fetch(url, {
        ...options,
        headers: {
            ...(options.headers || {}),
            Authorization: authHeader,
            "Content-Type": "application/json",
        },
    });

    const text = await res.text().catch(() => "");
    if (!res.ok) {
        throw new Error(`[importer] HTTP ${res.status} ${res.statusText} ${url} :: ${text}`);
    }
    try {
        return text ? JSON.parse(text) : {};
    } catch {
        return {};
    }
}

async function waitForN8n() {
    console.log(`[importer] Waiting for n8n: ${N8N_BASE_URL}`);
    for (;;) {
        try {
            const res = await fetch(`${N8N_BASE_URL}/`, { headers: { Authorization: authHeader } });
            if (res.ok) break;
        } catch {}
        await new Promise((r) => setTimeout(r, 1500));
    }
    console.log("[importer] n8n is up.");
}

async function ensureTag() {
    // GET tags
    const tags = await httpJson(`${N8N_BASE_URL}/rest/tags`, { method: "GET" });
    const list = Array.isArray(tags?.data) ? tags.data : Array.isArray(tags) ? tags : [];
    const existing = list.find((t) => t?.name === TAG_NAME);
    if (existing?.id) {
        console.log(`[importer] Tag exists: ${TAG_NAME} id=${existing.id}`);
        return existing.id;
    }

    // Create tag
    const created = await httpJson(`${N8N_BASE_URL}/rest/tags`, {
        method: "POST",
        body: JSON.stringify({ name: TAG_NAME }),
    });

    const id = created?.data?.id || created?.id;
    console.log(`[importer] Tag created: ${TAG_NAME} id=${id}`);
    return id;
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

function writeTempJson(obj, filenameHint) {
    const safe = filenameHint.replace(/[^\w.-]+/g, "_");
    const out = path.join("/tmp", `wf_${Date.now()}_${safe}`);
    fs.writeFileSync(out, JSON.stringify(obj, null, 2), "utf8");
    return out;
}

async function listAllWorkflows() {
    // n8n genelde pagination ile dönebilir; basitçe büyük limit kullanalım
    const data = await httpJson(`${N8N_BASE_URL}/rest/workflows?limit=250`, { method: "GET" });
    const items = data?.data || data?.items || data;
    return Array.isArray(items) ? items : [];
}

function workflowHasTag(wf, tagId) {
    const tags = wf?.tags;
    if (!tags) return false;
    // tags bazen [{id,name}] bazen id listesi olabilir
    if (Array.isArray(tags)) {
        return tags.some((t) => t === tagId || t?.id === tagId || t?.name === TAG_NAME);
    }
    return false;
}

async function deleteWorkflow(id, name) {
    await httpJson(`${N8N_BASE_URL}/rest/workflows/${id}`, { method: "DELETE" });
    console.log(`[importer] Deleted workflow: id=${id} name="${name || ""}"`);
}

async function cleanupByTagOrPrefix(tagId) {
    const workflows = await listAllWorkflows();
    const targets = workflows.filter((wf) => {
        const byTag = workflowHasTag(wf, tagId);
        const byPrefix = typeof wf?.name === "string" && wf.name.startsWith(NAME_PREFIX);
        return byTag || byPrefix;
    });

    if (!targets.length) {
        console.log("[importer] No existing workflows to cleanup.");
        return;
    }

    console.log(`[importer] Cleaning up ${targets.length} workflows (tag=${TAG_NAME} or prefix=${NAME_PREFIX})...`);
    for (const wf of targets) {
        await deleteWorkflow(wf.id, wf.name);
    }
}

function injectTagAndPrefix(wfJson, tagId) {
    const copy = structuredClone(wfJson);

    // Name prefix (insan gözüyle de net olsun)
    if (typeof copy.name === "string" && !copy.name.startsWith(NAME_PREFIX)) {
        copy.name = `${NAME_PREFIX} ${copy.name}`;
    } else if (!copy.name) {
        copy.name = `${NAME_PREFIX} Imported Workflow`;
    }

    // Tag inject
    // n8n import formatında tags genelde [{id,name}] şeklinde kabul eder; biz id ile basalım
    copy.tags = [{ id: tagId, name: TAG_NAME }];

    return copy;
}

function importWorkflowJson(filePath) {
    // CLI: n8n import:workflow --input=/tmp/foo.json
    execFileSync("n8n", ["import:workflow", `--input=${filePath}`], { stdio: "inherit" });
}

async function main() {
    await waitForN8n();
    const tagId = await ensureTag();

    await cleanupByTagOrPrefix(tagId);

    const files = listWorkflowFiles();
    if (!files.length) {
        console.log("[importer] No workflow json files found to import.");
        return;
    }

    console.log(`[importer] Importing ${files.length} workflow(s) with tag="${TAG_NAME}" ...`);
    for (const f of files) {
        const wf = readJson(f);
        const injected = injectTagAndPrefix(wf, tagId);
        const tmp = writeTempJson(injected, path.basename(f));
        console.log(`[importer] Import: ${path.basename(f)}`);
        importWorkflowJson(tmp);
    }

    console.log("[importer] DONE");
}

main().catch((e) => {
    console.error(e?.message || e);
    process.exit(1);
});