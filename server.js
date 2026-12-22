const express = require("express");
const Database = require("better-sqlite3");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const multer = require("multer");
const dotenv = require("dotenv");
const path = require("path");
const fs = require("fs");

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET) {
    throw new Error("JWT_SECRET is missing in .env");
}

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, "public")));
app.use("/uploads", express.static(path.join(__dirname, "uploads")));

// ==========================================
// DATABASE SETUP
// ==========================================

const db = new Database("connectly.db");
db.pragma("foreign_keys = ON");

db.exec(`
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    bio TEXT DEFAULT '',
    profile_image TEXT DEFAULT '',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    caption TEXT DEFAULT '',
    image TEXT DEFAULT '',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS likes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    post_id INTEGER NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, post_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS comments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    post_id INTEGER NOT NULL,
    comment TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS follows (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    follower_id INTEGER NOT NULL,
    following_id INTEGER NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(follower_id, following_id),
    CHECK(follower_id != following_id),
    FOREIGN KEY (follower_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (following_id) REFERENCES users(id) ON DELETE CASCADE
);
`);

// ==========================================
// IMAGE UPLOAD SETUP
// ==========================================

const uploadDir = path.join(__dirname, "uploads");

if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, uploadDir);
    },
    filename: (req, file, cb) => {
        const uniqueName =
            Date.now() + "-" +
            Math.round(Math.random() * 1e9) +
            path.extname(file.originalname).toLowerCase();

        cb(null, uniqueName);
    }
});

const upload = multer({
    storage,
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        const allowed = [
            "image/jpeg",
            "image/png",
            "image/webp",
            "image/gif"
        ];

        if (allowed.includes(file.mimetype)) {
            cb(null, true);
        } else {
            cb(new Error("Only JPG, PNG, WEBP and GIF images are allowed."));
        }
    }
});

// ==========================================
// AUTHENTICATION MIDDLEWARE
// ==========================================

function authenticateToken(req, res, next) {
    const authHeader = req.headers.authorization;
    const token = authHeader && authHeader.split(" ")[1];

    if (!token) {
        return res.status(401).json({
            message: "Please log in first."
        });
    }

    jwt.verify(token, JWT_SECRET, (err, user) => {
        if (err) {
            return res.status(403).json({
                message: "Invalid or expired token."
            });
        }

        req.user = user;
        next();
    });
}

// ==========================================
// REGISTER
// ==========================================

app.post("/api/auth/register", async (req, res) => {
    try {
        const { username, email, password } = req.body;

        if (!username || !email || !password) {
            return res.status(400).json({
                message: "All fields are required."
            });
        }

        const cleanUsername = username.trim();
        const cleanEmail = email.trim().toLowerCase();

        if (!/^[a-zA-Z0-9_]{3,20}$/.test(cleanUsername)) {
            return res.status(400).json({
                message: "Username must be 3-20 characters and use letters, numbers or underscores."
            });
        }

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
            return res.status(400).json({
                message: "Enter a valid email address."
            });
        }

        if (password.length < 8 || password.length > 72) {
            return res.status(400).json({
                message: "Password must be 8-72 characters."
            });
        }

        const hashedPassword = await bcrypt.hash(password, 10);

        const result = db.prepare(`
            INSERT INTO users (username, email, password)
            VALUES (?, ?, ?)
        `).run(cleanUsername, cleanEmail, hashedPassword);

        const user = {
            id: result.lastInsertRowid,
            username: cleanUsername,
            email: cleanEmail
        };

        const token = jwt.sign(user, JWT_SECRET, {
            expiresIn: "7d"
        });

        res.status(201).json({
            message: "Account created successfully!",
            token,
            user
        });

    } catch (error) {
        if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
            return res.status(409).json({
                message: "Username or email already exists."
            });
        }

        console.error(error);
        res.status(500).json({
            message: "Registration failed."
        });
    }
});

// ==========================================
// LOGIN
// ==========================================

app.post("/api/auth/login", async (req, res) => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({
                message: "Email and password are required."
            });
        }

        const user = db.prepare(
            "SELECT * FROM users WHERE email = ?"
        ).get(email.trim().toLowerCase());

        if (!user || !(await bcrypt.compare(password, user.password))) {
            return res.status(401).json({
                message: "Invalid email or password."
            });
        }

        const safeUser = {
            id: user.id,
            username: user.username,
            email: user.email
        };

        const token = jwt.sign(safeUser, JWT_SECRET, {
            expiresIn: "7d"
        });

        res.json({
            message: "Login successful!",
            token,
            user: safeUser
        });

    } catch (error) {
        console.error(error);
        res.status(500).json({
            message: "Login failed."
        });
    }
});

