import express from "express";
import { createServer } from "node:http";
import { Server } from "socket.io";
import { dbConnect } from "./config/db.connect.config.js";
import ChatRoom from "./schemas/chatRoom.schema.js";
import { configDotenv } from "dotenv";
import { MessageAction } from "./db/message.action.js";
import jwt from "jsonwebtoken";
import cookieParser from "cookie-parser";
import { createNotification } from "./db/notification.action.js";

const app = express();

const server = createServer(app);

const io = new Server(server, {
  cors: {
    origin: "https://nextjs-job-contractor-platform.vercel.app",
    methods: ["*"],
    credentials: true,
  },
});

configDotenv();

const parseCookies = cookieParser();

io.use((socket, next) => {
  parseCookies(socket.request, {}, (err) => {
    if (err) return next(new Error("Cookie parse error"));
    console.log("cookie: ", socket?.request?.cookies);
    console.log("cookie req: ", socket?.request);
    const authCookie = socket.request.cookies?.authCookie;
    if (!authCookie) {
      return next(new Error("Authentication required"));
    }

    try {
      const decoded = jwt.verify(authCookie, process.env.JWT_SECRET);
      socket.data.userId = String(decoded.id);
      next();
    } catch (err) {
      console.log("Cookie middleware error : ", err);
    }
  });
});

io.engine.on("connection_error", (err) => {
  console.log("Engine connection_error:", err.code, err.message);
});

const ADMIN_ROOM_ID = "admin-room-123";

io.on("connect", (socket) => {
  console.log("CONNECTED:", socket.id);
  socket.on("joinAllRooms", async ({ userId }) => {
    console.log("all room joins ......");
    const chats = await ChatRoom.find({
      $or: [{ clientId: userId }, { contractorId: userId }],
    });

    socket.join(ADMIN_ROOM_ID);

    chats.forEach((chat) => {
      socket.join(chat.roomId.toString());
      socket
        .to(chat.roomId.toString())
        .emit("onlineUserDetected", chat.roomId.toString());
    });
  });

  socket.on("joinAdminRoom", () => {
    socket.join(ADMIN_ROOM_ID);
  });

  socket.on("notification", async (data) => {
    const response = await createNotification(data);
    if (data.forAdmin || data.byAdmin) {
      socket.to(ADMIN_ROOM_ID).emit("notification");
    } else if (data.roomId) {
      socket.to(data.roomId).emit("notification");
    }
  });

  socket.on("OnlineNotifyToAll", () => {
    socket.rooms.forEach((roomId) => {
      socket.to(roomId).emit("onlineUserDetected", roomId);
    });
  });

  socket.on("onlineStatusSend", (roomId) =>
    socket.to(roomId).emit("onlineStatusReceive", roomId),
  );

  socket.on("OfflineNotifyToAll", () => {
    socket.rooms.forEach((roomId) => {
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

const PORT = process.env.PORT || 8000;

server.listen(PORT, "0.0.0.0", () => {
  console.log(`server running on port ${PORT}`);
});
