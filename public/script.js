let mode = "login";
let token = localStorage.getItem("beautyToken") || "";
let currentUser = JSON.parse(localStorage.getItem("beautyUser") || "null");
let tasks = [];
let recommends = [];

function setMode(newMode) {
  mode = newMode;
  document.getElementById("loginTab").classList.toggle("active", mode === "login");
  document.getElementById("registerTab").classList.toggle("active", mode === "register");
  document.getElementById("confirmBox").classList.toggle("hidden", mode === "login");
  document.getElementById("submitBtn").textContent = mode === "login" ? "登录" : "注册并进入系统";
}

async function api(url, options = {}) {
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "请求失败");
  return data;
}

async function submitAuth() {
  const username = document.getElementById("usernameInput").value.trim();
  const password = document.getElementById("passwordInput").value;
  const confirmPassword = document.getElementById("confirmInput").value;

  try {
    const url = mode === "login" ? "/api/login" : "/api/register";
    const body = mode === "login" ? { username, password } : { username, password, confirmPassword };

    const data = await api(url, { method: "POST", body: JSON.stringify(body) });
    token = data.token;
    currentUser = data.user;

    localStorage.setItem("beautyToken", token);
    localStorage.setItem("beautyUser", JSON.stringify(currentUser));

    await enterApp();
  } catch (e) {
    alert(e.message);
  }
}

function logout() {
  token = "";
  currentUser = null;
  tasks = [];
  recommends = [];
  localStorage.removeItem("beautyToken");
  localStorage.removeItem("beautyUser");
  document.getElementById("authPage").classList.remove("hidden");
  document.getElementById("appPage").classList.add("hidden");
}

async function enterApp() {
  document.getElementById("authPage").classList.add("hidden");
  document.getElementById("appPage").classList.remove("hidden");
  document.getElementById("currentUser").textContent = currentUser.username;
  document.getElementById("roleText").textContent = currentUser.role === "admin" ? "管理员" : "普通用户";
  document.getElementById("adminPanel").classList.toggle("hidden", currentUser.role !== "admin");

  await loadData();
  if (currentUser.role === "admin") await loadAdminUsers();
}

async function loadData() {
  tasks = await api(`/api/users/${encodeURIComponent(currentUser.username)}/tasks`);
  recommends = await api("/api/recommend-tasks");
  render();
}

function render() {
  renderStats();
  renderTasks();
  renderRecommends();
  renderCalendar();
}

async function addTask() {
  const body = {
    title: document.getElementById("taskTitle").value.trim(),
    topic: document.getElementById("taskTopic").value.trim(),
    deadline: document.getElementById("taskDeadline").value,
    priority: document.getElementById("taskPriority").value,
    needReview: document.getElementById("needReview").checked
  };

  try {
    await api(`/api/users/${encodeURIComponent(currentUser.username)}/tasks`, {
      method: "POST",
      body: JSON.stringify(body)
    });
    document.getElementById("taskTitle").value = "";
    document.getElementById("taskTopic").value = "";
    document.getElementById("taskDeadline").value = "";
    document.getElementById("needReview").checked = false;
    await loadData();
  } catch (e) {
    alert(e.message);
  }
}

async function addFromRecommend(id) {
  try {
    await api(`/api/users/${encodeURIComponent(currentUser.username)}/tasks/from-recommend/${id}`, { method: "POST" });
    await loadData();
  } catch (e) {
    alert(e.message);
  }
}

async function completeTask(id) {
  try {
    await api(`/api/users/${encodeURIComponent(currentUser.username)}/tasks/${id}/complete`, { method: "PATCH" });
    await loadData();
  } catch (e) {
    alert(e.message);
  }
}

async function deleteTask(id) {
  if (!confirm("确定删除这个任务吗？")) return;
  try {
    await api(`/api/users/${encodeURIComponent(currentUser.username)}/tasks/${id}`, { method: "DELETE" });
    await loadData();
  } catch (e) {
    alert(e.message);
  }
}

function renderStats() {
  const total = tasks.length;
  const finished = tasks.filter(t => t.completed).length;
  const today = new Date().toISOString().slice(0, 10);
  const todayAdd = tasks.filter(t => t.createdAt === today).length;
  const todayFinished = tasks.filter(t => t.completedAt === today).length;
  const rate = total === 0 ? 0 : Math.round((finished / total) * 100);

  document.getElementById("totalCount").textContent = total;
  document.getElementById("finishedCount").textContent = finished;
  document.getElementById("todayAddCount").textContent = todayAdd;
  document.getElementById("rateCount").textContent = `${rate}%`;

  document.getElementById("tableTotal").textContent = total;
  document.getElementById("tableFinished").textContent = finished;
  document.getElementById("tableTodayAdd").textContent = todayAdd;
  document.getElementById("tableTodayFinished").textContent = todayFinished;

  const bar = document.getElementById("progressBar");
  bar.style.width = `${rate}%`;
  bar.textContent = `${rate}%`;
}