// ==========================================
// GET CURRENT USER PROFILE WITH COUNTS
app.get("/api/users/me", authenticateToken, (req, res) => {
    const user = db.prepare(`
        SELECT
            u.id,
            u.username,
            u.email,
            u.bio,
            u.profile_image,
            u.created_at,
            (SELECT COUNT(*) FROM posts WHERE user_id = u.id) AS posts_count,
            (SELECT COUNT(*) FROM follows WHERE following_id = u.id) AS followers_count,
            (SELECT COUNT(*) FROM follows WHERE follower_id = u.id) AS following_count
        FROM users u
        WHERE u.id = ?
    `).get(req.user.id);

    if (!user) {
        return res.status(404).json({ message: "User not found." });
    }

    res.json(user);
});

// ==========================================
// UPDATE PROFILE
// ==========================================

app.put(
    "/api/users/me",
    authenticateToken,
    upload.single("profile_image"),
    (req, res) => {
        const bio = (req.body.bio || "").slice(0, 160);

        const oldUser = db.prepare(
            "SELECT profile_image FROM users WHERE id = ?"
        ).get(req.user.id);

        if (!oldUser) {
            return res.status(404).json({
                message: "User not found."
            });
        }

        const image = req.file
            ? `/uploads/${req.file.filename}`
            : oldUser.profile_image;

        db.prepare(`
            UPDATE users
            SET bio = ?, profile_image = ?
            WHERE id = ?
        `).run(bio, image, req.user.id);

        res.json({
            message: "Profile updated!",
            profile_image: image
        });
    }
);

// ==========================================
// SEARCH USERS
// ==========================================

app.get("/api/users/search", authenticateToken, (req, res) => {
    const q = (req.query.q || "").trim();

    if (!q) return res.json([]);

    const users = db.prepare(`
        SELECT
            u.id,
            u.username,
            u.bio,
            u.profile_image,
            EXISTS(
                SELECT 1 FROM follows f
                WHERE f.follower_id = ?
                AND f.following_id = u.id
            ) AS is_following
        FROM users u
        WHERE u.username LIKE ?
        AND u.id != ?
        ORDER BY u.username
        LIMIT 20
    `).all(req.user.id, `%${q}%`, req.user.id);

    res.json(users);
});

// ==========================================
// FOLLOW USER
// ==========================================

app.post("/api/users/:id/follow", authenticateToken, (req, res) => {
    const targetId = Number(req.params.id);

    if (!Number.isInteger(targetId) || targetId <= 0) {
        return res.status(400).json({
            message: "Invalid user ID."
        });
    }

    if (targetId === req.user.id) {
        return res.status(400).json({
            message: "You cannot follow yourself."
        });
    }

    const target = db.prepare(
        "SELECT id FROM users WHERE id = ?"
    ).get(targetId);

    if (!target) {
        return res.status(404).json({
            message: "User not found."
        });
    }

    db.prepare(`
        INSERT OR IGNORE INTO follows (follower_id, following_id)
        VALUES (?, ?)
    `).run(req.user.id, targetId);

    res.json({
        message: "User followed successfully."
    });
});

// ==========================================
// UNFOLLOW USER
// ==========================================

app.delete("/api/users/:id/follow", authenticateToken, (req, res) => {
    const targetId = Number(req.params.id);

    db.prepare(`
        DELETE FROM follows
        WHERE follower_id = ?
        AND following_id = ?
    `).run(req.user.id, targetId);

    res.json({
        message: "User unfollowed successfully."
    });
});

// ==========================================
// GET USER PROFILE BY ID
app.get("/api/users/:id", authenticateToken, (req, res) => {
    const id = Number(req.params.id);

    const user = db.prepare(`
        SELECT
            u.id,
            u.username,
            u.bio,
            u.profile_image,
            (SELECT COUNT(*) FROM posts WHERE user_id = u.id) AS posts_count,
            (SELECT COUNT(*) FROM follows WHERE following_id = u.id) AS followers_count,
            (SELECT COUNT(*) FROM follows WHERE follower_id = u.id) AS following_count,
            EXISTS(
                SELECT 1 FROM follows
                WHERE follower_id = ? AND following_id = u.id
            ) AS is_following
        FROM users u
        WHERE u.id = ?
    `).get(req.user.id, id);

    if (!user) {
        return res.status(404).json({ message: "User not found." });
    }

    res.json(user);
});
// ==========================================
// CREATE POST
// ==========================================

app.post(
    "/api/posts",
    authenticateToken,
    upload.single("image"),
    (req, res) => {
        const caption = (req.body.caption || "").trim();

        if (!caption && !req.file) {
            return res.status(400).json({
                message: "Write a caption or upload an image."
            });
        }

        if (caption.length > 1000) {
            return res.status(400).json({
                message: "Caption cannot exceed 1000 characters."
            });
        }

        const image = req.file
            ? `/uploads/${req.file.filename}`
            : "";

        const result = db.prepare(`
            INSERT INTO posts (user_id, caption, image)
            VALUES (?, ?, ?)
        `).run(req.user.id, caption, image);

        res.status(201).json({
            message: "Post created successfully!",
            postId: result.lastInsertRowid
        });
    }
);

