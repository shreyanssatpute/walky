import 'dotenv/config';
import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import { nanoid } from 'nanoid';

const app = express();
app.use(cors());
app.get('/', (_req, res) => res.send('WalkyTaky signaling OK'));

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: (process.env.CORS_ORIGIN?.split(',') || ['http://localhost:5173']), methods: ['GET','POST'] }
});

// roomCode -> Set<socketId>
const rooms = new Map();

const generateRoomCode = () => nanoid(6).toUpperCase();

io.on('connection', (socket) => {
  let currentRoom = null;

  socket.on('create-room', (ack) => {
    let code;
    do { code = generateRoomCode(); } while (rooms.has(code));
    rooms.set(code, new Set([socket.id]));
    currentRoom = code;
    socket.join(code);
    ack?.({ ok: true, code });
  });

  socket.on('join-room', ({ code }, ack) => {
    code = String(code || '').toUpperCase();
    if (!rooms.has(code)) {
      return ack?.({ ok: false, error: 'ROOM_NOT_FOUND' });
    }
    const members = rooms.get(code);
    members.add(socket.id);
    currentRoom = code;
    socket.join(code);

    // Notify others a new peer joined
    socket.to(code).emit('peer-joined', { socketId: socket.id });

    // Respond with list of existing peers so client can create offers
    const existing = [...members].filter(id => id !== socket.id);
    ack?.({ ok: true, peers: existing, code });
  });

  socket.on('signal', ({ target, data }) => {
    io.to(target).emit('signal', { from: socket.id, data });
  });

  socket.on('leave-room', () => {
    if (!currentRoom) return;
    const members = rooms.get(currentRoom);
    if (members) {
      members.delete(socket.id);
      socket.to(currentRoom).emit('peer-left', { socketId: socket.id });
      if (members.size === 0) rooms.delete(currentRoom);
    }
    socket.leave(currentRoom);
    currentRoom = null;
  });

  socket.on('disconnect', () => {
    if (!currentRoom) return;
    const members = rooms.get(currentRoom);
    if (members) {
      members.delete(socket.id);
      socket.to(currentRoom).emit('peer-left', { socketId: socket.id });
      if (members.size === 0) rooms.delete(currentRoom);
    }
  });
});

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => console.log(`Signaling on http://localhost:${PORT}`));