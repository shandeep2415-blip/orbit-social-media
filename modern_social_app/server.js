require("dotenv").config();
const express = require("express");
const path = require("path");
const fs = require("fs");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const Database = require("better-sqlite3");

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || "dev-only-change-this-secret";
const dataDir = path.join(__dirname, "data");
fs.mkdirSync(dataDir, { recursive: true });
const db = new Database(path.join(dataDir, "orbit.db"));
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  bio TEXT NOT NULL DEFAULT '',
  avatar TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  image_url TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS likes (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(user_id, post_id)
);
CREATE TABLE IF NOT EXISTS followers (
  follower_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  following_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(follower_id, following_id),
  CHECK(follower_id != following_id)
);
`);

app.use(cors());
app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public")));

function makeToken(user) {
  return jwt.sign({ id: user.id, username: user.username }, JWT_SECRET, { expiresIn: "7d" });
}
function publicUser(user, viewerId = null) {
  const counts = db.prepare(`
    SELECT
      (SELECT COUNT(*) FROM posts WHERE user_id = ?) AS posts,
      (SELECT COUNT(*) FROM followers WHERE following_id = ?) AS followers,
      (SELECT COUNT(*) FROM followers WHERE follower_id = ?) AS following
  `).get(user.id, user.id, user.id);
  const isFollowing = viewerId ? !!db.prepare(
    "SELECT 1 FROM followers WHERE follower_id = ? AND following_id = ?"
  ).get(viewerId, user.id) : false;
  return {
    id: user.id, name: user.name, username: user.username, bio: user.bio,
    avatar: user.avatar, created_at: user.created_at, ...counts, isFollowing
  };
}
function authRequired(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return res.status(401).json({ error: "Please log in to continue." });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ error: "Your session expired. Please log in again." });
  }
}
function optionalAuth(req, _res, next) {
  const header = req.headers.authorization || "";
  try {
    if (header.startsWith("Bearer ")) req.user = jwt.verify(header.slice(7), JWT_SECRET);
  } catch {}
  next();
}
function postShape(post, viewerId) {
  const user = db.prepare("SELECT * FROM users WHERE id = ?").get(post.user_id);
  const comments = db.prepare(`
    SELECT c.id, c.content, c.created_at, u.id AS user_id, u.name, u.username, u.avatar
    FROM comments c JOIN users u ON u.id = c.user_id
    WHERE c.post_id = ? ORDER BY c.id ASC
  `).all(post.id);
  return {
    id: post.id, content: post.content, image_url: post.image_url, created_at: post.created_at,
    author: publicUser(user, viewerId),
    likes: db.prepare("SELECT COUNT(*) AS n FROM likes WHERE post_id = ?").get(post.id).n,
    liked: viewerId ? !!db.prepare("SELECT 1 FROM likes WHERE post_id = ? AND user_id = ?").get(post.id, viewerId) : false,
    comments
  };
}

app.post("/api/auth/register", (req, res) => {
  const name = String(req.body.name || "").trim();
  const username = String(req.body.username || "").trim().replace(/^@/, "");
  const email = String(req.body.email || "").trim().toLowerCase();
  const password = String(req.body.password || "");
  if (name.length < 2) return res.status(400).json({ error: "Name must be at least 2 characters." });
  if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) return res.status(400).json({ error: "Username must be 3–20 characters (letters, numbers or underscores)." });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: "Enter a valid email address." });
  if (password.length < 8) return res.status(400).json({ error: "Password must be at least 8 characters." });
  try {
    const hash = bcrypt.hashSync(password, 12);
    const info = db.prepare("INSERT INTO users (name, username, email, password_hash) VALUES (?, ?, ?, ?)")
      .run(name, username, email, hash);
    const user = db.prepare("SELECT * FROM users WHERE id = ?").get(info.lastInsertRowid);
    res.status(201).json({ token: makeToken(user), user: publicUser(user, user.id) });
  } catch (e) {
    if (String(e.code).includes("CONSTRAINT")) return res.status(409).json({ error: "That email or username is already registered." });
    res.status(500).json({ error: "Could not create account." });
  }
});

app.post("/api/auth/login", (req, res) => {
  const identity = String(req.body.identity || "").trim();
  const password = String(req.body.password || "");
  const user = db.prepare("SELECT * FROM users WHERE email = ? COLLATE NOCASE OR username = ? COLLATE NOCASE").get(identity, identity.replace(/^@/, ""));
  if (!user || !bcrypt.compareSync(password, user.password_hash)) return res.status(401).json({ error: "Incorrect username/email or password." });
  res.json({ token: makeToken(user), user: publicUser(user, user.id) });
});

app.get("/api/me", authRequired, (req, res) => {
  const user = db.prepare("SELECT * FROM users WHERE id = ?").get(req.user.id);
  if (!user) return res.status(404).json({ error: "User not found." });
  res.json(publicUser(user, req.user.id));
});

app.patch("/api/me", authRequired, (req, res) => {
  const name = String(req.body.name || "").trim();
  const bio = String(req.body.bio || "").trim().slice(0, 180);
  const avatar = String(req.body.avatar || "").trim().slice(0, 500);
  if (name.length < 2) return res.status(400).json({ error: "Name must be at least 2 characters." });
  if (avatar && !/^https?:\/\//i.test(avatar)) return res.status(400).json({ error: "Avatar must be a valid http(s) URL." });
  db.prepare("UPDATE users SET name = ?, bio = ?, avatar = ? WHERE id = ?").run(name, bio, avatar, req.user.id);
  res.json(publicUser(db.prepare("SELECT * FROM users WHERE id = ?").get(req.user.id), req.user.id));
});

app.get("/api/feed", optionalAuth, (req, res) => {
  const posts = db.prepare(`
    SELECT p.* FROM posts p
    ORDER BY p.id DESC LIMIT 100
  `).all();
  res.json(posts.map(p => postShape(p, req.user?.id || null)));
});

app.post("/api/posts", authRequired, (req, res) => {
  const content = String(req.body.content || "").trim();
  const imageUrl = String(req.body.image_url || "").trim();
  if (!content && !imageUrl) return res.status(400).json({ error: "Write something or add an image." });
  if (content.length > 1000) return res.status(400).json({ error: "Posts must be 1,000 characters or fewer." });
  if (imageUrl && !/^https?:\/\//i.test(imageUrl)) return res.status(400).json({ error: "Image URL must start with http:// or https://." });
  const info = db.prepare("INSERT INTO posts (user_id, content, image_url) VALUES (?, ?, ?)").run(req.user.id, content, imageUrl);
  res.status(201).json(postShape(db.prepare("SELECT * FROM posts WHERE id = ?").get(info.lastInsertRowid), req.user.id));
});

app.delete("/api/posts/:id", authRequired, (req, res) => {
  const post = db.prepare("SELECT * FROM posts WHERE id = ?").get(Number(req.params.id));
  if (!post) return res.status(404).json({ error: "Post not found." });
  if (post.user_id !== req.user.id) return res.status(403).json({ error: "You can only delete your own posts." });
  db.prepare("DELETE FROM posts WHERE id = ?").run(post.id);
  res.json({ success: true });
});

app.post("/api/posts/:id/like", authRequired, (req, res) => {
  const id = Number(req.params.id);
  if (!db.prepare("SELECT 1 FROM posts WHERE id = ?").get(id)) return res.status(404).json({ error: "Post not found." });
  const existing = db.prepare("SELECT 1 FROM likes WHERE user_id = ? AND post_id = ?").get(req.user.id, id);
  if (existing) db.prepare("DELETE FROM likes WHERE user_id = ? AND post_id = ?").run(req.user.id, id);
  else db.prepare("INSERT INTO likes (user_id, post_id) VALUES (?, ?)").run(req.user.id, id);
  res.json({ liked: !existing, likes: db.prepare("SELECT COUNT(*) AS n FROM likes WHERE post_id = ?").get(id).n });
});

app.post("/api/posts/:id/comments", authRequired, (req, res) => {
  const id = Number(req.params.id);
  const content = String(req.body.content || "").trim();
  if (!content || content.length > 500) return res.status(400).json({ error: "Comment must be between 1 and 500 characters." });
  if (!db.prepare("SELECT 1 FROM posts WHERE id = ?").get(id)) return res.status(404).json({ error: "Post not found." });
  const info = db.prepare("INSERT INTO comments (post_id, user_id, content) VALUES (?, ?, ?)").run(id, req.user.id, content);
  const comment = db.prepare(`
    SELECT c.id, c.content, c.created_at, u.id AS user_id, u.name, u.username, u.avatar
    FROM comments c JOIN users u ON u.id = c.user_id WHERE c.id = ?
  `).get(info.lastInsertRowid);
  res.status(201).json(comment);
});

app.get("/api/users", optionalAuth, (req, res) => {
  const users = db.prepare("SELECT * FROM users WHERE id != ? ORDER BY id DESC LIMIT 30").all(req.user?.id || -1);
  res.json(users.map(u => publicUser(u, req.user?.id || null)));
});

app.get("/api/users/:username", optionalAuth, (req, res) => {
  const user = db.prepare("SELECT * FROM users WHERE username = ? COLLATE NOCASE").get(req.params.username.replace(/^@/, ""));
  if (!user) return res.status(404).json({ error: "Profile not found." });
  const posts = db.prepare("SELECT * FROM posts WHERE user_id = ? ORDER BY id DESC LIMIT 50").all(user.id);
  res.json({ user: publicUser(user, req.user?.id || null), posts: posts.map(p => postShape(p, req.user?.id || null)) });
});

app.post("/api/users/:id/follow", authRequired, (req, res) => {
  const target = Number(req.params.id);
  if (target === req.user.id) return res.status(400).json({ error: "You cannot follow yourself." });
  if (!db.prepare("SELECT 1 FROM users WHERE id = ?").get(target)) return res.status(404).json({ error: "User not found." });
  const existing = db.prepare("SELECT 1 FROM followers WHERE follower_id = ? AND following_id = ?").get(req.user.id, target);
  if (existing) db.prepare("DELETE FROM followers WHERE follower_id = ? AND following_id = ?").run(req.user.id, target);
  else db.prepare("INSERT INTO followers (follower_id, following_id) VALUES (?, ?)").run(req.user.id, target);
  res.json({ following: !existing, user: publicUser(db.prepare("SELECT * FROM users WHERE id = ?").get(target), req.user.id) });
});

app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
app.get("*", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));

app.listen(PORT, () => console.log(`Orbit is running at http://localhost:${PORT}`));
