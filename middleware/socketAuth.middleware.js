import jwt from "jsonwebtoken";

export const socketAuthMiddleware = (socket, next) => {
  try {
    const token = socket.handshake.headers.authorization;

    if (!token) {
      return next(new Error("No token Provided"));
    }
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    socket.user = decoded;
    next();
  } catch (error) {
    return next(new Error("Invalid or expired token"));
  }
};
