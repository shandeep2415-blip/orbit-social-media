const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const state = { token: localStorage.getItem("orbit_token") || "", user: null, feed: [], people: [], view: "home", authMode: "login", profileUsername: null };
const fallbackAvatar = (name = "O") => (String(name).trim()[0] || "O").toUpperCase();
function headers(json = true) {
  const h = {};
  if (json) h["Content-Type"] = "application/json";
  if (state.token) h.Authorization = `Bearer ${state.token}`;
  return h;
}
async function api(url, options = {}) {
  const response = await fetch(url, { ...options, headers: { ...headers(options.body !== undefined), ...(options.headers || {}) } });
  const data = response.status === 204 ? {} : await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Something went wrong.");
  return data;
}
function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
}
function safeUrl(value = "") {
  try { const u = new URL(value); return ["http:", "https:"].includes(u.protocol) ? u.href : ""; } catch { return ""; }
}
function avatarMarkup(user, extra = "") {
  const avatar = safeUrl(user?.avatar || "");
  const initial = escapeHtml(fallbackAvatar(user?.name || user?.username));
  return `<div class="avatar ${extra}" ${avatar ? `style="background-image:url('${escapeHtml(avatar)}');color:transparent"` : ""}>${avatar ? "" : initial}</div>`;
}
function relativeDate(date) {
  const d = new Date(date.includes("Z") ? date : date.replace(" ", "T") + "Z");
  if (Number.isNaN(d.getTime())) return "just now";
  const mins = Math.max(0, Math.floor((Date.now() - d.getTime()) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  if (mins < 1440) return `${Math.floor(mins / 60)}h ago`;
  if (mins < 7 * 1440) return `${Math.floor(mins / 1440)}d ago`;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
let toastTimer;
function toast(message) {
  const el = $("#toast"); el.textContent = message; el.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
}
function showAuth(mode = "login") {
  state.authMode = mode; setAuthMode(mode); $("#auth-error").textContent = ""; $("#auth-modal").classList.remove("hidden");
}
function closeAuth() { $("#auth-modal").classList.add("hidden"); }
function setAuthMode(mode) {
  state.authMode = mode;
  $$(".auth-tab").forEach(b => b.classList.toggle("active", b.dataset.authMode === mode));
  const register = mode === "register";
  $("#auth-title").textContent = register ? "Find your people." : "Welcome back.";
  $("#auth-subtitle").textContent = register ? "A little space to be exactly you." : "Pick up right where you left off.";
  $("#name-field").classList.toggle("hidden", !register);
  $("#email-field").classList.toggle("hidden", !register);
  $("#username-field").classList.toggle("hidden", !register);
  $("#auth-identity").classList.toggle("hidden", register);
  $("#identity-label").textContent = "Email or username";
  $("#auth-password").autocomplete = register ? "new-password" : "current-password";
  $("#auth-password").placeholder = register ? "At least 8 characters" : "Your password";
  $("#auth-error").textContent = "";
}
function updateCurrentUser(user) {
  state.user = user;
  const side = $("#sidebar-user");
  if (!user) {
    side.innerHTML = `<button class="nav-item" id="sidebar-login"><span class="nav-icon">↗</span><span class="user-label">Log in</span></button>`;
    $("#sidebar-login").onclick = () => showAuth("login");
    $("#top-avatar").textContent = "O"; $("#top-avatar").style.backgroundImage = "";
    $("#composer-avatar").textContent = "O"; $("#composer-avatar").style.backgroundImage = "";
    return;
  }
  side.innerHTML = `<div class="suggestion">${avatarMarkup(user)}<div class="suggestion-info user-label"><strong>${escapeHtml(user.name)}</strong><span>@${escapeHtml(user.username)}</span></div><button class="post-menu user-label" id="logout-button" title="Log out">↪</button></div>`;
  $("#logout-button").onclick = logout;
  const url = safeUrl(user.avatar);
  $("#top-avatar").textContent = url ? "" : fallbackAvatar(user.name);
  $("#top-avatar").style.backgroundImage = url ? `url("${url}")` : "";
  $("#composer-avatar").textContent = url ? "" : fallbackAvatar(user.name);
  $("#composer-avatar").style.backgroundImage = url ? `url("${url}")` : "";
}
function renderSummary() {
  const target = $("#profile-summary");
  if (!state.user) {
    target.innerHTML = `<div class="profile-cover"></div><div class="profile-identity">${avatarMarkup({name:"O"})}<div class="profile-name"><strong>Your space awaits</strong><span>Join the community</span></div></div><p class="profile-bio">Build your profile, share your thoughts, and connect with people who get you.</p><button class="primary-button profile-cta" id="summary-login">Get started ↗</button>`;
    $("#summary-login").onclick = () => showAuth("register"); return;
  }
  target.innerHTML = `<div class="profile-cover"></div><div class="profile-identity">${avatarMarkup(state.user)}<div class="profile-name"><strong>${escapeHtml(state.user.name)}</strong><span>@${escapeHtml(state.user.username)}</span></div></div><p class="profile-bio">${escapeHtml(state.user.bio || "Writing my own little story. ✦")}</p><div class="profile-stats"><div class="profile-stat"><strong>${state.user.posts ?? 0}</strong><span>Posts</span></div><div class="profile-stat"><strong>${state.user.followers ?? 0}</strong><span>Followers</span></div><div class="profile-stat"><strong>${state.user.following ?? 0}</strong><span>Following</span></div></div><button class="primary-button profile-cta" id="edit-profile">Edit profile <span>↗</span></button>`;
  $("#edit-profile").onclick = openEdit;
}
function renderPeople() {
  const people = state.people.slice(0, 4);
  $("#suggestions").innerHTML = people.length ? people.map(p => `<div class="suggestion">${avatarMarkup(p)}<div class="suggestion-info"><strong>${escapeHtml(p.name)}</strong><span>@${escapeHtml(p.username)}</span></div><button class="follow-button ${p.isFollowing ? "following" : ""}" data-follow="${p.id}">${p.isFollowing ? "Following" : "Follow +"}</button></div>`).join("") : `<div class="muted">${state.user ? "You’re already seeing everyone here." : "Sign in to meet your community."}</div>`;
  $$("[data-follow]").forEach(btn => btn.onclick = () => toggleFollow(Number(btn.dataset.follow)));
}
function postMarkup(post) {
  const mine = state.user && post.author.id === state.user.id;
  const image = safeUrl(post.image_url);
  return `<article class="post-card" id="post-${post.id}">
    <div class="post-head">${avatarMarkup(post.author)}<div class="post-author"><strong>${escapeHtml(post.author.name)}</strong><span>@${escapeHtml(post.author.username)} · ${relativeDate(post.created_at)}</span></div>${mine ? `<button class="post-menu" data-delete="${post.id}" title="Delete post">···</button>` : ""}</div>
    ${post.content ? `<div class="post-content">${escapeHtml(post.content)}</div>` : ""}
    ${image ? `<img class="post-image" src="${escapeHtml(image)}" alt="Post attachment" loading="lazy" onerror="this.style.display='none'">` : ""}
    <div class="post-stats"><span>♡ ${post.likes} ${post.likes === 1 ? "like" : "likes"}</span><span>◌ ${post.comments.length} ${post.comments.length === 1 ? "comment" : "comments"}</span></div>
    <div class="post-actions"><button class="post-action ${post.liked ? "liked" : ""}" data-like="${post.id}"><span class="action-icon">${post.liked ? "♥" : "♡"}</span>${post.liked ? "Liked" : "Like"}</button><button class="post-action" data-comment-focus="${post.id}"><span class="action-icon">◌</span> Comment</button><button class="post-action" data-share="${post.id}"><span class="action-icon">↗</span> Share</button></div>
    ${post.comments.length ? `<div class="comments">${post.comments.map(c => `<div class="comment">${avatarMarkup({name:c.name,avatar:c.avatar})}<div class="comment-body"><strong>${escapeHtml(c.name)}</strong>${escapeHtml(c.content)}</div></div>`).join("")}</div>` : ""}
    <form class="comment-form" data-comment-form="${post.id}"><input name="content" maxlength="500" placeholder="${state.user ? "Write a thoughtful comment..." : "Log in to join the conversation"}" ${state.user ? "" : "disabled"} required><button ${state.user ? "" : "disabled"}>Send</button></form>
  </article>`;
}
function renderFeed(posts = state.feed) {
  const feed = $("#feed");
  feed.innerHTML = posts.map(postMarkup).join("");
  $("#empty-state").classList.toggle("hidden", posts.length > 0);
  if (!posts.length) feed.innerHTML = "";
  $$("[data-like]").forEach(b => b.onclick = () => toggleLike(Number(b.dataset.like)));
  $$("[data-delete]").forEach(b => b.onclick = () => deletePost(Number(b.dataset.delete)));
  $$("[data-comment-form]").forEach(form => form.onsubmit = e => { e.preventDefault(); addComment(Number(form.dataset.commentForm), new FormData(form).get("content")); });
  $$("[data-comment-focus]").forEach(b => b.onclick = () => {
    const input = document.querySelector(`[data-comment-form="${b.dataset.commentFocus}"] input`);
    if (!state.user) return showAuth(); input?.focus();
  });
  $$("[data-share]").forEach(b => b.onclick = async () => {
    const url = `${location.origin}/#post-${b.dataset.share}`;
    try { await navigator.clipboard.writeText(url); toast("Post link copied."); } catch { toast(url); }
  });
}
async function loadFeed() {
  $("#feed").innerHTML = `<div class="loading-state">Getting your orbit ready<span>✦</span></div>`;
  try { state.feed = await api("/api/feed"); renderFeed(); }
  catch (e) { $("#feed").innerHTML = `<div class="empty-state"><h3>Couldn’t load the feed</h3><p>${escapeHtml(e.message)}</p></div>`; }
}
async function loadPeople() {
  try { state.people = await api("/api/users"); renderPeople(); }
  catch { $("#suggestions").innerHTML = `<div class="muted">Couldn’t load suggestions just now.</div>`; }
}
async function refreshMe() {
  if (!state.token) { updateCurrentUser(null); renderSummary(); return; }
  try { updateCurrentUser(await api("/api/me")); }
  catch { state.token = ""; state.user = null; localStorage.removeItem("orbit_token"); updateCurrentUser(null); }
  renderSummary();
}
async function publishPost() {
  if (!state.user) return showAuth();
  const content = $("#post-content").value.trim(), image_url = $("#post-image").value.trim();
  if (!content && !image_url) return toast("Add a thought or an image first.");
  const button = $("#publish-post"); button.disabled = true;
  try {
    await api("/api/posts", { method: "POST", body: JSON.stringify({ content, image_url }) });
    $("#post-content").value = ""; $("#post-image").value = "";
    await Promise.all([loadFeed(), refreshMe()]); toast("Your post is out in the world ✦");
  } catch (e) { toast(e.message); } finally { button.disabled = false; }
}
async function toggleLike(id) {
  if (!state.user) return showAuth();
  try { await api(`/api/posts/${id}/like`, { method: "POST" }); await loadFeed(); }
  catch (e) { toast(e.message); }
}
async function addComment(id, content) {
  if (!state.user) return showAuth();
  try { await api(`/api/posts/${id}/comments`, { method: "POST", body: JSON.stringify({ content }) }); await loadFeed(); }
  catch (e) { toast(e.message); }
}
async function deletePost(id) {
  if (!confirm("Delete this post? This can’t be undone.")) return;
  try { await api(`/api/posts/${id}`, { method: "DELETE" }); await Promise.all([loadFeed(), refreshMe()]); toast("Post deleted."); }
  catch (e) { toast(e.message); }
}
async function toggleFollow(id) {
  if (!state.user) return showAuth();
  try { await api(`/api/users/${id}/follow`, { method: "POST" }); await Promise.all([loadPeople(), refreshMe()]); }
  catch (e) { toast(e.message); }
}
async function logout() {
  state.token = ""; state.user = null; localStorage.removeItem("orbit_token");
  updateCurrentUser(null); renderSummary(); await Promise.all([loadFeed(), loadPeople()]);
  toast("You’ve logged out. See you soon.");
}
function openEdit() {
  if (!state.user) return showAuth();
  $("#edit-name").value = state.user.name || "";
  $("#edit-bio").value = state.user.bio || "";
  $("#edit-avatar").value = state.user.avatar || "";
  $("#edit-error").textContent = "";
  $("#edit-modal").classList.remove("hidden");
}
async function saveEdit(e) {
  e.preventDefault();
  try {
    state.user = await api("/api/me", { method: "PATCH", body: JSON.stringify({
      name: $("#edit-name").value, bio: $("#edit-bio").value, avatar: $("#edit-avatar").value
    })});
    $("#edit-modal").classList.add("hidden");
    updateCurrentUser(state.user); renderSummary(); await Promise.all([loadFeed(), loadPeople()]);
    toast("Profile updated ✦");
  } catch (e2) { $("#edit-error").textContent = e2.message; }
}
async function authSubmit(e) {
  e.preventDefault(); $("#auth-error").textContent = "";
  const mode = state.authMode;
  const body = mode === "register" ? {
    name: $("#auth-name").value, email: $("#auth-email").value,
    username: $("#auth-username").value, password: $("#auth-password").value
  } : { identity: $("#auth-identity").value, password: $("#auth-password").value };
  try {
    const result = await api(`/api/auth/${mode}`, { method: "POST", body: JSON.stringify(body) });
    state.token = result.token; localStorage.setItem("orbit_token", state.token);
    state.user = result.user; closeAuth(); $("#auth-form").reset();
    updateCurrentUser(state.user); renderSummary(); await Promise.all([loadFeed(), loadPeople()]);
    toast(mode === "register" ? "Welcome to Orbit ✦" : "Welcome back ✦");
  } catch (err) { $("#auth-error").textContent = err.message; }
}
function setView(view) {
  state.view = view;
  $$(".nav-item[data-view]").forEach(b => b.classList.toggle("active", b.dataset.view === view));
  const titles = { home: ["Your daily orbit", "Fresh from your orbit"], discover: ["Find your people", "Discover the community"], profile: ["Your own little corner", "Your recent posts"] };
  $("#page-title").innerHTML = `${titles[view][0]}<span>.</span>`;
  $("#feed-heading").textContent = titles[view][1];
  if (view === "discover") {
    $("#composer").classList.add("hidden");
    $("#feed").classList.add("hidden");
    $("#empty-state").classList.add("hidden");
    $("#suggestions").closest(".side-card").scrollIntoView({ behavior: "smooth", block: "center" });
    renderDiscover();
  } else if (view === "profile") {
    $("#composer").classList.add("hidden"); $("#feed").classList.remove("hidden");
    const posts = state.user ? state.feed.filter(p => p.author.id === state.user.id) : [];
    renderFeed(posts);
    if (!state.user) { $("#empty-state").classList.remove("hidden"); $("#empty-state").innerHTML = `<div class="empty-icon">◎</div><h3>Your story starts here.</h3><p>Log in to see your posts and build your profile.</p><button class="primary-button" id="profile-login">Log in ↗</button>`; $("#profile-login").onclick = () => showAuth(); }
  } else {
    $("#composer").classList.remove("hidden"); $("#feed").classList.remove("hidden"); renderFeed();
  }
}
function renderDiscover() {
  const people = state.people;
  $("#feed").classList.remove("hidden");
  $("#feed").innerHTML = people.length ? `<div class="discover-grid">${people.map(p => `<div class="post-card discover-person">${avatarMarkup(p)}<h3>${escapeHtml(p.name)}</h3><p>@${escapeHtml(p.username)}</p><p class="discover-bio">${escapeHtml(p.bio || "Finding good things, one day at a time.")}</p><button class="follow-button ${p.isFollowing ? "following" : ""}" data-follow="${p.id}">${p.isFollowing ? "Following ✓" : "Follow +"}</button></div>`).join("")}</div>` : `<div class="empty-state"><div class="empty-icon">✳</div><h3>Be the first to arrive.</h3><p>Create an account and invite your people to Orbit.</p></div>`;
  $$("[data-follow]").forEach(btn => btn.onclick = () => toggleFollow(Number(btn.dataset.follow)));
}
function searchPeople(value) {
  const query = value.trim().toLowerCase();
  if (!query) { if (state.view === "home") renderFeed(); return; }
  const matches = state.feed.filter(p => `${p.author.name} ${p.author.username} ${p.content}`.toLowerCase().includes(query));
  if (state.people.some(p => `${p.name} ${p.username}`.toLowerCase().includes(query))) {
    const peopleMatches = state.people.filter(p => `${p.name} ${p.username}`.toLowerCase().includes(query));
    $("#feed").innerHTML = `<div class="discover-grid">${peopleMatches.map(p => `<div class="post-card discover-person">${avatarMarkup(p)}<h3>${escapeHtml(p.name)}</h3><p>@${escapeHtml(p.username)}</p><button class="follow-button ${p.isFollowing ? "following" : ""}" data-follow="${p.id}">${p.isFollowing ? "Following" : "Follow +"}</button></div>`).join("")}</div>`;
    $$("[data-follow]").forEach(btn => btn.onclick = () => toggleFollow(Number(btn.dataset.follow)));
  } else renderFeed(matches);
}
$("#publish-post").onclick = publishPost;
$("#refresh-feed").onclick = () => { loadFeed(); loadPeople(); };
$("#start-posting").onclick = () => { if (!state.user) showAuth("register"); else { $("#post-content").focus(); $("#composer").scrollIntoView({ behavior: "smooth", block: "center" }); } };
$("#top-avatar").onclick = () => state.user ? setView("profile") : showAuth("login");
$$(".nav-item[data-view]").forEach(b => b.onclick = () => setView(b.dataset.view));
$$(".auth-tab").forEach(b => b.onclick = () => setAuthMode(b.dataset.authMode));
$("#auth-form").onsubmit = authSubmit;
$("#close-modal").onclick = closeAuth;
$("#auth-modal").onclick = e => { if (e.target.id === "auth-modal") closeAuth(); };
$("#close-edit").onclick = () => $("#edit-modal").classList.add("hidden");
$("#edit-modal").onclick = e => { if (e.target.id === "edit-modal") $("#edit-modal").classList.add("hidden"); };
$("#edit-form").onsubmit = saveEdit;
$("#see-all-people").onclick = () => setView("discover");
$("#search-input").addEventListener("input", e => searchPeople(e.target.value));
document.addEventListener("keydown", e => { if (e.key === "Escape") { closeAuth(); $("#edit-modal").classList.add("hidden"); } });

(async function init() {
  await refreshMe();
  await Promise.all([loadFeed(), loadPeople()]);
  // Lightweight discover layout styles are added here so the main stylesheet stays easy to customize.
  const style = document.createElement("style");
  style.textContent = ".discover-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:13px}.discover-person{text-align:center;padding:22px 14px}.discover-person>.avatar{width:56px;height:56px;border-radius:18px;margin:0 auto 10px}.discover-person h3{font:800 13px Manrope,sans-serif;margin:0}.discover-person p{font-size:10px;color:#9b9aa8;margin:5px 0}.discover-person .discover-bio{min-height:32px;line-height:1.5;margin:10px 0}.discover-person .follow-button{margin-top:6px}@media(max-width:480px){.discover-grid{grid-template-columns:1fr 1fr}}";
  document.head.appendChild(style);
})();
