import fs from "fs";
import path from "path";
import crypto from "crypto";
import OpenAI from "openai";

const WORKSPACE = process.env.WORKSPACE_MOUNT || "/workspace";
const REPO = process.env.REINDEX_REPO || "lifesycle-api";
const SUBDIR = (process.env.INGEST_SUBDIR || "iceberg/V2").replace(/^\/+|\/+$/g, "");
const QDRANT_URL = process.env.QDRANT_URL || "http://qdrant:6333";
const COLLECTION_PREFIX = process.env.QDRANT_COLLECTION_PREFIX || "code_v2_";
const COLLECTION = `${COLLECTION_PREFIX}${REPO}`;

const OPENAI_EMBED_MODEL = process.env.OPENAI_EMBED_MODEL || "text-embedding-3-small";
const EMBED_BATCH_SIZE = Number(process.env.EMBED_BATCH_SIZE || 96);
const UPSERT_BATCH_SIZE = Number(process.env.UPSERT_BATCH_SIZE || 96);

const CODE_LINES_PER_CHUNK = Number(process.env.CODE_LINES_PER_CHUNK || 160);
const CODE_OVERLAP_LINES = Number(process.env.CODE_OVERLAP_LINES || 30);
const MAX_FILE_SIZE = Number(process.env.MAX_FILE_SIZE || 200_000);

const ALLOWED_EXT = [".php", ".js", ".ts", ".vue", ".json", ".md"];

/* --------------------------- boot --------------------------- */

function ts() {
    return new Date().toISOString();
}
function log(...args) {
    console.log(`[${ts()}]`, ...args);
}
function warn(...args) {
    console.warn(`[${ts()}] WARN`, ...args);
}
function errlog(...args) {
    console.error(`[${ts()}] ERROR`, ...args);
}

if (!process.env.OPENAI_API_KEY) throw new Error("OPENAI_API_KEY missing");
const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

/* --------------------------- utils --------------------------- */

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

function isAllowedFile(rel) {
    const ext = path.extname(rel).toLowerCase();
    return ALLOWED_EXT.includes(ext);
}

function withinSubdir(rel) {
    const normalized = rel.replaceAll("\\", "/").replace(/^\/+/, "");
    return normalized.startsWith(`${SUBDIR}/`);
}

/* --------------------------- chunking --------------------------- */

function chunkMarkdownByHeadings(content, maxChars = 2400) {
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

        for (let i = 0; i < txt.length; i += maxChars) {
            chunks.push({
                text: txt.slice(i, i + maxChars),
                startLine: null,
                endLine: null,
                sectionTitle: s.title || "",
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
        chunks.push({
            text: lines.slice(start, end).join("\n"),
            startLine: start + 1,
            endLine: end,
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
        input: texts,
    });
    return resp.data.map((d) => d.embedding);
}

/* --------------------------- qdrant --------------------------- */

async function qdrantFetch(url, opts) {
    const r = await fetch(url, opts);
    const text = await r.text().catch(() => "");
    if (!r.ok) throw new Error(`QDRANT ${r.status} ${r.statusText}: ${text}`);
    try { return JSON.parse(text); } catch { return {}; }
}

async function deleteByPath(repo, filePath) {
    const filter = {
        must: [
            { key: "repo", match: { value: repo } },
            { key: "path", match: { value: filePath } },
        ],
    };

    // wait=true ile bitmesini bekliyoruz ki upsert çakışmasın
    await qdrantFetch(`${QDRANT_URL}/collections/${COLLECTION}/points/delete?wait=true`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filter }),
    });
}

async function upsertBatch(points) {
    await qdrantFetch(`${QDRANT_URL}/collections/${COLLECTION}/points?wait=true`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ points }),
    });
}

/* --------------------------- input parsing --------------------------- */

function readChangedFilesFromStdin() {
    const input = fs.readFileSync(0, "utf8");
    const trimmed = input.trim();
    if (!trimmed) return [];

    // name-status: "M\tpath"
    // rename: "R100\told\tnew" => new'i al
    return trimmed.split("\n").map((line) => {
        const parts = line.split(/\s+/);
        const status = parts[0];
        let file = parts[1];

        if (status && status.startsWith("R") && parts.length >= 3) {
            file = parts[2]; // new path
        }

        return { status, file };
    }).filter(x => x.file);
}

/* --------------------------- core reindex --------------------------- */

function buildEmbedText({ repo, relPath, ext, chunkText }) {
    return [
        `repo=${repo}`,
        `path=${relPath}`,
        `ext=${ext}`,
        `----`,
        chunkText,
    ].join("\n");
}

// Deterministic UINT id üretimi:
// - Qdrant: UINT OK
// - Çakışma riskini azaltmak için: fileHash32 * 1_000_000 + chunkIndex
function computeBaseId(relFromRepoRoot) {
    const fileBase = parseInt(sha1(relFromRepoRoot).slice(0, 8), 16) >>> 0; // 32-bit unsigned
    return fileBase * 1_000_000;
}

