import express from "express";
import { createServer } from "node:http";
import { Server } from "socket.io";
import { dbConnect } from "./config/db.connect.config.js";
import ChatRoom from "./schemas/chatRoom.schema.js";
import { configDotenv } from "dotenv";
import { MessageAction } from "./db/message.action.js";
import jwt from "jsonwebtoken";
import cookieParser from "cookie-parser";

const app = express();

const server = createServer(app);

const io = new Server(server, {
  cors: {
    origin: "http://localhost:3000",
    methods: ["*"],
    credentials: true,
  },
});

configDotenv();

const parseCookies = cookieParser();

io.use((socket, next) => {
  parseCookies(socket.request, {}, (err) => {
    if (err) return next(new Error("Cookie parse error"));
    const authCookie = socket.request.cookies?.authCookie;
    if (!authCookie) {
      return next(new Error("Authentication required"));
    }

    try {
      const decoded = jwt.verify(authCookie, process.env.JWT_SECRET);
      socket.data.userId = String(decoded.id);
      next();
    } catch {
      next(new Error("Invalid or expired authCookie"));
    }
  });
});

io.on("connect", (socket) => {
  socket.on("joinAllRooms", async ({ userId }) => {
    const chats = await ChatRoom.find({
      $or: [{ clientId: userId }, { contractorId: userId }],
    });

    chats.forEach((chat) => {
      socket.join(chat.roomId.toString());
      socket
        .to(chat.roomId.toString())
        .emit("onlineUserDetected", chat.roomId.toString());
    });
  });

  socket.on("OnlineNotifyToAll", (roomIds) => {
    roomIds.forEach((roomId) => {
      socket.emit("onlineUserDetected", roomId);
    });
  });

  socket.on("onlineStatusSend", (roomId) =>
    socket.to(roomId).emit("onlineStatusReceive", roomId),
  );

  socket.on("OfflineNotifyToAll", () => {
    console.log("yesssssss!!!!!!!!!!!!!!!!!!");
    socket.rooms.forEach((roomId) => {
      console.log("yesssssss!!!!!!!!!!!!!!!!!!", roomId);
      socket.to(roomId).emit("offlineUserDetected", roomId);
    });
  });

  socket.on("offerAction", ({ chatId, msgId, action }) => {
    io.emit("offerAction", { chatId, msgId, action });
  });

  socket.on(
    "sendMsg",
    async ({
      chatId,
      roomId,
      message,
      messageType,
      offerMessage,
      senderId,
    }) => {
      let msg = messageType === "offer" ? offerMessage : message;
      const res = await MessageAction(chatId, msg, messageType, senderId);
      console.log(res);
      io.to(roomId).emit("receiveMsg", {
        message,
        roomId,
        offerMessage,
        messageType,
        senderId,
        _id: res.msgId,
      });
    },
  );

  socket.on("disconnect", async () => {
    const chats = await ChatRoom.find({
      $or: [
        { clientId: socket.data.userId },
        { contractorId: socket.data.userId },
      ],
    });
    chats.forEach((chat) => {
      socket
        .to(chat.roomId.toString())
        .emit("offlineUserDetected", chat.roomId.toString());
    });
  });
});

app.get("/", (req, res) => {
  res.send("<h1>Hello world</h1>");
});

await dbConnect();

server.listen(8000, () => {
  console.log("server running at http://localhost:8000");
});
