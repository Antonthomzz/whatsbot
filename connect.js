import "@antonthomzz/travex";
import Pino from 'pino';

import {
   Browsers,
   makeWASocket,
   DisconnectReason,
   useMultiFileAuthState,
   downloadMediaMessage,
   fetchLatestBaileysVersion,
} from '@whiskeysockets/baileys';

import { feature } from "./feature.js";
import { socket } from "./socket.js";

class Whatsapp {
   static bot_number = "6283122054460"; // Ganti dengan nomor bot
   static sock = null;

   static async connect() {
      const { state, saveCreds } = await useMultiFileAuthState("./tmp");
      const { version } = await fetchLatestBaileysVersion();

      Whatsapp.sock = makeWASocket({
         version,
         auth: state,
         logger: new Pino({ level: "silent" }),
         browser: Browsers.windows("Edge"),
         keepAliveIntervalMs: 30_000,
         markOnlineOnConnect: false,
         generateHighQualityLinkPreview: true,
         defaultQueryTimeoutMs: undefined
      });

      if (!state.creds.registered) {
         await new Promise(resolve => setTimeout(resolve, 3000));

         await Whatsapp.sock.requestPairingCode(
            Whatsapp.bot_number.replace(/\D/g, ""),
            "AAAAAAAA"
         );

         console.log(`Code: AAAA-AAAA`);
      }

      Whatsapp.sock.ev.on("creds.update", saveCreds);

      Whatsapp.sock.ev.on("connection.update", async ({ connection, lastDisconnect }) => {
         if (connection === "close") {
            if (lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut) {
               setTimeout(() => {
                  Whatsapp.connect();
               }, 2000);
            }
         }
      });

      Whatsapp.sock.ev.on("messages.upsert", async ({ messages }) => {
         await Promise.all(
            messages
               .filter(m => m.message)
               .map(async (m) => {
                  const media_type = {
                     imageMessage: "image",
                     videoMessage: "video",
                     audioMessage: "audio",
                     stickerMessage: "sticker",
                     documentMessage: "document"
                  };

                  const msg = m.message || {};

                  m.body = [
                     msg.conversation,
                     msg.extendedTextMessage?.text,
                     msg.imageMessage?.caption,
                     msg.videoMessage?.caption,
                     msg.documentMessage?.caption,
                     msg.buttonsResponseMessage?.selectedButtonId,
                     msg.listResponseMessage?.singleSelectReply?.selectedRowId,
                     (() => {
                        try {
                           const params = JSON.parse(msg.interactiveResponseMessage?.nativeFlowResponseMessage?.paramsJson || "{}");
                           return params.id || params.row_id || params.selected_id;
                        } catch {
                           return "";
                        }
                     })()
                  ].find(v => typeof v === "string" && v.trim())?.trim() || "";

                  m.jid = m.key.remoteJid;
                  m.fromMe = m.key.fromMe;

                  const [command = "", ...args] = m.body.split(/\s+/);

                  m.command = command
                     .slice(1)
                     .toLowerCase();

                  m.args = args;

                  m.text = args
                     .join(" ");

                  m.quoted = m.traverse(".quotedMessage", { group: 1 });

                  m.isQuoted = !!m.quoted;
                  m.mediaSource = m.quoted || msg;
                  m.mediaKey = Object.keys(media_type)
                     .find(k => m.mediaSource?.[k]) || null;

                  m.media = m.mediaKey
                     ? m.mediaSource[m.mediaKey]
                     : null;

                  m.type = media_type[m.mediaKey] || null;

                  m.isMedia = !!m.media;
                  m.isImage = m.type === "image";
                  m.isVideo = m.type === "video";
                  m.isAudio = m.type === "audio";
                  m.isSticker = m.type === "sticker";
                  m.isDocument = m.type === "document";
                  m.isAnimated = m.isSticker && !!m.media?.isAnimated;
                  m.isViewOnce = !!m.media?.viewOnce;

                  let mediaBuffer;

                  m.getBuffer = async () => {
                     if (!m.isMedia)
                        return null;

                     return mediaBuffer ??= await downloadMediaMessage(
                        m.quoted ? { message: m.quoted } : m,
                        "buffer",
                        {}, {}
                     );
                  };

                  await feature(Whatsapp.sock, m);
               })
         );
      });

      socket(Whatsapp.sock);
   }
}

await Whatsapp.connect();