async function reindexOneFile(relFromRepoRoot) {
    const repoRoot = path.join(WORKSPACE, REPO);
    const abs = path.join(repoRoot, relFromRepoRoot);
    const relPathPayload = `/${relFromRepoRoot.replaceAll("\\", "/")}`;

    log(`FILE START: ${relPathPayload}`);

    // 1) Önce dosyanın Qdrant'taki tüm eski chunklarını sil
    const t0 = Date.now();
    await deleteByPath(REPO, relPathPayload);
    log(`DELETE OK: ${relPathPayload} (${Date.now() - t0}ms)`);

    // 2) Dosya yoksa silme işlemi yeterli
    if (!fs.existsSync(abs)) {
        log(`FILE MISSING -> delete-only done: ${relPathPayload}`);
        return { deletedOnly: true, chunks: 0, skipped: false };
    }

    const ext = path.extname(abs).toLowerCase();
    if (!ALLOWED_EXT.includes(ext)) {
        log(`SKIP (ext not allowed): ${relPathPayload} ext=${ext}`);
        return { deletedOnly: false, chunks: 0, skipped: true };
    }

    const st = fs.statSync(abs);
    if (st.size > MAX_FILE_SIZE) {
        log(`SKIP (too big): ${relPathPayload} size=${st.size}`);
        return { deletedOnly: false, chunks: 0, skipped: true };
    }

    const content = fs.readFileSync(abs, "utf8");
    const lang = detectLangByExt(ext);
    const mtimeMs = st.mtimeMs;

    const chunks = ext === ".md"
        ? chunkMarkdownByHeadings(content, 2400)
        : chunkCodeByLines(content, CODE_LINES_PER_CHUNK, CODE_OVERLAP_LINES);

    log(`CHUNKED: ${relPathPayload} chunks=${chunks.length} ext=${ext} lang=${lang}`);

    // 3) Embed + upsert (batch)
    const baseId = computeBaseId(relFromRepoRoot);
    let totalUpserted = 0;

    const embedStart = Date.now();
    for (let idx = 0; idx < chunks.length; idx += EMBED_BATCH_SIZE) {
        const batch = chunks.slice(idx, idx + EMBED_BATCH_SIZE);

        const embedTexts = batch.map((ch) =>
            buildEmbedText({
                repo: REPO,
                relPath: relPathPayload,
                ext,
                chunkText: ch.text,
            })
        );

        const vectors = await embedBatch(embedTexts);

        const points = batch.map((ch, i) => {
            const chunkIndex = idx + i;
            return {
                id: baseId + chunkIndex, // UINT
                vector: vectors[i],
                payload: {
                    repo: REPO,
                    path: relPathPayload,
                    ext,
                    lang,
                    chunk_index: chunkIndex,
                    start_line: ch.startLine ?? null,
                    end_line: ch.endLine ?? null,
                    section: ch.sectionTitle ?? null,
                    mtime_ms: mtimeMs,
                    hash: sha1(`${relFromRepoRoot}::${chunkIndex}::${ch.text}`),
                    code: ch.text,
                },
            };
        });

        // Upsert'i UPSERT_BATCH_SIZE ile parçalayıp gönder
        for (let i = 0; i < points.length; i += UPSERT_BATCH_SIZE) {
            const slice = points.slice(i, i + UPSERT_BATCH_SIZE);
            await upsertBatch(slice);
            totalUpserted += slice.length;
        }

        // Progress
        if (totalUpserted % 300 === 0 || idx + EMBED_BATCH_SIZE >= chunks.length) {
            log(`PROGRESS: ${relPathPayload} upserted=${totalUpserted}/${chunks.length}`);
        }
    }

    log(`UPSERT OK: ${relPathPayload} total=${totalUpserted} (${Date.now() - embedStart}ms)`);
    return { deletedOnly: false, chunks: totalUpserted, skipped: false };
}

/* --------------------------- main --------------------------- */

async function main() {
    log(`REINDEX START repo=${REPO} subdir=${SUBDIR} collection=${COLLECTION}`);
    log(`QDRANT_URL=${QDRANT_URL} OPENAI_EMBED_MODEL=${OPENAI_EMBED_MODEL}`);
    log(`BATCH embed=${EMBED_BATCH_SIZE} upsert=${UPSERT_BATCH_SIZE}`);

    const changes = readChangedFilesFromStdin();
    log(`STDIN changes=${changes.length}`);

    if (!changes.length) {
        warn("No changes received on stdin. Expected: git diff --name-status ...");
        process.exit(0);
    }

    const filtered = changes.filter((c) => withinSubdir(c.file) && isAllowedFile(c.file));
    log(`FILTERED changes under ${SUBDIR} with allowed ext: ${filtered.length}`);

    if (!filtered.length) {
        warn("No matching changes under SUBDIR.");
        process.exit(0);
    }

    let totalChunks = 0;
    let deleted = 0;
    let updated = 0;
    let skipped = 0;

    const tAll = Date.now();

    for (const c of filtered) {
        try {
            log(`PROCESS: status=${c.status} file=${c.file}`);
            const r = await reindexOneFile(c.file);
            if (r.deletedOnly) deleted++;
            else if (r.skipped) skipped++;
            else updated++;
            totalChunks += (r.chunks || 0);
        } catch (e) {
            errlog(`FAILED: ${c.file} -> ${e?.message || e}`);
            // devam etsin diye throw etmiyoruz
        }
    }

    log(`REINDEX DONE updated=${updated} deleted=${deleted} skipped=${skipped} totalChunks=${totalChunks} took=${Date.now() - tAll}ms`);
}

main().catch((e) => {
    errlog("REINDEX FATAL:", e?.message || e);
    process.exit(1);
});