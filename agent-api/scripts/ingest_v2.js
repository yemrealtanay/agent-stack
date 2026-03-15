import fs from "fs";
import path from "path";
import crypto from "crypto";
import OpenAI from "openai";

const WORKSPACE = process.env.WORKSPACE_MOUNT || "/workspace";
const REPOS = (process.env.REPOS || "")
    .split(",")
    .map((r) => r.trim())
    .filter(Boolean);

// Sadece bu klasör işlenecek
const INGEST_SUBDIR = (process.env.INGEST_SUBDIR || "").replace(/^\/+|\/+$/g, ""); // iceberg/V2

const QDRANT_URL = process.env.QDRANT_URL || "http://localhost:6333";
const COLLECTION_PREFIX = process.env.QDRANT_COLLECTION_PREFIX || "code_v2_";

// Embedding
const OPENAI_EMBED_MODEL = process.env.OPENAI_EMBED_MODEL || "text-embedding-3-small";

// Batch / performans
const EMBED_BATCH_SIZE = Number(process.env.EMBED_BATCH_SIZE || 96);
const UPSERT_BATCH_SIZE = Number(process.env.UPSERT_BATCH_SIZE || 96);

// Chunking (kod için satır bazlı)
const CODE_LINES_PER_CHUNK = Number(process.env.CODE_LINES_PER_CHUNK || 160);
const CODE_OVERLAP_LINES = Number(process.env.CODE_OVERLAP_LINES || 30);

// Boyut sınırı
const MAX_FILE_SIZE = Number(process.env.MAX_FILE_SIZE || 200_000);

// Dosya filtreleri
const IGNORE_DIRS = [
    "node_modules",
    "vendor",
    ".git",
    "storage",
    "bootstrap/cache",
    "public/build",
    "dist",
    "build",
    ".next",
    ".nuxt",
    ".turbo"
];

const ALLOWED_EXT = [".php", ".js", ".ts", ".vue", ".json", ".md"];

if (!process.env.OPENAI_API_KEY) throw new Error("OPENAI_API_KEY missing");

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

/* --------------------------- helpers --------------------------- */

function sha1(s) {
    return crypto.createHash("sha1").update(s).digest("hex");
}

function detectLangByExt(ext) {
    switch (ext) {
        case ".php": return "php";
        case ".js": return "javascript";
        case ".ts": return "typescript";
        case ".vue": return "vue";
        case ".json": return "json";
        case ".md": return "markdown";
        default: return "text";
    }
}

function isIgnoredDir(fullPath) {
    // fullPath içinde herhangi bir ignore segmenti geçiyorsa
    return IGNORE_DIRS.some((d) => fullPath.split(path.sep).includes(d));
}

function scanFiles(dir, results = []) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });

    for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);

        if (entry.isDirectory()) {
            if (isIgnoredDir(fullPath)) continue;
            scanFiles(fullPath, results);
            continue;
        }

        if (!ALLOWED_EXT.some((ext) => entry.name.endsWith(ext))) continue;

        const stat = fs.statSync(fullPath);
        if (stat.size > MAX_FILE_SIZE) continue;

        results.push(fullPath);
    }

    return results;
}

/* --------------------------- chunking --------------------------- */

function chunkMarkdownByHeadings(content, maxChars = 2200) {
    // Basit heading bazlı bölme + max chars
    const lines = content.split("\n");
    const sections = [];
    let cur = { title: "", lines: [] };

    const flush = () => {
        if (cur.lines.length) sections.push(cur);
        cur = { title: "", lines: [] };
    };

    for (const line of lines) {
        const isHeading = /^#{1,3}\s+/.test(line);
        if (isHeading && cur.lines.length) flush();
        if (isHeading) cur.title = line.trim();
        cur.lines.push(line);
    }
    flush();

    const chunks = [];
    for (const s of sections) {
        const txt = s.lines.join("\n").trim();
        if (!txt) continue;
        if (txt.length <= maxChars) {
            chunks.push({ text: txt, startLine: null, endLine: null, sectionTitle: s.title || "" });
            continue;
        }
        // büyük section => parçala
        for (let i = 0; i < txt.length; i += maxChars) {
            chunks.push({
                text: txt.slice(i, i + maxChars),
                startLine: null,
                endLine: null,
                sectionTitle: s.title || ""
            });
        }
    }

    return chunks;
}

function chunkCodeByLines(content, linesPerChunk, overlapLines) {
    const lines = content.split("\n");
    const chunks = [];
    let start = 0;

    while (start < lines.length) {
        const end = Math.min(start + linesPerChunk, lines.length);
        const slice = lines.slice(start, end).join("\n");
        chunks.push({
            text: slice,
            startLine: start + 1,
            endLine: end
        });
        if (end === lines.length) break;
        start = Math.max(0, end - overlapLines);
    }

    return chunks;
}

/* --------------------------- embedding --------------------------- */

async function embedBatch(texts) {
    const resp = await openai.embeddings.create({
        model: OPENAI_EMBED_MODEL,
        input: texts
    });
    return resp.data.map((d) => d.embedding);
}

/* --------------------------- qdrant --------------------------- */

async function qdrantFetch(url, opts) {
    const r = await fetch(url, opts);
    if (!r.ok) {
        const t = await r.text().catch(() => "");
        throw new Error(`QDRANT ${r.status} ${r.statusText}: ${t}`);
    }
    return r.json().catch(() => ({}));
}

