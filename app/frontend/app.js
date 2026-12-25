'use strict';
const list = document.getElementById('task-list');
const status = document.getElementById('status');
const form = document.getElementById('add-form');
const input = document.getElementById('new-title');

async function api(path, options) {
  const res = await fetch(path, { headers: { 'Content-Type': 'application/json' }, ...options });
  if (!res.ok) throw new Error(`Request failed: ${res.status}`);
  return res.json();
}

function render(tasks) {
  list.innerHTML = '';
  for (const task of tasks) {
    const item = document.createElement('li');
    if (task.done) item.className = 'done';
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = Boolean(task.done);
    checkbox.addEventListener('change', async () => {
      await api(`/api/tasks/${task.id}`, {
        method: 'PATCH', body: JSON.stringify({ done: checkbox.checked }),
      });
      load();
    });
    const label = document.createElement('span');
    label.textContent = task.title;
    item.append(checkbox, label);
    list.appendChild(item);
  }
}

async function load() {
  try {
    const { tasks } = await api('/api/tasks');
    render(tasks);
    status.textContent = `${tasks.length} task(s) loaded.`;
  } catch (err) {
    status.textContent = `Could not load tasks: ${err.message}`;
  }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const title = input.value.trim();
  if (!title) return;
  await api('/api/tasks', { method: 'POST', body: JSON.stringify({ title }) });
  input.value = '';
  load();
});

load();
