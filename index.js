import express from "express";
import dotenv from "dotenv";
import mongoose from "mongoose";
import { Server } from "socket.io";
import http from "http";
import { User } from "./models/user.models.js";
import { Message } from "./models/message.models.js";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { socketAuthMiddleware } from "./middleware/socketAuth.middleware.js";
import { authMiddleware } from "./middleware/auth.middleware.js";
dotenv.config({ path: "./.env" });

const onlineUsers = new Map();

const app = express();
app.use(express.json());

const server = http.createServer(app);

const io = new Server(server);

mongoose.connect(process.env.MONGO_URI).then(() => {
  server.listen(process.env.PORT, () => {
    console.log("server is running", process.env.PORT);
  });
});

io.use(socketAuthMiddleware);

io.on("connection", (socket) => {
  const senderId = socket.user.id;

  console.log("user connected", senderId, socket.id);

  onlineUsers.set(senderId, socket.id);
  console.log(onlineUsers);
  socket.on("send_message", async ({ receiverId, text }) => {
    const receiverSocketId = onlineUsers.get(receiverId);

    const message = await Message.create({
      sender: senderId,
      receiver: receiverId,
      text,
    });

    if (receiverSocketId) {
      io.to(receiverSocketId).emit("receive_message", {
        id: message._id,
        sender: senderId,
        receiver: receiverId,
        text: message.text,
        createdAt: message.createdAt,
      });
    }
  });

  socket.on("disconnect", () => {
    console.log("User disconnected", senderId);
    onlineUsers.delete(senderId);
  });
});

app.post("/register", async (req, res) => {
  try {
    const { name, email, password } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({
        message: "email name and password required",
      });
    }

    const user = await User.create({ name, email, password });
    return res.status(201).json({
      message: "user created",
      data: {
        id: user.id,
        name: user.name,
        email: user.email,
      },
    });
  } catch (error) {
    console.log(error);

    if (error.code == 11000) {
      return res.json(400).json({
        message: "email already exists",
      });
    }

    return res.send(500).json({
      message: "server error",
    });
  }
});

app.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({
        message: "email and password required",
      });
    }

    const user = await User.findOne({ email });
    if (!user) {
      return res.status(400).json({
        message: "Inavlid Credentials",
      });
    }
    const isMatch = await bcrypt.compare(password, user.password);

    if (!isMatch) {
      return res.status(400).json({
        message: "Invalid Credentials",
      });
    }

    const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, {
      expiresIn: "7d",
    });

    return res.status(200).json({
      message: "login successfull",
      token: token,
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      message: "Server error",
    });
  }
});

app.get("/messages/:id", authMiddleware, async (req, res) => {
  try {
    const myId = req.user.id;
    const otherId = req.params.id;

    const message = await Message.find({
      $or: [
        {
          sender: myId,
          receiver: otherId,
        },
        {
          sender: otherId,
          receiver: myId,
        },
      ],
    }).sort({ createdAt: 1 });

    res.status(200).json({
      count: message.length,
      data: message,
    });
  } catch (error) {
    console.log("Fetch messages error:", error);
    return res.status(500).json({
      message: "Server error",
    });
  }
});