function renderTasks() {
  const box = document.getElementById("taskList");
  if (!tasks.length) {
    box.innerHTML = `
      <div class="empty-state">
        <strong>还没有学习任务</strong>
        <span>先添加一个小任务，比如“背20个英语单词”。</span>
      </div>
    `;
    return;
  }

  box.innerHTML = tasks.map(t => `
    <div class="task-card ${t.completed ? "done" : ""}">
      <div>
        <div class="task-title">${esc(t.title)}</div>
        <div class="tags">
          <span class="tag">${esc(t.topic)}</span>
          <span class="tag ${t.priority}">${priorityName(t.priority)}</span>
          <span class="tag">截止：${fmt(t.deadline)}</span>
          <span class="tag">${t.needReview ? "需要复习" : "无需复习"}</span>
          <span class="tag">${t.completed ? "已完成" : "未完成"}</span>
          ${t.completedAt ? `<span class="tag">打卡：${t.completedAt}</span>` : ""}
        </div>
      </div>
      <div class="actions">
        ${t.completed ? "" : `<button class="primary-btn" onclick="completeTask(${t.id})">完成打卡</button>`}
        <button class="danger-btn" onclick="deleteTask(${t.id})">删除</button>
      </div>
    </div>
  `).join("");
}

function renderRecommends() {
  const box = document.getElementById("recommendList");
  if (!recommends.length) {
    box.innerHTML = `
      <div class="empty-state">
        <strong>暂无推荐任务</strong>
        <span>管理员可以在权限管理区添加推荐任务。</span>
      </div>
    `;
    return;
  }

  box.innerHTML = recommends.map(r => `
    <div class="item-card">
      <div class="item-title">${esc(r.title)}</div>
      <p class="item-desc">${esc(r.topic)} · ${priorityName(r.priority)} · ${r.needReview ? "需要复习" : "无需复习"}</p>
      <div class="actions">
        <button class="primary-btn" onclick="addFromRecommend(${r.id})">添加到我的任务</button>
        ${currentUser.role === "admin" ? `<button class="danger-btn" onclick="deleteRecommend(${r.id})">删除推荐</button>` : ""}
      </div>
    </div>
  `).join("");
}

function renderCalendar() {
  const checked = new Set(tasks.filter(t => t.completedAt).map(t => t.completedAt));
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    days.push(d.toISOString().slice(0, 10));
  }

  document.getElementById("calendar").innerHTML = days.map(d => `
    <div class="day ${checked.has(d) ? "checked" : ""}">
      <strong>${d.slice(5)}</strong>
      <span>${checked.has(d) ? "已打卡" : "未打卡"}</span>
    </div>
  `).join("");
}

async function loadAdminUsers() {
  const users = await api("/api/admin/users");
  document.getElementById("userList").innerHTML = users.map(u => `
    <div class="user-card">
      <div class="user-title">${esc(u.username)}（${u.role === "admin" ? "管理员" : "普通用户"}）</div>
      <p class="user-desc">任务数：${u.taskCount} · 创建时间：${fmt(u.createdAt)}</p>
      ${u.username === currentUser.username ? "" : `<button class="primary-btn" onclick="changeRole('${esc(u.username)}', '${u.role === "admin" ? "user" : "admin"}')">改为${u.role === "admin" ? "普通用户" : "管理员"}</button>`}
    </div>
  `).join("");
}

async function changeRole(username, role) {
  try {
    await api(`/api/admin/users/${encodeURIComponent(username)}/role`, {
      method: "PATCH",
      body: JSON.stringify({ role })
    });
    await loadAdminUsers();
  } catch (e) {
    alert(e.message);
  }
}

async function addRecommendAdmin() {
  const body = {
    title: document.getElementById("recTitle").value.trim(),
    topic: document.getElementById("recTopic").value.trim(),
    priority: document.getElementById("recPriority").value,
    needReview: document.getElementById("recReview").checked
  };
  try {
    await api("/api/admin/recommend-tasks", { method: "POST", body: JSON.stringify(body) });
    document.getElementById("recTitle").value = "";
    document.getElementById("recTopic").value = "";
    document.getElementById("recReview").checked = false;
    await loadData();
  } catch (e) {
    alert(e.message);
  }
}

async function deleteRecommend(id) {
  if (!confirm("确定删除这个推荐任务吗？")) return;
  try {
    await api(`/api/admin/recommend-tasks/${id}`, { method: "DELETE" });
    await loadData();
  } catch (e) {
    alert(e.message);
  }
}

function priorityName(p) {
  return { high: "高优先级", medium: "中优先级", low: "低优先级" }[p] || p;
}

function fmt(v) {
  return String(v || "").replace("T", " ").slice(0, 16);
}

function esc(s) {
  return String(s || "").replace(/[&<>"']/g, ch => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  }[ch]));
}

async function restore() {
  if (!token || !currentUser) return;
  try {
    const data = await api("/api/me");
    currentUser = data.user;
    localStorage.setItem("beautyUser", JSON.stringify(currentUser));
    await enterApp();
  } catch (e) {
    logout();
  }
}

restore();
