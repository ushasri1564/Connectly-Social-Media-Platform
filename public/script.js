// ==========================================
// CONNECTLY - FRONTEND JAVASCRIPT
// ==========================================

const API = "/api";

let token = localStorage.getItem("connectly_token");
let currentUser = null;
let currentOtherUserId = null;

// ==========================================
// API HELPER
// ==========================================

async function apiRequest(endpoint, options = {}) {
    const headers = { ...options.headers };

    if (token) {
        headers.Authorization = `Bearer ${token}`;
    }

    if (options.body && !(options.body instanceof FormData)) {
        headers["Content-Type"] = "application/json";
    }

    const response = await fetch(API + endpoint, {
        ...options,
        headers
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        throw new Error(data.message || "Something went wrong.");
    }

    return data;
}

function escapeHTML(value = "") {
    return String(value).replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}

function getInitials(name = "U") {
    return escapeHTML(name.charAt(0).toUpperCase());
}

function avatarContent(user) {
    if (user?.profile_image) {
        return `<img src="${escapeHTML(user.profile_image)}" alt="${escapeHTML(user.username)}">`;
    }

    return getInitials(user?.username || "U");
}

function avatarHTML(user) {
    return `
        <div class="avatar">
            ${avatarContent(user)}
        </div>
    `;
}

function formatDate(date) {
    if (!date) return "";

    const parsed = new Date(date.replace(" ", "T") + "Z");

    if (Number.isNaN(parsed.getTime())) return date;

    return parsed.toLocaleString([], {
        dateStyle: "medium",
        timeStyle: "short"
    });
}

function showMessage(elementId, message, isError = false) {
    const element = document.getElementById(elementId);
    element.textContent = message;
    element.classList.toggle("error", isError);
}

// ==========================================
// PAGE NAVIGATION
// ==========================================

const sections = [
    "authSection",
    "feedSection",
    "searchSection",
    "profileSection",
    "userProfileSection"
];

function showSection(sectionName) {
    sections.forEach(section => {
        document.getElementById(section).hidden =
            section !== sectionName;
    });

    const titles = {
        authSection: "Welcome to Connectly",
        feedSection: "Home Feed",
        searchSection: "Explore People",
        profileSection: "My Profile",
        userProfileSection: "User Profile"
    };

    document.getElementById("pageTitle").textContent =
        titles[sectionName] || "Connectly";

    document.querySelectorAll(".nav-item").forEach(button => {
        button.classList.toggle(
            "active",
            button.dataset.section === sectionName.replace("Section", "")
        );
    });
}

document.querySelectorAll(".nav-item").forEach(button => {
    button.addEventListener("click", () => {
        if (!token) {
            showSection("authSection");
            return;
        }

        const section = button.dataset.section;

        if (section === "profile") {
            loadMyProfile();
        } else if (section === "feed") {
            loadFeed();
        } else {
            showSection("searchSection");
        }
    });
});

// ==========================================
// AUTH TABS
// ==========================================

const loginTab = document.getElementById("loginTab");
const registerTab = document.getElementById("registerTab");

function switchAuthTab(tab) {
    const isLogin = tab === "login";

    loginTab.classList.toggle("active", isLogin);
    registerTab.classList.toggle("active", !isLogin);

    document.getElementById("loginForm").hidden = !isLogin;
    document.getElementById("registerForm").hidden = isLogin;

    showMessage("authMessage", "");
}

loginTab.addEventListener("click", () => switchAuthTab("login"));
registerTab.addEventListener("click", () => switchAuthTab("register"));

document.getElementById("openLoginBtn").addEventListener("click", () => {
    switchAuthTab("login");
    showSection("authSection");
});

document.getElementById("openRegisterBtn").addEventListener("click", () => {
    switchAuthTab("register");
    showSection("authSection");
});

// ==========================================
// REGISTER
// ==========================================

document.getElementById("registerForm").addEventListener("submit", async event => {
    event.preventDefault();

    const username = document.getElementById("registerUsername").value.trim();
    const email = document.getElementById("registerEmail").value.trim();
    const password = document.getElementById("registerPassword").value;

    try {
        const data = await apiRequest("/auth/register", {
            method: "POST",
            body: JSON.stringify({ username, email, password })
        });

        saveLogin(data);
        await enterApp();

    } catch (error) {
        showMessage("authMessage", error.message, true);
    }
});

// ==========================================
// LOGIN
// ==========================================

document.getElementById("loginForm").addEventListener("submit", async event => {
    event.preventDefault();

    const email = document.getElementById("loginEmail").value.trim();
    const password = document.getElementById("loginPassword").value;

    try {
        const data = await apiRequest("/auth/login", {
            method: "POST",
            body: JSON.stringify({ email, password })
        });

        saveLogin(data);
        await enterApp();

    } catch (error) {
        showMessage("authMessage", error.message, true);
    }
});

function saveLogin(data) {
    token = data.token;
    localStorage.setItem("connectly_token", token);
    currentUser = data.user;
}

async function loadCurrentUser() {
    const data = await apiRequest("/users/me");
    currentUser = data.user || data;
}

function updateUserDisplay() {
    if (!currentUser) return;

    document.getElementById("sidebarUsername").textContent =
        currentUser.username;

    document.getElementById("composerUsername").textContent =
        currentUser.username;

    document.getElementById("sidebarAvatar").innerHTML =
        avatarContent(currentUser);

    document.getElementById("composerAvatar").innerHTML =
        avatarContent(currentUser);
}

async function enterApp() {
    await loadCurrentUser();

    document.getElementById("logoutBtn").hidden = false;
    document.getElementById("openLoginBtn").hidden = true;
    document.getElementById("openRegisterBtn").hidden = true;

    updateUserDisplay();
    await loadFeed();
}

// ==========================================
// LOGOUT
// ==========================================

document.getElementById("logoutBtn").addEventListener("click", () => {
    localStorage.removeItem("connectly_token");

    token = null;
    currentUser = null;
    currentOtherUserId = null;

    document.getElementById("logoutBtn").hidden = true;
    document.getElementById("openLoginBtn").hidden = false;
    document.getElementById("openRegisterBtn").hidden = false;

    document.getElementById("sidebarUsername").textContent = "Guest";
    document.getElementById("sidebarAvatar").textContent = "G";

    switchAuthTab("login");
    showSection("authSection");
});

// ==========================================
// CREATE POST
// ==========================================

const postImageInput = document.getElementById("postImage");

postImageInput.addEventListener("change", () => {
    document.getElementById("postImageName").textContent =
        postImageInput.files[0]?.name || "";
});

document.getElementById("postForm").addEventListener("submit", async event => {
    event.preventDefault();

    if (!token) {
        alert("Please login before creating a post.");
        return;
    }

    const caption = document.getElementById("postCaption").value.trim();
    const image = postImageInput.files[0];

    if (!caption && !image) {
        showMessage("postMessage", "Write something or select an image.", true);
        return;
    }

    const formData = new FormData();
    formData.append("caption", caption);

    if (image) {
        formData.append("image", image);
    }

    try {
        await apiRequest("/posts", {
            method: "POST",
            body: formData
        });

        document.getElementById("postCaption").value = "";
        postImageInput.value = "";
        document.getElementById("postImageName").textContent = "";

        showMessage("postMessage", "Your post was published!");

        await loadFeed();

    } catch (error) {
        showMessage("postMessage", error.message, true);
    }
});

// ==========================================
// POST CARD HTML
// ==========================================

function createPostHTML(post) {
    const username = post.username || "User";
    const isLiked = Number(post.liked_by_me) === 1;
    const likes = Number(post.likes_count) || 0;
    const comments = Number(post.comments_count) || 0;

    const isOwnPost =
        currentUser &&
        Number(post.user_id) === Number(currentUser.id);

    return `
        <article class="post-card" id="post-${post.id}">

            <div class="post-header">
                ${avatarHTML({
                    username,
                    profile_image: post.profile_image
                })}

                <div class="post-author">
                    <strong data-user-id="${post.user_id}">
                        ${escapeHTML(username)}
                    </strong>
                    <small>${escapeHTML(formatDate(post.created_at))}</small>
                </div>

                ${isOwnPost ? `
                    <button class="delete-post-btn"
                            data-action="delete"
                            data-id="${post.id}"
                            title="Delete your post">
                        Delete
                    </button>
                ` : ""}
            </div>

            ${post.caption ? `
                <p class="post-caption">${escapeHTML(post.caption)}</p>
            ` : ""}

            ${post.image ? `
                <img class="post-image"
                     src="${escapeHTML(post.image)}"
                     alt="Post image"
                     loading="lazy">
            ` : ""}

            <div class="post-actions">
                <button class="action-btn ${isLiked ? "liked" : ""}"
                        data-action="like"
                        data-id="${post.id}">
                    ${isLiked ? "♥" : "♡"} ${likes} Likes
                </button>

                <button class="action-btn"
                        data-action="comments"
                        data-id="${post.id}">
                    ▢ ${comments} Comments
                </button>
            </div>

            <div class="comments-area">
                <div class="comments-list" id="comments-${post.id}">
                    <div class="comment-item">Loading comments...</div>
                </div>

                <form class="comment-form" data-post-id="${post.id}">
                    <input type="text"
                           name="comment"
                           placeholder="Write a comment..."
                           maxlength="500"
                           required>
                    <button type="submit">Send</button>
                </form>
            </div>

        </article>
    `;
}

// ==========================================
// LOAD FEED
// ==========================================

async function loadFeed() {
    showSection("feedSection");

    const container = document.getElementById("feedPosts");
    container.innerHTML = '<div class="empty-state">Loading posts...</div>';

    try {
        const data = await apiRequest("/posts");
        const posts = data.posts || data;

        if (!posts.length) {
            container.innerHTML = `
                <div class="empty-state">
                    No posts yet. Be the first to share something!
                </div>
            `;
            return;
        }

        container.innerHTML =
            posts.map(post => createPostHTML(post)).join("");

        await Promise.all(posts.map(post => loadComments(post.id)));

    } catch (error) {
        container.innerHTML = `
            <div class="empty-state">${escapeHTML(error.message)}</div>
        `;
    }
}

// ==========================================
// LIKE / UNLIKE / DELETE POST
// ==========================================

document.addEventListener("click", async event => {
    const button = event.target.closest("[data-action]");

    if (!button) return;

    const action = button.dataset.action;
    const postId = button.dataset.id;

    if (action === "like") {
        if (!token) {
            alert("Please login to like posts.");
            return;
        }

        button.disabled = true;

        try {
            await apiRequest(`/posts/${postId}/like`, {
                method: "POST"
            });

            await refreshCurrentPage();

        } catch (error) {
            alert(error.message);
            button.disabled = false;
        }
    }

    if (action === "delete") {
        if (!confirm("Are you sure you want to delete this post?")) {
            return;
        }

        button.disabled = true;

        try {
            await apiRequest(`/posts/${postId}`, {
                method: "DELETE"
            });

            alert("Post deleted successfully!");

            await refreshCurrentPage();

        } catch (error) {
            alert(error.message);
            button.disabled = false;
        }
    }

    if (action === "view-user") {
        const userId = button.dataset.userId;
        if (userId) await loadOtherProfile(userId);
    }
});

async function refreshCurrentPage() {
    const visibleSection = sections.find(
        section => !document.getElementById(section).hidden
    );

    if (visibleSection === "profileSection") {
        await loadMyProfile();
    } else if (visibleSection === "userProfileSection" && currentOtherUserId) {
        await loadOtherProfile(currentOtherUserId);
    } else {
        await loadFeed();
    }
}

// ==========================================
// COMMENTS
// ==========================================

async function loadComments(postId) {
    const container = document.getElementById(`comments-${postId}`);

    if (!container) return;

    try {
        const data = await apiRequest(`/posts/${postId}/comments`);
        const comments = data.comments || data;

        if (!comments.length) {
            container.innerHTML = `
                <div class="comment-item">
                    No comments yet. Start the conversation!
                </div>
            `;
            return;
        }

        container.innerHTML = comments.map(comment => `
            <div class="comment-item">
                <strong>${escapeHTML(comment.username || "User")}</strong>
                ${escapeHTML(comment.comment)}
            </div>
        `).join("");

    } catch (error) {
        container.innerHTML = `
            <div class="comment-item">${escapeHTML(error.message)}</div>
        `;
    }
}

document.addEventListener("submit", async event => {
    const form = event.target.closest(".comment-form");

    if (!form) return;

    event.preventDefault();

    if (!token) {
        alert("Please login to comment.");
        return;
    }

    const postId = form.dataset.postId;
    const input = form.querySelector('input[name="comment"]');
    const comment = input.value.trim();

    if (!comment) return;

    try {
        await apiRequest(`/posts/${postId}/comments`, {
            method: "POST",
            body: JSON.stringify({ comment })
        });

        input.value = "";
        await refreshCurrentPage();

    } catch (error) {
        alert(error.message);
    }
});

// ==========================================
// SEARCH USERS
// ==========================================

let searchTimer;

document.getElementById("userSearchInput").addEventListener("input", event => {
    clearTimeout(searchTimer);

    const query = event.target.value.trim();

    searchTimer = setTimeout(() => {
        searchUsers(query);
    }, 300);
});

async function searchUsers(query) {
    const container = document.getElementById("searchResults");

    if (!query) {
        container.innerHTML = `
            <div class="empty-state">
                Search for people to connect with.
            </div>
        `;
        return;
    }

    try {
        const data = await apiRequest(
            `/users/search?q=${encodeURIComponent(query)}`
        );

        const users = data.users || data;

        if (!users.length) {
            container.innerHTML = `
                <div class="empty-state">No people found.</div>
            `;
            return;
        }

        container.innerHTML = users.map(user => `
            <div class="user-result">
                ${avatarHTML(user)}

                <div class="user-result-info">
                    <strong data-user-id="${user.id}">
                        ${escapeHTML(user.username)}
                    </strong>
                    <small>${escapeHTML(user.bio || "Connect with this user")}</small>
                </div>

                <button class="outline-btn"
                        data-action="view-user"
                        data-user-id="${user.id}">
                    View
                </button>
            </div>
        `).join("");

    } catch (error) {
        container.innerHTML = `
            <div class="empty-state">${escapeHTML(error.message)}</div>
        `;
    }
}

// ==========================================
// VIEW OTHER USER PROFILE
// ==========================================

document.addEventListener("click", event => {
    const username = event.target.closest("strong[data-user-id]");

    if (!username) return;

    const userId = username.dataset.userId;

    if (userId) loadOtherProfile(userId);
});

async function loadOtherProfile(userId) {
    if (!token) return;

    try {
        const data = await apiRequest(`/users/${userId}`);
        const user = data.user || data;

        currentOtherUserId = user.id;

        document.getElementById("otherProfileAvatar").innerHTML =
            avatarContent(user);

        document.getElementById("otherProfileUsername").textContent =
            user.username;

        document.getElementById("otherProfileBio").textContent =
            user.bio || "No bio added yet.";

        document.getElementById("otherPostsCount").textContent =
            user.posts_count || 0;

        document.getElementById("otherFollowersCount").textContent =
            user.followers_count || 0;

        document.getElementById("otherFollowingCount").textContent =
            user.following_count || 0;

        const followButton = document.getElementById("followUserBtn");
        const following = Number(user.is_following) === 1;

        followButton.textContent = following ? "Unfollow" : "Follow";
        followButton.dataset.following = following ? "true" : "false";

        showSection("userProfileSection");

        const postsData = await apiRequest(`/posts?user_id=${userId}`);
        const posts = postsData.posts || postsData;

        document.getElementById("otherUserPosts").innerHTML =
            posts.length
                ? posts.map(post => createPostHTML(post)).join("")
                : '<div class="empty-state">This user has not shared any posts yet.</div>';

        await Promise.all(posts.map(post => loadComments(post.id)));

    } catch (error) {
        alert(error.message);
    }
}
// ==========================================
// FOLLOW / UNFOLLOW
// ==========================================

document.getElementById("followUserBtn").addEventListener("click", async () => {
    if (!currentOtherUserId) return;

    const button = document.getElementById("followUserBtn");
    const isFollowing = button.dataset.following === "true";

    button.disabled = true;

    try {
        await apiRequest(`/users/${currentOtherUserId}/follow`, {
            method: isFollowing ? "DELETE" : "POST"
        });

        await loadOtherProfile(currentOtherUserId);

    } catch (error) {
        alert(error.message);
    } finally {
        button.disabled = false;
    }
});
// ==========================================
// MY PROFILE
// ==========================================

async function loadMyProfile() {
    try {
        await loadCurrentUser();

        const user = currentUser;

        document.getElementById("profileAvatar").innerHTML =
            avatarContent(user);

        document.getElementById("profileUsername").textContent =
            user.username;

        document.getElementById("profileEmail").textContent =
            user.email;

        document.getElementById("profileBio").textContent =
            user.bio || "Add a little introduction about yourself.";

        document.getElementById("profileBioInput").value =
            user.bio || "";

        document.getElementById("profilePostsCount").textContent =
            user.posts_count || 0;

        document.getElementById("profileFollowersCount").textContent =
            user.followers_count || 0;

        document.getElementById("profileFollowingCount").textContent =
            user.following_count || 0;

        updateUserDisplay();
        showSection("profileSection");

        const data = await apiRequest(`/posts?user_id=${user.id}`);
        const myPosts = data.posts || data;

        document.getElementById("profilePosts").innerHTML =
            myPosts.length
                ? myPosts.map(post => createPostHTML(post)).join("")
                : '<div class="empty-state">You have not published any posts yet.</div>';

        await Promise.all(myPosts.map(post => loadComments(post.id)));

    } catch (error) {
        alert(error.message);
    }
}

//==========================================
// EDIT PROFILE
// ==========================================

document.getElementById("editProfileBtn").addEventListener("click", () => {
    document.getElementById("editProfileForm").hidden = false;
});

document.getElementById("cancelEditBtn").addEventListener("click", () => {
    document.getElementById("editProfileForm").hidden = true;
});

document.getElementById("profileForm").addEventListener("submit", async event => {
    event.preventDefault();

    const formData = new FormData();

    const bio = document.getElementById("profileBioInput").value.trim();
    const image = document.getElementById("profileImageInput").files[0];

    formData.append("bio", bio);

    if (image) {
        formData.append("profile_image", image);
    }

    try {
        await apiRequest("/users/me", {
            method: "PUT",
            body: formData
        });

        document.getElementById("editProfileForm").hidden = true;
        document.getElementById("profileImageInput").value = "";

        await loadMyProfile();

        showMessage("profileMessage", "Profile updated successfully!");

    } catch (error) {
        showMessage("profileMessage", error.message, true);
    }
});
// ==========================================
// OTHER BUTTONS
// ==========================================

document.getElementById("refreshFeedBtn").addEventListener("click", loadFeed);

document.getElementById("backToSearchBtn").addEventListener("click", () => {
    showSection("searchSection");
});

// ==========================================
// INITIAL APP STARTUP
// ==========================================

async function initializeApp() {
    if (!token) {
        showSection("authSection");
        return;
    }

    try {
        await enterApp();

    } catch (error) {
        localStorage.removeItem("connectly_token");
        token = null;

        document.getElementById("logoutBtn").hidden = true;
        document.getElementById("openLoginBtn").hidden = false;
        document.getElementById("openRegisterBtn").hidden = false;

        showSection("authSection");
    }
}

initializeApp();
