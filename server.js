const http = require("http");
const fs = require("fs");
const path = require("path");
const { randomUUID } = require("crypto");

const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, "data");

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

function dbPath(table) {
  return path.join(DATA_DIR, table + ".json");
}

function readTable(table) {
  const p = dbPath(table);
  if (!fs.existsSync(p)) return [];
  try { return JSON.parse(fs.readFileSync(p, "utf8")); }
  catch { return []; }
}

function writeTable(table, rows) {
  fs.writeFileSync(dbPath(table), JSON.stringify(rows, null, 2), "utf8");
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css":  "text/css; charset=utf-8",
  ".js":   "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png":  "image/png",
  ".ico":  "image/x-icon"
};

function serveStatic(res, filePath) {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404); res.end("Not found");
      return;
    }
    const ext = path.extname(filePath);
    res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
    res.end(data);
  });
}

function json(res, status, data) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", chunk => { body += chunk; });
    req.on("end", () => {
      try { resolve(body ? JSON.parse(body) : {}); }
      catch(e) { reject(e); }
    });
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const method = req.method;

  // CORS for local dev
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,DELETE,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (method === "OPTIONS") { res.writeHead(204); res.end(); return; }

  // Table API: /tables/:table[/:id]
  const tableMatch = url.pathname.match(/^\/tables\/([^/]+)(?:\/([^/]+))?$/);
  if (tableMatch) {
    const table = tableMatch[1];
    const id = tableMatch[2];

    // Validate table name (alphanumeric + underscore only)
    if (!/^[a-zA-Z0-9_]+$/.test(table)) {
      json(res, 400, { error: "Invalid table name" }); return;
    }

    if (method === "GET" && !id) {
      const rows = readTable(table);
      const limit = parseInt(url.searchParams.get("limit") || "500");
      json(res, 200, { data: rows.slice(0, limit), total: rows.length });
      return;
    }

    if (method === "GET" && id) {
      const rows = readTable(table);
      const row = rows.find(r => r.id === id);
      if (!row) { json(res, 404, { error: "Not found" }); return; }
      json(res, 200, row);
      return;
    }

    if (method === "POST") {
      const body = await readBody(req);
      const rows = readTable(table);
      const newRow = { ...body, id: randomUUID() };
      rows.push(newRow);
      writeTable(table, rows);
      json(res, 201, newRow);
      return;
    }

    if (method === "PUT" && id) {
      const body = await readBody(req);
      const rows = readTable(table);
      const idx = rows.findIndex(r => r.id === id);
      if (idx === -1) { json(res, 404, { error: "Not found" }); return; }
      rows[idx] = { ...body, id };
      writeTable(table, rows);
      json(res, 200, rows[idx]);
      return;
    }

    if (method === "DELETE" && id) {
      const rows = readTable(table);
      const filtered = rows.filter(r => r.id !== id);
      writeTable(table, filtered);
      json(res, 200, { ok: true });
      return;
    }

    json(res, 405, { error: "Method not allowed" });
    return;
  }

  // Static files
  let filePath = url.pathname === "/" ? "/index.html" : url.pathname;
  filePath = path.join(__dirname, filePath);

  // Security: prevent path traversal
  if (!filePath.startsWith(__dirname)) {
    res.writeHead(403); res.end("Forbidden"); return;
  }

  serveStatic(res, filePath);
});

server.listen(PORT, () => {
  console.log(`슈퍼트레이더 CRM 서버 실행 중: http://localhost:${PORT}`);
});
