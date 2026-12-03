const page = document.body.dataset.page;

// After login/register, go to ?next= (only same-site paths) or to the workspaces page.
function afterAuthUrl() {
  const next = new URLSearchParams(location.search).get('next');
  const safe = next && next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\');
  return safe ? next : '/workspaces.html';
}
// Keep ?next= when switching between the login and register pages.
document.querySelectorAll('a[data-next]').forEach((a) => {
  const next = new URLSearchParams(location.search).get('next');
  if (next) a.href += '?next=' + encodeURIComponent(next);
});

function setAvatar(el, user) {
  el.textContent = '';
  if (user.avatarUrl) {
    const img = document.createElement('img');
    img.src = user.avatarUrl + '?t=' + Date.now();
    img.alt = '';
    img.className = 'avatar-img';
    img.style.cssText = 'width:100%;height:100%;object-fit:cover';
    el.appendChild(img);
  } else el.textContent = user.name.trim().charAt(0).toUpperCase();
}

if (page === 'login') {
  handleForm(document.getElementById('login-form'), async (data) => {
    await api('/auth/login', { method: 'POST', body: data });
    window.location.href = afterAuthUrl();
  });
}

if (page === 'register') {
  handleForm(document.getElementById('register-form'), async (data) => {
    await api('/auth/register', { method: 'POST', body: data });
    window.location.href = afterAuthUrl();
  });
}

if (page === 'forgot') {
  handleForm(document.getElementById('forgot-form'), async (data) => {
    const res = await api('/auth/forgot-password', { method: 'POST', body: data });
    show(document.querySelector('.msg'), res.message, 'ok');
  });
}

if (page === 'reset') {
  const token = new URLSearchParams(location.search).get('token');
  handleForm(document.getElementById('reset-form'), async (data) => {
    if (!token) throw new Error('This reset link is missing its token');
    if (data.password !== data.confirm) throw new Error('Passwords do not match');
    const res = await api('/auth/reset-password', { method: 'POST', body: { token, password: data.password } });
    show(document.querySelector('.msg'), res.message + ' Redirecting...', 'ok');
    setTimeout(() => (window.location.href = '/index.html'), 1500);
  });
}

if (page === 'dashboard') {
  (async () => {
    const { user } = await api('/users/me');
    document.getElementById('hello').textContent = `Welcome, ${user.name.split(' ')[0]}`;
    const profileForm = document.getElementById('profile-form');
    profileForm.name.value = user.name;
    profileForm.email.value = user.email;
    setAvatar(document.getElementById('nav-avatar'), user);
    setAvatar(document.getElementById('big-avatar'), user);
    document.body.hidden = false;
  })().catch(() => (window.location.href = '/index.html'));

  handleForm(document.getElementById('profile-form'), async (data) => {
    const { user } = await api('/users/me', { method: 'PATCH', body: data });
    document.getElementById('hello').textContent = `Welcome, ${user.name.split(' ')[0]}`;
    setAvatar(document.getElementById('nav-avatar'), user);
  }, 'Profile saved');

  handleForm(document.getElementById('password-form'), async (data, form) => {
    await api('/users/me/password', { method: 'PATCH', body: data });
    form.reset();
  }, 'Password changed');

  handleForm(document.getElementById('avatar-form'), async (data, form) => {
    const { user } = await api('/users/me/avatar', { method: 'POST', body: new FormData(form) });
    setAvatar(document.getElementById('nav-avatar'), user);
    setAvatar(document.getElementById('big-avatar'), user);
  }, 'Picture updated');

  document.getElementById('logout').addEventListener('click', async () => {
    await api('/auth/logout', { method: 'POST' });
    window.location.href = '/index.html';
  });
}
