const express = require("express");
const fs = require("fs");
const path = require("path");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const app = express();
const PORT = 3000;
const DB_PATH = path.join(__dirname, "data", "db.json");
const JWT_SECRET = process.env.JWT_SECRET || "study-plan-beauty-secret";

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

function readDB() {
  if (!fs.existsSync(DB_PATH)) {
    fs.writeFileSync(DB_PATH, JSON.stringify({ users: [], recommendTasks: [] }, null, 2), "utf-8");
  }
  const text = fs.readFileSync(DB_PATH, "utf-8");
  const db = text.trim() ? JSON.parse(text) : { users: [], recommendTasks: [] };
  db.users = db.users || [];
  db.recommendTasks = db.recommendTasks || [];
  return db;
}

function writeDB(db) {
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2), "utf-8");
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function publicUser(user) {
  return {
    id: user.id,
    username: user.username,
    role: user.role,
    createdAt: user.createdAt
  };
}

function makeToken(user) {
  return jwt.sign(publicUser(user), JWT_SECRET, { expiresIn: "2h" });
}

function requireLogin(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return res.status(401).json({ message: "未登录，请先登录" });

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const db = readDB();
    const user = db.users.find(u => String(u.id) === String(decoded.id));
    if (!user) return res.status(401).json({ message: "用户不存在，请重新登录" });
    req.user = publicUser(user);
    next();
  } catch (e) {
    return res.status(401).json({ message: "登录已过期或无效，请重新登录" });
  }
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== "admin") {
    return res.status(403).json({ message: "权限不足：只有管理员可以操作" });
  }
  next();
}

function canAccess(req, username) {
  return req.user.role === "admin" || req.user.username === username;
}

function ensureAdmin() {
  const db = readDB();
  const hasAdmin = db.users.some(u => u.role === "admin");
  if (!hasAdmin) {
    db.users.push({
      id: Date.now(),
      username: "admin",
      passwordHash: bcrypt.hashSync("admin123", 10),
      role: "admin",
      createdAt: new Date().toISOString(),
      tasks: []
    });
    writeDB(db);
    console.log("已创建默认管理员：admin / admin123");
  }
}

ensureAdmin();

app.get("/api/health", (req, res) => {
  res.json({ ok: true, message: "学习养成计划系统美化版后端运行正常", version: "beauty-v3" });
});

app.post("/api/register", async (req, res) => {
  const username = String(req.body.username || "").trim();
  const password = String(req.body.password || "");
  const confirmPassword = String(req.body.confirmPassword || "");

  if (!username || !password || !confirmPassword) {
    return res.status(400).json({ message: "用户名、密码和确认密码不能为空" });
  }
  if (username.length < 2 || username.length > 20) {
    return res.status(400).json({ message: "用户名长度应为2到20个字符" });
  }
  if (password.length < 6) {
    return res.status(400).json({ message: "密码至少6位" });
  }
  if (password !== confirmPassword) {
    return res.status(400).json({ message: "两次密码不一致" });
  }

  const db = readDB();
  if (db.users.find(u => u.username === username)) {
    return res.status(409).json({ message: "用户名已存在" });
  }

  const user = {
    id: Date.now(),
    username,
    passwordHash: await bcrypt.hash(password, 10),
    role: "user",
    createdAt: new Date().toISOString(),
    tasks: []
  };

  db.users.push(user);
  writeDB(db);

  res.status(201).json({ message: "注册成功", token: makeToken(user), user: publicUser(user) });
});

app.post("/api/login", async (req, res) => {
  const username = String(req.body.username || "").trim();
  const password = String(req.body.password || "");

  if (!username || !password) {
    return res.status(400).json({ message: "用户名和密码不能为空" });
  }

  const db = readDB();
  const user = db.users.find(u => u.username === username);
  if (!user) return res.status(401).json({ message: "用户名或密码错误" });

  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) return res.status(401).json({ message: "用户名或密码错误" });

  res.json({ message: "登录成功", token: makeToken(user), user: publicUser(user) });
});

app.get("/api/me", requireLogin, (req, res) => {
  res.json({ user: req.user });
});

app.get("/api/recommend-tasks", requireLogin, (req, res) => {
  const db = readDB();
  res.json(db.recommendTasks);
});

app.get("/api/users/:username/tasks", requireLogin, (req, res) => {
  if (!canAccess(req, req.params.username)) {
    return res.status(403).json({ message: "权限不足：不能查看其他用户任务" });
  }
  const db = readDB();
  const user = db.users.find(u => u.username === req.params.username);
  if (!user) return res.status(404).json({ message: "用户不存在" });
  res.json(user.tasks || []);
});

app.post("/api/users/:username/tasks", requireLogin, (req, res) => {
  if (!canAccess(req, req.params.username)) {
    return res.status(403).json({ message: "权限不足：不能给其他用户添加任务" });
  }

  const { title, topic, deadline, priority, needReview } = req.body;
  if (!title || !topic || !deadline || !priority) {
    return res.status(400).json({ message: "任务名称、主题、完成时间和优先级不能为空" });
  }

  const db = readDB();
  const user = db.users.find(u => u.username === req.params.username);
  if (!user) return res.status(404).json({ message: "用户不存在" });

  const task = {
    id: Date.now(),
    title: String(title).trim(),
    topic: String(topic).trim(),
    deadline,
    priority,
    needReview: Boolean(needReview),
    completed: false,
    createdAt: today(),
    completedAt: null,
    reminded: false
  };

  user.tasks = user.tasks || [];
  user.tasks.push(task);
  writeDB(db);

  res.status(201).json(task);
});

