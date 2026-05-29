const API_URL = '/api';
let authToken = localStorage.getItem('collab_token') || null;
let currentUser = localStorage.getItem('collab_user') || null;
let currentProjectId = null;
let activeTaskId = null;
let targetCreationStatus = null; // Stores column context

// DOM Hooks
const appContainer = document.getElementById('app-container');
const logoutBtn = document.getElementById('logout-btn');
const welcomeUser = document.getElementById('welcome-user');
const userAvatar = document.getElementById('user-avatar');
const projectsList = document.getElementById('projects-list');
const newProjectBtn = document.getElementById('new-project-btn');
const currentProjectTitle = document.getElementById('current-project-title');
const projectActions = document.getElementById('project-actions');
const boardColumns = document.getElementById('board-columns');

// Action Hooks
document.getElementById('edit-project-btn').addEventListener('click', renameProject);
document.getElementById('delete-project-btn').addEventListener('click', deleteProject);
document.getElementById('save-task-btn').addEventListener('click', saveTaskEdits);
document.getElementById('delete-task-btn').addEventListener('click', deleteTask);

// Card Details Modal Hooks
const taskModal = document.getElementById('task-modal');
const closeModalBtn = document.getElementById('close-modal-btn');
const modalTaskTitleInput = document.getElementById('modal-task-title-input');
const modalTaskAssignee = document.getElementById('modal-task-assignee');
const modalComments = document.getElementById('modal-comments');
const newCommentInput = document.getElementById('new-comment-input');
const submitCommentBtn = document.getElementById('submit-comment-btn');

// Creation Modals Hooks
const createTaskModal = document.getElementById('create-task-modal');
const closeCreateModalBtn = document.getElementById('close-create-modal-btn');
const newTaskTitleInput = document.getElementById('new-task-title-input');
const newTaskAssigneeSelect = document.getElementById('new-task-assignee-select');
const submitNewTaskBtn = document.getElementById('submit-new-task-btn');

function init() {
    if (!authToken || !currentUser) {
        window.location.href = '/login';
        return;
    }
    welcomeUser.textContent = `Hey, ${currentUser}!`;
    userAvatar.textContent = currentUser.charAt(0).toUpperCase();
    loadProjects();
}

logoutBtn.addEventListener('click', () => {
    localStorage.removeItem('collab_token');
    localStorage.removeItem('collab_user');
    window.location.href = '/login';
});

