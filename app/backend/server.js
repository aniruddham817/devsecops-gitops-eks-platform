'use strict';
// TaskBoard API: a deliberately small Node.js service.
// Serves the static frontend from ../frontend and a tiny REST API for tasks.
// Uses MongoDB when MONGO_URL is reachable and the driver is installed,
// otherwise falls back to an in-memory store so local demos never break.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');

const PORT = Number(process.env.PORT || 3000);
const MONGO_URL = process.env.MONGO_URL || '';
const FRONTEND_DIR = path.join(__dirname, '..', 'frontend');
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
};

let memoryTasks = [
  { id: randomUUID(), title: 'Welcome to TaskBoard', done: false, createdAt: new Date().toISOString() },
];
let mongoCollection = null;

async function connectMongo() {
  if (!MONGO_URL) return;
  try {
    const { MongoClient } = require('mongodb'); // optional dependency
    const client = new MongoClient(MONGO_URL, { serverSelectionTimeoutMS: 3000 });
    await client.connect();
    mongoCollection = client.db().collection('tasks');
    console.log('Connected to MongoDB');
  } catch (err) {
    console.warn(`MongoDB unavailable (${err.message}); using in-memory store`);
    mongoCollection = null;
  }
}

async function listTasks() {
  if (mongoCollection) {
    const docs = await mongoCollection.find({}).sort({ createdAt: 1 }).toArray();
    return docs.map(({ _id, ...rest }) => ({ id: String(_id), ...rest }));
  }
  return memoryTasks;
}

async function createTask(title) {
  const task = { id: randomUUID(), title, done: false, createdAt: new Date().toISOString() };
  if (mongoCollection) {
    const { id, ...doc } = task;
    await mongoCollection.insertOne({ _id: id, ...doc });
  } else {
    memoryTasks.push(task);
  }
  return task;
}

async function updateTask(id, patch) {
  if (mongoCollection) {
    const result = await mongoCollection.findOneAndUpdate(
      { _id: id }, { $set: patch }, { returnDocument: 'after' });
    if (!result) return null;
    const { _id, ...rest } = result;
    return { id: String(_id), ...rest };
  }
  const task = memoryTasks.find((t) => t.id === id);
  if (!task) return null;
  Object.assign(task, patch);
  return task;
}

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1_000_000) reject(new Error('Request body too large'));
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch { reject(new Error('Invalid JSON body')); }
    });
    req.on('error', reject);
  });
}

function serveStatic(res, urlPath) {
  const requested = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const filePath = path.normalize(path.join(FRONTEND_DIR, requested));
  if (!filePath.startsWith(FRONTEND_DIR)) return sendJson(res, 403, { error: 'Forbidden' });
  fs.readFile(filePath, (err, data) => {
    if (err) return sendJson(res, 404, { error: 'Not found' });
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const { pathname } = url;
  try {
    if (pathname === '/health' && req.method === 'GET') {
      return sendJson(res, 200, {
        status: 'ok', service: 'taskboard-api',
        storage: mongoCollection ? 'mongodb' : 'memory',
        uptimeSeconds: Math.round(process.uptime()),
      });
    }
    if (pathname === '/api/tasks' && req.method === 'GET') {
      return sendJson(res, 200, { tasks: await listTasks() });
    }
    if (pathname === '/api/tasks' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      if (!title) return sendJson(res, 400, { error: 'title is required' });
      return sendJson(res, 201, { task: await createTask(title) });
    }
    const taskMatch = pathname.match(/^\/api\/tasks\/([\w-]+)$/);
    if (taskMatch && req.method === 'PATCH') {
      const body = await readJsonBody(req);
      const patch = {};
      if (typeof body.done === 'boolean') patch.done = body.done;
      if (typeof body.title === 'string' && body.title.trim()) patch.title = body.title.trim();
      const updated = await updateTask(taskMatch[1], patch);
      if (!updated) return sendJson(res, 404, { error: 'Task not found' });
      return sendJson(res, 200, { task: updated });
    }
    if (pathname.startsWith('/api/')) return sendJson(res, 404, { error: 'Unknown API route' });
    if (req.method === 'GET') return serveStatic(res, pathname);
    return sendJson(res, 405, { error: 'Method not allowed' });
  } catch (err) {
    console.error(err);
    return sendJson(res, 500, { error: 'Internal server error' });
  }
});

connectMongo().finally(() => {
  server.listen(PORT, () => console.log(`TaskBoard API listening on port ${PORT}`));
});