async function ensureCollection(name, vectorSize) {
    // PUT aynı isim varsa overwrite davranışı gösterebilir; emin olmak için önce GET yapıp yoksa create
    const exists = await fetch(`${QDRANT_URL}/collections/${name}`, { method: "GET" })
        .then((r) => r.ok)
        .catch(() => false);

    if (exists) return;

    await qdrantFetch(`${QDRANT_URL}/collections/${name}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            vectors: { size: vectorSize, distance: "Cosine" },
            optimizers_config: { indexing_threshold: 10000 }
        })
    });
}

async function upsertBatch(collection, points) {
    await qdrantFetch(`${QDRANT_URL}/collections/${collection}/points`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ points })
    });
}

async function deleteByPath(collection, repoName, qdrantPath) {
    await qdrantFetch(
        `${QDRANT_URL}/collections/${collection}/points/delete?wait=true`,
        {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                filter: {
                    must: [
                        { key: "repo", match: { value: repoName } },
                        { key: "path", match: { value: qdrantPath } }
                    ]
                }
            })
        }
    );
}

/* --------------------------- ingest --------------------------- */

function buildEmbedText({ repo, relPath, ext, chunkText }) {
    // Embedding metni: path/lang + code
    return [
        `repo=${repo}`,
        `path=${relPath}`,
        `ext=${ext}`,
        `----`,
        chunkText
    ].join("\n");
}

async function ingestRepositorySubdir(repoName) {
    const repoRoot = path.join(WORKSPACE, repoName);

    if (!fs.existsSync(repoRoot)) {
        console.log(`Repo bulunamadı: ${repoRoot}`);
        return;
    }

    const targetRoot = INGEST_SUBDIR
        ? path.join(repoRoot, INGEST_SUBDIR)
        : repoRoot;

    if (!fs.existsSync(targetRoot)) {
        console.log(`Hedef klasör bulunamadı: ${targetRoot}`);
        return;
    }

    const collection = `${COLLECTION_PREFIX}${repoName}`;
    console.log(`\nIngest başlıyor: repo=${repoName} subdir=${INGEST_SUBDIR || "(root)"} collection=${collection}`);

    // text-embedding-3-small => 1536
    const VECTOR_SIZE = 1536;
    await ensureCollection(collection, VECTOR_SIZE);

    const files = scanFiles(targetRoot);
    console.log(`Dosya sayısı: ${files.length}`);

    let globalId = 0;
    let totalChunks = 0;

    let embedQueue = [];
    let pointQueue = [];

    const flush = async () => {
        if (!embedQueue.length) return;

        const vectors = await embedBatch(embedQueue.map((x) => x.embedText));

        // vektörleri points'e bağla
        for (let i = 0; i < embedQueue.length; i++) {
            const item = embedQueue[i];
            const vector = vectors[i];

            pointQueue.push({
                id: item.id, // uint
                vector,
                payload: item.payload
            });
        }

        embedQueue = [];

        // upsert batch batch
        while (pointQueue.length) {
            const batch = pointQueue.splice(0, UPSERT_BATCH_SIZE);
            await upsertBatch(collection, batch);
        }
    };

    for (const file of files) {
        const relPath = path.relative(repoRoot, file).replaceAll("\\", "/");
        const qdrantPath = `/${relPath}`;
        await deleteByPath(collection, repoName, qdrantPath);
        const ext = path.extname(file).toLowerCase();
        const lang = detectLangByExt(ext);

        const stat = fs.statSync(file);
        const mtimeMs = stat.mtimeMs;

        const content = fs.readFileSync(file, "utf-8");

        let chunks;
        if (ext === ".md") {
            chunks = chunkMarkdownByHeadings(content, 2400);
        } else {
            chunks = chunkCodeByLines(content, CODE_LINES_PER_CHUNK, CODE_OVERLAP_LINES);
        }

        console.log(`Dosya: /${relPath} | chunk sayısı: ${chunks.length}`);

        for (let idx = 0; idx < chunks.length; idx++) {
            const ch = chunks[idx];

            const payload = {
                repo: repoName,
                path: `/${relPath}`,
                ext,
                lang,
                chunk_index: idx,
                start_line: ch.startLine ?? null,
                end_line: ch.endLine ?? null,
                section: ch.sectionTitle ?? null,
                mtime_ms: mtimeMs,
                // dedupe için hash
                hash: sha1(`${relPath}::${idx}::${ch.text}`)
            };

            const embedText = buildEmbedText({
                repo: repoName,
                relPath: `/${relPath}`,
                ext,
                chunkText: ch.text
            });

            embedQueue.push({
                id: globalId++, // uint id
                embedText,
                payload: { ...payload, code: ch.text } // code payload’da kalsın (ileride istersek kaldırırız)
            });

            totalChunks++;

            if (embedQueue.length >= EMBED_BATCH_SIZE) {
                await flush();
                if (totalChunks % 200 === 0) console.log(`→ ${totalChunks} chunk işlendi...`);
            }
        }
    }

    // kalanları bas
    await flush();

    console.log(`Tamamlandı: ${repoName} | ${totalChunks} chunk`);
}

/* --------------------------- run --------------------------- */

async function run() {
    if (!REPOS.length) {
        console.log("REPOS env var boş. İndekslenecek repo bulunamadı.");
        console.log("Örnek: REPOS=my-repo,other-repo");
        process.exit(0);
    }

    console.log(`\nIngest başlıyor: ${REPOS.length} repo — [${REPOS.join(", ")}]`);

    for (const repo of REPOS) {
        await ingestRepositorySubdir(repo);
    }

    console.log("\nIngest tamamlandı.");
}

run().catch((e) => {
    console.error("INGEST ERROR:", e?.message || e);
    process.exit(1);
});