app.post("/api/users/:username/tasks/from-recommend/:id", requireLogin, (req, res) => {
  if (!canAccess(req, req.params.username)) {
    return res.status(403).json({ message: "权限不足" });
  }

  const db = readDB();
  const user = db.users.find(u => u.username === req.params.username);
  const rec = db.recommendTasks.find(r => String(r.id) === String(req.params.id));

  if (!user) return res.status(404).json({ message: "用户不存在" });
  if (!rec) return res.status(404).json({ message: "推荐任务不存在" });

  const deadline = new Date();
  deadline.setHours(deadline.getHours() + 2);

  const task = {
    id: Date.now(),
    title: rec.title,
    topic: rec.topic,
    deadline: deadline.toISOString().slice(0, 16),
    priority: rec.priority,
    needReview: rec.needReview,
    completed: false,
    createdAt: today(),
    completedAt: null,
    reminded: false
  };

  user.tasks.push(task);
  writeDB(db);
  res.status(201).json(task);
});

app.patch("/api/users/:username/tasks/:taskId/complete", requireLogin, (req, res) => {
  if (!canAccess(req, req.params.username)) {
    return res.status(403).json({ message: "权限不足：不能修改其他用户任务" });
  }

  const db = readDB();
  const user = db.users.find(u => u.username === req.params.username);
  if (!user) return res.status(404).json({ message: "用户不存在" });

  const task = (user.tasks || []).find(t => String(t.id) === String(req.params.taskId));
  if (!task) return res.status(404).json({ message: "任务不存在" });

  task.completed = true;
  task.completedAt = today();
  writeDB(db);
  res.json(task);
});

app.delete("/api/users/:username/tasks/:taskId", requireLogin, (req, res) => {
  if (!canAccess(req, req.params.username)) {
    return res.status(403).json({ message: "权限不足：不能删除其他用户任务" });
  }

  const db = readDB();
  const user = db.users.find(u => u.username === req.params.username);
  if (!user) return res.status(404).json({ message: "用户不存在" });

  const before = user.tasks.length;
  user.tasks = user.tasks.filter(t => String(t.id) !== String(req.params.taskId));
  if (before === user.tasks.length) return res.status(404).json({ message: "任务不存在" });

  writeDB(db);
  res.json({ message: "删除成功" });
});

app.patch("/api/users/:username/tasks/:taskId/reminded", requireLogin, (req, res) => {
  if (!canAccess(req, req.params.username)) return res.status(403).json({ message: "权限不足" });
  const db = readDB();
  const user = db.users.find(u => u.username === req.params.username);
  const task = user && (user.tasks || []).find(t => String(t.id) === String(req.params.taskId));
  if (!task) return res.status(404).json({ message: "任务不存在" });
  task.reminded = true;
  writeDB(db);
  res.json(task);
});

app.get("/api/admin/users", requireLogin, requireAdmin, (req, res) => {
  const db = readDB();
  res.json(db.users.map(u => ({
    id: u.id,
    username: u.username,
    role: u.role,
    createdAt: u.createdAt,
    taskCount: (u.tasks || []).length
  })));
});

app.patch("/api/admin/users/:username/role", requireLogin, requireAdmin, (req, res) => {
  const role = req.body.role;
  if (!["user", "admin"].includes(role)) {
    return res.status(400).json({ message: "角色只能是 user 或 admin" });
  }

  const db = readDB();
  const user = db.users.find(u => u.username === req.params.username);
  if (!user) return res.status(404).json({ message: "用户不存在" });

  user.role = role;
  writeDB(db);
  res.json(publicUser(user));
});

app.post("/api/admin/recommend-tasks", requireLogin, requireAdmin, (req, res) => {
  const { title, topic, priority, needReview } = req.body;
  if (!title || !topic || !priority) {
    return res.status(400).json({ message: "推荐任务名称、主题和优先级不能为空" });
  }

  const db = readDB();
  const item = {
    id: Date.now(),
    title: String(title).trim(),
    topic: String(topic).trim(),
    priority,
    needReview: Boolean(needReview)
  };

  db.recommendTasks.push(item);
  writeDB(db);
  res.status(201).json(item);
});

app.delete("/api/admin/recommend-tasks/:id", requireLogin, requireAdmin, (req, res) => {
  const db = readDB();
  const before = db.recommendTasks.length;
  db.recommendTasks = db.recommendTasks.filter(r => String(r.id) !== String(req.params.id));
  if (before === db.recommendTasks.length) return res.status(404).json({ message: "推荐任务不存在" });
  writeDB(db);
  res.json({ message: "删除成功" });
});

app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.listen(PORT, () => {
  console.log(`学习养成计划系统【美化版】已启动：http://localhost:${PORT}`);
  console.log("默认管理员账号：admin  密码：admin123");
});