// ==========================================
// GET FEED OR USER POSTS
app.get("/api/posts", authenticateToken, (req, res) => {
    let query = `
        SELECT
            p.id,
            p.caption,
            p.image,
            p.created_at,
            u.id AS user_id,
            u.username,
            u.profile_image,
            (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id) AS likes_count,
            (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id) AS comments_count,
            EXISTS(
                SELECT 1 FROM likes l
                WHERE l.post_id = p.id AND l.user_id = ?
            ) AS liked_by_me
        FROM posts p
        JOIN users u ON u.id = p.user_id
    `;

    const userId = Number(req.query.user_id);

    if (req.query.user_id && Number.isInteger(userId) && userId > 0) {
        query += " WHERE p.user_id = ?";
        query += " ORDER BY p.created_at DESC, p.id DESC";

        const posts = db.prepare(query).all(req.user.id, userId);
        return res.json(posts);
    }

    query += " ORDER BY p.created_at DESC, p.id DESC";

    const posts = db.prepare(query).all(req.user.id);
    res.json(posts);
});

// ==========================================
// DELETE OWN POST
app.delete("/api/posts/:id", authenticateToken, (req, res) => {
    const postId = Number(req.params.id);

    if (!Number.isInteger(postId) || postId <= 0) {
        return res.status(400).json({ message: "Invalid post ID." });
    }

    const post = db.prepare(`
        SELECT id, user_id, image
        FROM posts
        WHERE id = ?
    `).get(postId);

    if (!post) {
        return res.status(404).json({ message: "Post not found." });
    }

    if (post.user_id !== req.user.id) {
        return res.status(403).json({
            message: "You can only delete your own posts."
        });
    }

    // Delete the post. Related likes and comments
    // are removed automatically through foreign keys.
    db.prepare("DELETE FROM posts WHERE id = ?").run(postId);

    // Remove its uploaded image, if one exists.
    if (post.image) {
        const filename = path.basename(post.image);
        const imagePath = path.join(uploadDir, filename);

        if (fs.existsSync(imagePath)) {
            fs.unlinkSync(imagePath);
        }
    }

    res.json({ message: "Post deleted successfully!" });
});
// ==========================================
// LIKE / UNLIKE POST
// ==========================================

app.post("/api/posts/:id/like", authenticateToken, (req, res) => {
    const postId = Number(req.params.id);

    const post = db.prepare(
        "SELECT id FROM posts WHERE id = ?"
    ).get(postId);

    if (!post) {
        return res.status(404).json({
            message: "Post not found."
        });
    }

    const existing = db.prepare(`
        SELECT id FROM likes
        WHERE user_id = ? AND post_id = ?
    `).get(req.user.id, postId);

    if (existing) {
        db.prepare(
            "DELETE FROM likes WHERE id = ?"
        ).run(existing.id);

        return res.json({
            liked: false,
            message: "Post unliked."
        });
    }

    db.prepare(`
        INSERT INTO likes (user_id, post_id)
        VALUES (?, ?)
    `).run(req.user.id, postId);

    res.json({
        liked: true,
        message: "Post liked!"
    });
});

// ==========================================
// ADD COMMENT
// ==========================================

app.post("/api/posts/:id/comments", authenticateToken, (req, res) => {
    const postId = Number(req.params.id);
    const comment = (req.body.comment || "").trim();

    if (!comment || comment.length > 500) {
        return res.status(400).json({
            message: "Comment must contain 1-500 characters."
        });
    }

    const post = db.prepare(
        "SELECT id FROM posts WHERE id = ?"
    ).get(postId);

    if (!post) {
        return res.status(404).json({
            message: "Post not found."
        });
    }

    const result = db.prepare(`
        INSERT INTO comments (user_id, post_id, comment)
        VALUES (?, ?, ?)
    `).run(req.user.id, postId, comment);

    res.status(201).json({
        message: "Comment added!",
        commentId: result.lastInsertRowid
    });
});

// ==========================================
// GET COMMENTS
// ==========================================

app.get("/api/posts/:id/comments", authenticateToken, (req, res) => {
    const postId = Number(req.params.id);

    const comments = db.prepare(`
        SELECT
            c.id,
            c.comment,
            c.created_at,
            u.id AS user_id,
            u.username,
            u.profile_image
        FROM comments c
        JOIN users u ON u.id = c.user_id
        WHERE c.post_id = ?
        ORDER BY c.created_at ASC
    `).all(postId);

    res.json(comments);
});

// ==========================================
// HEALTH CHECK
// ==========================================

app.get("/api/health", (req, res) => {
    res.json({
        status: "Connectly backend is running!",
        database: "SQLite connected"
    });
});

// ==========================================
// ERROR HANDLER
// ==========================================

app.use((err, req, res, next) => {
    console.error(err);

    if (err instanceof multer.MulterError) {
        return res.status(400).json({
            message: err.message
        });
    }

    res.status(400).json({
        message: err.message || "Something went wrong."
    });
});

// ==========================================
// START SERVER
// ==========================================

app.listen(PORT, () => {
    console.log(`Connectly server running at http://localhost:${PORT}`);
});