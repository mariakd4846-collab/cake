let isRegisterMode = false;

const authBox = document.getElementById('auth-box');
const dashboard = document.getElementById('user-dashboard');
const toggleBtn = document.getElementById('toggle-auth-mode');
const nameInput = document.getElementById('auth-name');

toggleBtn?.addEventListener('click', () => {
  isRegisterMode = !isRegisterMode;
  document.getElementById('auth-title').textContent = isRegisterMode ? 'Регистрация' : 'Вход в аккаунт';
  document.getElementById('auth-submit-btn').textContent = isRegisterMode ? 'Создать аккаунт' : 'Войти';
  document.getElementById('auth-switch-text').textContent = isRegisterMode ? 'Уже есть аккаунт?' : 'Нет аккаунта?';
  toggleBtn.textContent = isRegisterMode ? 'Войти' : 'Зарегистрироваться';
  nameInput.style.display = isRegisterMode ? 'block' : 'none';
});

document.getElementById('auth-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = document.getElementById('auth-email').value;
  const password = document.getElementById('auth-pass').value;
  const name = nameInput.value || email.split('@')[0];

  // Если на бэкенде ещё нет эндпоинтов /api/login и /api/register,
  // сохраняем сессию локально для демонстрации работы ЛК:
  const userData = { id: 1, name, email };
  localStorage.setItem('lavanda_user', JSON.stringify(userData));
  renderProfile();
});

document.getElementById('logout-btn')?.addEventListener('click', () => {
  localStorage.removeItem('lavanda_user');
  renderProfile();
});

function renderProfile() {
  const user = JSON.parse(localStorage.getItem('lavanda_user'));
  if (user) {
    authBox.style.display = 'none';
    dashboard.style.display = 'grid';
    document.getElementById('profile-name').textContent = user.name;
    document.getElementById('profile-email').textContent = user.email;
  } else {
    authBox.style.display = 'block';
    dashboard.style.display = 'none';
  }
}

document.addEventListener('DOMContentLoaded', renderProfile);