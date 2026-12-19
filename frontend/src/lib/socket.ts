import { io, type Socket } from "socket.io-client";

const SOCKET_URL = (
  process.env.NEXT_PUBLIC_SOCKET_URL || "http://127.0.0.1:8000"
).replace(/\/+$/, "");

let socketInstance: Socket | null = null;

export function getSocket(): Socket {
  if (!socketInstance) {
    socketInstance = io(SOCKET_URL, {
      path: "/socket.io",
      autoConnect: false,
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
    });
  }
  return socketInstance;
}

export function connectSocket(): Socket {
  const socket = getSocket();
  if (!socket.connected) {
    socket.connect();
  }
  return socket;
}

export interface RoomJoinAck {
  ok: boolean;
  room?: string;
  message?: string;
}

export function joinOrderRoom(orderUuid: string): Promise<RoomJoinAck> {
  const socket = connectSocket();
  return new Promise((resolve) => {
    socket.emit(
      "join_order_room",
      { order_code: orderUuid },
      (ack?: RoomJoinAck) => {
        resolve(ack ?? { ok: false, message: "Tidak ada respons server." });
      }
    );
  });
}

export function joinStaffRoom(token: string): Promise<RoomJoinAck> {
  const socket = connectSocket();
  return new Promise((resolve) => {
    socket.emit("join_staff_room", { token }, (ack?: RoomJoinAck) => {
      resolve(ack ?? { ok: false, message: "Tidak ada respons server." });
    });
  });
}