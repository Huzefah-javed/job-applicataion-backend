import mongoose from "mongoose";
import Notification from "../schemas/notification.schema.js";
import { users } from "../schemas/user.schema.js";

export async function createNotification({
  receiverId = null,
  msg,
  link = null,
  forAdmin = false,
}) {
  try {
    if (
      (!receiverId || !mongoose.Types.ObjectId.isValid(receiverId)) &&
      !forAdmin
    ) {
      return { success: false, message: "failed to generate notification" };
    }

    const cleanMsg = typeof msg === "string" ? msg.trim() : "";
    if (!cleanMsg || cleanMsg.length > 500) {
      return { success: false, message: "something went wrong" };
    }

    const cleanLink =
      typeof link === "string" && link.trim().length > 0 ? link.trim() : null;

    let targetReceiverId = receiverId;

    if (forAdmin) {
      const adminDoc = await users
        .findOne({ role: "admin" })
        .select("_id")
        .lean();

      if (!adminDoc?._id) {
        return { success: false, message: "failed to generate notification" };
      }

      targetReceiverId = String(adminDoc._id);
    }

    await Notification.create({
      receiverId: new mongoose.Types.ObjectId(targetReceiverId),
      msg: cleanMsg,
      link: cleanLink,

      isRead: false,
      createdAt: new Date(),
    });

    return { success: true };
  } catch (err) {
    console.error("createNotification error:", err);
    return { success: false, message: "something went wrong" };
  }
}
