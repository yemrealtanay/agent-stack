import fs from "fs";
import path from "path";
import OpenAI from "openai";

const WORKSPACE = process.env.WORKSPACE_MOUNT || "/workspace";
const REPOS = (process.env.REPOS || "")
    .split(",")
    .map(r => r.trim())
    .filter(Boolean);

const QDRANT_URL = process.env.QDRANT_URL || "http://localhost:6333";
const OPENAI_MODEL = "text-embedding-3-small";
let globalPointId = 0;

console.log("---- INGEST DEBUG START ----");
console.log("WORKSPACE:", WORKSPACE);
console.log("REPOS:", REPOS);
console.log("QDRANT_URL:", QDRANT_URL);
console.log("----------------------------");

if (!process.env.OPENAI_API_KEY) {
    throw new Error("OPENAI_API_KEY missing");
}

const openai = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY
});

/* -------------------------------------------------- */
/* FILTERS */
/* -------------------------------------------------- */

const IGNORE_DIRS = [
    "node_modules",
    "vendor",
    ".git",
    "storage",
    "bootstrap/cache",
    "public/build"
];

const ALLOWED_EXT = [
    ".php",
    ".js",
    ".ts",
    ".vue",
    ".json",
    ".md"
];

const MAX_FILE_SIZE = 200_000;
const MAX_CHARS_PER_CHUNK = 1200;

/* -------------------------------------------------- */
/* FILE SCAN */
/* -------------------------------------------------- */

function scanFiles(dir, results = []) {
    let entries;
    try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (e) {
        console.log("Dir okunamadı:", dir, e.message);
        return results;
    }

    for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);

        if (entry.isDirectory()) {
            if (IGNORE_DIRS.some(d => fullPath.includes(d))) continue;
            scanFiles(fullPath, results);
        } else {
            if (!ALLOWED_EXT.some(ext => entry.name.endsWith(ext))) continue;

            const stat = fs.statSync(fullPath);
            if (stat.size > MAX_FILE_SIZE) continue;

            results.push(fullPath);
        }
    }

    return results;
}

/* -------------------------------------------------- */
/* CHUNKING */
/* -------------------------------------------------- */

function chunkContent(content) {
    const chunks = [];
    for (let i = 0; i < content.length; i += MAX_CHARS_PER_CHUNK) {
        chunks.push(content.slice(i, i + MAX_CHARS_PER_CHUNK));
    }
    return chunks;
}

/* -------------------------------------------------- */
/* EMBEDDING */
/* -------------------------------------------------- */

async function embed(text) {
    try {
        const response = await openai.embeddings.create({
            model: OPENAI_MODEL,
            input: text
        });
        return response.data[0].embedding;
    } catch (e) {
        console.log("Embedding error:", e.message);
        throw e;
    }
}

/* -------------------------------------------------- */
/* QDRANT */
/* -------------------------------------------------- */

async function ensureCollection(name) {
    console.log("Collection ensure:", name);

    await fetch(`${QDRANT_URL}/collections/${name}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            vectors: {
                size: 1536,
                distance: "Cosine"
            }
        })
    }).catch(err => {
        console.log("Collection oluşturulamadı:", err.message);
    });
}

async function upsertPoint(collection, id, vector, payload) {
    const response = await fetch(`${QDRANT_URL}/collections/${collection}/points`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            points: [
                {
                    id,
                    vector,
                    payload
                }
            ]
        })
    });

    const text = await response.text();

    if (!response.ok) {
        console.error("QDRANT ERROR:", text);
    }
}

/* -------------------------------------------------- */
/* INGEST */
/* -------------------------------------------------- */

async function ingestRepository(repoName) {
    const repoPath = path.join(WORKSPACE, repoName);

    console.log("\nRepo işleniyor:", repoName);
    console.log("Repo path:", repoPath);

    if (!fs.existsSync(repoPath)) {
        console.log("Repo bulunamadı:", repoPath);
        return;
    }

    await ensureCollection(repoName);

    const files = scanFiles(repoPath);

    console.log(`Toplam dosya bulundu: ${files.length}`);
    console.log("İlk 5 dosya:", files.slice(0, 5));

    let counter = 0;

    for (const file of files) {
        const relative = file.replace(repoPath, "");
        const content = fs.readFileSync(file, "utf-8");
        const chunks = chunkContent(content);

        console.log(`Dosya: ${relative} | chunk sayısı: ${chunks.length}`);

        for (const chunk of chunks) {
            const vector = await embed(chunk);

            await upsertPoint(
                repoName,
                globalPointId++,
                vector,
                {
                    repo: repoName,
                    file: relative,
                    code: chunk
                }
            );

            counter++;

            if (counter % 20 === 0) {
                console.log(`→ ${counter} chunk işlendi...`);
            }
        }
    }

    console.log(`Tamamlandı: ${repoName} | toplam chunk: ${counter}`);
}

/* -------------------------------------------------- */
/* RUN */
/* -------------------------------------------------- */

async function run() {
    if (!REPOS.length) {
        console.log("REPOS boş.");
        return;
    }

    for (const repo of REPOS) {
        await ingestRepository(repo);
    }

    console.log("\nTüm ingest tamamlandı.");
}

run();