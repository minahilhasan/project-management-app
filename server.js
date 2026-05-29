const express = require('express');
const cors = require('cors');
const path = require('path');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const Database = require('better-sqlite3');

const app = express();
const PORT = 3000;
const JWT_SECRET = 'your-super-classy-secret-key-change-this-in-production';

// Initialize SQLite database
const db = new Database('collabiverse.db');

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// --- DATABASE SCHEMA ---
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT UNIQUE,
    password TEXT
  );

  CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    name TEXT,
    owner_id TEXT,
    FOREIGN KEY(owner_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY,
    project_id TEXT,
    title TEXT,
    status TEXT,
    assigned_to TEXT,
    FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS comments (
    id TEXT PRIMARY KEY,
    task_id TEXT,
    author TEXT,
    text TEXT,
    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(task_id) REFERENCES tasks(id) ON DELETE CASCADE
  );
`);

// --- AUTH MIDDLEWARE ---
function authenticateToken(req, res, next) {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];
    if (!token) return res.status(401).json({ error: 'Access denied.' });

    jwt.verify(token, JWT_SECRET, (err, user) => {
        if (err) return res.status(403).json({ error: 'Invalid token.' });
        req.user = user;
        next();
    });
}

// --- AUTH ROUTES ---
app.post('/api/auth/register', async (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) return res.status(400).json({ error: 'Missing fields.' });
    try {
        const hashedPassword = await bcrypt.hash(password, 10);
        const userId = 'u_' + Date.now();
        db.prepare('INSERT INTO users (id, username, password) VALUES (?, ?, ?)').run(userId, username, hashedPassword);
        const token = jwt.sign({ id: userId, username }, JWT_SECRET, { expiresIn: '24h' });
        res.status(201).json({ success: true, token, username });
    } catch (err) {
        res.status(400).json({ error: 'Username already exists.' });
    }
});

app.post('/api/auth/login', async (req, res) => {
    const { username, password } = req.body;
    const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
    if (!user || !(await bcrypt.compare(password, user.password))) {
        return res.status(400).json({ error: 'Invalid credentials.' });
    }
    const token = jwt.sign({ id: user.id, username: user.username }, JWT_SECRET, { expiresIn: '24h' });
    res.json({ success: true, token, username: user.username });
});

app.get('/api/users', authenticateToken, (req, res) => {
    const allUsers = db.prepare('SELECT username FROM users ORDER BY username ASC').all();
    res.json(allUsers);
});

app.get('/api/projects', authenticateToken, (req, res) => {
    const allProjects = db.prepare('SELECT * FROM projects').all();
    res.json(allProjects);
});

app.post('/api/projects', authenticateToken, (req, res) => {
    const projectId = 'p_' + Date.now();
    db.prepare('INSERT INTO projects (id, name, owner_id) VALUES (?, ?, ?)')
      .run(projectId, req.body.name, req.user.id);
    res.status(201).json({ id: projectId, name: req.body.name });
});

app.put('/api/projects/:id', authenticateToken, (req, res) => {
    db.prepare('UPDATE projects SET name = ? WHERE id = ?').run(req.body.name, req.params.id);
    res.json({ success: true });
});

app.delete('/api/projects/:id', authenticateToken, (req, res) => {
    db.prepare('DELETE FROM projects WHERE id = ?').run(req.params.id);
    res.json({ success: true });
});


app.get('/api/projects/:id/board', authenticateToken, (req, res) => {
    const tasks = db.prepare(`
        SELECT t.*, COUNT(c.id) as commentsCount 
        FROM tasks t 
        LEFT JOIN comments c ON t.id = c.task_id 
        WHERE t.project_id = ? 
        GROUP BY t.id
    `).all(req.params.id);
    res.json({ tasks });
});

app.post('/api/tasks', authenticateToken, (req, res) => {
    const { projectId, title, status, assignedTo } = req.body;
    const taskId = 't_' + Date.now();
    db.prepare('INSERT INTO tasks (id, project_id, title, status, assigned_to) VALUES (?, ?, ?, ?, ?)')
      .run(taskId, projectId, title, status || 'todo', assignedTo || 'Unassigned');
    res.status(201).json({ id: taskId });
});

app.get('/api/tasks/:id', authenticateToken, (req, res) => {
    const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(req.params.id);
    if (!task) return res.status(404).json({ error: 'Task not found' });
    
    const comments = db.prepare('SELECT author, text FROM comments WHERE task_id = ? ORDER BY timestamp ASC').all(req.params.id);
    task.comments = comments;
    res.json(task);
});

app.put('/api/tasks/:id', authenticateToken, (req, res) => {
    db.prepare('UPDATE tasks SET title = ? WHERE id = ?').run(req.body.title, req.params.id);
    res.json({ success: true });
});

app.delete('/api/tasks/:id', authenticateToken, (req, res) => {
    db.prepare('DELETE FROM tasks WHERE id = ?').run(req.params.id);
    res.json({ success: true });
});

app.post('/api/tasks/:id/comments', authenticateToken, (req, res) => {
    const commentId = 'c_' + Date.now();
    db.prepare('INSERT INTO comments (id, task_id, author, text) VALUES (?, ?, ?, ?)')
      .run(commentId, req.params.id, req.user.username, req.body.text);
      
    const comments = db.prepare('SELECT author, text FROM comments WHERE task_id = ? ORDER BY timestamp ASC').all(req.params.id);
    res.status(201).json({ comments });
});

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.get('/login', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'auth.html'));
});

app.listen(PORT, () => {
    console.log(` Collabiverse Engine Live at http://localhost:${PORT}`);
});