// server.js
// Single-file real-time chat (Socket.IO) that serves a minimal client too.
// Usage:
//   npm init -y
//   npm install express socket.io
//   node server.js
//
// Open http://localhost:3000 in multiple browser tabs.

const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;

// In-memory user store: { socketId: { username } }
const users = {};

// Serve a minimal HTML client
app.get("/", (req, res) => {
  res.setHeader("Content-Type", "text/html");
  res.send(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Socket.IO Chat</title>
  <style>
    body { font-family: Arial, sans-serif; margin: 0; padding: 0; display:flex; height:100vh; }
    #sidebar { width:220px; background:#f4f4f4; padding:10px; box-sizing:border-box; border-right:1px solid #ddd; }
    #chat { flex:1; display:flex; flex-direction:column; }
    #messages { flex:1; padding:10px; overflow:auto; }
    #form { display:flex; padding:10px; border-top:1px solid #ddd; }
    input[type=text]{ flex:1; padding:8px; font-size:14px; }
    button{ padding:8px 12px; margin-left:8px; }
    .msg { margin-bottom:8px; }
    .meta { color:#555; font-size:12px; }
    .private { background:#fffbe6; padding:6px; border-radius:6px; display:inline-block; }
    #typing { font-style:italic; color:#777; height:18px; }
  </style>
</head>
<body>
  <div id="sidebar">
    <h3>Users</h3>
    <ul id="users"></ul>
    <hr/>
    <div>
      <label>Username</label><br/>
      <input id="name" placeholder="your name" />
      <button id="joinBtn">Join</button>
    </div>
    <hr/>
    <div>
      <label>Send private to Socket ID:</label><br/>
      <input id="targetId" placeholder="socket id (optional)" />
    </div>
  </div>

  <div id="chat">
    <div id="messages"></div>
    <div id="typing"></div>
    <form id="form">
      <input id="input" autocomplete="off" placeholder="Type a message..." />
      <button>Send</button>
    </form>
  </div>

  <script src="/socket.io/socket.io.js"></script>
  <script>
    const socket = io();
    const form = document.getElementById('form');
    const input = document.getElementById('input');
    const messages = document.getElementById('messages');
    const usersList = document.getElementById('users');
    const joinBtn = document.getElementById('joinBtn');
    const nameInput = document.getElementById('name');
    const typingDiv = document.getElementById('typing');
    const targetIdInput = document.getElementById('targetId');

    let mySocketId = null;
    let username = null;
    let typingTimeout = null;

    function addMessage(html) {
      const div = document.createElement('div');
      div.className = 'msg';
      div.innerHTML = html;
      messages.appendChild(div);
      messages.scrollTop = messages.scrollHeight;
    }

    // Join with username
    joinBtn.addEventListener('click', () => {
      const name = nameInput.value.trim();
      if (!name) return alert('Enter a username');
      username = name;
      socket.emit('join', { username });
    });

    // Receive own socket id (helpful for private messages)
    socket.on('me', id => {
      mySocketId = id;
      addMessage('<div class="meta">[SYSTEM] Your socket id: <code>' + id + '</code></div>');
    });

    socket.on('users', list => {
      usersList.innerHTML = '';
      list.forEach(u => {
        const li = document.createElement('li');
        li.textContent = u.username + ' (' + u.id + ')';
        li.style.wordBreak = 'break-all';
        usersList.appendChild(li);
      });
    });

    socket.on('user-joined', info => {
      addMessage('<div class="meta">[SYSTEM] ' + info.username + ' joined.</div>');
    });

    socket.on('user-left', info => {
      addMessage('<div class="meta">[SYSTEM] ' + info.username + ' left.</div>');
    });

    socket.on('chat-message', data => {
      const when = new Date(data.ts).toLocaleTimeString();
      const who = data.username ? '<strong>' + data.username + '</strong>' : '<em>anon</em>';
      addMessage('<div><span class="meta">['+when+']</span> ' + who + ': ' + escapeHtml(data.message) + '</div>');
    });

    socket.on('private-message', data => {
      const when = new Date(data.ts).toLocaleTimeString();
      addMessage('<div><span class="meta">['+when+']</span> <span class="private">Private from <strong>'+escapeHtml(data.username||'anon')+'</strong>:</span> ' + escapeHtml(data.message) + '</div>');
    });

    socket.on('typing', who => {
      typingDiv.textContent = who ? who + ' is typing...' : '';
      if (typingTimeout) clearTimeout(typingTimeout);
      if (who) typingTimeout = setTimeout(() => typingDiv.textContent = '', 2500);
    });

    // Send chat message (public or private)
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      const target = targetIdInput.value.trim();
      if (target) {
        socket.emit('private-message', { to: target, message: text });
      } else {
        socket.emit('chat-message', { message: text });
      }
      input.value = '';
    });

    // typing detector
    input.addEventListener('input', () => {
      socket.emit('typing', { typing: input.value.length > 0 });
    });

    // helper
    function escapeHtml(str){ return String(str).replace(/[&<>"']/g, s => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s])); }
  </script>
</body>
</html>`);
});

// Socket.IO logic
io.on("connection", (socket) => {
  // announce your socket id to the client
  socket.emit("me", socket.id);

  // join with username
  socket.on("join", ({ username }) => {
    if (!username) username = "Guest";
    users[socket.id] = { username };
    // inform everyone
    io.emit("users", Object.keys(users).map(id => ({ id, username: users[id].username })));
    io.emit("user-joined", { id: socket.id, username });
    console.log(`[join] ${username} (${socket.id})`);
  });

  // public chat
  socket.on("chat-message", ({ message }) => {
    if (!users[socket.id]) {
      // optional: reject if not joined
      socket.emit("chat-message", { message: "You must set a username using Join", username: "System", ts: Date.now() });
      return;
    }
    const payload = { message, username: users[socket.id].username, ts: Date.now() };
    io.emit("chat-message", payload);
    console.log(`[msg] ${users[socket.id].username}: ${message}`);
  });

  // private message to a specific socket id
  socket.on("private-message", ({ to, message }) => {
    if (!users[socket.id]) return;
    const payload = { message, username: users[socket.id].username, ts: Date.now() };
    const targetSocket = io.sockets.sockets.get(to);
    if (targetSocket) {
      targetSocket.emit("private-message", payload);
      // also send a copy back to sender for their chat window
      socket.emit("private-message", payload);
      console.log(`[pmsg] ${users[socket.id].username} -> ${to}: ${message}`);
    } else {
      socket.emit("chat-message", { message: "User not found or offline", username: "System", ts: Date.now() });
    }
  });

  // typing indicator
  socket.on("typing", ({ typing }) => {
    const username = users[socket.id] ? users[socket.id].username : null;
    // broadcast to everyone except sender
    socket.broadcast.emit("typing", typing ? username : null);
  });

  // disconnect
  socket.on("disconnect", () => {
    const u = users[socket.id];
    if (u) {
      console.log(`[left] ${u.username} (${socket.id})`);
      delete users[socket.id];
      io.emit("users", Object.keys(users).map(id => ({ id, username: users[id].username })));
      io.emit("user-left", { id: socket.id, username: u.username });
    }
  });
});

server.listen(PORT, () => {
  console.log(`🚀 Chat server running at http://localhost:${PORT}`);
});
