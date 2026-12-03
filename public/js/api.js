// Small fetch wrapper: sends cookies, parses JSON, and silently refreshes an expired access token once.
async function api(path, { method = 'GET', body } = {}, retried = false) {
  const opts = { method, credentials: 'same-origin', headers: {} };
  if (body instanceof FormData) opts.body = body;
  else if (body) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }

  const res = await fetch('/api' + path, opts);
  const data = await res.json().catch(() => ({}));

  const isAuthRoute = path.startsWith('/auth/');
  if (res.status === 401 && !retried && !isAuthRoute) {
    const r = await fetch('/api/auth/refresh', { method: 'POST', credentials: 'same-origin' });
    if (r.ok) return api(path, { method, body }, true);
    window.location.href = '/index.html';
    throw new Error('Session expired');
  }
  if (!res.ok) throw new Error(data.message || 'Something went wrong');
  return data;
}

function show(el, text, type) { el.textContent = text; el.className = 'msg ' + (type || ''); }

// Wires a form: disables the button while sending and shows success/error text.
function handleForm(form, onSubmit, successText) {
  const msg = form.querySelector('.msg');
  const btn = form.querySelector('button[type=submit]');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    show(msg, '');
    btn.disabled = true;
    try {
      const result = await onSubmit(Object.fromEntries(new FormData(form)), form);
      if (successText) show(msg, successText, 'ok');
      return result;
    } catch (err) { show(msg, err.message, 'error'); }
    finally { btn.disabled = false; }
  });
}