// --- CENTRAL API NETWORK CONTROLLER ---
async function fetchAPI(endpoint, method = 'GET', data = null) {
    const config = {
        method,
        headers: { 
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${authToken}`
        }
    };
    if (data) config.body = JSON.stringify(data);
    const res = await fetch(`${API_URL}${endpoint}`, config);
    if (res.status === 401 || res.status === 403) {
        logoutBtn.click();
        return;
    }
    return res.json();
}

// --- PROJECTS SYSTEM ---
async function loadProjects() {
    const projects = await fetchAPI('/projects');
    projectsList.innerHTML = '';
    if(!projects) return;
    projects.forEach(project => {
        const li = document.createElement('li');
        li.textContent = project.name;
        li.dataset.id = project.id;
        if (project.id === currentProjectId) li.classList.add('active');
        li.addEventListener('click', () => selectProject(project));
        projectsList.appendChild(li);
    });
}

newProjectBtn.addEventListener('click', async () => {
    const name = prompt('Name your project workspace:');
    if (!name) return;
    await fetchAPI('/projects', 'POST', { name });
    loadProjects();
});

function selectProject(project) {
    currentProjectId = project.id;
    currentProjectTitle.textContent = project.name;
    projectActions.classList.remove('hidden');
    document.querySelectorAll('#projects-list li').forEach(li => li.classList.remove('active'));
    document.querySelector(`#projects-list li[data-id="${project.id}"]`)?.classList.add('active');
    loadBoard();
}

async function renameProject() {
    const newName = prompt('Enter a new name for this project:', currentProjectTitle.textContent);
    if (!newName || newName === currentProjectTitle.textContent) return;
    await fetchAPI(`/projects/${currentProjectId}`, 'PUT', { name: newName });
    currentProjectTitle.textContent = newName;
    loadProjects();
}

async function deleteProject() {
    if (!confirm('Are you absolutely sure you want to delete this entire project workspace?')) return;
    await fetchAPI(`/projects/${currentProjectId}`, 'DELETE');
    currentProjectId = null;
    projectActions.classList.add('hidden');
    currentProjectTitle.textContent = "Select or Create a Project";
    boardColumns.innerHTML = '';
    loadProjects();
}

// --- BOARD & CARDS SYSTEM ---
async function loadBoard() {
    if (!currentProjectId) return;
    const data = await fetchAPI(`/projects/${currentProjectId}/board`);
    boardColumns.innerHTML = '';

    const columns = { 'todo': 'To Do', 'in-progress': 'In Progress', 'done': 'Done' };

    Object.keys(columns).forEach(status => {
        const colDiv = document.createElement('div');
        colDiv.className = 'column';
        colDiv.innerHTML = `
            <h3>${columns[status]}</h3>
            <div class="cards-container" data-status="${status}"></div>
            <button class="btn-add-task" data-status="${status}">+ Add Card</button>
        `;
        
        colDiv.querySelector('.btn-add-task').addEventListener('click', () => openCreateTaskModal(status));
        
        const container = colDiv.querySelector('.cards-container');
        const statusTasks = data.tasks.filter(t => t.status === status);
        
        statusTasks.forEach(task => {
            const card = document.createElement('div');
            card.className = 'task-card';
            card.innerHTML = `
                <h4>${task.title}</h4>
                <div class="task-meta">
                    <span>👤 ${task.assigned_to}</span>
                    <span>💬 ${task.commentsCount || 0}</span>
                </div>
            `;
            card.addEventListener('click', () => openTaskModal(task.id));
            container.appendChild(card);
        });
        boardColumns.appendChild(colDiv);
    });
}

// Open modal and load user list dropdown
async function openCreateTaskModal(status) {
    targetCreationStatus = status;
    newTaskTitleInput.value = '';
    newTaskAssigneeSelect.innerHTML = '';

    // Fetch user list from database
    const users = await fetchAPI('/users');
    
    // Fallback if no user list is returned
    if(users && users.length > 0) {
        users.forEach(u => {
            const opt = document.createElement('option');
            opt.value = u.username;
            opt.textContent = u.username;
            if(u.username === currentUser) opt.selected = true; // Default to current user
            newTaskAssigneeSelect.appendChild(opt);
        });
    } else {
        const opt = document.createElement('option');
        opt.value = currentUser;
        opt.textContent = currentUser;
        newTaskAssigneeSelect.appendChild(opt);
    }

    createTaskModal.classList.remove('hidden');
}

submitNewTaskBtn.addEventListener('click', async () => {
    const title = newTaskTitleInput.value.trim();
    const assignedTo = newTaskAssigneeSelect.value;
    if (!title) return alert('Please enter a task title.');

    await fetchAPI('/tasks', 'POST', {
        projectId: currentProjectId,
        title,
        status: targetCreationStatus,
        assignedTo: assignedTo
    });

    createTaskModal.classList.add('hidden');
    loadBoard();
});

async function openTaskModal(taskId) {
    activeTaskId = taskId;
    const task = await fetchAPI(`/tasks/${taskId}`);
    modalTaskTitleInput.value = task.title;
    modalTaskAssignee.textContent = task.assigned_to;
    renderComments(task.comments);
    taskModal.classList.remove('hidden');
}

async function saveTaskEdits() {
    const updatedTitle = modalTaskTitleInput.value.trim();
    if (!updatedTitle) return alert('Task title cannot be blank!');
    await fetchAPI(`/tasks/${activeTaskId}`, 'PUT', { title: updatedTitle });
    taskModal.classList.add('hidden');
    loadBoard();
}

async function deleteTask() {
    if (!confirm('Delete this task card permanently?')) return;
    await fetchAPI(`/tasks/${activeTaskId}`, 'DELETE');
    taskModal.classList.add('hidden');
    loadBoard();
}

// --- COMMENT THREADS ---
function renderComments(comments) {
    modalComments.innerHTML = '';
    comments.forEach(comment => {
        const div = document.createElement('div');
        div.className = 'comment';
        div.innerHTML = `
            <div class="comment-author">${comment.author}</div>
            <div>${comment.text}</div>
        `;
        modalComments.appendChild(div);
    });
    modalComments.scrollTop = modalComments.scrollHeight;
}

submitCommentBtn.addEventListener('click', async () => {
    const text = newCommentInput.value.trim();
    if (!text) return;
    const response = await fetchAPI(`/tasks/${activeTaskId}/comments`, 'POST', { text });
    newCommentInput.value = '';
    renderComments(response.comments);
    loadBoard();
});

closeModalBtn.addEventListener('click', () => taskModal.classList.add('hidden'));
closeCreateModalBtn.addEventListener('click', () => createTaskModal.classList.add('hidden'));

init();