const page = document.body.dataset.page;
const RANK = { VIEWER: 1, MEMBER: 2, ADMIN: 3, OWNER: 4 };
const LABEL = { OWNER: 'Owner', ADMIN: 'Admin', MEMBER: 'Member', VIEWER: 'Viewer' };

// el('div', {class: 'x', onclick: fn}, 'text', childEl) -> builds DOM safely (text is never parsed as HTML).
function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v);
  }
  kids.flat().forEach((c) => { if (c !== null && c !== undefined && c !== false) n.append(c); });
  return n;
}

function avatarEl(user, big) {
  const a = el('span', { class: 'avatar' + (big ? ' lg' : '') });
  if (user.avatarUrl) {
    const img = el('img', { src: user.avatarUrl, alt: '' });
    img.style.cssText = 'width:100%;height:100%;object-fit:cover';
    a.append(img);
  } else a.textContent = user.name.trim().charAt(0).toUpperCase();
  return a;
}

// Shared top bar: avatar + logout.
async function initTopbar() {
  const { user } = await api('/users/me');
  const slot = document.getElementById('nav-avatar');
  if (slot) slot.replaceWith(Object.assign(avatarEl(user), { id: 'nav-avatar' }));
  document.getElementById('logout').addEventListener('click', async () => {
    await api('/auth/logout', { method: 'POST' });
    window.location.href = '/index.html';
  });
  return user;
}

// ---------------- Workspaces list ----------------
if (page === 'workspaces') {
  const list = document.getElementById('ws-list');

  async function loadWorkspaces() {
    const { workspaces } = await api('/workspaces');
    list.replaceChildren();
    if (!workspaces.length) {
      list.append(el('p', { class: 'empty' }, 'You are not in any workspace yet. Create your first one below.'));
    }
    workspaces.forEach((w) =>
      list.append(
        el('a', { class: 'ws-card', href: '/workspace.html?id=' + w.id },
          el('strong', {}, w.name), el('span', { class: 'badge ' + w.role }, LABEL[w.role]),
          el('p', { class: 'hint' }, w.description || 'No description'),
          el('span', { class: 'hint' }, `${w.memberCount} member${w.memberCount === 1 ? '' : 's'}`))
      )
    );
  }

  initTopbar().then(loadWorkspaces).then(() => (document.body.hidden = false));

  handleForm(document.getElementById('create-form'), async (data, form) => {
    const { workspace } = await api('/workspaces', { method: 'POST', body: data });
    form.reset();
    window.location.href = '/workspace.html?id=' + workspace.id;
  });
}

