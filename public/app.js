window.UniClubs = (() => {
  function el(tag, props = {}, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'class') n.className = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) {
      if (kid == null || kid === false) continue;
      n.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    }
    return n;
  }

  async function api(path, options) {
    const res = await fetch(path, options);
    if (res.status === 401) { window.location.href = '/login'; throw new Error('unauthorized'); }
    const body = res.status === 204 ? null : await res.json().catch(() => null);
    return { status: res.status, ok: res.ok, body };
  }

  function setState(name) {
    document.querySelectorAll('[data-state]').forEach((n) => { n.hidden = n.dataset.state !== name; });
  }

  function toast(text, kind = 'ok') {
    let box = document.getElementById('toast');
    if (!box) { box = el('div', { id: 'toast' }); document.body.append(box); }
    const t = el('div', { class: 'toast ' + kind }, text);
    box.append(t);
    setTimeout(() => t.remove(), 4000);
  }

  // No /me route exists: students get 200 here, club owners get 403.
  async function getRole() {
    const { status } = await api('/api/registrations');
    return status === 200 ? 'student' : status === 403 ? 'club_owner' : null;
  }

   async function mountNav(active) {
    const role = await getRole();
    const owner = role === 'club_owner';
    const links = owner
      ? [['/owner', 'Dashboard'], ['/owner/registrations', 'Registrations']]
      : [['/events', 'Sessions'], ['/my-registrations', 'My registrations']];
    document.getElementById('nav').replaceChildren(
      el('div', { class: 'bar' },
        el('a', { class: 'brand', href: owner ? '/owner' : '/events' }, 'UniClubs'),
        el('nav', {}, links.map(([h, t]) => el('a', { href: h, class: h === active ? 'active' : '' }, t))),
        el('span', { class: 'role' }, owner ? 'Club owner' : 'Student'),
        el('button', {
          class: 'secondary',
          onclick: async () => {
            await fetch('/api/auth/logout', { method: 'POST' });
            window.location.href = '/login';
          }
        }, 'Sign out'))
    );
    return role;
  }

  return { el, api, setState, toast, mountNav };
})();