// ---------------- One workspace ----------------
if (page === 'workspace') {
  const id = new URLSearchParams(location.search).get('id');
  const $ = (x) => document.getElementById(x);
  let me, myRole, workspace;

  const canAdmin = () => RANK[myRole] >= RANK.ADMIN;
  // Roles the current user is allowed to hand out (strictly below their own rank).
  const assignable = () => ['ADMIN', 'MEMBER', 'VIEWER'].filter((r) => RANK[r] < RANK[myRole]);

  function roleOptions(select, roles, selected) {
    select.replaceChildren(...roles.map((r) => el('option', { value: r, ...(r === selected ? { selected: '' } : {}) }, LABEL[r])));
  }

  async function act(fn) {
    const msg = $('members-msg');
    show(msg, '');
    try { await fn(); await loadPeople(); } catch (e) { show(msg, e.message, 'error'); await loadPeople(); }
  }

  async function loadPeople() {
    const { members } = await api(`/workspaces/${id}/members`);
    const box = $('members');
    box.replaceChildren();
    members.forEach((m) => {
      const isMe = m.userId === me.id;
      const below = RANK[m.role] < RANK[myRole];
      let roleCell;
      if (!isMe && canAdmin() && below) {
        const roles = myRole === 'OWNER' ? ['OWNER', 'ADMIN', 'MEMBER', 'VIEWER'] : assignable();
        const sel = el('select', { 'aria-label': 'Role for ' + m.name });
        roles.forEach((r) => sel.append(el('option', { value: r }, r === 'OWNER' ? 'Owner (transfer)' : LABEL[r])));
        sel.value = m.role;
        sel.addEventListener('change', () => {
          if (sel.value === 'OWNER' && !confirm(`Make ${m.name} the owner? You will become an Admin.`)) { sel.value = m.role; return; }
          act(async () => { await api(`/workspaces/${id}/members/${m.userId}`, { method: 'PATCH', body: { role: sel.value } });
            if (sel.value === 'OWNER') { window.location.reload(); } });
        });
        roleCell = sel;
      } else roleCell = el('span', { class: 'badge ' + m.role }, LABEL[m.role]);

      const canRemove = !isMe && canAdmin() && below;
      box.append(
        el('div', { class: 'row' },
          avatarEl(m),
          el('div', { class: 'who' }, el('strong', {}, m.name + (isMe ? ' (you)' : '')), el('span', {}, m.email)),
          roleCell,
          canRemove
            ? el('button', { class: 'btn ghost sm', type: 'button', onclick: () => {
                if (confirm(`Remove ${m.name} from this workspace?`)) act(() => api(`/workspaces/${id}/members/${m.userId}`, { method: 'DELETE' }));
              } }, 'Remove')
            : el('span'))
      );
    });

    if (canAdmin()) {
      const { invitations } = await api(`/workspaces/${id}/invitations`);
      const p = $('pending');
      p.replaceChildren();
      if (!invitations.length) p.append(el('p', { class: 'empty' }, 'No pending invitations.'));
      invitations.forEach((i) =>
        p.append(el('div', { class: 'row' },
          el('span'),
          el('div', { class: 'who' }, el('strong', {}, i.email), el('span', {}, 'Expires ' + new Date(i.expiresAt).toLocaleDateString())),
          el('span', { class: 'badge ' + i.role }, LABEL[i.role]),
          el('button', { class: 'btn ghost sm', type: 'button', onclick: () =>
            act(() => api(`/workspaces/${id}/invitations/${i.id}`, { method: 'DELETE' })) }, 'Cancel')))
      );
    }
  }

  async function init() {
    me = await initTopbar();
    try {
      const res = await api('/workspaces/' + id);
      workspace = res.workspace; myRole = res.role;
    } catch {
      document.body.hidden = false;
      document.querySelector('main').replaceChildren(el('div', { class: 'panel' },
        el('h1', {}, 'Workspace not found'),
        el('p', {}, 'It may have been deleted, or you are not a member.'),
        el('a', { class: 'btn', href: '/workspaces.html' }, 'Back to workspaces')));
      return;
    }
    document.title = workspace.name + ' | TeamFlow';
    $('ws-name').textContent = workspace.name;
    $('ws-role').textContent = LABEL[myRole];
    $('ws-role').className = 'badge ' + myRole;
    $('ws-desc').textContent = workspace.description || '';

    if (canAdmin()) {
      $('invite-panel').hidden = false;
      $('pending-panel').hidden = false;
      $('settings-panel').hidden = false;
      roleOptions($('invite-role'), assignable(), 'MEMBER');
      const f = $('settings-form');
      f.name.value = workspace.name;
      f.description.value = workspace.description;
    }

    const danger = $('danger');
    if (myRole === 'OWNER') {
      danger.append(
        el('p', {}, 'Deleting a workspace removes all its members and invitations. This cannot be undone.'),
        el('button', { class: 'btn danger', type: 'button', onclick: async () => {
          const typed = prompt(`Type the workspace name to confirm deletion:\n${workspace.name}`);
          if (typed !== workspace.name) return;
          try { await api('/workspaces/' + id, { method: 'DELETE' }); window.location.href = '/workspaces.html'; }
          catch (e) { show($('danger-msg'), e.message, 'error'); }
        } }, 'Delete workspace'));
    } else {
      danger.append(
        el('p', {}, 'You will lose access to this workspace until someone invites you again.'),
        el('button', { class: 'btn danger', type: 'button', onclick: async () => {
          if (!confirm('Leave this workspace?')) return;
          try { await api(`/workspaces/${id}/members/${me.id}`, { method: 'DELETE' }); window.location.href = '/workspaces.html'; }
          catch (e) { show($('danger-msg'), e.message, 'error'); }
        } }, 'Leave workspace'));
    }

    await loadPeople();
    document.body.hidden = false;
  }
  init();

  handleForm($('invite-form'), async (data, form) => {
    const res = await api(`/workspaces/${id}/invitations`, { method: 'POST', body: data });
    form.email.value = '';
    show(form.querySelector('.msg'), res.message, 'ok');
    await loadPeople();
  });

  handleForm($('settings-form'), async (data) => {
    const { workspace: w } = await api('/workspaces/' + id, { method: 'PATCH', body: data });
    workspace = w;
    $('ws-name').textContent = w.name;
    $('ws-desc').textContent = w.description || '';
  }, 'Settings saved');
}

// ---------------- Accept an invitation ----------------
if (page === 'accept') {
  const token = new URLSearchParams(location.search).get('token') || '';
  const box = document.getElementById('invite-box');
  const next = encodeURIComponent('/accept-invite.html?token=' + token);

  async function currentUser() {
    let r = await fetch('/api/users/me', { credentials: 'same-origin' });
    if (r.status === 401) {
      const rr = await fetch('/api/auth/refresh', { method: 'POST', credentials: 'same-origin' });
      if (rr.ok) r = await fetch('/api/users/me', { credentials: 'same-origin' });
    }
    return r.ok ? (await r.json()).user : null;
  }

  (async () => {
    const r = await fetch('/api/invitations/' + encodeURIComponent(token));
    const inv = await r.json().catch(() => ({}));
    if (!r.ok) {
      box.replaceChildren(el('h1', {}, 'Invitation not valid'), el('p', {}, inv.message || 'This link is invalid or has expired.'),
        el('a', { class: 'btn', href: '/workspaces.html' }, 'Go to TeamFlow'));
      return;
    }
    const user = await currentUser();
    const intro = el('p', { class: 'sub' }, `${inv.invitedBy} invited ${inv.email} to join as ${LABEL[inv.role]}.`);
    const title = el('h1', {}, 'Join ' + inv.workspaceName);
    const msg = el('p', { class: 'msg', role: 'alert' });

    if (!user) {
      box.replaceChildren(title, intro,
        el('p', {}, `Log in or create an account using ${inv.email} to accept.`),
        el('a', { class: 'btn', href: '/index.html?next=' + next }, 'Log in'), ' ',
        el('a', { class: 'btn ghost', href: '/register.html?next=' + next }, 'Create account'));
      return;
    }
    const btn = el('button', { class: 'btn', type: 'button', onclick: async () => {
      btn.disabled = true;
      try {
        const res = await api(`/invitations/${encodeURIComponent(token)}/accept`, { method: 'POST' });
        window.location.href = '/workspace.html?id=' + res.workspaceId;
      } catch (e) { show(msg, e.message, 'error'); btn.disabled = false; }
    } }, 'Accept invitation');
    box.replaceChildren(title, intro, el('p', { class: 'hint' }, 'Logged in as ' + user.email), btn, msg);
  })();
}
